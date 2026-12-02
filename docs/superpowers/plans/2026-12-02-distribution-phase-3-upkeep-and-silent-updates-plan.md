# Phase 3: Upkeep and silent updates (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each installed Mac finishes its own updates, runs its daily Studio Check and takes a new build when it is quiet, with no window, no click and nothing on screen, while nothing is at work.

**Architecture:** A second launch agent, `com.thebrimm.upkeep`, starts the app's program with `--upkeep` every fifteen minutes. That program runs the app's node on `tool/upkeep.js`, which makes every decision (finish, check, whether to update, the note's rule) and prints one JSON line; only when the line says `update` does the Swift half start Sparkle's updater, as a plain program with a run loop (the probe of 2 December showed Sparkle 2.10.1 starts, checks and ends its cycle in one), with a user driver that shows nothing. A one-run lock in node keeps setup, repair, update, Studio Check and Uninstall from overlapping; a note of the last chat command keeps an update away from a chat that is using Studio.

**Tech Stack:** Node 22 or later, ES modules, `node:test`, no packages. zsh (`tool/install.sh`). Swift 5 language mode, macOS 13 APIs, Foundation, AppKit and CoreFoundation, Sparkle 2.10.1, compiled by `swiftc`. `launchctl`, `plutil`, `codesign` only as stand-ins in tests.

**Spec:** `docs/superpowers/specs/2026-12-02-distribution-updates-and-checks-design.md`, sections 5 (Upkeep), 6 (A silent update, step by step) and 7 (Words that change). The index plan, with the constraints every task carries and the names the phases share: `docs/superpowers/plans/2026-12-02-distribution-updates-and-checks-plan.md`.

## Global Constraints

Every constraint in the index plan's "Global Constraints" holds for every task here. Phases 1 and 2 are built: their names in the index plan's "The names the phases share" exist (`updatesOf`, `allowedChannels(updates:)`, `checkForUpdate({ …, updates, maxAgeMs })`, `runHealth`, `writeStatus`, `localStatusFile`, `CHECKS`, `CODES`, the engine's `check` part). Special to this phase:

- The upkeep agent's label is `com.thebrimm.upkeep`; its keys are exactly `Label`, `ProgramArguments` (`<app>/Contents/MacOS/BRIMM Video Studio`, `--upkeep`), `AssociatedBundleIdentifiers`, `StartInterval` 900, `KeepAlive` `{ SuccessfulExit: false }`, `ThrottleInterval` 30, `LimitLoadToSessionType` `Aqua`, `EnvironmentVariables` `{ PATH }` (the import's `$AGENT_PATH`), `StandardOutPath` and `StandardErrorPath` `~/Library/Logs/brimm-video-upkeep.log`. No `RunAtLoad` key, no `ProcessType`.
- Upkeep ends with 75 only where section 6 says (the note's rule while the swap has not landed, an install under way, the hand-over), and with 0 every other time.
- Quiet: `CHAT_QUIET_MS = 600000` (ten minutes). Upkeep asks the feed with `maxAgeMs` 10800000 (three hours); `behind` no longer asks the feed at all, and `UPDATE_EVERY_MS` stays 86400000.
- Section 6's times: the marker is written every 30 s (`updateMarkEvery`); more than 60 s between two writes means the Mac slept; the idle wait gives up after 600 s; the updater's limit is 1800 s; the note is fresh for 300 s; the marker is live for 120 s (`UPDATING_HOLD_MS`).
- A finish that fails three times for one build, or ends without `set-up.json` written, is not tried again until the build changes or 86400000 ms have passed.
- `build-info.js`: `SUAllowsAutomaticUpdates` true, `SUAutomaticallyUpdate` true, `SUEnableAutomaticChecks` false, `SUVerifyUpdateBeforeExtraction` true.
- Upkeep's user driver never answers Skip or Install. `updater:willInstallUpdateOnQuit:immediateInstallationBlock:` returns true and never calls its block.
- The notice, word for word: "BRIMM Video Studio is updating itself. Open it again in a minute."
- `UNFINISHED`, word for word: "BRIMM Video Studio was updated on this Mac and is finishing by itself. If this still shows in ten minutes, open BRIMM Video Studio once, then start a new chat."
- `NEWER_SAY`, word for word: "the episode was written by a newer BRIMM Video Studio, which reaches this Mac by itself within a day or two. Until then, ask Jason."
- `UPDATE_SAY`, word for word: "BRIMM Video Studio keeps itself up to date."
- `launchOf` knows `--agent` and `--upkeep`; any other first word that starts with `--` ends the program at once with 0.
- `install.sh` never boots upkeep out from inside upkeep: with `--from-upkeep` it writes and lints upkeep's file and runs no `launchctl` for it.
- The protocol stays version 1. The one-run lock adds no error code: a waiting run is shown as the `installer` part in its `waiting` state.
- Upkeep.swift imports only Foundation. The Swift half writes no file's content: the marker, the note and the record are written by `busy.js` and `upkeep.js`.
- The files in Studio's support folder (`dirname(settingsFile(home))`): `run.lock`, `chat-used.json`, `upkeep.json`, `upkeep-note.json`, each written to a temp name beside it and renamed into place (`run.lock` is made by an exclusive create, its text in one write).
- The skill's "Jason has a newer BRIMM Video Studio" line is kept word for word. `edit.js update` is unchanged.
- No wait for the one-run lock is endless: the engine and `run-lock.js run` give up after `RUN_LOCK_LIMIT_MS` (1800000), the engine with its existing error code `busy`, the CLI with 75. Upkeep never waits for it: a held lock ends its run with `next: "none"`.
- Phase 2's names are used as they are: `studioCheck({ home, app, tools, build, now })` (it runs `runHealth`, `writeStatus` and `noteHighestBuild`; `now` a number), `updateCheck({ home, build })` (it already decides `older` from `highest-build.json`), `jobCheck` (it reads the agent's plist from `realHome` with `deps.run(PROGRAMS.plutil, ["-convert", "json", "-o", "-", "--", file], …)`), `tool/tests/health-world.js`. Phase 1's launch words are `LAUNCH_WORDS` in `tool/studio-app/ship.js`.
- Only `skipped:busy` in the local status makes Studio Check due again the same day; every other skip waits for its cause to change.
- Every `runToEnd` of the plain `node upkeep.js` (which may run the engine's whole update and Studio Check) has no time limit; `lookLimit` (20 s) applies only to `begin`, `handed`, `ended` and `idle-why`.

## Review Focus

1. **A note left by a crash.** Upkeep died after it wrote its note (power cut, kill). Sallie opens the app an hour later: the window opens, because the note is older than five minutes and the marker has lapsed. Only a fresh note, or a live marker, keeps the window shut. Test: Task 9, "a stale note never keeps the window shut".
2. **A finish that keeps failing.** A bad build's finish fails every time. Upkeep runs it at most three times for that build, then not again for a day; a finish that ends without `set-up.json` written is held after one try; an engine that ends `busy` is not counted. Test: Task 7, "a finish that fails is tried three times for one build, then held for a day".
3. **The run after the swap.** launchd starts upkeep 30 s after it ended with 75. Same build and a note under five minutes old: it writes the marker and ends with 75. Same build and an older note: `not-installed` is recorded, the marker and the note go, and the import is asked to look. A newer build: it finishes, and the note goes; and when the window already finished that build, the note goes all the same and the import is asked to look. No note outlives the run that reads it, but for the fresh one. Test: Task 7, "the note decides the run after the swap".
4. **A lock left by a run that died.** A setup was killed; `run.lock` names a process that is gone. The next run takes the lock at once, without waiting. A lock held by a live process makes a second run wait, shown as the installer waiting, and then look at this Mac again; a holder that never lets go (its number reused by another process) ends the wait after thirty minutes with `busy`, never hangs. Uninstall waits for the lock and for an update under way. Test: Task 1, "a lock whose holder is gone is taken at once" and "run waits for a live marker too, and gives up after the limit", and Task 2, "a second run waits for the lock, then looks at this Mac again" and "a lock that is never let go ends the run with busy".
5. **A chat note that cannot be read.** `chat-used.json` holds half a line. That is not quiet, so no update starts; a note 9 minutes 59 seconds old is not quiet; at ten minutes it is; no note is quiet. Test: Task 3, "quiet is idle and no chat for ten minutes, and a note that cannot be read is not quiet".

---

### Task 1: The one-run lock, and Uninstall waits for it

**Files:**
- Create: `tool/run-lock.js`
- Modify: `tool/studio-app/Sources/Uninstall.swift` (`grep -n "func uninstallCommands\|func uninstall(" tool/studio-app/Sources/Uninstall.swift`)
- Test: `tool/tests/run-lock.test.js` (new), `tool/tests/studio-app-model.test.js` (the `describe("Uninstall"` block and `makeApp`)

**Interfaces:**
- Consumes: `settingsFile(home)` (`tool/settings.js`), `updatingWhy({ home, now })` and `idleWhy` (`tool/busy.js`), `studioHome()` and `homeRefusal()` (`tool/home.js`), `isMain` (`tool/is-main.js`).
- Produces:
  - `runLockFile(home)` = `join(dirname(settingsFile(home)), "run.lock")`. Its text is the holder's process number and a line feed.
  - `RUN_LOCK_EVERY_MS = 5000`; `RUN_LOCK_LIMIT_MS = 1800000` (the CLI's longest wait); `RUN_LOCK_FRESH_MS = 10000` (how long a lock whose text is not a process number counts as held, by nobody known: a run that has just made it).
  - `holderAlive(pid)` → true only when `process.kill(pid, 0)` succeeds: a live process of this user's. A process of another user (EPERM), root's among them, never holds the lock. (run.js's `isRunning`, which counts EPERM as alive, stays as it is for the import's lock.) A lock whose time is before this Mac's last boot is stale, whatever `alive` says.
  - `RUN_LOCK_WAIT = "Another setup, repair or update of BRIMM Video Studio is under way on this Mac. This one goes on once it has finished."`
  - `RUN_LOCK_BUSY = "A setup, repair or update of BRIMM Video Studio is under way on this Mac, so nothing was stopped. Try again once it has finished."`
  - `runLockHolder({ home, pid = process.pid, alive = holderAlive })` → the process number of a live holder other than `pid`, else 0. Never throws (a lock that cannot be read holds nothing).
  - `takeRunLock({ home, pid = process.pid, alive = holderAlive })` → `{ taken: true }` or `{ taken: false, holder }`. Throws only on a file-system error other than the lock being there.
  - `releaseRunLock({ home, pid = process.pid })` → removes the file only when it names `pid`. Never throws.
  - `waitForRun({ home, pid = process.pid, alive = holderAlive, now = Date.now, sleep, limitMs = RUN_LOCK_LIMIT_MS, everyMs = RUN_LOCK_EVERY_MS, updating = (t) => updatingWhy({ home, now: t }) })` → `true` once this process holds the lock and `updating(now())` is "" (it takes the lock first, and while the marker is live it lets the lock go before each `sleep(everyMs)` and takes it again after); `false` when `limitMs` passed first, holding nothing. `sleep(ms)` is synchronous. Never throws but for `takeRunLock`'s file-system error. (`updatingWhy` from `tool/busy.js`: Uninstall must not stop upkeep in the middle of a download or an unpack, which would install the update.)
  - `node run-lock.js run <program> [<argument>…]`: `waitForRun` (sleep: `Atomics.wait` on a `SharedArrayBuffer`), runs the program with stdio inherited, lets the lock go, and ends with the program's status. Past the limit it prints `RUN_LOCK_BUSY` on stdout and ends with 75. After any wait it asks `idleWhy` again before it runs the program, and when that is not "" it lets the lock go, prints that line on stdout and ends with 75; and when the program that started it has gone during a wait, it ends with 75 at once, running nothing. Any other words print `Say: node run-lock.js run <program> [<argument>...]` on stderr and end with 2. A refused `BRIMM_VIDEO_HOME` (`homeRefusal()`) prints the refusal and ends with 2.
  - Swift: `uninstallCommands(app:)[1]` becomes `node <studio>/tool/run-lock.js run /bin/zsh <studio>/tool/install.sh --remove`. `uninstall(…)`: status 0 → `.removed`; status 75 → `.notice(firstLine(out) ?? notStopped)`; any other → `.notice(notStopped)`.

- [ ] **Step 1: Write the failing test.** `tool/tests/run-lock.test.js`, in the pattern of `tool/tests/busy-updating.test.js` (a `withHome(body)` helper over `mkdtempSync`; a spawned run gets `BRIMM_VIDEO_HOME` and `TMPDIR` of its own). It runs on Linux.
  ```js
  it("names run.lock in Studio's support folder, and says its two sentences", () => {
    withHome((home) => assert.equal(runLockFile(home), join(dirname(settingsFile(home)), "run.lock")));
    assert.equal(RUN_LOCK_EVERY_MS, 5000);
    assert.equal(RUN_LOCK_WAIT, "Another setup, repair or update of BRIMM Video Studio is under way on this Mac. This one goes on once it has finished.");
    assert.equal(RUN_LOCK_BUSY, "A setup, repair or update of BRIMM Video Studio is under way on this Mac, so nothing was stopped. Try again once it has finished.");
  });
  it("a lock is taken, holds its holder's process number, and only its holder lets it go", () => {
    // takeRunLock({ home, pid: 4242, alive: () => true }) → { taken: true }; readFileSync(runLockFile(home), "utf8") === "4242\n"
    // a second take with pid 4343 → { taken: false, holder: 4242 }; runLockHolder({ home, pid: 4343, alive: () => true }) === 4242
    // runLockHolder({ home, pid: 4242, alive: () => true }) === 0 (its own lock is no other holder)
    // releaseRunLock({ home, pid: 4343 }) leaves the file; releaseRunLock({ home, pid: 4242 }) removes it
  });
  it("a lock whose holder is gone is taken at once", () => {
    // write "4242\n"; takeRunLock({ home, pid: 4343, alive: (p) => p !== 4242 }) → { taken: true }; the file says "4343\n"
    // write "half", its time set back past RUN_LOCK_FRESH_MS; takeRunLock({ home, pid: 4343, alive: () => true }) → { taken: true } (a lock whose text is not a process number holds nothing once it is that old)
    // no temp or stale file is left beside it: readdirSync(dirname(runLockFile(home))) is ["run.lock"]
  });
  it("the support folder is made when it is not there", () => { /* fresh home: takeRunLock → taken */ });
  it("run waits for no lock, runs the program, ends with its status and lets the lock go", () => {
    // spawnSync(process.execPath, [RUN_LOCK, "run", "/bin/sh", "-c", "exit 3"], { env: { BRIMM_VIDEO_HOME: home, HOME: home, PATH, TMPDIR } })
    // status 3; existsSync(runLockFile(home)) === false
    // with "-c", `cat '${runLockFile(home)}'` the program sees a lock naming the run-lock process (a number, not its own)
  });
  it("run waits for a live marker too, and gives up after the limit", () => {
    // a fake clock: let t = NOW; sleep = (ms) => { t += ms; slept.push(ms) }
    // live holder 4242 (alive: () => true), limitMs 12000 → false after sleeps [5000, 5000, 5000]; run.lock still says "4242\n"
    // no lock, updating: (at) => at < NOW + 10000 ? UPDATING : "" → true after two sleeps; run.lock names pid
    // no lock, updating always UPDATING, limitMs 12000 → false; no run.lock is left (it is let go before each sleep)
    // the holder lets go during the second sleep (alive flips) → true
  });
  it("run with no program, or another word, says how it is called and ends with 2", () => {
    // ["run"], ["wait"], [] → status 2, stderr "Say: node run-lock.js run <program> [<argument>...]\n", nothing in the home
  });
  ```
  In `tool/tests/studio-app-model.test.js` (`describe("Uninstall"`, `makeApp`, `ranLines`, `uninstall`), the stand-in `node` is called for both commands now, so a body tells them apart with `case "$1" in *run-lock.js) … ;; esac`:
  - "Uninstall asks whether this Mac is at work, then stops the job, and starts nothing else": `ranLines(made.ran)` becomes `[`${made.studio}/tool/busy.js idle-why`, `${made.studio}/tool/run-lock.js run /bin/zsh ${made.studio}/tool/install.sh --remove`]`.
  - "a job that cannot be stopped says to choose Repair": `makeApp({ node: 'case "$1" in *run-lock.js) exit 1 ;; esac\nexit 0' })` → `{ notice: NOT_STOPPED }`; `ranLines(made.ran).slice(1)` is the run-lock line above.
  - New: "a setup, repair or update under way is waited for, and one that outlasts the wait is said": node body `case "$1" in *run-lock.js) printf '%s\n' '<RUN_LOCK_BUSY>'; exit 75 ;; esac\nexit 0` → `{ notice: RUN_LOCK_BUSY }`.
  - "a Mac at work is told so, and nothing is stopped" and the two that follow: assert that no line of `ranLines` contains `run-lock.js` (in place of `--remove`).
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/run-lock.test.js` fails with "Cannot find module …/run-lock.js". `node --test tests/studio-app-model.test.js` (on a Mac) fails in the Uninstall block on the new `ranLines`.
- [ ] **Step 3: Write the code.** `tool/run-lock.js`, with a header comment saying what the lock is for (design section 5, "One run at a time"). `takeRunLock` makes `run.lock` with ``writeFileSync(file, `${pid}\n`, { flag: "wx" })``, an exclusive create with its text in one write, which fails with EEXIST when a lock is there (no hard link: `tool/tests/no-hard-link.test.js`). On EEXIST it reads the holder: its own `pid` counts as taken; a live holder gives `{ taken: false, holder }`, and a lock whose text is not digits, younger than `RUN_LOCK_FRESH_MS`, `{ taken: false, holder: 0 }`; a holder that is gone, a lock from before this Mac's last boot, or text that is not digits and older, is renamed to `.run.lock.<pid>.<random hex>.stale`, that file is unlinked (or renamed back when it is another run's lock and no lock is there), and the create is tried once more (a second EEXIST gives `{ taken: false, holder: runLockHolder(…) }`). The CLI under `isMain` uses `studioHome()`, `waitForRun({ home, sleep })`, `spawnSync(program, args, { stdio: "inherit" })` and `releaseRunLock` in a `finally`. `run-lock.js` imports `busy.js`; `busy.js` must not import `run-lock.js` (no cycle). `Uninstall.swift`: the second `Command` and the 75 arm as in Interfaces; update the file's top comment to say Uninstall waits for a setup, a repair or an update under way.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/run-lock.test.js` and, on a Mac, `node --test tests/studio-app-model.test.js`: every test passes.
- [ ] **Step 5: Commit.**
  ```
  git add tool/run-lock.js tool/tests/run-lock.test.js tool/studio-app/Sources/Uninstall.swift tool/tests/studio-app-model.test.js
  git commit -m "feat: the one-run lock, and Uninstall waits for it

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 2: The engine takes the lock, and takes --from-upkeep

**Files:**
- Modify: `tool/setup/protocol.js` (`grep -n "export function argsOf" tool/setup/protocol.js`)
- Modify: `tool/setup/install.js` (`grep -n "export function installerArgs" tool/setup/install.js`)
- Modify: `tool/setup/engine.js` (`grep -n "export async function runSetup\|function install(ctx\|installerArgs(answers" tool/setup/engine.js`)
- Modify: `tool/tests/setup-harness.js` (`grep -n "export async function drive" tool/tests/setup-harness.js`)
- Test: `tool/tests/setup-protocol.test.js`, `tool/tests/setup-install.test.js`, `tool/tests/setup-engine.test.js`

**Interfaces:**
- Consumes: `takeRunLock`, `releaseRunLock`, `holderAlive`, `RUN_LOCK_EVERY_MS`, `RUN_LOCK_LIMIT_MS`, `RUN_LOCK_WAIT`, `RUN_LOCK_BUSY`, `runLockFile` (Task 1); `LABELS.installer` (`tool/setup/install.js`).
- Produces:
  - `argsOf(argv)` takes the bare flag `--from-upkeep` anywhere in the line, once. It gives `fromUpkeep: true` in its result only when the flag is given (so `{ run, app, tools, protocol }` is unchanged without it). Faults, code `arguments`: `"--from-upkeep goes only with --run update."` and `"--from-upkeep was given more than once."`.
  - `installerArgs(answers, { app, tools, print = false, fromUpkeep = false })`: with `fromUpkeep`, `"--from-upkeep"` follows `"--app", app` and comes before the folders and the root.
  - `runSetup({ …, alive = holderAlive })`: a setup, repair or update run holds the one-run lock from before `underWay` is set to its very end; a status run takes no lock. While another holds it, the run sends `{ event: "progress", part: "installer", label: LABELS.installer, done: 0, total: null, state: "waiting", detail: RUN_LOCK_WAIT }` once, waits `wait(RUN_LOCK_EVERY_MS)` between tries (inside `talk.abortable`, then `talk.checkpoint()`, so a cancel stops the wait), and once it has the lock calls `kindOf` again and applies the `unusable`, `dev` and `no-settings` endings to that answer. After a wait, once the lock is taken, it sends the installer's bar once more as `bar(ctx, "installer", "waiting")` with no detail, so the sentence goes and the bar shows only its label until the installer runs (`install` then sets it `running`, as today). When `ctx.now()` has passed `RUN_LOCK_LIMIT_MS` since the wait began, the run ends with `new Ending("busy", RUN_LOCK_BUSY)` (the error code `busy` already exists; the installer's bar is then marked failed by the existing rule at `grep -n '"waiting", "running"\].includes' tool/setup/engine.js`). The engine passes `fromUpkeep` to `installerArgs`.
  - The window needs no change: `State.take` accepts a `progress` event before any `step` (`grep -n "case .progress(let given)" tool/studio-app/Sources/State.swift`) and `BarView` draws a waiting bar as its label and detail. So during the wait the window shows the installer's line with `RUN_LOCK_WAIT` beneath it and no step yet.
  - `drive(m, { …, wait, now })` in `setup-harness.js`: `wait` and `now` are given to `runSetup` (defaults `async () => {}` and `() => new Date()`, as today).

- [ ] **Step 1: Write the failing test.**
  `setup-protocol.test.js`, after the test "the arguments: --run, --app, --tools and --protocol 1, …" (its `good` is local to it, so the new test declares its own):
  ```js
  it("takes --from-upkeep once, and only with --run update", () => {
    const good = ["--run", "setup", "--app", "/Applications/B.app", "--tools", "/Applications/B.app/bin", "--protocol", "1"];
    const update = ["--run", "update", ...good.slice(2)];
    assert.deepEqual(argsOf([...update, "--from-upkeep"]), { run: "update", app: "/Applications/B.app", tools: "/Applications/B.app/bin", protocol: 1, fromUpkeep: true });
    assert.deepEqual(argsOf(["--from-upkeep", ...update]).fromUpkeep, true);
    for (const run of ["setup", "repair", "status"]) assert.deepEqual(argsOf(["--run", run, ...good.slice(2), "--from-upkeep"]), { fault: "--from-upkeep goes only with --run update.", code: "arguments" });
    assert.deepEqual(argsOf([...update, "--from-upkeep", "--from-upkeep"]), { fault: "--from-upkeep was given more than once.", code: "arguments" });
    assert.equal(Object.hasOwn(argsOf(update), "fromUpkeep"), false);
  });
  ```
  `setup-install.test.js`, beside the test at `installerArgs(FRESH, WHERE)`:
  ```js
  it("passes --from-upkeep on after the app", () => {
    assert.deepEqual(installerArgs({ kind: "held", machine: "Studio Test", root: "/r/BRIMM Video" }, { ...WHERE, fromUpkeep: true }),
      ["--yes", "--machine", "Studio Test", "--tools", "/a/tools", "--app", "/a/BRIMM Video Studio.app", "--from-upkeep", "/r/BRIMM Video"]);
  });
  ```
  `setup-engine.test.js` (its `withMac`, `answering`, `go` and `lastOf`, and `installCalls` from `setup-harness.js`; `go` passes `wait` through to `drive`, which this task teaches to take it):
  - "a second run waits for the lock, then looks at this Mac again": `settings: "installed", record: "older"`. Start `spawn("/bin/sleep", ["30"])`, write `${child.pid}\n` to `runLockFile(m.home)`. `go(m, { run: "update", wait })` with an idempotent `wait` (the same `wait` is also handed to `installWhenIdle`, so a second call must not await an exit that already came): `const wait = async () => { if (child.exitCode === null && child.signalCode === null) { child.kill(); await once(child, "exit"); } };`. The first `progress` event is the waiting one above (exact object), and it comes before the first `step` event; the next installer `progress` event is `{ event: "progress", part: "installer", label: LABELS.installer, done: 0, total: null, state: "waiting" }` (no `detail`); the run ends `updated`; `existsSync(runLockFile(m.home))` is false.
  - "a lock that is never let go ends the run with busy": the lock names the pid of a live stand-in (`spawn("/bin/sleep", ["30"])`, killed in an `after`); `now` a fake clock `() => new Date(t)` and `wait: async (ms) => { t += ms; }`. The run ends with an `error` event `{ code: "busy", message: RUN_LOCK_BUSY }`, `installCalls(m.ran())` is empty, and the lock file still names the stand-in.
  - The same with a `wait` that also writes the settings with `mode: "dev"` (`writeSettings(m.home, { …, mode: "dev" })`): the run ends with an `error` event of code `dev`, and `installCalls(m.ran())` is empty.
  - "a lock whose holder is gone is taken at once": the lock names the pid of a child that has exited; no `progress` event has state `waiting` with `RUN_LOCK_WAIT`.
  - "the lock is held while the installer runs, and let go however the run ends": an installer stand-in that writes `lock held` or `lock free` into `ran` by `[ -f "<runLockFile>" ]` before it `exec`s `m.programs.installer[0]` (the pattern of `lookingInstaller` at `grep -n "marker there" tool/tests/setup-engine.test.js`): `lock held` is in `ran`; after a good run and after a run whose installer ends with 1 (`exits/installer`), the lock file is gone.
  - "a status run takes no lock": a live holder in `run.lock`; a status run ends `status` with no waiting event, and the lock file still names that holder.
  - "--from-upkeep reaches the installer": `argv: ["--run", "update", "--app", m.app, "--tools", m.tools, "--protocol", "1", "--from-upkeep"]` → `installCalls(m.ran())[0]` holds `"--from-upkeep"` right after `m.app`.
  - "an update run goes through with a live marker, and takes it away" (existing) still passes unchanged.
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/setup-protocol.test.js tests/setup-install.test.js tests/setup-engine.test.js`: the new tests fail (`fromUpkeep` absent, "An option the engine does not know was given.", no waiting event).
- [ ] **Step 3: Write the code.** In `argsOf`, filter `--from-upkeep` out of the line before the pairs are read, count it, and check it against the run after the run is known. In `runSetup`, the order becomes: `argsOf` → `kindOf` and its `unusable`/`dev` endings → the status run (no lock) → the `no-settings` ending → `talk = conversation(…)` (moved up from after `copyFault`) → the lock (as in Interfaces; `let locked = false`, set true once taken) → after a wait, `kindOf` again with the same three endings → `underWay = true` → the rest as today. The `finally` block calls `releaseRunLock({ home })` when `locked`. Keep `ctx.fromUpkeep = args.fromUpkeep === true` and pass it to `installerArgs` in `install`. The lock is taken before `underWay`, so a cancel during the wait never calls `askJobToLook`, which would take away another run's marker.
- [ ] **Step 4: Run it and see it pass.** The command of Step 2: every test passes.
- [ ] **Step 5: Commit.**
  ```
  git add tool/setup/protocol.js tool/setup/install.js tool/setup/engine.js tool/tests/setup-harness.js tool/tests/setup-protocol.test.js tool/tests/setup-install.test.js tool/tests/setup-engine.test.js
  git commit -m "feat: setup, repair and update runs take the one-run lock; the engine takes --from-upkeep

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 3: Quiet: a chat's last command, and quietWhy

**Files:**
- Modify: `tool/busy.js` (`grep -n "export function idleWhy" tool/busy.js`)
- Modify: `tool/edit.js` (`grep -n "const secondHalf = " tool/edit.js`)
- Test: `tool/tests/busy-quiet.test.js` (new), `tool/tests/edit-chat-note.test.js` (new)

**Interfaces:**
- Consumes: `idleWhy`, `settingsFile`.
- Produces (all in `tool/busy.js`):
  - `CHAT_QUIET_MS = 600000`.
  - `chatNoteFile(home)` = `join(dirname(settingsFile(home)), "chat-used.json")`. Its whole text is `{"at":"<ISO time>"}` and a line feed: one time and nothing else.
  - `CHAT_RECENT = "A chat used BRIMM Video Studio in the last ten minutes."`; `CHAT_UNTOLD = "Whether a chat is using BRIMM Video Studio could not be told."`
  - `noteChat({ home, now })` (`now` a number of ms) → true, or false when it could not be written. Temp name beside it, then renamed. Never throws.
  - `quietWhy(options)` → `idleWhy(options)` when that is not "", else: no note → ""; a note that cannot be read, is not JSON, or whose `at` does not parse → `CHAT_UNTOLD`; `now - at < CHAT_QUIET_MS && at - now <= CHAT_QUIET_MS` → `CHAT_RECENT`; else "". `options` is `idleWhy`'s, plus `now`. Never throws.
  - `editMain` writes the note at the start of every command when `env.CLAUDECODE === "1"`, before the marker's refusal (a refused command is still a chat using Studio), and never otherwise.

- [ ] **Step 1: Write the failing test.** `tool/tests/busy-quiet.test.js`, in `busy-updating.test.js`'s pattern (`withHome`), on Linux; every `quietWhy` call passes `agentPid: null, alive: () => false, temp: <a folder of the home's own>` so that nothing of this machine is asked.
  ```js
  const NOW = Date.parse("2026-12-05T14:03:22.000Z");
  it("names its note and its ten minutes", () => { /* CHAT_QUIET_MS === 600000; chatNoteFile(home) === join(dirname(settingsFile(home)), "chat-used.json"); the two sentences, exact */ });
  it("a chat's note holds one time and nothing else", () => {
    // noteChat({ home, now: NOW }) === true; readFileSync(chatNoteFile(home), "utf8") === '{"at":"2026-12-05T14:03:22.000Z"}\n'
    // no other file than settings' folder's chat-used.json was made (readdirSync of the folder is ["chat-used.json"])
  });
  it("quiet is idle and no chat for ten minutes, and a note that cannot be read is not quiet", () => {
    // no note → ""
    // noteChat at NOW - 599999 → quietWhy({ ..., now: NOW }) === CHAT_RECENT
    // noteChat at NOW - 600000 → ""
    // noteChat at NOW + 600001 (a clock put back) → ""
    // the note's text "{" → CHAT_UNTOLD; '{"at":"soon"}\n' → CHAT_UNTOLD; a folder in its place → CHAT_UNTOLD
  });
  it("what is at work comes first", () => {
    // an import's lock in the runs folder naming a live pid (alive: () => true) and a fresh note → the idle line, not CHAT_RECENT
  });
  it("a note that cannot be written gives false and throws nothing", () => { /* support folder's path taken by a file → false */ });
  ```
  `tool/tests/edit-chat-note.test.js`, with `setup()` from `tool/tests/episodes.js` and `editMain`:
  ```js
  it("a command a chat runs notes the time, and one run outside a chat does not", async () => {
    // editMain(["episodes"], { ...t.ctx.deps, env: { ...process.env, CLAUDECODE: "1" }, now: () => NOW, say }) → chat-used.json says NOW
    // the same with env without CLAUDECODE → no chat-used.json
  });
  it("a command refused while an update is under way still notes the chat", async () => {
    // markUpdating({ home: t.home, now: NOW }); editMain(["episodes"], { ..., CLAUDECODE: "1", now: () => NOW }) → code 1, said [UPDATING]; chat-used.json says NOW
  });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/busy-quiet.test.js tests/edit-chat-note.test.js` fails: `noteChat` is not exported.
- [ ] **Step 3: Write the code.** `noteChat` follows `markUpdating`'s temp-and-rename shape. `quietWhy` reads the note with `readFileSync` and treats ENOENT and ENOTDIR as "no note" (`notThere`), and every other error as `CHAT_UNTOLD`. In `editMain`, right after `const env = ctx.deps.env || process.env;`: `if (env.CLAUDECODE === "1") noteChat({ home: ctx.home, now: ctx.now() });`. Update busy.js's top comment to name the note and quietWhy.
- [ ] **Step 4: Run it and see it pass.** The command of Step 2, then `node --test tests/busy-updating.test.js tests/edit-updating.test.js`: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/busy.js tool/edit.js tool/tests/busy-quiet.test.js tool/tests/edit-chat-note.test.js
  git commit -m "feat: quiet: a chat's last command is noted, and quietWhy reads it

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 4: Her folder's files are written whole

**Files:**
- Modify: `tool/studio.js` (`grep -n "export function writeStudio" tool/studio.js`)
- Test: `tool/tests/studio.test.js` (beside `grep -n "writeStudio(home, { checkout: CHECKOUT, node: NODE })" tool/tests/studio.test.js`)

**Interfaces:**
- Consumes: `studioFiles({ checkout, node, folder, lock, facts })`, unchanged.
- Produces: `writeStudio(home, options)`, same signature and return value. Each file is written to `.<name>.<pid>.<random hex>.tmp` in its own folder and renamed over the file; a write that fails takes its temp away and throws as today. The text written does not change by a byte. Nothing else in `tool/studio.js` changes.

- [ ] **Step 1: Write the failing test.** In `studio.test.js`:
  ```js
  it("writes each file of her folder whole, by a rename, and its text is studioFiles' to the byte (design section 5)", () => {
    // writeStudio(home, { checkout: CHECKOUT, node: NODE }); folder = realpathSync(studioFolder(home))
    // for each name of studioFiles: remember statSync(join(folder, name)).ino
    // fd = openSync(join(folder, ".claude/settings.json"), "r"); before = readFileSync(fd, "utf8")
    // writeStudio again with the same options
    // for each [name, text] of Object.entries(studioFiles({ checkout: CHECKOUT, node: NODE, folder })):
    //   readFileSync(join(folder, name), "utf8") === text, and statSync(...).ino !== the remembered one
    // readFileSync of fd from position 0 still gives `before` whole (the old file was replaced, not written over)
    // readdirSync(folder, { recursive: true }) holds no name that ends with ".tmp"
    // the same, once, with lock: "open" and the facts the open-lock tests use (grep -n 'lock: "open"' tool/tests/studio.test.js)
  });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/studio.test.js` fails on the inode assertion (the file is written in place today).
- [ ] **Step 3: Write the code.** In the loop of `writeStudio`, `writeFileSync(temp, text)` then `renameSync(temp, target)`; on an error, `rmSync(temp, { force: true })` and rethrow. Update the doc comment above `writeStudio` ("written over the ones there" becomes "each written to a name beside it and renamed into place, so a chat that starts meanwhile never reads half a file").
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/studio.test.js tests/studio-open.test.js`: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/studio.js tool/tests/studio.test.js
  git commit -m "feat: her folder's files are written to a name beside them and renamed into place

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 5: install.sh gives the Mac its upkeep agent

**Files:**
- Modify: `tool/install.sh` (`grep -n 'CHECK_LOG=\|--rules-only) rules_only\|--app goes with --tools\|^check_agent() {\|^drop_check() {\|if \[\[ "$mode" == "remove" \]\]; then\|This is what the Mac would be given\|launchctl bootstrap "gui/$(id -u)" "$AGENT_FILE"' tool/install.sh`)
- Test: `tool/tests/install.test.js`

**Interfaces:**
- Consumes: `agent_bundle`, `xml`, `say`, `$app_exe`, `$app_id`, `$AGENT_PATH` (all in `install.sh`).
- Produces:
  - Beside `CHECK_LOG`: `UPKEEP_LABEL="com.thebrimm.upkeep"`, `UPKEEP_FILE="$HOME/Library/LaunchAgents/$UPKEEP_LABEL.plist"`, `UPKEEP_LOG="$HOME/Library/Logs/brimm-video-upkeep.log"`.
  - `upkeep_agent()`: the plist of the Global Constraints' first line, keys in this order: `Label`, `ProgramArguments` (`$(xml "$app_exe")`, `--upkeep`), `$(agent_bundle)`, `StartInterval` `<integer>900</integer>`, `KeepAlive` `<dict><key>SuccessfulExit</key><false/></dict>`, `ThrottleInterval` `<integer>30</integer>`, `LimitLoadToSessionType` `<string>Aqua</string>`, `<key>EnvironmentVariables</key>` then the very line the import's agent uses, `  <dict><key>PATH</key><string>$(xml "$AGENT_PATH")</string></dict>`, `StandardOutPath` and `StandardErrorPath` `$(xml "$UPKEEP_LOG")`.
  - `drop_upkeep()`: `launchctl bootout "gui/$(id -u)/$UPKEEP_LABEL" 2>/dev/null || true` and `rm -f "$UPKEEP_FILE"`.
  - `--from-upkeep` (no value) sets `from_upkeep="yes"`. Without `--app` it is refused, before anything is changed, with exit 2 and the line `--from-upkeep is for BRIMM Video Studio's own update, which gives --app too.`
  - `--print` with `--app`, after the import's agent and before "Nothing was changed.": an empty line, `This is what the Mac would be given for its upkeep, at $UPKEEP_FILE:`, an empty line, and `upkeep_agent`.
  - `--remove --print`: the line `  com.thebrimm.upkeep, and its file <home>/Library/LaunchAgents/com.thebrimm.upkeep.plist` after the import's line. `--remove`: `drop_upkeep` right after `rm -f "$AGENT_FILE"`, before `drop_check`.
  - The real run, right after the import's four lines (`agent "$node" > "$AGENT_FILE"` … `launchctl bootstrap "gui/$(id -u)" "$AGENT_FILE"`) and before the check of Claude:
    ```zsh
    if [[ -n "$app_exe" ]]; then
      upkeep_agent > "$UPKEEP_FILE"
      plutil -lint "$UPKEEP_FILE" >/dev/null
      if [[ -z "$from_upkeep" ]]; then
        launchctl bootout "gui/$(id -u)/$UPKEEP_LABEL" 2>/dev/null || true
        launchctl bootstrap "gui/$(id -u)" "$UPKEEP_FILE"
      fi
    else
      drop_upkeep
    fi
    ```

- [ ] **Step 1: Write the failing test.** In `install.test.js` (helpers `ask`, `askOn`, `askWith`, `askApp`, `held`, `changedNothing`, `standIn`, `valueOf`, `functionOf`, `text`). Pins that change, each with its new value:
  - "names its own launch agents alone, … wherever --print is" (`grep -n "This is what would be stopped:" tool/tests/install.test.js`): `r.out` becomes `This is what would be stopped:\n  com.thebrimm.unedited, and its file ${r.home}/Library/LaunchAgents/com.thebrimm.unedited.plist\n  com.thebrimm.upkeep, and its file ${r.home}/Library/LaunchAgents/com.thebrimm.upkeep.plist\n  com.thebrimm.claude-check, if a setup left it behind\n\nNothing was changed.\n`.
  - "gives the launch agent the one PATH, and looks for Claude Code along that same PATH" (`grep -n "the one PATH" tool/tests/install.test.js`): the count of the line `<dict><key>PATH</key><string>$(xml "$AGENT_PATH")</string></dict>` becomes 3 (was 2), since `upkeep_agent` uses that same line.
  - "gives the Mac the very launch agent that --print shows": `count("launchctl bootstrap")` is 3 (was 2), and add `count('> "$UPKEEP_FILE"') === 1`, `count('launchctl bootstrap "gui/$(id -u)" "$UPKEEP_FILE"') === 1`, and the text after the import's bootstrap line matches the block above exactly (`\nif \[\[ -n "\$app_exe" \]\]; then\n  upkeep_agent > "\$UPKEEP_FILE"\n…`), and it comes before `# The check of Claude`.
  - "--remove takes away the setup's check of Claude too": the regex gains `\n {2}drop_upkeep` between `rm -f "\$AGENT_FILE"` and the comment lines before `drop_check`.
  - "--remove, its own lines run alone, stops both of its launch agents": becomes "stops its three launch agents": `com.thebrimm.upkeep.plist` is made too; `names` adds `UPKEEP_LABEL` and `UPKEEP_FILE`; the functions add `functionOf("drop_upkeep")`; `readdirSync(agents)` is `["com.thebrimm.transcribe.plist"]`; `s.calls()` is the bootouts of `com.thebrimm.unedited`, `com.thebrimm.upkeep`, `com.thebrimm.claude-check`, in that order.
  - The takeover pin (`grep -n "r.agents.length, 1" tool/tests/install.test.js`): `r.agents.length` is 2, and `r.agents[1].Label` is `com.thebrimm.upkeep`.
  - Every other test that pins `r.agents` whole is run without `--app` and stays as it is.

  New tests, in the `--app` describe (`grep -n "runs the background job as the app's own program with --agent" tool/tests/install.test.js`):
  ```js
  it("gives the Mac its upkeep agent: the app's program with --upkeep every fifteen minutes, again after a 75, in the log-in session", () => {
    // r = askApp(copy, d.root); status 0
    // held(r.agents[1]) deepEqual {
    //   Label: "com.thebrimm.upkeep",
    //   ProgramArguments: [`${copy.app}/Contents/MacOS/BRIMM Video Studio`, "--upkeep"],
    //   AssociatedBundleIdentifiers: ["com.thebrimm.video-studio"],
    //   StartInterval: 900, KeepAlive: { SuccessfulExit: false }, ThrottleInterval: 30, LimitLoadToSessionType: "Aqua",
    //   EnvironmentVariables: { PATH: `${copy.tools}:/usr/bin:/bin` },
    //   StandardOutPath: `${r.home}/Library/Logs/brimm-video-upkeep.log`, StandardErrorPath: (the same) }
    // r.out includes `\nThis is what the Mac would be given for its upkeep, at ${r.home}/Library/LaunchAgents/com.thebrimm.upkeep.plist:\n`
    // changedNothing(r); copy.ran() === ""
  });
  it("takes --from-upkeep with --app, and refuses it without", () => {
    // askApp(copy, "--from-upkeep", d.root): status 0, two agents
    // ask("--print", "--from-upkeep", "/Volumes/Work/Main") and askWith(... "--machine", "Mac Studio", "--from-upkeep", d.root):
    //   [status, out] === [2, "--from-upkeep is for BRIMM Video Studio's own update, which gives --app too.\n"]; left [], ran ""
  });
  it("a run without --app takes any upkeep agent away (its lines, read)", () => {
    // the block above: its `else` arm is exactly "  drop_upkeep"
  });
  ```
  And `--print` without `--app` (the test at "shows one launch agent, com.thebrimm.unedited") still shows one agent and no upkeep header: add `assert.ok(!r.out.includes("for its upkeep"))`.
- [ ] **Step 2: Run it and see it fail.** On a Mac: `cd tool && node --test tests/install.test.js`: the changed and new tests fail ("Not an option this script knows: --from-upkeep", one agent, two bootstraps).
- [ ] **Step 3: Write the code.** As in Interfaces. `upkeep_agent` goes right after `check_agent`, `drop_upkeep` right after `drop_check`, with a comment each in the file's style. The parse gains `--from-upkeep) from_upkeep="yes" ;;` and `from_upkeep=""` beside `app_given=""`. The refusal goes right after the `--app goes with --tools` refusal. Add to the help (the comment the file opens with) one line under the `--tools … --app` entry: `--from-upkeep, given only by BRIMM Video Studio's own update run, writes the upkeep agent's file and leaves the job loaded as it is.`
- [ ] **Step 4: Run it and see it pass.** On a Mac: `cd tool && node --test tests/install.test.js tests/old-installer-retired.test.js`: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/install.sh tool/tests/install.test.js
  git commit -m "feat: install.sh gives the Mac the upkeep agent, and takes it away without --app or with --remove

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 6: Upkeep's record, its note, and begin, handed and ended

**Files:**
- Create: `tool/upkeep-record.js`
- Create: `tool/upkeep.js` (this task: the record commands and the command line; Task 7 adds the run)
- Test: `tool/tests/upkeep-record.test.js` (new)

**Interfaces:**
- Consumes: `settingsFile`, `markUpdating`, `endUpdating`, `AGENT_LABEL`, `KICK_TIMEOUT_MS` (`tool/busy.js`), `buildOf`, `isInstalled` (`tool/build.js`), `CODES` (`tool/setup/protocol.js`), `isMain`, `homeRefusal`, `studioHome`.
- Produces, in `tool/upkeep-record.js`:
  - `upkeepFile(home)` = support folder + `upkeep.json`; `upkeepNoteFile(home)` = support folder + `upkeep-note.json`.
  - `UPKEEP_NOTE_FRESH_MS = 300000`; `UPKEEP_LOOK_MS = 10800000`; `FINISH_TRIES = 3`; `FINISH_HELD_MS = 86400000`.
  - The record, `upkeep.json`: `{ "version": 1, "finish": null | { "build": n, "failures": n, "unrecorded": bool, "at": ISO }, "outcome": null | { "code": string, "build": n, "at": ISO }, "looked": null | { "at": ISO } }`. It holds no highest build: Phase 2's `highest-build.json` does that.
  - `readUpkeep(home)` → the record, or the empty one (`finish`, `outcome`, `looked` null) when it is missing or will not do. Never throws. `writeUpkeep(home, record)` → bool, temp and rename.
  - `writeNote(home, build)` → bool; the note's whole text is `{"version":1,"build":<n>}` and a line feed. `readNote(home, now)` → null when there is none or it is not a file, else `{ build: n | null, age: now - mtimeMs }` (`build` null when the text will not do). `removeNote(home)`. `touchNote` is not made: only Task 12's Swift sets the note's time without writing it.
  - `updateFault(record, build)` → "" or a code (`older` is Phase 2's `updateCheck`'s, from `highest-build.json`): `record.outcome.code` when `record.outcome.build === build.build` and the code is not `"ok"`; else "". And "" also when `record.finish` is of the same build and has the same `at` as the outcome (the outcome a finish wrote, made good by the time the update check reaches it).
  - `ENDED_CODES = ["none", "needs-person", "download", "timeout", "busy", "window"]`; `RECORDED = ["none", "needs-person", "download", "timeout"]`.
- Produces, in `tool/upkeep.js`:
  - `upkeepMain(argv, deps)` → the exit code. `deps`: `{ home, build, now, env, kick, say, sayError }` for this task (Task 7 adds more).
  - `begin`: `markUpdating({ home, now })` and `writeNote(home, build.build)`; 0 when both were written; otherwise `endUpdating({ home })`, `removeNote(home)` and 1.
  - `handed`: `writeNote(home, readNote(home, now)?.build ?? build.build)`: the build begin wrote is kept and only the note's time renewed; a note that cannot be read, or none, is written with the bundle's build → 0, or 1 when it could not be written.
  - `ended --code <code>`, `<code>` one of `ENDED_CODES`: `removeNote(home)`; `endUpdating({ home, kick })`; for a code of `RECORDED` it writes `outcome: { code: code === "none" ? "ok" : code, build: build.build, at }` and `looked: { at }`; `busy` and `window` record nothing. 0.
  - Anything else, or `begin`/`handed`/`ended` on a build that is not installed or is broken: `Say: node upkeep.js, or node upkeep.js begin, or node upkeep.js handed, or node upkeep.js ended --code <code>` through `sayError`, 2.
  - The real `kick` (under `isMain`) is busy.js's: `launchctl kickstart gui/<uid>/com.thebrimm.unedited`, with `KICK_TIMEOUT_MS`, and only when `env.BRIMM_VIDEO_HOME` is not set.

- [ ] **Step 1: Write the failing test.** `tool/tests/upkeep-record.test.js`, on Linux, with a `withHome` helper and `INSTALLED = { mode: "installed", version: "1.0.0", build: 5, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.invalid/appcast.xml", channel: "stable", support: "", broken: false }`, calling `upkeepMain(argv, { home, build: INSTALLED, now: () => NOW, env: {}, kick, say, sayError })` where `kick` counts its calls.
  ```js
  it("names its files and times", () => { /* upkeepFile, upkeepNoteFile beside settings.json; 300000, 10800000, 3, 86400000 */ });
  it("an empty or broken record reads as the empty one", () => { /* none; "{"; '{"version":2}' → { version: 1, finish: null, outcome: null, looked: null } */ });
  it("begin writes the marker and the note of this build", () => {
    // code 0; updatingWhy({ home, now: NOW }) === UPDATING; readFileSync(upkeepNoteFile(home), "utf8") === '{"version":1,"build":5}\n'
    // readNote(home, NOW + 1000) deepEqual { build: 5, age: 1000 } (set the note's mtime to NOW with utimesSync first)
  });
  it("handed writes the note again, and its time is the hand-over's", () => { /* mtime moves; text the same */ });
  it("ended takes the marker and the note away, asks the import to look, and records the outcome", () => {
    // after begin: ended --code needs-person → 0; no note; no updating.json; kick called once;
    // readUpkeep(home).outcome deepEqual { code: "needs-person", build: 5, at: new Date(NOW).toISOString() }; looked.at the same
    // ended --code none → outcome.code "ok"
    // ended --code window and --code busy → note and marker gone, kick called, outcome unchanged, looked unchanged
  });
  it("updateFault says this build's outcome, and passes over an older build's", () => {
    // outcome { code: "timeout", build: 5 } → "timeout"; outcome code "ok" → ""; no outcome → ""
    // outcome { code: "needs-person", build: 4 }, build 5 → ""
  });
  it("any other words, or a build that is not installed, say how it is called and end with 2", () => {
    // [["begin", "x"], ["ended"], ["ended", "--code", "later"], ["start"]] and ["begin"] with build { mode: "dev" }: 2, the usage line on sayError, nothing written
  });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/upkeep-record.test.js` fails: the modules are not there.
- [ ] **Step 3: Write the code.** `tool/upkeep-record.js` imports only node's own modules, `settings.js` and `setup/protocol.js` (so `health.js` can import it without a cycle). Every write follows `writeSetUp`'s temp-and-rename shape. `tool/upkeep.js` opens with a header comment that says what upkeep is (design sections 5 and 6) and that the Swift half writes no file. Its `isMain` block: `homeRefusal()` refused → print it, exit 2; otherwise `upkeepMain(process.argv.slice(2), { home: studioHome(), build: buildOf(<checkout of this file>), now: Date.now, env: process.env, kick, say: stdout line, sayError: stderr line })` and `process.exitCode` its result.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/upkeep-record.test.js tests/studio-name.test.js tests/plain-words.test.js`: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/upkeep-record.js tool/upkeep.js tool/tests/upkeep-record.test.js
  git commit -m "feat: upkeep's record and note, and its begin, handed and ended

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 7: upkeep.js's run: the note's rule, finish, check and the choice to update

**Files:**
- Modify: `tool/upkeep.js`
- Test: `tool/tests/upkeep.test.js` (new)

**Interfaces:**
- Consumes: Task 6's record and note; `unfinished(home, build)`, `readSetUp` (`tool/set-up.js`); `kindOf({ home, checkout })` (`tool/setup/checks.js`); `updatesOf(settings)`; `idleWhy`, `quietWhy`, `updatingWhy`, `markUpdating`, `endUpdating`; `runLockHolder`, `takeRunLock`, `releaseRunLock`; `checkForUpdate({ build, home, now, updates, maxAgeMs })`; `studioCheck({ home, app, tools, build, now })` (Phase 2, `tool/health.js`); `localStatusFile(home)`.
- Produces:
  - `upkeepMain([], deps)` prints exactly one line, `JSON.stringify({ next, updates })` and a line feed, `next` one of `"none" | "update" | "again"` and `updates` `"early" | "proven"` (`updatesOf(kind.settings)`, so `"proven"` when there are no settings), and ends with 0.
  - `deps` for the run: `{ home, checkout, build, now, env, kick, say, kind, holder, takeLock, releaseLock, idle, quiet, finish, check, status, look }`, each a function: `kind()` → `kindOf`'s answer; `holder()` → `runLockHolder`; `idle()` / `quiet()` → a line or ""; `finish()` → `Promise<{ outcome } | { code }>`; `check()` → `Promise<void>`; `status()` → the local status object or null; `look({ updates })` → `checkForUpdate`'s answer.
  - `finishWith({ node, engine, app, tools, env, spawn })` → `Promise<{ outcome } | { code }>`: spawns `node engine --run update --app <app> --tools <tools> --protocol 1 --from-upkeep` with `stdio: ["pipe", "pipe", "inherit"]`, writes nothing to its stdin and ends stdin once the child has exited, or, before the engine's `install` step event, when it has sent no event for `FINISH_STALL_MS` (1800000, exported), giving `{ code: "timeout" }`; from the `install` step on there is no limit; it reads stdout's lines (split at "\n" only), and gives the `outcome` of the last `done` event or the `code` of the last `error` event; `{ code: "engine" }` when neither came.
  - `engineEnv(base, tools)` → `{ HOME, LANG: "en_US.UTF-8", PATH: `${tools}:/usr/bin:/bin:/usr/sbin:/sbin` }` plus `USER`, `LOGNAME`, `TMPDIR` from `base` when there: Core.swift's `childEnvironment`, in node.
  - `afterFinish(record, build, result, stillUnfinished, now)` → the new record; `heldBack(record, build, now)` → bool; `checkDue(status, build, now)` → bool. Pure.
  - `letGoOnSignals({ home })`: SIGTERM and SIGHUP call `releaseRunLock({ home })` and end the program with 143 or 129, printing nothing; called only by the `isMain` start, for the run, before `runDeps`.
  - Under `isMain`: `app = resolve(checkout, "..", "..", "..")`, `tools = join(app, "Contents", "Resources", "node", "bin")`, `node = process.execPath`, `engine = join(checkout, "tool", "setup", "engine.js")`.

  The run, in this order (design section 5 and section 6 step 7), each "→" ending the run with that `next`:
  1. `kind()` is asked first, so that the line says the settings' `updates` even on a run that ends here; then `isInstalled(build)` false or `build.broken` → `none`; then `kind.kind !== "installed"` → `none`.
  2. `holder()` not 0 → `none`.
  3. The note (`readNote(home, now)`), when there is one. Its build is "the same" when it equals `build.build` or is null.
     - the same, `-UPKEEP_NOTE_FRESH_MS < age < UPKEEP_NOTE_FRESH_MS` (as the window's `windowWaits` counts it: a note further ahead of the clock than that is old) → `markUpdating({ home, now })` → `again`.
     - the same, older, or a build above this one → `removeNote`, `endUpdating({ home, kick })`, `outcome: { code: "not-installed", build: build.build, at }`, `looked: { at }` → `none`.
     - a build below this one, and `unfinished(home, build)`: this run is the finish after a swap. Go on; the note goes once step 4 has started the engine or found it held back, and stays when step 4 found the Mac busy.
     - a build below this one, and the Mac not unfinished (the window, or an earlier run, already finished this build): `removeNote(home)`, `endUpdating({ home, kick })`, and go on to step 5.

     A live marker (`updatingWhy({ home, now })` not "") when the note was not the finish after a swap (no note of upkeep's own) → `none`: the window or another copy is taking an update.
  4. Finish, when `unfinished(home, build)`:
     - `heldBack(record, build, now)` → skip to step 5.
     - `idle()` not "" → `none`.
     - else `result = await finish()`, the record becomes `afterFinish(record, build, result, unfinished(home, build), now)` → `none`.
     - `afterFinish`: `{ outcome: "updated" }` and set up → `finish: null`, `outcome: { code: "ok", … }`; `{ outcome: "updated" }` and still unfinished → `finish: { build, failures: prev + 1, unrecorded: true, at }`, `outcome: { code: "unfinished", … }`; `{ code: "busy" }` → the record unchanged; any other `{ code }` → `finish: { build, failures: prev + 1, unrecorded: false, at }`, `outcome: { code, … }`. `prev` is `finish.failures` when `finish.build === build.build`, else 0.
     - `heldBack`: `finish.build === build.build && (finish.failures >= FINISH_TRIES || finish.unrecorded) && now - Date.parse(finish.at) < FINISH_HELD_MS && Date.parse(finish.at) - now <= FINISH_HELD_MS` (a time further ahead of the clock than the limit is old, as busy.js's `updatingWhy` counts the marker's).
  5. Check, when `idle()` is "" and `checkDue(status(), build, now)`: `takeLock()`; when taken, `await check()` and `releaseLock()` (in a `finally`); when not taken, nothing. `checkDue`: no status; or `status.written.slice(0, 10) !== new Date(now).toISOString().slice(0, 10)`; or `status.app.build !== build.build`; or any value of `status.checks` that is exactly `skipped:busy`. Any other skip (`skipped:no-root`, `skipped:no-folder`, …) waits for the next day or the next build: running ffmpeg, `say` and whisper every fifteen minutes would change nothing.
  6. Update: `looked` less than `UPKEEP_LOOK_MS` ago, and not more than `UPKEEP_LOOK_MS` ahead of the clock (`now - Date.parse(looked.at) < UPKEEP_LOOK_MS && Date.parse(looked.at) - now <= UPKEEP_LOOK_MS`) → `none`. `quiet()` not "" → `none`. `(await look({ updates })).state === "newer"` → `update`. Else `none`. `look` is `checkForUpdate({ build, home, now, updates, maxAgeMs: UPKEEP_LOOK_MS })`.
  Any throw in the run → `none` (written to stderr as its error's code only, never its message).

- [ ] **Step 1: Write the failing test.** `tool/tests/upkeep.test.js`, on Linux. A `world(over)` helper makes a home, writes `settings.json` with `writeSettings` (machine "Studio Test", root a folder of the test's, checkout a fake app's Studio folder), and gives `deps` whose functions are recorders with defaults (`kind` the real `kindOf`, `holder: () => 0`, `idle: () => ""`, `quiet: () => ""`, `finish: async () => ({ outcome: "updated" })` that also calls `writeSetUp(home, INSTALLED)`, `check` and `look` recorders, `status: () => null`, `takeLock`/`releaseLock` recorders); `run(deps)` calls `upkeepMain([], deps)` and parses the one said line.
  ```js
  it("prints exactly one line, and ends at once on a development Mac, a checkout or a lock that is held", () => {
    // build { mode: "dev" } → { next: "none", updates: "proven" }, no deps called but kind
    // settings mode "dev" → none; holder: () => 4242 → none, finish/check/look never called; said has length 1
    // updates: "early" in the settings → the line says "early"
  });
  it("the note decides the run after the swap", () => {
    // note of build 5 at age 299999 → { next: "again" }, the marker is live, nothing else asked
    // note of build 5 at age 300000 → none; no note; no marker; kick once; outcome { code: "not-installed", build: 5 }
    // note text "{" at age 400000 → the same as above
    // note of build 4, Mac unfinished, idle → finish called once, then the note is gone
    // note of build 4, Mac unfinished, idle() says busy → none, finish not called, the note is still there
    // note of build 4, set-up.json of build 5 (already finished) → the note is gone, no marker, kick once, finish not called,
    //   and the run goes on to the check (check called when status is null); a second run finds no note
  });
  it("a finish runs only when the Mac is unfinished and idle, and ends the run", () => {
    // set-up.json of build 4 (writeSetUp) → finish called once, check and look never; outcome code "ok"
    // idle() busy → finish not called, none
    // set-up.json of build 5 → finish not called
  });
  it("a finish that fails is tried three times for one build, then held for a day", () => {
    // finish: async () => ({ code: "install" }); three runs → finish called three times; the fourth at NOW + 1h → not called
    // at NOW + 86400001 (from the third failure) → called again
    // a newer build (6) on the fourth run → called again (failures count per build)
    // { code: "busy" } → not counted: called on every run
    // { outcome: "updated" } without writeSetUp → held after one: the second run does not call it; outcome code "unfinished"
  });
  it("Studio Check runs when none was written today, the build changed, or a check was skipped as busy, under the lock", () => {
    // status null → check called once, takeLock before and releaseLock after
    // status written today with build 5 and every check ok → not called
    // written "2026-12-04T23" (yesterday) → called; app.build 4 → called; checks.pipeline "skipped:busy" → called
    // checks.pipeline "skipped:no-root" or "skipped:no-folder", written today, build 5 → not called (checkDue false)
    // takeLock → { taken: false } → check not called; idle busy → not called
  });
  it("it chooses an update only when the Mac is quiet and the feed has a newer build on its channel", () => {
    // look → { state: "newer" } and quiet "" → { next: "update" }; look given { updates } and nothing else decides
    // quiet() → CHAT_RECENT → none, look never called
    // look → { state: "newest" } or { state: "unknown" } → none
    // looked.at 3 h minus 1 ms ago → none, look never called
  });
  it("finishWith keeps the engine's input open, writes nothing to it, and gives the last done or error", async () => {
    // a stand-in engine (a .mjs file in the test's folder, run by process.execPath) that prints a progress line, waits 200 ms,
    // and prints {"event":"error","code":"engine",...} if its stdin ended before then, else {"event":"done","outcome":"updated",...};
    // it also writes its argv to a file: finishWith(...) → { outcome: "updated" }; argv ends with "--protocol", "1", "--from-upkeep"
    // a stand-in that prints {"event":"error","code":"download",...} → { code: "download" }; one that prints nothing → { code: "engine" }
  });
  it("engineEnv is built from scratch", () => { /* NODE_OPTIONS and others dropped; PATH `${tools}:/usr/bin:/bin:/usr/sbin:/sbin` */ });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/upkeep.test.js` fails: `upkeepMain([])` prints the usage.
- [ ] **Step 3: Write the code.** In `tool/upkeep.js`, as in Interfaces. The `isMain` deps: `kind: () => kindOf({ home, checkout })`, `holder: () => runLockHolder({ home })`, `takeLock: () => takeRunLock({ home })`, `releaseLock: () => releaseRunLock({ home })`, `idle: () => idleWhy({ home })`, `quiet: () => quietWhy({ home, now: now() })`, `finish: () => finishWith({ … env: engineEnv(process.env, tools) })`, `check: () => studioCheck({ home, app, tools, build, now: now() })` (Phase 2's, in `tool/health.js`: it runs `runHealth`, `writeStatus` and `noteHighestBuild`, and `now` is a number), `status: () => <JSON of localStatusFile(home), or null>`, `look: ({ updates }) => checkForUpdate({ build, home, now: now(), updates, maxAgeMs: UPKEEP_LOOK_MS })`.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/upkeep.test.js tests/upkeep-record.test.js`: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/upkeep.js tool/tests/upkeep.test.js
  git commit -m "feat: upkeep.js decides: the note's rule, the finish, the daily check, and when to update

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 8: Studio Check gains `upkeep`, and the update check reads upkeep's outcome

**Files:**
- Create: `tool/health-upkeep.js`
- Modify: `tool/health-status.js` (`grep -n "export const CHECKS\|export const CODES" tool/health-status.js`), `tool/health.js` (`grep -n "export function jobCheck\|export function updateCheck\|readLastRun(home)" tool/health.js`), `tool/tests/health-world.js` (`grep -n "plutil" tool/tests/health-world.js`)
- Test: `tool/tests/health-upkeep.test.js` (new), and every Phase 2 test that pins `CHECKS` or the status's keys (`grep -ln "CHECKS\|\"job\"" tool/tests/health*.test.js tool/tests/fleet*.test.js tool/tests/studio-app-fleet*.test.js`)

**Interfaces:**
- Consumes: `readUpkeep`, `updateFault` (Task 6); Phase 2's `jobCheck({ app, home, realHome, settings, deps })`, `updateCheck({ home, build })`, `PROGRAMS`, `healthWorld()`.
- Produces:
  - `CHECKS`: `"upkeep"` right after `"job"`. `CODES.upkeep = ["missing", "program", "not-loaded"]`. `CODES.update` gains `"not-installed"`, `"needs-person"` and `"timeout"` at its end, each once (Phase 2's list already holds `"older"` and the protocol's codes, `download` among them; add only what is not there).
  - `tool/health-upkeep.js`: `UPKEEP_LABEL = "com.thebrimm.upkeep"`; `upkeepAgentFile(home)` = `join(home, "Library", "LaunchAgents", "com.thebrimm.upkeep.plist")`; `upkeepExpected(app)` → `{ Label: "com.thebrimm.upkeep", ProgramArguments: [join(app, "Contents", "MacOS", "BRIMM Video Studio"), "--upkeep"], StartInterval: 900, KeepAlive: { SuccessfulExit: false }, ThrottleInterval: 30, LimitLoadToSessionType: "Aqua" }`; `upkeepCheck({ home, app, exists, read, loaded })` → `"ok" | "fail:missing" | "fail:program" | "fail:not-loaded"`. `exists(file)` → bool; `read(file)` → the plist as an object, or null; `loaded()` → bool. No file → missing; a file that will not read, or any key of `upkeepExpected(app)` that differs (deep) → program; not loaded → not-loaded.
  - `health.js` runs `upkeepCheck` as the `upkeep` check, right after `jobCheck`, with `home` there being `realHome` (the agent's plist is in the real home, as `jobCheck`'s is): `exists` = `existsSync`; `read(file)` = `deps.run(PROGRAMS.plutil, ["-convert", "json", "-o", "-", "--", file], { encoding: "utf8", timeout: 10000 })`, its stdout parsed when the status is 0 and it is a JSON object, else null (the very call `jobCheck` makes); `loaded()` = `deps.run(PROGRAMS.launchctl, ["print", `gui/${deps.uid}/com.thebrimm.upkeep`], { encoding: "utf8", timeout: 10000 }).status === 0`. The file is `upkeepAgentFile(realHome)`.
  - `updateCheck({ home, build })`, Phase 2's order with one step added: `older` (Phase 2's, from `highest-build.json`), `unfinished`, `readLastRun(home)` not `ok`, then **`updateFault(readUpkeep(home), build)` not "" gives `fail:<that code>`**, else `ok`.
  - `healthWorld()`'s `plutil` stand-in answers by the file it is given (the argument after `--`): the import's plist as today for `com.thebrimm.unedited.plist`, and for `com.thebrimm.upkeep.plist` the object `{ ...upkeepExpected(app), AssociatedBundleIdentifiers: ["com.thebrimm.video-studio"], EnvironmentVariables: { PATH: <tools>:/usr/bin:/bin }, StandardOutPath: <realHome>/Library/Logs/brimm-video-upkeep.log, StandardErrorPath: (the same) }`; the world also makes an empty file at `upkeepAgentFile(realHome)`, so that its all-ok status has `upkeep: "ok"`.

- [ ] **Step 1: Write the failing test.** `tool/tests/health-upkeep.test.js` on Linux:
  ```js
  it("the upkeep check names its job, and wants the file this build writes", () => { /* upkeepAgentFile, upkeepExpected("/Applications/BRIMM Video Studio.app") exact */ });
  it("ok, missing, program and not-loaded", () => {
    // exists false → "fail:missing"; read → null → "fail:program"
    // read → { ...upkeepExpected(app), AssociatedBundleIdentifiers: [...], EnvironmentVariables: {...}, StandardOutPath, StandardErrorPath }, loaded true → "ok"
    // ProgramArguments [exe, "--agent"] → "fail:program"; StartInterval 3600 → "fail:program"; another app's exe → "fail:program"
    // loaded false → "fail:not-loaded"
  });
  ```
  In Phase 2's status tests: the expected `CHECKS` list gains `"upkeep"` after `"job"`; the "every key and value is of the closed lists" test gains the upkeep codes; a made-up Mac's run gives `upkeep` from its stand-ins. Add to Phase 2's `runHealth` test file:
  ```js
  it("the update check fails with what upkeep recorded for this build", async () => {
    // writeUpkeep(home, { ...empty, outcome: { code: "needs-person", build: <this build>, at } }) → checks.update === "fail:needs-person"
    // the same with "timeout" and "not-installed"; an outcome of an older build → "ok"
    // writeLastRun(home, "install") and an upkeep outcome "timeout" → "fail:install" (the last run comes first)
  });
  it("a made-up Mac whose upkeep agent is right has upkeep ok, and one without it has fail:missing", async () => {
    // healthWorld(): runHealth(...).checks.upkeep === "ok"; rmSync(upkeepAgentFile(w.realHome)) → "fail:missing"
  });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/health-upkeep.test.js` and Phase 2's health test files: the new assertions fail.
- [ ] **Step 3: Write the code.** As in Interfaces. Keep every decision in `health-upkeep.js` and `upkeep-record.js`; `health.js` only wires them.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/health-upkeep.test.js` and every file the grep of **Files** names: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/health-upkeep.js tool/health-status.js tool/health.js tool/tests/health-world.js tool/tests/health-upkeep.test.js <each Phase 2 test file changed, by name>
  git commit -m "feat: Studio Check gains the upkeep check, and the update check reads upkeep's outcome

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 9: Upkeep's Swift decisions, and Sparkle's switches

**Files:**
- Create: `tool/studio-app/Sources/Upkeep.swift`
- Modify: `tool/tests/studio-app-check.js` (`SOURCE_NAMES`), `tool/studio-app/Check/main.swift` (its functions and the closing `switch`), `tool/studio-app/build-info.js` (`grep -n 'bool("SU' tool/studio-app/build-info.js`)
- Test: `tool/tests/studio-app-upkeep.test.js` (new), `tool/tests/studio-app-build-info.test.js`

**Interfaces:**
- Consumes: `Command`, `toolsFolder(app:)`, `studioFolder(app:)`, `engineCommand(run:app:)`, `appName` (Core.swift); `GateNext` (Updates.swift); `runToEnd` (Uninstall.swift).
- Produces, in `Upkeep.swift` (imports only Foundation; names no type of Sparkle's):
  - `let updatingNotice = "BRIMM Video Studio is updating itself. Open it again in a minute."`
  - `let upkeepIdleLimit = 600.0`, `let upkeepUpdateLimit = 1800.0`, `let upkeepUnpackLimit = 600.0`, `let upkeepNoteFresh = 300.0`, `let upkeepMarkerLive = 120.0`, `let upkeepSleptAfter = 60.0`.
  - `enum UpkeepNext: Equatable { case none, again, update(String) }`; `func upkeepNext(_ out: String) -> UpkeepNext?`: the last non-empty line of `out` as a JSON object with exactly `next` (`none`, `again` or `update`) and `updates` (`early` or `proven`); nil for anything else.
  - `func upkeepCommand(app: String, words: [String]) -> Command?`: the app's node on `<studio>/tool/upkeep.js` and `words`; nil where `engineCommand(run: .status, app:)` is nil.
  - `func upkeepLine(app: String, run: (Command) -> (status: Int32, out: String, err: String), unread: () -> UpkeepNext = { UpkeepNext.none }) -> (next: UpkeepNext, err: String)`: runs `upkeepCommand(app:, words: [])`; `unread()` when there is no command or its line will not do, and asked only then. `runUpkeep` passes `unread: { noLineNext(noteAge: modifiedAge(upkeepNoteFile(home: home))) }`, so the note's age is read at the moment of deciding.
  - `func noLineNext(noteAge: Double?) -> UpkeepNext`: `.again` while `-upkeepNoteFresh < noteAge < upkeepNoteFresh`, else `.none` (no note among them). launchd starts upkeep again the moment it hands an update over, and that start can fall between the installer's two renames, when the bundle's node is not there.
  - `func supportFolder(home: String) -> String` (`<home>/Library/Application Support/BRIMM Video`), `func upkeepNoteFile(home: String) -> String` (`…/upkeep-note.json`), `func updatingMarkerFile(home: String) -> String` (`…/updating.json`).
  - `func windowWaits(noteAge: Double?, markerAge: Double?) -> Bool`: true only when there is a note and either `-upkeepNoteFresh < noteAge < upkeepNoteFresh` or there is a marker with `-upkeepMarkerLive <= markerAge < upkeepMarkerLive`. Ages in seconds.
  - `func slept(lastMarked: Double, now: Double) -> Bool`: `now - lastMarked > upkeepSleptAfter`.
  - `func idleGaveUp(now: Double, began: Double) -> Bool`: `now - began >= upkeepIdleLimit`.
  - `func otherCopies(_ pids: [Int32], me: Int32) -> Bool`: any pid but `me`.
  - `enum UpdaterSaid: Equatable { case unpacking, onQuit, installingNow, ended(noUpdate: Bool, failed: Bool, needsPerson: Bool) }`.
  - `enum UpkeepAct: Equatable { case keepWaiting, handOver, endInstalling, end(String) }`.
  - `func endedCode(noUpdate: Bool, failed: Bool, needsPerson: Bool) -> String`: `"needs-person"` when `needsPerson`; else `"none"` when `noUpdate` or not `failed`; else `"download"`.
  - `func afterUpdater(_ said: UpdaterSaid, handingOver: Bool, unpackingBegan: Bool) -> UpkeepAct`: `.unpacking` → `.keepWaiting`; `.onQuit` → `.handOver`; `.installingNow` → `.endInstalling` (handing over or not: the bundle is being swapped now); `.ended(…)` → `.keepWaiting` while handing over; else, with no update failing, an update found, nobody needed and `unpackingBegan`, `.handOver` (the update waits for the quit, whichever of the updater's two words comes first); else `.end(endedCode(…))`. `unpackingBegan` has no default; `UpkeepMain` notes `unpackingSince` first and passes `unpackingBegan: unpackingSince != nil`.
  - `func timeUp(now: Double, began: Double, unpackingSince: Double?) -> UpkeepAct?`: with `unpackingSince`, `.handOver` once `now - unpackingSince >= upkeepUnpackLimit`, else nil; without it, `.end("timeout")` once `now - began >= upkeepUpdateLimit`, else nil.
  - `func handOverGoes(_ gate: GateNext, otherCopy: Bool) -> Bool`: `gate == .go && !otherCopy`.
  - `func windowMayCheck(inBackground: Bool) -> Bool`: `!inBackground`.
- Produces, in `build-info.js`: `bool("SUAutomaticallyUpdate", true)`, `bool("SUAllowsAutomaticUpdates", true)`; `SUEnableAutomaticChecks` stays false. Its doc comment above `infoPlist` says the updater downloads and unpacks by itself only when it is asked to look in the background, which only upkeep does.
- studio-check commands (`Check/main.swift`, a function each and a `case` each): `upkeep-next` (stdin: the text), `upkeep-command <app> [<word>…]`, `upkeep-line <app> [<noteAge|none>]` (runs `upkeepLine` with `runToEnd(…, environment: ProcessInfo.processInfo.environment)` and, as its `unread`, `noLineNext` of the given note's age, or `.none` when no age is given; emits `{ next, updates, err }`), `no-line <noteAge|none>` (emits `noLineNext`'s answer as `upkeep-next` does), `upkeep-files <home>` (emits `{ support, note, marker }`), `window-waits <noteAge|none> <markerAge|none>`, `slept <last> <now>`, `idle-gave-up <now> <began>`, `other-copies <me> [<pid>…]`, `after-updater <said> <handingOver yes|no> [<unpackingBegan yes|no>]` (unpacking has not begun unless it is said) with `<said>` one of `unpacking`, `on-quit`, `installing-now`, `ended:<yes|no>:<yes|no>:<yes|no>`, emitting `{ act, code }` (`code` null but for `.end`), `time-up <now> <began> <unpackingSince|none>` (emits null or `{ act, code }`), `hand-over <gate> <yes|no>` (`<gate>` as `gate-next`'s words: `again`, `go`, `wait`, `cannotTell`), `window-may-check yes|no`, `upkeep-sentences` (emits `{ notice, limits: [idle, update, unpack, fresh, live, slept] }`).
- `SOURCE_NAMES` gains `"Upkeep.swift"` at its end.

- [ ] **Step 1: Write the failing test.** `tool/tests/studio-app-upkeep.test.js`, in `tool/tests/studio-app-updates.test.js`'s pattern (`ask(command, args, options)` over `check` from `studio-app-check.js`, every describe `{ skip: noChecker }`, and the `before` hook that compiles once):
  ```js
  it("the sentence and the times are the design's", () => {
    // ask("upkeep-sentences") deepEqual { notice: "BRIMM Video Studio is updating itself. Open it again in a minute.", limits: [600, 1800, 600, 300, 120, 60] }
  });
  it("reads upkeep.js's line, and nothing else", () => {
    // stdin '{"next":"update","updates":"early"}\n' → { update: "early" } (emit .update as { update: <word> }, .none as "none", .again as "again")
    // '{"next":"again","updates":"proven"}' → "again"; a log line then the JSON line → read; "" / "{" / '{"next":"later","updates":"early"}' / '{"next":"none","updates":"beta"}' / an extra key → null
  });
  it("its paths are node's", () => {
    // ask("upkeep-files", [home]) deepEqual { support: dirname(settingsFile(home)), note: upkeepNoteFile(home), marker: updatingFile(home) } (node's own functions)
    // ask("upkeep-command", [APP, "ended", "--code", "none"]) → { program: `${TOOLS}/node`, arguments: [`${STUDIO}/tool/upkeep.js`, "ended", "--code", "none"] }; a relative app → null
  });
  it("runs upkeep.js and reads its line, as the agent runs unedited.js", () => {
    // a temp app whose node is a stand-in script (studio-app-model.test.js's makeApp pattern) that prints '{"next":"again","updates":"proven"}' and "a log line" on stderr
    // ask("upkeep-line", [app]) deepEqual { next: "again", updates: null, err: "a log line\n" } (`updates` is the word of .update only)
    // a node that prints '{"next":"update","updates":"early"}' → { next: "update", updates: "early", err: "" }; one that prints nothing → { next: "none", updates: null, err: "" }
  });
  it("a stale note never keeps the window shut", () => {
    // window-waits none none → false; 10 none → true; 299 none → true; 300 none → false; 3600 100 → true (marker live); 3600 120 → false; none 10 → false
  });
  it("a sleep restarts the count, and the idle wait gives up after ten minutes", () => { /* slept 0 60 → false; 0 61 → true; idle-gave-up 599 0 → false; 600 0 → true */ });
  it("what follows each thing the updater says", () => {
    // after-updater on-quit no → { act: "handOver", code: null }; installing-now no and yes → endInstalling; unpacking → keepWaiting
    // ended:yes:no:no no → end "none"; ended:no:no:no → end "none"; ended:no:yes:no → end "download"; ended:no:yes:yes → end "needs-person"
    // ended:no:yes:no yes (handing over) → keepWaiting
  });
  it("thirty minutes end the cycle before unpacking; after unpacking begins, ten more hand it over", () => {
    // time-up 1799 0 none → null; 1800 0 none → { act: "end", code: "timeout" }; 2000 0 1500 → null; 2100 0 1500 → { act: "handOver", code: null }
  });
  it("the hand-over goes only on the second idle answer with no other copy", () => {
    // hand-over go no → true; go yes → false; again no → false; wait no → false
    // other-copies 7 7 → false; 7 7 9 → true; 7 → false
  });
  it("the window app never looks in the background", () => { /* window-may-check yes → false; no → true */ });
  ```
  In `studio-app-build-info.test.js`, "the Info.plist carries the feed, the key and the five switches": `["SUAutomaticallyUpdate", "true"], ["SUAllowsAutomaticUpdates", "true"]`. Add a Linux test: `infoPlist({ version: "1.0.0", build: 4, publicKey: KEY })` includes `\t<key>SUAutomaticallyUpdate</key>\n\t<true/>\n`, `\t<key>SUAllowsAutomaticUpdates</key>\n\t<true/>\n` and `\t<key>SUEnableAutomaticChecks</key>\n\t<false/>\n`.
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/studio-app-build-info.test.js` fails on the switches; on a Mac `node --test tests/studio-app-upkeep.test.js` fails with `studio-check does not know the command "upkeep-sentences"`.
- [ ] **Step 3: Write the code.** As in Interfaces. Each studio-check function follows the existing ones (`exactly`, `atLeast`, `yesNo`, `emit`, `fail`); `upkeep-line`'s stand-in pattern is `checkUninstall`'s.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/studio-app-upkeep.test.js tests/studio-app-build-info.test.js tests/studio-app-updates.test.js tests/studio-app-core.test.js`: all pass (the studio-check ones on a Mac with the Command Line Tools).
- [ ] **Step 5: Commit.**
  ```
  git add tool/studio-app/Sources/Upkeep.swift tool/tests/studio-app-check.js tool/studio-app/Check/main.swift tool/studio-app/build-info.js tool/tests/studio-app-upkeep.test.js tool/tests/studio-app-build-info.test.js
  git commit -m "feat: upkeep's Swift decisions, and Sparkle may download and unpack by itself when asked

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 10: The windowless updater, and the window that never looks in the background

**Files:**
- Modify: `tool/studio-app/Sources/SparkleUpdater.swift`
- Test: `tool/tests/studio-app-model.test.js` (`describe("the app's sources"`)

**Interfaces:**
- Consumes: `UpdaterSaid`, `windowMayCheck(inBackground:)` (Task 9); the feed rule Phase 1 put in `SparkleUpdater` (`grep -n "feedURLString\|clearFeedURL" tool/studio-app/Sources/SparkleUpdater.swift`).
- Produces, in both halves of the file, with the same members:
  ```swift
  final class SilentUpdater: NSObject {
      /// What the updater says, on the main thread.
      var onSaid: ((UpdaterSaid) -> Void)?
      init(channels: [String])
      /// Turns automatic updates on, clears a skipped version, and starts the updater once: whether that worked.
      func startUpdater() -> Bool
      /// Asks the updater to look in the background.
      func checkInBackground()
      /// Cancels a download whose cancel the driver kept; does nothing otherwise.
      func cancelDownload()
  }
  ```
  The `#else` half: `startUpdater()` gives false; the other two do nothing.
  The Sparkle half (`SilentUpdater: NSObject, SPUUpdaterDelegate`):
  - `startUpdater()`: makes `SPUUpdater(hostBundle: .main, applicationBundle: .main, userDriver: driver, delegate: self)` once; applies Phase 1's feed rule to it; sets `updater.automaticallyDownloadsUpdates = true`; removes `SUSkippedVersion`, `SUSkippedMajorVersion` and `SUSkippedMajorSubreleaseVersion` from `UserDefaults.standard`; `try updater.start()`. Gives the same answer every later time.
  - `checkInBackground()`: `updater.checkForUpdatesInBackground()`, only once started.
  - Delegate: `allowedChannels(for:)` the channels; Phase 1's `feedURLString(for:)`; `updater(_:mayPerform:)` allows every check (this is upkeep's); `updater(_:willExtractUpdate:)` → `onSaid(.unpacking)`; `updater(_:willInstallUpdateOnQuit:immediateInstallationBlock:)` → `onSaid(.onQuit)` and `return true`, the block never called and never kept; `updater(_:willInstallUpdate:)` → `onSaid(.installingNow)`; `updater(_:didFinishUpdateCycleFor:error:)` → `onSaid(.ended(noUpdate: (error as NSError?)?.code == 1001, failed: error != nil, needsPerson: driver.needsPerson))`. `updater(_:didAbortWithError:)` is not implemented (the cycle's end follows it).
  - A private `SilentDriver: NSObject, SPUUserDriver` with `var needsPerson = false` and `var cancellation: (() -> Void)?` (Swift spellings as Sparkle 2.10.1 imports them; the probe of 2 December compiled these):
    | Method | Answer |
    | --- | --- |
    | `show(_:reply:)` | `reply(SUUpdatePermissionResponse(automaticUpdateChecks: false, sendSystemProfile: false))` |
    | `showUserInitiatedUpdateCheck(cancellation:)` | nothing |
    | `showUpdateFound(with:state:reply:)` | `needsPerson = true`, `reply(.dismiss)` |
    | `showUpdateReleaseNotes(with:)`, `showUpdateReleaseNotesFailedToDownloadWithError(_:)` | nothing |
    | `showUpdateNotFoundWithError(_:acknowledgement:)` | `acknowledgement()` |
    | `showUpdaterError(_:acknowledgement:)` | `acknowledgement()` (the code reaches upkeep through the cycle's end) |
    | `showDownloadInitiated(cancellation:)` | keeps `cancellation` for `cancelDownload()` |
    | `showDownloadDidReceiveExpectedContentLength(_:)`, `showDownloadDidReceiveData(ofLength:)`, `showDownloadDidStartExtractingUpdate()`, `showExtractionReceivedProgress(_:)` | nothing |
    | `showReady(toInstallAndRelaunch:)` | `reply(.dismiss)` |
    | `showInstallingUpdate(withApplicationTerminated:retryTerminatingApplication:)` | nothing |
    | `showUpdateInstalledAndRelaunched(_:acknowledgement:)` | `acknowledgement()` |
    | `dismissUpdateInstallation()`, `showUpdateInFocus()` | nothing |
  - `SparkleUpdater` (the window's) gains `func updater(_ updater: SPUUpdater, mayPerform updateCheck: SPUUpdateCheck) throws`: when `!windowMayCheck(inBackground: updateCheck == .updatesInBackground)` it throws `NSError(domain: "com.thebrimm.video-studio", code: 1)`.
  - The file's top comment says it now holds two updaters: the window's, and upkeep's, which shows nothing.

- [ ] **Step 1: Write the failing test.** In `studio-app-model.test.js`, `describe("the app's sources"` (helpers `source`, `body`, `indexesOf`):
  ```js
  it("upkeep's updater is in both halves, with the same members", () => {
    const text = source("SparkleUpdater.swift");
    const [sparkle, plain] = text.split("\n#else\n");
    for (const half of [sparkle, plain]) for (const member of ["final class SilentUpdater: NSObject", "var onSaid: ((UpdaterSaid) -> Void)?", "init(channels: [String])", "func startUpdater() -> Bool", "func checkInBackground()", "func cancelDownload()"]) assert.ok(half.includes(member), member);
  });
  it("upkeep's driver shows nothing, and never answers Skip or Install", () => {
    const sparkle = source("SparkleUpdater.swift").split("\n#else\n")[0];
    assert.doesNotMatch(sparkle, /reply\(\.skip\)|reply\(\.install\)/);
    assert.match(sparkle, /showReady\(toInstallAndRelaunch reply: @escaping \(SPUUserUpdateChoice\) -> Void\) \{[^}]*reply\(\.dismiss\)/);
    assert.match(sparkle, /SUUpdatePermissionResponse\(automaticUpdateChecks: false, sendSystemProfile: false\)/);
    assert.ok(!/immediateInstallHandler\(|immediateInstallationBlock\(\)/.test(sparkle), "the block that installs at once is called");
    assert.match(body(sparkle, "func updater(_ updater: SPUUpdater, willInstallUpdateOnQuit"), /return true/);
    for (const key of ["SUSkippedVersion", "SUSkippedMajorVersion", "SUSkippedMajorSubreleaseVersion"]) assert.ok(sparkle.includes(`"${key}"`), key);
    assert.ok(sparkle.includes("automaticallyDownloadsUpdates = true"));
  });
  it("the window app refuses a check in the background", () => {
    const sparkle = source("SparkleUpdater.swift").split("\n#else\n")[0];
    assert.ok(sparkle.includes("mayPerform updateCheck: SPUUpdateCheck) throws"));
    assert.ok(sparkle.includes("windowMayCheck(inBackground: updateCheck == .updatesInBackground)"));
  });
  ```
  "the sources typecheck with Sparkle's framework" is the compile check of the Sparkle half; run it with `BRIMM_SPARKLE` set on the Mac Studio.
- [ ] **Step 2: Run it and see it fail.** On a Mac: `cd tool && node --test tests/studio-app-model.test.js` fails on the three new tests.
- [ ] **Step 3: Write the code.** As in Interfaces. Every call is on the main thread, as the window's updater's are. The probe's driver, `/private/tmp/claude-501/-Users-jasonogden-Claude-Code-brimm-video-studio/44bd846a-9e7a-4e04-b9cd-4247c009fabe/scratchpad/trial-plain-updater/src/QuietUserDriver.swift`, compiled against Sparkle 2.10.1 with every required method and `showUpdateInFocus`: copy its method signatures (note `showReady(toInstallAndRelaunch:)`), drop its `plog` logging, and give the answers of the table above, not the probe's (the probe cancels at `showDownloadInitiated`; upkeep keeps the cancellation and lets the download go on). The scratchpad may be gone by the time this is built; the table and the signatures above are enough without it.
- [ ] **Step 4: Run it and see it pass.** On a Mac: `cd tool && node --test tests/studio-app-model.test.js`, and with Sparkle: `BRIMM_SPARKLE=<folder> node --test tests/studio-app-model.test.js` (the folder `fetch-sparkle.sh` unpacks into, `sparkleForTests()` in `tests/studio-app-check.js`). All pass, and the typecheck prints no warning.
- [ ] **Step 5: Commit.**
  ```
  git add tool/studio-app/Sources/SparkleUpdater.swift tool/tests/studio-app-model.test.js
  git commit -m "feat: upkeep's windowless updater and its silent driver; the window never looks in the background

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 11: The program knows --upkeep, and ends at once for a word it does not know

**Files:**
- Modify: `tool/studio-app/Sources/Core.swift` (`grep -n "enum Launch\|func launchOf\|let agentLabel" tool/studio-app/Sources/Core.swift`), `tool/studio-app/Sources/main.swift` (its `switch launchOf`), `tool/studio-app/Check/main.swift` (`grep -n "func checkLaunch" tool/studio-app/Check/main.swift`), `tool/studio-app/ship.js` (`grep -n "export const LAUNCH_WORDS" tool/studio-app/ship.js`)
- Test: `tool/tests/studio-app-core.test.js`, `tool/tests/studio-app-ship-js.test.js`

**Interfaces:**
- Consumes: Phase 1's `LAUNCH_WORDS` and `launchWordsMissing(coreSwift, words = LAUNCH_WORDS)` (`tool/studio-app/ship.js`).
- Produces:
  - Core.swift: `enum Launch: Equatable { case agent([String]); case upkeep; case end; case window }`. `launchOf`: no first word → `.window`; `"--agent"` → `.agent(rest)`; `"--upkeep"` → `.upkeep`; any other first word that starts with `"--"` → `.end`; else `.window` (macOS's own `-psn_…` and `-NS…` words are single-dash). Both words are written as these string literals inside `func launchOf(`, where `launchWordsMissing` reads them. `let upkeepLabel = "com.thebrimm.upkeep"` beside `agentLabel`.
  - `checkLaunch` emits `{ "upkeep": true }` and `{ "end": true }` for the two new cases.
  - main.swift, for now: `case .upkeep: exit(0)` (Task 12 makes it `exit(runUpkeep(app: Bundle.main.bundlePath))`) and `case .end: exit(0)`, both before anything of AppKit.
  - `ship.js`: `LAUNCH_WORDS = ["--agent", "--upkeep"]`.

- [ ] **Step 1: Write the failing test.**
  `studio-app-core.test.js`, "--agent first makes the app the background job" (`grep -n 'ask("launch", \["--watch", "/a", "--agent"\])' tool/tests/studio-app-core.test.js`): that pin becomes `{ end: true }` (was `{ window: true }`), and add:
  ```js
  assert.deepEqual(ask("launch", ["--upkeep"]), { upkeep: true });
  assert.deepEqual(ask("launch", ["--upkeep", "x"]), { upkeep: true });
  for (const first of ["--maintain", "--", "--Agent"]) assert.deepEqual(ask("launch", [first]), { end: true }, first);
  for (const first of ["-psn_0_12345", "-NSDocumentRevisionsDebugMode", "x"]) assert.deepEqual(ask("launch", [first, "YES"]), { window: true }, first);
  ```
  `studio-app-ship-js.test.js`, "launchWordsMissing reads launchOf in Core.swift" (`grep -n 'launchWordsMissing(real, \["--agent", "--upkeep"\])' tool/tests/studio-app-ship-js.test.js`): that pin (which gives `["--upkeep"]` today and `[]` once Core.swift has the word) becomes `launchWordsMissing(real, ["--agent", "--later"])` gives `["--later"]`; add `assert.deepEqual(LAUNCH_WORDS, ["--agent", "--upkeep"])` and `assert.deepEqual(launchWordsMissing(real), [])`; and the real text with `"--upkeep"` replaced by `"--upkeeps"` inside `launchOf` gives `["--upkeep"]`.
- [ ] **Step 2: Run it and see it fail.** On a Mac: `cd tool && node --test tests/studio-app-core.test.js` fails (`{ window: true }` for `--upkeep`); `node --test tests/studio-app-ship-js.test.js` fails on `LAUNCH_WORDS`.
- [ ] **Step 3: Write the code.** As in Interfaces.
- [ ] **Step 4: Run it and see it pass.** On a Mac: `cd tool && node --test tests/studio-app-core.test.js tests/studio-app-ship-js.test.js tests/studio-app-agent.test.js tests/studio-app-model.test.js`: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/studio-app/Sources/Core.swift tool/studio-app/Sources/main.swift tool/studio-app/Check/main.swift tool/studio-app/ship.js tool/tests/studio-app-core.test.js tool/tests/studio-app-ship-js.test.js
  git commit -m "feat: the program knows --upkeep and ends at once for a word it does not know; the launch words gain --upkeep

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 12: --upkeep runs upkeep.js and the windowless update; a window opened during an update shows a notice

**Files:**
- Create: `tool/studio-app/Sources/UpkeepMain.swift`
- Modify: `tool/studio-app/Sources/main.swift`
- Test: `tool/tests/studio-app-model.test.js` (`describe("the app's sources"`)

**Interfaces:**
- Consumes: every name of Task 9; `SilentUpdater` (Task 10); `Launch.upkeep`, `Launch.end` (Task 11); `allowedChannels(updates:)` (Phase 1); `updatingCommands(app:)`, `gateNext`, `idleAfter`, `updateMarkEvery`, `lookLimit`, `checkEvery` (Updates.swift and Core.swift); `uninstallCommands(app:)[0]` (busy.js idle-why); `runToEnd`.
- Produces:
  - UpkeepMain.swift (imports Foundation and AppKit for `NSRunningApplication` only; never makes an `NSApplication`; never calls `exit`):
    - `func runUpkeep(app: String) -> Int32`: `upkeepLine(app:run:unread:)` with `runToEnd(_, environment: ProcessInfo.processInfo.environment)`, `unread: { noLineNext(noteAge: modifiedAge(upkeepNoteFile(home: home))) }`, and **no `limit`** (this run may carry the engine's whole update and Studio Check, whose whisper step alone may take 300 s; a limit would send node TERM, which closes the engine's input, and a closed input is a cancel); writes its `err` to `FileHandle.standardError`; `.none` → 0; `.again` → 75; `.update(word)` → `runSilentUpdate(app: app, updates: word)`.
    - `func runSilentUpdate(app: String, updates: String) -> Int32`, the steps of design section 6, the main run loop turning in its default mode (`RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.5))`) until a result is set:
      1. `otherCopies(<pids of NSRunningApplication.runningApplications(withBundleIdentifier: "com.thebrimm.video-studio")>, me: getpid())` → 0.
      2. `upkeep.js begin` not 0 → 0. Another copy now → `upkeep.js ended --code window` → 0.
      3. Every `checkEvery` seconds ask idle-why (`runToEnd(…, limit: lookLimit)`) through `gateNext`/`idleAfter`; write the marker (`updatingCommands(app:).begin`) whenever `updateMarkEvery` has passed; when `slept(lastMarked:now:)`, write it at once and start the two-idle count again. `.go` goes on; `idleGaveUp` → `upkeep.js ended --code busy` → 0.
      4. `SilentUpdater(channels: allowedChannels(updates: updates))`; `startUpdater()` false → `upkeep.js ended --code download` → 0; else `checkInBackground()`. From here the marker is written every `updateMarkEvery` seconds (and at once after a sleep) until the program ends.
      5. Each `onSaid` goes through `afterUpdater(_:handingOver:unpackingBegan:)`, and each turn through `timeUp(now:began:unpackingSince:)` (`unpackingSince` set at the first `.unpacking`, before `afterUpdater` is asked, which is given `unpackingBegan: unpackingSince != nil`). `.end(code)` → `cancelDownload()` when the code is `timeout`, then `upkeep.js ended --code <code>` → 0. `.endInstalling` → set the note's modification time to now with `FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: upkeepNoteFile(home:))` and start no program → 75. `.handOver` → step 6.
      6. Every `checkEvery` seconds: idle-why through `gateNext`/`idleAfter`, and `otherCopies`; `handOverGoes` → `upkeep.js handed` → 75. It never ends while the answer is not `.go` or another copy runs, however long that is; an `.installingNow` while handing over still gives `.endInstalling` → 75.
    - `func updateUnderWay(home: String) -> Bool`: the ages of `upkeepNoteFile(home:)` and `updatingMarkerFile(home:)` from their modification times (nil where there is no file), through `windowWaits`.
    - `func showUpdatingNotice()`: `_ = CFUserNotificationDisplayNotice(0, kCFUserNotificationNoteAlertLevel, nil, nil, nil, appName as CFString, updatingNotice as CFString, "OK" as CFString)`. It needs no application object and does not wait for a click. **Revise from the trial** (Step 6): if the notice does not stay on screen once `exit(0)` follows it at once, make it with `CFUserNotificationCreate(nil, 60, kCFUserNotificationNoteAlertLevel, &error, <dictionary of kCFUserNotificationAlertHeaderKey appName, kCFUserNotificationAlertMessageKey updatingNotice, kCFUserNotificationDefaultButtonTitleKey "OK">)` and wait on it with `CFUserNotificationReceiveResponse(note, 60, &flags)` before returning, so the program ends when she clicks OK or after sixty seconds.
  - main.swift:
    ```swift
    switch launchOf(Array(CommandLine.arguments.dropFirst())) {
    case .agent(let rest): exit(runAgent(rest: rest, app: Bundle.main.bundlePath))
    case .upkeep: exit(runUpkeep(app: Bundle.main.bundlePath))
    case .end: exit(0)
    case .window:
        if updateUnderWay(home: FileManager.default.homeDirectoryForCurrentUser.path) {
            showUpdatingNotice()
            exit(0)
        }
        // NSApplication, as today
    }
    ```
    Its top comment names the three ways it is started. (`.end` and the `Launch` cases are Task 11's.)

- [ ] **Step 1: Write the failing test.**
  `studio-app-model.test.js`:
  - "the updater is started only when a check is asked for" widens: `.startUpdater()` may appear only in `AppModel.swift` (once, in `checkForUpdates()`) and `UpkeepMain.swift` (once, in `func runSilentUpdate(`); the loop skips both. `main.swift` still may not include `Updater`.
  - "main.swift answers --agent before anything of AppKit": the names before the first `NSApplication` are `launchOf`, `runAgent`, `runUpkeep`, `updateUnderWay(`, `showUpdatingNotice(`.
  - New "upkeep's step asks the decisions and decides nothing itself": `UpkeepMain.swift` includes `upkeepLine(`, `otherCopies(`, `gateNext(`, `idleAfter(`, `slept(`, `idleGaveUp(`, `afterUpdater(`, `timeUp(`, `handOverGoes(`, `allowedChannels(updates:`, `runToEnd(`, `CFUserNotificationDisplayNotice(`; it never includes `Process()`, `NSApplication`, `exit(` or `.terminate(`; `"ended", "--code"` and `"handed"` and `"begin"` each appear; `return 75` appears exactly three times, and each is preceded (within the same `case` or `if` body, read as the text between the previous `case`/`if` and it) by one of: `.again`, `"handed"`, `.modificationDate`.
  - New "the long upkeep run has no limit, and only the short ones do": in `UpkeepMain.swift`, the `runToEnd(` call inside `func runUpkeep(` has no `limit:`; every other `runToEnd(` call has `limit: lookLimit`.
- [ ] **Step 2: Run it and see it fail.** On a Mac: `cd tool && node --test tests/studio-app-model.test.js`: the changed and new tests fail (no `UpkeepMain.swift`).
- [ ] **Step 3: Write the code.** As in Interfaces. `home` in `runSilentUpdate` is `FileManager.default.homeDirectoryForCurrentUser.path`. The plain `upkeep.js` run is `runToEnd(<command>, environment: ProcessInfo.processInfo.environment)` with no limit; `begin`, `handed`, `ended` and `idle-why` are `runToEnd(<command>, environment: ProcessInfo.processInfo.environment, limit: lookLimit)`.
- [ ] **Step 4: Run it and see it pass.** On a Mac: `cd tool && node --test tests/studio-app-core.test.js tests/studio-app-model.test.js tests/studio-app-agent.test.js tests/studio-app-upkeep.test.js`; with `BRIMM_SPARKLE` set, the Sparkle typecheck too. All pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/studio-app/Sources/UpkeepMain.swift tool/studio-app/Sources/main.swift tool/tests/studio-app-model.test.js
  git commit -m "feat: --upkeep runs upkeep.js and the windowless update; a window opened during an update shows a notice and ends

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```
- [ ] **Step 6: The notice's trial, on a By-Hand page, before any release.** Add one check to the Mac App By-Hand Checks page (CLAUDE.md: every by-hand step for Jason goes into an artifact, with a place for his result, which the session reads back): on his MacBook, with a scratch build of this branch (not the installed app, never in a drop folder), Claude runs `touch` on a fresh `upkeep-note.json` in a scratch home's support folder (`<scratch>/Library/Application Support/BRIMM Video/`) and starts the program of a stand-in build of this branch (one with `FAKE-ENGINE.txt` in its Resources) with both `HOME=<scratch>` and `CFFIXED_USER_HOME=<scratch>`: the Swift half takes its home from `homeDirectoryForCurrentUser` and `NSHomeDirectory()`, which follow `CFFIXED_USER_HOME` and not `HOME`, so the gate and any window that opens both work only in the scratch home; Jason says whether macOS's notice with "BRIMM Video Studio is updating itself. Open it again in a minute." stays on screen after the program has ended, and that no window or Dock icon came. If it does not stay, apply the revision named at `showUpdatingNotice` and run the check again. If a window or a Dock icon comes, the note was not seen: quit it without a click, and fix the trial, not `showUpdatingNotice`. Only a notice that appears and then vanishes when the program ends calls for that revision. The silent install itself is the design's trial 3 (section "Trials"): the MacBook's first silent update on the early channel shows it, and its status file is the record, so it needs no page of its own.

### Task 13: behind says nothing of versions, and asks the feed nothing

**Files:**
- Modify: `tool/edit.js` (`grep -n "updateLine\|checkForUpdate" tool/edit.js`), `tool/update-check.js` (`grep -n "export function updateLine" tool/update-check.js`)
- Test: `tool/tests/behind-installed.test.js`, `tool/tests/update-check.test.js`, and every other test that runs `behind` with an installed build and expects a line of the feed (`grep -ln 'mode: "installed"' tool/tests/*.test.js | xargs grep -ln "newest BRIMM Video Studio\|newer BRIMM Video Studio is ready\|Is this Mac offline"`)

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - `behind` on an installed Mac asks the feed nothing and prints no line of versions, whatever the feed would say. What it prints, in order: `LOCK_CHANGED` and its lines (then it stops, as today); `UNFINISHED` when the update is not finished; `UNTRUSTED` with the open lock; `brokenLine(build)` when the build file is broken; then `folderLine`'s lines (her folder out of date, the toolchain, the open lock's entries, what macOS answered the import). In a git checkout it prints what it always did (the behind-* tests that run it in a checkout and pin "newest" stay as they are).
  - `updateLine` is removed from `tool/update-check.js`; `edit.js`'s import of `update-check.js` goes (it imports nothing else from it). `checkForUpdate` stays in `update-check.js` for upkeep.

- [ ] **Step 1: Write the failing test.**
  - `behind-installed.test.js`: "says a newer one is ready, and runs no git", "says this Mac has the newest one", "says it could not check when the feed cannot be reached" and "asks the feed at most once a day, as the clock goes" become one test, "says nothing of versions, and asks the feed nothing": for `NEWER_FEED()`, `NEWEST_FEED()` and `feed(new Error("offline"))`, `r.said` holds none of `NEWER`, `NEWEST`, `OFFLINE`, `fetch.calls` is empty, and `r.runs` is empty. "behind says an update is not finished": `[UNFINISHED]` (was `[UNFINISHED, NEWEST]`). Every other assertion there drops `NEWEST` from its expected `said`.
  - The other files of the grep in **Files**: drop the feed's line from what an installed Mac's `behind` is expected to say.
  - `update-check.test.js`: the tests of `updateLine` go, and a new one asserts `"updateLine" in await import("../update-check.js")` is false; the rest stays.
  - `studio.test.js`: its `import { updateLine } from "../update-check.js";` goes, with the one assertion that uses it (`grep -n 'updateLine({ state: "newer"' tool/tests/studio.test.js`); Task 14 rewrites the rest of that test. (`model.updateLine` in `studio-app-model.test.js` is the window's own property and stays.)
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/behind-installed.test.js tests/update-check.test.js`: the changed tests fail (the feed's line is said; `updateLine` is there).
- [ ] **Step 3: Write the code.** In `behind`, the installed branch keeps `ctx.say(brokenLine(ctx.build))` for a broken build and otherwise says nothing before `return folderLine();`. Update `behind`'s doc comment to say Studio keeps itself up to date.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test` on every file of **Test**, then `node --test tests/edit-update.test.js tests/behind*.test.js`: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/edit.js tool/update-check.js tool/tests/behind-installed.test.js tool/tests/update-check.test.js tool/tests/studio.test.js <each other test file changed, by name>
  git commit -m "feat: behind says nothing of versions and asks the feed nothing on an installed Mac

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 14: The words that change

**Files:**
- Modify: `tool/build.js` (`grep -n "UPDATE_SAY\|NEWER_SAY" tool/build.js`), `tool/set-up.js` (`UNFINISHED`), `tool/edit.js` (`grep -n "newerWhy" tool/edit.js`), `tool/reading.js` (`grep -n "UPDATE_SAY" tool/reading.js`), `tool/reel-candidates.js` (the same), `tool/plan.js` (`grep -n 'update Studio' tool/plan.js`), `tool/studio/SKILL.md` and `tool/studio/SKILL-open.md` (lines 14 and the `| "Update Studio" |` row)
- Test: `tool/tests/build.test.js`, `set-up.test.js`, `studio.test.js`, `installed-words.test.js`, `reel-candidates.test.js`, `put-here.test.js`, `edit-resolve.test.js`, `finish-suggestions.test.js`, `ask-again.test.js`, `reading.test.js`, `edit-finish-reels.test.js`, `unedited.test.js`, `edit-two-macs.test.js`, `join.test.js`, `setup-guide.test.js`, `behind-installed.test.js` (only its `UNFINISHED` sentence, through the constant)

**Interfaces:**
- Produces:
  - `UPDATE_SAY = "BRIMM Video Studio keeps itself up to date."` (the guide's update line, through `guideData`; `guide-template.html` keeps `{{update}}`).
  - `NEWER_REACHES = "The newer version reaches this Mac by itself within a day or two. Until then, ask Jason."` (new, in `build.js`): the end of the refusals in `edit.js` (`newerWhy`), `reading.js` and `reel-candidates.js`, where `UPDATE_SAY` was.
  - `NEWER_SAY = "the episode was written by a newer BRIMM Video Studio, which reaches this Mac by itself within a day or two. Until then, ask Jason."` (`put-here.js` and `unedited.js` keep using it without its last full stop).
  - `plan.js` `notWritten` for NEWER on an installed Mac: `a newer BRIMM Video Studio wrote it: the newer version reaches this Mac by itself within a day or two, and until then, ask Jason`.
  - `UNFINISHED = "BRIMM Video Studio was updated on this Mac and is finishing by itself. If this still shows in ten minutes, open BRIMM Video Studio once, then start a new chat."`
  - The skill, both files, line 14: the sentence `If it says "A newer BRIMM Video Studio is ready", tell her that line as it is said, in one line, and that she can say "update Studio" whenever it suits.` becomes `If it says "BRIMM Video Studio was updated on this Mac", tell her that line as it is said, in one line.` The "Jason has a newer BRIMM Video Studio" sentence before it is kept word for word.
  - The skill, both files, the row: `| "Update Studio" | `update`: tell her what it says, in plain words. BRIMM Video Studio keeps itself up to date, so this is only for when she asks. |`
  - `edit.js update` is unchanged.

- [ ] **Step 1: Write the failing test.** The pins that change, each with its new value:
  - `build.test.js`: `UPDATE_SAY` (line `grep -n "assert.equal(UPDATE_SAY" tool/tests/build.test.js`) is the sentence above; `NEWER_SAY` likewise; new `assert.equal(NEWER_REACHES, "The newer version reaches this Mac by itself within a day or two. Until then, ask Jason.")`.
  - `set-up.test.js` (`grep -n "assert.equal(UNFINISHED" tool/tests/set-up.test.js`): the new `UNFINISHED`.
  - `installed-words.test.js`: every line `endsWith(NEWER_REACHES)` (was `'Say "update Studio" to update this Mac.'`); `notWritten({ code: "NEWER" }, INSTALLED)` is the `plan.js` line above.
  - `reel-candidates.test.js`, `ask-again.test.js` (three places): `it was written by a newer BRIMM Video Studio. The newer version reaches this Mac by itself within a day or two. Until then, ask Jason.`
  - `reading.test.js`, `finish-suggestions.test.js`: `[INSTALLED, NEWER_REACHES]`; `edit-finish-reels.test.js`: `NEWER_REACHES` without its last full stop.
  - `join.test.js`: `${labelOf(1)}: That is an episode a newer BRIMM Video Studio wrote (a11111). The newer version reaches this Mac by itself within a day or two. Until then, ask Jason.`; its test's name says "is told when a newer one reaches it" in place of "to say \"update Studio\"".
  - `edit-resolve.test.js`: `NEWER_SAY`; `put-here.test.js` and `unedited.test.js`: `NEWER_SAY` without its last full stop; `edit-two-macs.test.js`: `${TOOK}${NEWER_SAY} Finish it there.` and `${REFUSED}${NEWER_SAY} Say "hand it off" again.`
  - `setup-guide.test.js`: add `assert.equal(d.update, "BRIMM Video Studio keeps itself up to date.")`; the page test keeps finding `UPDATE_SAY`.
  - `behind-installed.test.js` "behind says an update is not finished": `[UNFINISHED]` with the new sentence (Task 13 made it `[UNFINISHED]`).
  - `studio.test.js` "passes the update line on in one line, offers \"update Studio\"…" becomes "keeps Jason's line, passes the unfinished update on, and offers no update": for both skill files, `start` includes the "Jason has a newer BRIMM Video Studio" sentence word for word, the new sentence, the "Her folder for Claude is out of date" sentence and the Repair sentence, and does not include `A newer BRIMM Video Studio is ready` or `whenever it suits.` after `"update Studio"`; `UNFINISHED.startsWith("BRIMM Video Studio was updated on this Mac")`; the row is the new one. (Its `updateLine` import went in Task 13.)
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/build.test.js tests/set-up.test.js tests/studio.test.js tests/installed-words.test.js`: the changed pins fail.
- [ ] **Step 3: Write the code.** As in Interfaces. Update the doc comments that described the update line (`set-up.js`'s top comment, `build.js`'s comment above `UPDATE_SAY`) to say Studio keeps itself up to date.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test` on every file listed in **Test**, then `node --test tests/contract.test.js tests/studio-name.test.js tests/plain-words.test.js tests/edit-update.test.js`: all pass.
- [ ] **Step 5: Commit.**
  ```
  git add tool/build.js tool/set-up.js tool/edit.js tool/reading.js tool/reel-candidates.js tool/plan.js tool/studio/SKILL.md tool/studio/SKILL-open.md <each test file changed, by name>
  git commit -m "feat: Studio says it keeps itself up to date, and her Claude no longer offers an update

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

## Decided here, where the design left a choice

- The probe (`trials/plain-updater.txt`, 2 December) showed Sparkle's updater starts, checks and ends its cycle in a plain program with a run loop, so the updater's step is a plain program: no `NSApplication`, no accessory policy, and none of the two extra rules for an application. A plain program is not a running application to LaunchServices, so the installer usually finds no copy to wait for and installs as soon as the update is unpacked; that is section 6's "installing now" outcome, which ends with 75.
- The one-run lock is a file made by an exclusive create, its text in one write, not with a hard link (the hard-link rule allows only two named places). A run that has just made it may not yet have written its number, so a lock whose text is not a number is held, by nobody known, for `RUN_LOCK_FRESH_MS` (ten seconds), and is stale after that; so is a lock whose holder is gone or is a process of another user, and one written before this Mac's last boot. The engine takes it before `underWay`, so a cancel during the wait never takes away another run's marker. A waiting run asks every five seconds.
- Uninstall waits through `node run-lock.js run /bin/zsh install.sh --remove` for the lock and for a live update marker (upkeep in a download, an unpack or a hand-over), at most thirty minutes, and then says so and stops nothing. The marker is read there and not in `idle-why`, since upkeep's own hand-over asks `idle-why` while its marker is live.
- The engine's wait for the lock is bounded by the same thirty minutes, then ends with the existing code `busy`: a lock whose holder's number was reused by another process cannot hang a setup or a repair. Upkeep counts `busy` as no failure and tries again on a later run.
- The silent install itself is proven by the design's trial 3 (the MacBook's first silent update, its status file the record), not by a page of its own; only the notice after `exit(0)` gets a By-Hand check (Task 12, Step 6), since only Jason's eyes can see it.
- A chat counts as one when `CLAUDECODE` is `"1"`, as everywhere else in `edit.js`. The note is written before the marker's refusal.
- Upkeep's files are `run.lock`, `chat-used.json`, `upkeep.json` and `upkeep-note.json` in Studio's support folder, and its log is `~/Library/Logs/brimm-video-upkeep.log`.
- A run of `upkeep.js` that started the engine ends there; the check and the choice to update wait for the next run.
- A note whose build is above the running build is treated as a swap that did not land (`not-installed`).
- Studio Check is "due today" by the status's UTC date, and due again the same day only after a `skipped:busy`.
- A note of an older build on a Mac that is already finished (the window got there first) is taken away by the next upkeep run, which asks the import to look and goes on to the check.
- `ended` takes the codes `none`, `needs-person`, `download`, `timeout` (recorded) and `busy`, `window` (not recorded). Any updater error that is not "no update" (code 1001) is recorded as `download`, the engine's own code for a failed download.
- `behind` on an installed Mac no longer asks the feed at all, since it would say nothing of what it read.

## Where this plan departs from the design

- **The window waits only for a fresh note or a live marker.** The design says a copy started "while the note is there" does not open. A note that a crash or a power cut left behind would then keep Sallie out of the app until upkeep ran again, and if upkeep's agent were off, for good. So the window waits while the note is under five minutes old or the marker is live (upkeep writes it every 30 s for as long as it runs, and the note's rule writes it again until the swap lands). The design's purpose, no window for the installer to wait on during an update, holds.
- **An install under way: the Swift half sets the note's time itself.** Section 6 says upkeep "writes the note again and ends with 75 at once, starting nothing more from the bundle", and the index plan says the Swift half writes no file. Both cannot hold, since writing the note through `upkeep.js` starts the bundle's node. The Swift half sets the note's modification time with `FileManager` and writes nothing into it.
- **The thirty minutes once unpacking has begun.** Section 6 says that at thirty minutes upkeep cancels the download and ends as for a cycle with nothing to install. Once Sparkle has begun to unpack, its installer is registered and the end of upkeep's process installs the update, so ending then would install with the marker taken away. Before unpacking, the plan does as the design says; once unpacking has begun, it allows ten more minutes and then goes to the hand-over (step 6), which ends only on two idle answers with no other copy running.
- **A three-hour pause after an updater outcome.** Not in the design. After the updater ends with nothing installed (no update after all, a failure, a timeout, one that needs a person, or `not-installed`), `upkeep.js` does not choose an update again for three hours. Without it, a kept feed answer read offline, or an item that needs a person, would start the updater every fifteen minutes.
- **`UPDATE_SAY`'s other users.** Section 7 says `NEWER_SAY` is used in `edit.js`, `reading.js` and `reel-candidates.js`; those three end their refusals with `UPDATE_SAY`, and `plan.js` has its own copy of the old words. The plan gives them `NEWER_REACHES` (and `plan.js` its own line), so each keeps something to do, as section 7 asks.
- **`older`.** The index plan lists `older` among Phase 3's codes; Phase 2's `updateCheck` already decides it from `highest-build.json` and puts it in `CODES.update`, so this phase adds nothing for it.
- **The updater's errors.** The design's driver table says the error's code is recorded; the cycle's end gives upkeep only "no update", "failed" and "needs a person", so every other failure is recorded as `download`.

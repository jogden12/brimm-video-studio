# Phase 5: One pasted line installs over any copy, and Reel Kit in the install (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One line pasted into Terminal, on any Mac (no copy, 1.0.0-beta.4, release 1, a copy left in Downloads), ends with the newest build in Applications, finished or with its setup window open, and the old copies in the Trash, with nobody clicking; or with one plain sentence and the Mac as it was. With it, the setup engine installs a dropped Reel Kit's missing stages, and an update with nobody there sets up Reel Kit's cutout.

**Architecture:** `get-studio.sh` (zsh, only what every Mac has) reads the feed, downloads the zip into Studio's own install folder with `curl` (so nothing is quarantined), checks its seal, team, notarization, identity and build, and starts the new copy with `--take-over` as a one-shot launchd job, then prints the job's result lines. The new copy, signed by the same team as the old, does the replacing. Its Swift half only asks the app's other running copies to quit, first before anything else and then at each turn of its own wait; `tool/take-over.js` (with `take-over-copies.js` and `take-over-swap.js`) does everything else in two runs, `begin` and `swap`, holding the one-run lock in the Swift program's name across them. `ship.sh` puts the script on the update host at an address named by its SHA-256 and prints the line with that SHA-256 and the team. Reel Kit: `stageReelKit` runs the pinned install's missing stages in a setup or a repair from the window; `setUpCutout` runs in upkeep's own run, once the outcome of an update's finish is recorded.

**Tech Stack:** Node 22 or later, ES modules, `node:test`, no packages. zsh. Swift 5 language mode, macOS 13 APIs, Foundation and AppKit (`NSRunningApplication` only). `curl`, `ditto`, `codesign`, `spctl`, `plutil`, `launchctl`, `mdfind`, `open` only as stand-ins in tests.

**Spec:** `docs/superpowers/specs/2026-12-02-distribution-updates-and-checks-design.md`, section 8 ("One pasted line installs over any copy") whole, section 9 as corrected, Trials 6, Phases 5, and Decided for Jason 10 to 12. `docs/superpowers/plans/2026-11-23-reel-kit-in-studio-plan.md`, Task 19. The index plan: `docs/superpowers/plans/2026-12-02-distribution-updates-and-checks-plan.md`.

## Global Constraints

Every constraint in the index plan's "Global Constraints" holds for every task here (test first; no package; nothing installed, signed, published or loaded by a test or a worker; Linux-safe decisions; zsh tests skip off darwin; the lock and the BRIMM Ops contract untouched; protocol version 1; plain words; no logging in Sources; git run one plain command at a time). Phases 1 to 3 are merged (`2d81651`): their names exist as the index plan's "The names the phases share" gives them. Line numbers are as of `2d81651`; find each by its grep. Special to this phase:

- **No test touches `/Applications`, the real home, launchd, Spotlight or the keychain.** Every place is a made-up folder given as a dependency (`applications`, `home`); every program (`launchctl`, `mdfind`, `plutil`, `open`, `ditto`, `codesign`, `spctl`, `curl`) is a stand-in. A test's Info.plist is JSON text, read by the test's own `readInfo`. No test runs a program inside a bundle a test built: the launchd stand-in in Task 7 runs a stand-in job script, never the made-up bundle's program.
- **The CLI of `take-over.js` refuses any run with `BRIMM_VIDEO_HOME` set** (exit 2, nothing done), so a by-hand or test run can never move a real copy. Tests call `takeOverMain(argv, deps)`.
- The one-shot job's label is `com.thebrimm.take-over`. Its file is `<install root>/com.thebrimm.take-over.plist`, never in `~/Library/LaunchAgents`.
- The install root is `installRoot(home)` = `join(dirname(settingsFile(home)), "install")` (`~/Library/Application Support/BRIMM Video/install/`). Each run's download is `<install root>/<build>/download.zip`, unpacked beside it as `BRIMM Video Studio.app`. The result file is `<install root>/take-over.txt`; the job's log `<install root>/take-over.log`.
- **The result file:** each line one sentence for the person, written as it happens with one `appendFileSync` each; the last line `END <code>`, `<code>` one of `installed`, `window`, `newer`, `busy`, `open`, `refused`, `dev`, `failed`, `unfinished`. The script ends with 0 for `installed`, `window`, `newer`, and 1 otherwise.
- Times: the wait for a free Mac and for other copies to quit is `TAKE_OVER_LIMIT_MS = 1800000` in all, from the start of `begin`; looks every `TAKE_OVER_EVERY_MS = 5000`; the marker written every 30 s (busy.js's `markUpdating`; Swift's `updateMarkEvery`); a copy in Downloads or on the Desktop is moved to the Trash by a program of its own given `TRASH_CHILD_MS = 30000`; the script polls every 2 s for at most `BRIMM_GET_LIMIT` seconds (default 7200), and waits at most `BRIMM_GET_END_WAIT` seconds (default 60) for the job to end after its `END` line.
- **Nothing found on the Mac is ever deleted outright.** A copy of the app goes to the Trash by a rename into `<home>/.Trash`. Only the swap's own `.BRIMM Video Studio.app.new`, and the install folder's own download, are removed with `rm`.
- The bundle identifier is `com.thebrimm.video-studio` (`BUNDLE_ID`, `tool/studio-app/build-info.js`); the app's file name `BRIMM Video Studio.app`.
- No team ID in a committed file: tests use `TEAMTEST01`.
- `get-studio.sh` uses only `curl`, `ditto`, `codesign`, `spctl`, `plutil`, `launchctl`, `stat`, `id`, `uname`, `mkdir`, `rm`, `sleep` and zsh itself (its xml escape is zsh's own substitution, `${v//&/&amp;}` and the like, never `sed`; whether its lock's holder lives is zsh's `kill -0`); the pasted line adds `mktemp` and `shasum`. Its test hooks are the environment's `BRIMM_GET_PATH` (the PATH it runs with, default `/usr/bin:/bin:/usr/sbin:/sbin`), `BRIMM_GET_APPLICATIONS` (default `/Applications`), `BRIMM_GET_LIMIT` and `BRIMM_GET_END_WAIT`.
- Words a person reads say "BRIMM Video Studio" and never "node", "Terminal", "engine" or "Sparkle"; no line names a full path. Place words: `Applications`, `your own Applications folder`, `Downloads`, `the Desktop`.
- Reel Kit: nothing of Reel Kit's runs in a test (its stages, `setup.sh`, uv, curl are stand-ins, as `tool/tests/reel-kit-install.test.js` has them); `stageReelKit` and the cutout never make a run fail.

**The names this phase makes** (for Task 12's documents): `tool/take-over.js` (`takeOverMain`, `TAKE_OVER_SAY`, `END_CODES`, `upkeepAtWork`), `tool/take-over-copies.js` (`renameInChild` among its names), `tool/take-over-swap.js`, `tool/studio-app/get-studio.sh`, Swift `Launch.takeOver([String])`, `TakeOver.swift` (`toAsk` among its decisions), `TakeOverMain.swift`, `LAUNCH_WORDS = ["--agent", "--upkeep", "--take-over"]`, `ship.js` `getStudioUrl`, `pastedLine` and `teamOf`, `finishWith({ …, fromUpkeep })`, `stageReelKit`, the progress part `reelkit`, `installPinned`, `reelKitToDo`, upkeep.js `cutoutPart`.

## Review Focus

1. **An update already in other hands.** Upkeep is mid-download on release 1 (its marker live) or the old window is at Install and Relaunch. The take-over must not boot upkeep out then: Sparkle installs an unpacked update the moment upkeep's process ends, which would land under the swap. Before writing its own marker it waits while another's marker is live; all through its wait, and again once it holds the lock (letting it go), it waits while upkeep's note is fresh or upkeep's job runs; and it judges the step down again after the wait and just before the swap. Tests: Task 3, "waits while another's marker is live or upkeep's note is fresh", "waits while upkeep's job runs, and lets the lock go when upkeep's note turns fresh after it took it", "a newer copy put in place while it waited stops it"; Task 4, "a newer copy in Applications by the swap stops it". Left open: a window holding an unpacked update installs it when asked to quit; a newer build is caught by the swap's step-down check, but an equal one could meet Sparkle's installer within seconds (rare).
2. **The swap failing at each point.** The copy fails, the rename aside is refused, the rename over fails, the put-back is refused too, the Trash fails, or the power goes between the two renames. Expected: the old copy is back at `BRIMM Video Studio.app` (or, when even the put-back is refused, hidden beside it, said so, and no job started), nothing of the new copy is left, the old jobs are loaded again, the next run mends a half swap, and an old copy the Trash refused never blocks a later swap. Tests: Task 2, "puts the old copy back at every failure", "a put-back that is refused too leaves the old copy hidden, and says so", "a half swap is mended", "an old copy that cannot be Trashed is set aside under a free hidden name, so the next swap goes on"; Task 4, "a refused swap starts the old jobs again and says the way through", "a swap whose put-back fails says the old copy is hidden and starts no job".
3. **A step down.** A Mac with build 6 anywhere it is looked for, given build 5's line, changes nothing, whether build 6 was there before the line or arrived while it waited. Tests: Task 1, "the highest build of every copy decides a step down"; Task 3, "a newer copy put in place while it waited stops it"; Task 4, "a newer copy in Applications by the swap stops it"; Task 7, "a newer copy in Applications stops before the download".
4. **A finish that fails after a good swap** (Dropbox signed out, the engine ends with `install`). The new copy stays; the import's and upkeep's job files are bootstrapped again, and their program is always there (the target is the copy the settings name when it is in an Applications folder, and a copy the settings name elsewhere is kept until a finish that ends well); the sentence says to open the app once. Tests: Task 4, "a finish that fails starts the jobs again and says to open the app once", "the copy the settings name is the one replaced, or kept until a finish that ends well".
5. **A line whose script changed on the host is never run**, and a job still running is never booted out by the script, nor its folder removed. Tests: Task 8, "a script whose SHA-256 is not the line's is not run"; Task 7, "a job that ends without END is said, and a limit that passes leaves the job running", "a job still running after its END is left loaded, with its folder".
6. **The cutout after an unattended update** never changes the update's outcome: upkeep has recorded it before the cutout starts, and the cutout holds neither the engine nor the one-run lock. Test: Task 11, "the cutout runs after the record: the outcome is written before it starts".
7. **A window that holds the one-run lock.** A window at a setup question holds the lock for as long as it stays open. The Swift half asks every other copy to quit before `begin` waits for the lock, and each copy not yet asked at each turn of its own wait, so such a window cancels and quits within five seconds. Tests: Task 5, "says which copies to ask to quit, each once"; Task 6, "the take-over's program asks the other copies to quit before begin, and lets node do the rest".

---

### Task 1: The copies, their builds, and the Trash

**Files:**
- Create: `tool/take-over-copies.js`
- Test: `tool/tests/take-over-copies.test.js` (new, Linux)

**Interfaces:**
- Consumes: `settingsFile` (`tool/settings.js`).
- Produces, in `tool/take-over-copies.js` (imports only node's own modules and `settings.js`):
  - `BUNDLE_ID = "com.thebrimm.video-studio"`, `APP_FILE = "BRIMM Video Studio.app"`.
  - `installRoot(home)`, `resultFile(home)` = `join(installRoot(home), "take-over.txt")`.
  - `placesOf({ home, applications = "/Applications" })` → in order `{ dir: applications, words: "Applications", list: true }`, `{ dir: join(home, "Applications"), words: "your own Applications folder", list: true }`, `{ dir: join(home, "Downloads"), words: "Downloads", list: false }`, `{ dir: join(home, "Desktop"), words: "the Desktop", list: false }`.
  - `infoOf(app, { run })` → `{ id, build }` or null. `run("/usr/bin/plutil", ["-convert", "json", "-o", "-", "--", join(app, "Contents", "Info.plist")], { encoding: "utf8", timeout: 10000 })`; null when its status is not 0 or its stdout is not a JSON object. `id` is `CFBundleIdentifier` as given; `build` is `Number(CFBundleVersion)` when that is a string matching `/^[1-9]\d{0,8}$/`, else null.
  - `findCopies({ home, applications, me, run, list = readdirSync, readInfo = (app) => infoOf(app, { run }) })` → `[{ path, build, place }]`, `place` the place's `words`. For every place, Spotlight: `run("/usr/bin/mdfind", ["-onlyin", dir, "kMDItemCFBundleIdentifier == 'com.thebrimm.video-studio'"], { encoding: "utf8", timeout: 10000 })`, status 0 only, each line whose `dirname` is exactly `dir` and that ends in `.app`. For a place with `list: true`, also each name of `list(dir)` that ends in `.app` and holds `brimm` in any case, as a folder (lstat, no link). A place that is not there, or that throws, adds nothing. Then de-duplicated by path, each read by `readInfo`, kept only when its `id` is `BUNDLE_ID`, and `me` (the running copy, compared by `realpathSync` where both resolve) left out. Downloads and the Desktop are never listed.
  - `stepDown(copies, build)` → the highest `build` among `copies` that is above `build`, else 0. A copy whose build is null counts as 0.
  - `targetOf({ home, applications, copies, writable, inUse = null })` → `{ dir, path, words }`: the folder of `inUse` (the copy the settings name, whose program the jobs start) when `inUse` is a copy of `copies` at `join(applications, APP_FILE)` or at `join(home, "Applications", APP_FILE)`; else `applications` when a copy of `copies` is at `join(applications, APP_FILE)`; else the home's Applications when one is at its `APP_FILE`; else `applications` when `writable(applications)`, else the home's Applications (Core.swift's `moveTarget` rule).
  - `trashCopy(path, { home, as = basename(path), rename = renameSync, mkdir = mkdirSync })` → `{ trashed: true, to }` or `{ trashed: false, code }`. It makes `<home>/.Trash` (mode 0o700, `recursive`) and renames `path` to `as` there, then to `<stem> 2.app`, `<stem> 3.app` … `<stem> 99.app` (`<stem>` is `as` without `.app`), going on to the next name only when the rename fails with `EEXIST`, `ENOTEMPTY` or `ENOTDIR`: a name already taken there. Nothing looks first: macOS shields the Trash (listing it needs Full Disk Access), so a look can miss a name that is taken. Any other error gives its `code` at once (`EXDEV` among them: a copy on another disk is left, never copied and deleted); every name taken gives the last code. Never throws.
  - `TRASH_CHILD_MS = 30000`; `renameInChild(from, to, { run = spawnSync, timeout = TRASH_CHILD_MS })`: node's rename in a program of its own, so that a question macOS asks about a guarded folder holds nothing up: `run(process.execPath, ["-e", RENAME_JS, from, to], { encoding: "utf8", timeout, killSignal: "SIGKILL", env: { PATH: "/usr/bin:/bin" } })`, `RENAME_JS` a one-line CommonJS script that renames `process.argv[1]` to `process.argv[2]` and, on a fault, prints its `code` and ends with 1. Status 0 returns; anything else throws an error whose `code` is what the child printed when that matches `/^E[A-Z]+$/`, `ETIMEDOUT` when the limit stopped it (`error.code` or a signal), else `EIO`. It is `trashCopy`'s `rename` for a copy in Downloads or on the Desktop.

- [ ] **Step 1: Write the failing test.** `tool/tests/take-over-copies.test.js`, a `world()` helper over `mkdtempSync` making `home`, `apps` (the made-up `/Applications`), and a `made(dir, name, info)` that writes `<dir>/<name>/Contents/Info.plist` as JSON. `readInfo` reads that JSON; `run` is a recorder that answers `mdfind` from a table the test gives.
  ```js
  it("names the install folder and its result file in Studio's support folder", () => { /* installRoot(home) === join(dirname(settingsFile(home)), "install"); resultFile === join(installRoot(home), "take-over.txt") */ });
  it("looks in the four places, lists only the two Applications folders, and keeps Studio's copies alone", () => {
    // apps: "BRIMM Video Studio.app" {id BUNDLE_ID, build "4"}, "BRIMM Video Studio 2.app" {build "3"}, "Other.app" {id "com.other"},
    // "BRIMM Ops.app" {id "com.thebrimm.ops"} (listed for its name, as it sits in Applications on these Macs, read, and not Studio's)
    // home/Applications: nothing; Downloads holds "BRIMM Video Studio.app" {build "2"} found only through mdfind's answer;
    // Desktop/old/"BRIMM Video Studio.app" given by mdfind (not at the top) → left out
    // findCopies → [{ path: apps/BRIMM Video Studio.app, build: 4, place: "Applications" }, { …2.app, build: 3 }, { Downloads…, build: 2, place: "Downloads" }]
    // list was never called with Downloads or the Desktop (a recording list)
    // mdfind status 1 for every place → the two Applications copies only
  });
  it("a copy whose build cannot be read counts as older than any; one whose Info.plist cannot be read is not Studio's", () => {
    // CFBundleVersion "1.0" → build null, kept; plutil status 1 (readInfo → null) → not a copy; me's path → left out
  });
  it("the highest build of every copy decides a step down", () => { /* stepDown([{build:4},{build:6},{build:null}], 5) === 6; (…, 6) === 0; ([], 5) === 0 */ });
  it("the target is the copy the settings name, else where Studio's copy is, else the home's, else the writable Applications", () => {
    // copy at apps/APP_FILE → { dir: apps, path: apps/APP_FILE, words: "Applications" }; only at home/Applications → that;
    // none, writable → apps; none, not writable → home/Applications, "your own Applications folder"
    // copies at both, inUse home/Applications/APP_FILE → home/Applications; inUse in Downloads → apps, as with none
  });
  it("puts a copy in the Trash under a free name, and never deletes it", () => {
    // trashCopy(apps/"BRIMM Video Studio.app", { home }) → { trashed: true, to: home/.Trash/BRIMM Video Studio.app }; the copy's Info.plist is there
    // a second copy → "BRIMM Video Studio 2.app" (the real rename's ENOTEMPTY passed over); { as: "BRIMM Video Studio.app" } for a ".BRIMM Video Studio.app.old" → the same names
    // rename throwing { code: "EXDEV" } → { trashed: false, code: "EXDEV" } and the copy is where it was
  });
  it("a name already taken in the Trash is passed over by the rename's own error, with no look", () => {
    // a rename stand-in throwing EEXIST, then ENOTEMPTY, then ENOTDIR → the copy lands as "BRIMM Video Studio 4.app"; every name taken → { trashed: false, code: "ENOTEMPTY" }
  });
  it("moves a copy through a program of its own, which a time limit stops", () => {
    // renameInChild with the real node: a made-up folder is moved; a source that is not there throws { code: "ENOENT" }
    // a run stand-in answering { status: null, signal: "SIGKILL", error: { code: "ETIMEDOUT" } } throws { code: "ETIMEDOUT" }
    // trashCopy(path, { home, rename: (a, b) => renameInChild(a, b) }) → { trashed: true, to: home/.Trash/BRIMM Video Studio.app }
  });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/take-over-copies.test.js` fails: the module is not there.
- [ ] **Step 3: Write the code.** As in Interfaces, with a head comment that says what the copies are, why Downloads and the Desktop are seen only through Spotlight and moved only by a program of their own with a time limit (macOS guards them: a listing would ask, and a read or a move may), and why the Trash is never looked in.
- [ ] **Step 4: Run it and see it pass.** The command of Step 2, then `node --test tests/studio-name.test.js tests/plain-words.test.js`.
- [ ] **Step 5: Commit.** `git add tool/take-over-copies.js tool/tests/take-over-copies.test.js`, then `git commit -m "feat: the take-over finds Studio's copies, reads their builds, and puts a copy in the Trash" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 2: The swap that keeps the old copy safe

**Files:**
- Create: `tool/take-over-swap.js`
- Test: `tool/tests/take-over-swap.test.js` (new, Linux)

**Interfaces:**
- Consumes: `APP_FILE`, `trashCopy` (Task 1).
- Produces:
  - `NEW_NAME = ".BRIMM Video Studio.app.new"`, `OLD_NAME = ".BRIMM Video Studio.app.old"`, `oldAside(n)` = `.BRIMM Video Studio.app.old ${n}` (n from 2 to 99).
  - `mendSwap({ dir, home, fs = { exists, rename, rm, list } })` → `""`, `"put-back"`, `"trashed"`, `"kept"` or `"failed"`, in this order:
    1. A `NEW_NAME` in `dir` is removed (`rm -r`, it is only ever the swap's own).
    2. An `OLD_NAME` with no `APP_FILE` beside it is renamed back to `APP_FILE` (`"put-back"`); that rename refused → `"failed"`.
    3. An `OLD_NAME` with an `APP_FILE` beside it goes to the Trash with `trashCopy(old, { home, as: APP_FILE })` (`"trashed"`). A Trash that fails: it is renamed to the first free `oldAside(n)`, passing over a name whose rename fails with `EEXIST`, `ENOTEMPTY` or `ENOTDIR` (`"kept"`: the swap's own name is free again); that refused too → `"failed"`.
    4. Each `oldAside(n)` that `list(dir)` names is a copy the swap replaced (an `APP_FILE` was beside it when it was set aside): `trashCopy(it, { home, as: APP_FILE })`, and one that fails stays, hidden, for the next run.
    It gives the outcome of 2 or 3, else `""`. Never throws.
  - `swapIn({ from, dir, home, copy, fs })` → `{ state: "done", old: "none" | "trashed" | "left" }`, `{ state: "refused" }`, `{ state: "failed" }` or `{ state: "stranded" }`, in this order:
    1. `dir` made when it is not there (a new Mac's own Applications folder); `copy(from, join(dir, NEW_NAME))` (a boolean; the CLI's is `/usr/bin/ditto from to`, status 0). A folder that cannot be made, or false: `NEW_NAME` removed → `failed`.
    2. When `APP_FILE` is there: `rename(APP_FILE, OLD_NAME)`. An error with code `EPERM` or `EACCES`: `NEW_NAME` removed → `refused`; any other: `NEW_NAME` removed → `failed`.
    3. `rename(NEW_NAME, APP_FILE)`. An error: `OLD_NAME` renamed back to `APP_FILE` when there is one, `NEW_NAME` removed → `refused` for `EPERM`/`EACCES`, else `failed`. A put-back that fails too → `NEW_NAME` removed → `stranded`: nothing is at `APP_FILE` and the old copy is hidden as `OLD_NAME`, which only the next run's `mendSwap` puts back (so the line must be pasted again).
    4. `OLD_NAME`, when there is one: `trashCopy(old, { home, as: APP_FILE })` → `old: "trashed"`, or `"left"` (it stays hidden as `OLD_NAME`; the next run's `mendSwap` Trashes it, or sets it aside).
  - Never throws.

- [ ] **Step 1: Write the failing test.** `tool/tests/take-over-swap.test.js`. A made-up `dir` holding the old copy (its Info.plist JSON says build 4) and a made-up `from` (build 5); `copy` is `cpSync(from, to, { recursive: true })` then true; `fs` wraps node's own, with a `fail` table that makes one call throw `{ code }`.
  ```js
  it("copies, renames the old aside, renames the new over, and Trashes the old", () => {
    // swapIn → { state: "done", old: "trashed" }; dir/APP_FILE says build 5; no NEW_NAME or OLD_NAME in dir; home/.Trash/APP_FILE says build 4
    // with no old copy in dir → { state: "done", old: "none" }
  });
  it("puts the old copy back at every failure", () => {
    // copy → false: failed; rename(APP→OLD) EPERM: refused; ENOENT-like other code: failed; rename(NEW→APP) EACCES: refused
    // after each: dir/APP_FILE says build 4, readdirSync(dir) is [APP_FILE], .Trash is empty or absent
  });
  it("a put-back that is refused too leaves the old copy hidden, and says so", () => {
    // rename(NEW→APP) EACCES and rename(OLD→APP) EACCES → { state: "stranded" }; readdirSync(dir) is [OLD_NAME], and OLD_NAME says 4
  });
  it("a Trash that fails leaves the old copy aside, hidden, and the swap stands", () => { /* trash rename EXDEV → { state: "done", old: "left" }; OLD_NAME says 4 */ });
  it("a half swap is mended", () => {
    // OLD_NAME alone (no APP_FILE) → mendSwap "put-back", APP_FILE says 4; its rename refused → "failed", OLD_NAME as it was
    // OLD_NAME and APP_FILE → "trashed"; NEW_NAME alone → removed, ""
  });
  it("an old copy that cannot be Trashed is set aside under a free hidden name, so the next swap goes on", () => {
    // OLD_NAME (4) and APP_FILE (5), trash rename EPERM → "kept": oldAside(2) says 4, no OLD_NAME; swapIn of a build 6 then → { state: "done", … }
    // oldAside(2) taken (its rename ENOTEMPTY) → oldAside(3); the rename aside refused too → "failed", OLD_NAME as it was
    // a later mend whose Trash works → oldAside(2) in home/.Trash as "BRIMM Video Studio.app" (or its next free name)
  });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/take-over-swap.test.js` fails: the module is not there.
- [ ] **Step 3: Write the code.** As in Interfaces. Its head comment says why the copy comes first (the Mac is without a copy in place only between two renames in one folder, or after a put-back that is refused, until the line is pasted again), that nothing found on the Mac is removed, and why an old copy the Trash refuses is set aside under a numbered hidden name.
- [ ] **Step 4: Run it and see it pass.** The command of Step 2.
- [ ] **Step 5: Commit.** `git add tool/take-over-swap.js tool/tests/take-over-swap.test.js`, then `git commit -m "feat: the take-over's swap keeps the old copy safe at every step, and mends a half swap" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 3: take-over.js begin: the refusals, the wait, and the lock in the program's name

**Files:**
- Create: `tool/take-over.js` (this task: the result file, `waitForQuiet`, `begin`, the command line)
- Test: `tool/tests/take-over-begin.test.js` (new, Linux)

**Interfaces:**
- Consumes: Task 1's names; `kindOf` (`tool/setup/checks.js`); `buildOf`, `isInstalled` (`tool/build.js`); `markUpdating`, `endUpdating`, `updatingWhy`, `idleWhy`, `pidFromPrint`, `AGENT_LABEL`, `KICK_TIMEOUT_MS` (`tool/busy.js`); `takeRunLock`, `releaseRunLock`, `holderAlive` (`tool/run-lock.js`); `readNote`, `UPKEEP_NOTE_FRESH_MS` (`tool/upkeep-record.js`); `isMain`.
- Produces, in `tool/take-over.js`:
  - `TAKE_OVER_LIMIT_MS = 1800000`, `TAKE_OVER_EVERY_MS = 5000`, `MARK_EVERY_MS = 30000`, `END_CODES` (the Global Constraints' list), `UPKEEP_LABEL = "com.thebrimm.upkeep"`.
  - `TAKE_OVER_SAY`, word for word (functions where a value goes in):
    - `waiting`: "Waiting for this Mac to be free: something is at work on it."
    - `putting`: "Putting the new copy in place."
    - `finishing`: "Finishing the install on this Mac. This can take a few minutes."
    - `installed(version, build)`: `BRIMM Video Studio ${version}, build ${build}, is installed and set up. Nothing more needs doing.`
    - `window(version, build, place)`: `BRIMM Video Studio ${version}, build ${build}, is in ${place}, and its window is open to set this Mac up.`
    - `windowShut(version, build, place)`: `BRIMM Video Studio ${version}, build ${build}, is in ${place}. Open it to set this Mac up.`
    - `unfinished(version, build, place)`: `BRIMM Video Studio ${version}, build ${build}, is in ${place}, but finishing it on this Mac stopped. Open BRIMM Video Studio once, and it finishes.`
    - `newer(have, offered)`: `This Mac has build ${have} of BRIMM Video Studio, newer than build ${offered}. Nothing was changed.`
    - `busy`: "Something was at work on this Mac for half an hour, so nothing was changed. Paste the line again later."
    - `open`: "A copy of BRIMM Video Studio that is open did not quit within half an hour, so nothing was changed. Quit it, then paste the line again."
    - `refused`: `macOS did not let the new copy take the place of the old one, so the old one was left as it was. The way through: say "update Studio" in a chat on this Mac, then choose Install Update, then Install and Relaunch.`
    - `swapFailed`: "The new copy could not be put in place, so the old one was left as it was. Paste the line again."
    - `dev`: "This Mac runs BRIMM Video Studio from its development copy, and the app does not take it over. Nothing was changed."
    - `settings`: "This Mac's BRIMM Video settings cannot be read, so nothing was changed."
    - `broken`: "This copy of BRIMM Video Studio cannot read its own build file, so nothing was changed."
    - `notStudio(place)`: `Something that is not BRIMM Video Studio is named BRIMM Video Studio.app in ${place}, so nothing was changed.`
    - `trashed(place)`: `The older copy in ${place} was put in the Trash.`; `left(place)`: `An older copy in ${place} could not be put in the Trash, and was left where it was.`; `hidden(place)` (the copy the swap replaced): `The older copy could not be put in the Trash, so it was left hidden in ${place}.`
    - `stranded(place)`: `The new copy could not be put in place, and the old one could not be put back, so it is hidden in ${place}. Paste the line again, which puts it back.`
    - `early`: "This Mac now takes early releases."; `earlyNot`: "This Mac's updates setting could not be written, so it stays as it was."; `earlyLater`: "This Mac has no settings yet, so it takes proven releases until it is set up."
  - `sayTo(file, line)` and `endTo(file, code)`: one `appendFileSync` of `line + "\n"` / `END ${code}\n`, making the install root first. Never throw.
  - `upkeepAtWork({ home, now, uid, run })` → true while upkeep's note is fresh (`readNote(home, now)` there with `-UPKEEP_NOTE_FRESH_MS < age < UPKEEP_NOTE_FRESH_MS`) or upkeep's job is running (`run("/bin/launchctl", ["print", `gui/${uid}/${UPKEEP_LABEL}`], { encoding: "utf8", timeout: 10000 })` with status 0 and a number from `pidFromPrint` of its stdout). Only upkeep writes the note; the take-over never does. The note is fresh for five minutes, while upkeep's download may last thirty: the job's state covers the rest. Never throws.
  - `othersUpdate({ home, now, uid, run })` → true while `updatingWhy({ home, now })` is not "" or `upkeepAtWork(…)`.
  - `waitForQuiet({ home, holder, until, now, sleep, idle, alive, uid, run, first, letGo, onWait })` → `"ok"`, `"others"` or `"busy"`. With `first`: while `othersUpdate`, `onWait()` once and `await sleep(TAKE_OVER_EVERY_MS)`, giving `"others"` once `now() >= until` (its own marker never written, so another's is never taken away); then `markUpdating({ home, now: now() })`. Then, every `TAKE_OVER_EVERY_MS`: the marker again once `MARK_EVERY_MS` has passed; `upkeepAtWork` true counts as an answer that is not idle, else `idle()`; two "" answers in a row and `takeRunLock({ home, pid: holder, alive }).taken`, then `upkeepAtWork` once more: false → `"ok"`; true → with `letGo` (begin's) `releaseRunLock({ home, pid: holder })`, so that upkeep's own idle answers can come, and the count starts again; without it (swap's, whose lock is held since begin) it keeps the lock and the count starts again. `onWait()` once at the first answer that is not ""; `now() >= until` → `"busy"`.
  - `takeOverMain(argv, deps)` → `Promise<exit code>`. `deps`: `{ home, checkout, build, applications, uid, now, sleep, run, readInfo, idle, alive, copy, fs, writable, finish, open, kick, say, sayError }`. `readInfo` is `findCopies`'s (default `infoOf` with `run`); `writable` is `targetOf`'s, which begin's step 5 needs; `fs` is Task 2's (node's own by default), given to `swapIn` and `mendSwap`; `copy`, `fs`, `finish` and `open` are Task 4's.
  - **`begin --holder <pid> [--updates early]`**, in this order, each refusal writing its sentence and `END <code>` and ending 0 after printing `{"next":"end"}`:
    1. `kindOf({ home, checkout })`: `unusable` → `settings`, `failed`; `dev` → `dev`, `dev`.
    2. `!isInstalled(build) || build.broken` → `broken`, `failed`.
    3. Every folder of the install root named as a whole number other than `String(build.build)` is removed (a closed window's leftover download).
    4. `copies = findCopies(…)`; `inUse`, for kind `installed`, is `resolve(settings.checkout, "..", "..", "..")` (the copy the settings name), else null; `stepDown(copies, build.build)` not 0 → `newer(have, build.build)`, `newer`.
    5. `targetOf({ …, writable, inUse })`; something at its `path` that `readInfo` does not give `BUNDLE_ID` for → `notStudio(words)`, `failed`.
    6. `until = now() + TAKE_OVER_LIMIT_MS`; `waitForQuiet({ …, first: true, letGo: true, onWait: () => sayTo(file, waiting) })`: `"others"` → `busy`, `busy`, touching no marker; `"busy"` → `releaseRunLock({ home, pid: holder })`, `endUpdating({ home, kick })`, `busy`, `busy`.
    7. The copies found again; `stepDown` not 0 (a build that landed while it waited) → `releaseRunLock({ home, pid: holder })`, `endUpdating({ home, kick })`, `newer(have, build.build)`, `newer`.
    8. Prints `{"next":"swap","until":<until>}` and ends 0. The jobs are left loaded: the marker and the lock keep imports and upkeep from starting, and swap boots them out just before the swap.
  - The command line: `begin` and Task 4's `swap`; anything else prints `Say: node take-over.js begin --holder <pid> [--updates early], or node take-over.js swap --holder <pid> --quit done|open --until <ms> [--updates early]` on stderr, 2. `--holder` must be a whole number above 1. Under `isMain`, `BRIMM_VIDEO_HOME` set prints "The take-over works only on this Mac's own home, so nothing was changed." and ends 2; otherwise `home = studioHome()`, `checkout` this file's own (resolve of `..`), `build = buildOf(checkout)`, `applications = "/Applications"`, `uid = process.getuid()`, `run = spawnSync`, `idle = () => idleWhy({ home })`, `writable(dir)` true when `accessSync(dir, W_OK)` does not throw, `sleep` a timer, `kick` busy.js's kickstart of `AGENT_LABEL` (as upkeep.js's `isMain` block makes it).

- [ ] **Step 1: Write the failing test.** `tool/tests/take-over-begin.test.js`, a `world(over)` that makes a home, settings (`writeSettings`, machine "Studio Test", an app checkout `<apps>/BRIMM Video Studio.app/Contents/Resources/Studio`, so `kindOf` says installed and `inUse` is the old copy), a made-up `apps` with the old copy (build 4), the running copy's checkout under `installRoot(home)/5/`, `build = { mode: "installed", version: "1.0.5", build: 5, … }`, a fake clock (`now`, and `sleep` that adds to it), a recording `run` (it answers `mdfind` from a table and `launchctl print` of upkeep's job with 113 unless the test says the job runs), `idle: () => ""`, `alive: () => true`, `writable: () => true`; `go(argv)` calls `takeOverMain` and gives `{ code, said, lines, ran }` (`lines` the result file's).
  ```js
  it("begin, on a free Mac set up from the app: marker, lock in the holder's name, the jobs left loaded, and the swap is next", async () => {
    // go(["begin", "--holder", "4242"]) → code 0; said ['{"next":"swap","until":' + (NOW + 1800000) + '}']; result file absent (nothing said)
    // updatingWhy({ home, now: NOW }) === UPDATING; readFileSync(runLockFile(home), "utf8") === "4242\n"
    // ran holds launchctl print gui/501/com.thebrimm.upkeep (uid 501 given), and no launchctl bootout line
  });
  it("waits while another's marker is live or upkeep's note is fresh, and writes its own only after", async () => {
    // markUpdating at NOW (another's), sleep() deletes updating.json once t ≥ NOW + 20000 → lines[0] === TAKE_OVER_SAY.waiting; marker rewritten after that time
    // writeNote(home, 4) at NOW with an mtime of NOW - 100000 → waits; at NOW - 400000 → goes at once
    // another's marker kept live past the half hour → [waiting, busy, "END busy"], and that marker is still there (never taken away), kick never called
  });
  it("waits while upkeep's job runs, and lets the lock go when upkeep's note turns fresh after it took it", async () => {
    // launchctl print of upkeep's job answers "pid = 777" until t ≥ NOW + 20000 → [waiting], goes after it
    // an idle stand-in that writes upkeep's note (writeNote(home, 4)) at its second "" answer, just before the lock is taken →
    // the lock taken and let go (run.lock gone while the note is fresh), the wait goes on, and it goes once the note is five minutes old: run.lock "4242\n"
  });
  it("asks for two idle answers in a row, keeps the marker written, and gives up after half an hour", async () => {
    // idle answers ["x", "", "x", "", ""] → goes after the fifth; the marker's mtime moved at least once a minute
    // idle always "x" → END busy, lines [waiting, busy, "END busy"], no updating.json, no run.lock, kick called once, said '{"next":"end"}'
  });
  it("a lock held by a live run is waited for; one whose holder is gone is taken", async () => { /* run.lock "999\n", alive(999) true then false */ });
  it("a newer copy put in place while it waited stops it, and lets go what it took", async () => {
    // markUpdating at NOW (another's); sleep() at t ≥ NOW + 20000 deletes updating.json and makes apps/APP_FILE say build 6 →
    // lines [waiting, newer(6, 5), "END newer"]; said '{"next":"end"}'; no updating.json, no run.lock, kick called once
  });
  it("refuses a development Mac, unreadable settings, a broken build, a step down and a stranger at the target, changing nothing", async () => {
    // mode dev → [dev, "END dev"]; settings "{" → [settings, "END failed"]; build.broken → broken; a copy of build 6 in Downloads (mdfind) → newer(6, 5), "END newer";
    // apps/APP_FILE with id "com.other" → notStudio("Applications") (no Studio copy, so targetOf's last rule, with writable); each: no marker, no lock, no launchctl bootout line, apps as it was
  });
  it("removes other builds' leftover downloads, and its own is kept", async () => { /* install/3/ and install/4/ gone, install/5/ there */ });
  it("any other words say how it is called and end with 2", async () => { /* [], ["begin"], ["begin", "--holder", "x"], ["start"] → 2, the usage line on sayError, nothing written */ });
  it("the program refuses a home of its own", () => { /* spawnSync(node, [TAKE_OVER, "begin", "--holder", "4242"], { env: { BRIMM_VIDEO_HOME: home, … } }) → status 2, the sentence on stderr */ });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/take-over-begin.test.js` fails: the module is not there.
- [ ] **Step 3: Write the code.** As in Interfaces. The head comment says what the take-over is (design section 8), that its Swift half only quits the other running copies (asked before `begin`, so a window whose setup holds the one-run lock lets it go), that the lock is held in that program's name so it holds across `begin` and `swap`, and why it waits for upkeep's job as well as its note.
- [ ] **Step 4: Run it and see it pass.** The command of Step 2, then `node --test tests/run-lock.test.js tests/busy-updating.test.js tests/studio-name.test.js tests/plain-words.test.js`.
- [ ] **Step 5: Commit.** `git add tool/take-over.js tool/tests/take-over-begin.test.js`, then `git commit -m "feat: the take-over's begin: its refusals, the wait for a free Mac and for upkeep, and the lock in the program's name" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 4: take-over.js swap: the old jobs out, the swap, the old copies, the setting, the finish and the result

**Files:**
- Modify: `tool/take-over.js`, `tool/upkeep.js` (`grep -n "export function finishWith\|\"--from-upkeep\"\]" tool/upkeep.js`)
- Test: `tool/tests/take-over-finish.test.js` (new, Linux), `tool/tests/upkeep.test.js` (the `finishWith` test)

**Interfaces:**
- Consumes: Tasks 1 to 3; `swapIn`, `mendSwap`; `trashCopy`, `renameInChild`; `writeSettings` (`tool/settings.js`); `finishWith`, `engineEnv` (`tool/upkeep.js`).
- Produces:
  - `finishWith({ node, engine, app, tools, env, spawn, fromUpkeep = true })`: with `fromUpkeep` false the engine's arguments end at `"--protocol", "1"`. Upkeep's callers are unchanged.
  - `agentsOut({ uid, run })`: `run("/bin/launchctl", ["bootout", `gui/${uid}/${label}`], { stdio: "ignore", timeout: 10000 })` for `AGENT_LABEL` then `UPKEEP_LABEL`. `agentsBack({ home, uid, run })`: `["bootstrap", `gui/${uid}`, file]` for each of `~/Library/LaunchAgents/com.thebrimm.unedited.plist` and `…/com.thebrimm.upkeep.plist` that is there. Neither throws.
  - `trashGuarded(path)`: `trashCopy(path, { home, rename: (a, b) => renameInChild(a, b, { run }) })`, for a copy in Downloads or on the Desktop.
  - **`swap --holder <pid> --quit done|open --until <ms> [--updates early]`**, in order. Until step 4 boots them out the jobs stay loaded, so a refusal before it has none to start again:
    1. `kindOf` and `build` again; any of begin's refusals 1 and 2 → as there, after `releaseRunLock({ home, pid: holder })` and `endUpdating({ home, kick })`.
    2. `--quit open` → lock let go, `endUpdating({ home, kick })`, `open`, `END open`.
    3. `waitForQuiet({ …, first: false, letGo: false, until })` not `"ok"` → as 2, `busy`, `END busy`.
    4. `markUpdating`; `mendSwap({ dir: target.dir, home })` (target by begin's rule, found again): `"failed"` → as 2, `swapFailed`, `END failed`; `"trashed"` → `trashed(target.words)`. Copies, `inUse` and target found again; `stepDown` not 0 → as 2, `newer(have, build.build)`, `END newer`; something not Studio's at `target.path` → as 2, `notStudio(target.words)`, `END failed`. Kind `installed`: `agentsOut`, only now, just before the swap. `sayTo(putting)`; `swapIn({ from: ownApp, dir: target.dir, home, copy, fs })`, `ownApp = resolve(checkout, "..", "..", "..")`. `refused` → `agentsBack` (installed kind), as 2, `refused`, `END refused`; `failed` → `agentsBack`, as 2, `swapFailed`, `END failed`; `stranded` → as 2 with no `agentsBack` (their program is not there), `stranded(target.words)`, `END failed`; `done` with `old` `"trashed"` → `trashed(target.words)`, `"left"` → `hidden(target.words)`.
    5. Each other copy in the two Applications folders (every path but `target.path` and `inUse`): `trashCopy` → `trashed(place)` or `left(place)`.
    6. `--updates early`: kind `installed` or `takeover` → `writeSettings(home, { updates: "early" })` → `early`, or `earlyNot` on a throw; kind `fresh` → `earlyLater`.
    7. Kind `installed`: `releaseRunLock({ home, pid: holder })`; `sayTo(finishing)`; `const got = await finish({ app: target.path })`. Then each copy in Downloads or on the Desktop but `inUse`: `trashGuarded` → `trashed(place)` or `left(place)`; and `inUse`, when it is not `target.path`, only when `got` is `{ outcome: "updated" }` (its jobs start it until a finish ends well), by `trashCopy`, or `trashGuarded` in Downloads or on the Desktop. `{ outcome: "updated" }` → `endUpdating({ home, kick })`, `installed(version, build)`, `END installed`. Anything else → `agentsBack`, `endUpdating({ home, kick })`, `unfinished(…, target.words)`, `END unfinished`.
    8. Kind `fresh` or `takeover`: lock let go, `endUpdating({ home, kick })`; each copy in Downloads or on the Desktop: `trashGuarded`; `open(target.path)` true → `window(…)`, `END window`; false → `windowShut(…)`, `END window`.
    It ends 0 when `END` was written, 1 otherwise.
  - The real `finish({ app })` under `isMain`: `tools = join(app, "Contents", "Resources", "node", "bin")`, `finishWith({ node: join(tools, "node"), engine: join(app, "Contents", "Resources", "Studio", "tool", "setup", "engine.js"), app, tools, env: engineEnv(process.env, tools), fromUpkeep: false })`. The real `open(path)`: `spawnSync("/usr/bin/open", [path], { stdio: "ignore", timeout: 30000 }).status === 0`. The real `copy`: `/usr/bin/ditto`.

- [ ] **Step 1: Write the failing test.** `tool/tests/take-over-finish.test.js`, Task 3's `world` with `copy` as `cpSync`, `finish` a recorder that answers `{ outcome: "updated" }` and `open` a recorder that answers true, the lock already naming the holder and the marker live (as begin leaves them), and a `run` that hands a call of `process.execPath` (the Trash's own program) to node's own `spawnSync`.
  ```js
  it("swaps, Trashes the other copies, finishes, and says it is installed", async () => {
    // a copy of build 3 in Downloads (mdfind); go(["swap", "--holder", "4242", "--quit", "done", "--until", String(NOW + 1800000)]) → 0
    // apps/APP_FILE says build 5; .Trash holds "BRIMM Video Studio.app" (build 4) and "BRIMM Video Studio 2.app" (build 3)
    // finish called once with { app: apps/APP_FILE }, and run.lock was gone when it was called (the recorder looks)
    // ran: launchctl bootout gui/501/com.thebrimm.unedited, then gui/501/com.thebrimm.upkeep, before the copy's first call; the Downloads copy moved by a process.execPath run
    // lines: [putting, trashed("Applications"), finishing, trashed("Downloads"), installed("1.0.5", 5), "END installed"]; no updating.json; kick once
  });
  it("the copy the settings name is the one replaced, or kept until a finish that ends well", async () => {
    // settings name home/Applications/APP_FILE (build 4), and apps/APP_FILE holds build 3 → home/Applications/APP_FILE says 5, apps' copy in the Trash;
    //   lines [putting, trashed("your own Applications folder"), trashed("Applications"), finishing, installed("1.0.5", 5), "END installed"]
    //   the same with finish → { code: "root" }: agentsBack lines, and home/Applications/APP_FILE, which the jobs start, says 5
    // settings name Downloads/APP_FILE (build 4, mdfind), none in apps → apps/APP_FILE says 5; finish → { code: "root" }: the Downloads copy still there, agentsBack, unfinished;
    //   finish → { outcome: "updated" }: trashed("Downloads"), installed
  });
  it("--updates early writes the setting on a set-up Mac and says so; a Mac with no settings is told it waits", async () => { /* updatesOf(readSettings(home).settings) === "early"; fresh kind → earlyLater */ });
  it("a refused swap starts the old jobs again and says the way through", async () => {
    // fs rename(APP→OLD) EPERM (through the copy/fs deps) → lines end [refused, "END refused"]; apps/APP_FILE says 4
    // ran: the two bootouts, then launchctl bootstrap gui/501 <home>/Library/LaunchAgents/com.thebrimm.unedited.plist (and upkeep's when its file is there); no run.lock; kick once
  });
  it("a swap whose put-back fails says the old copy is hidden and starts no job", async () => {
    // fs rename(NEW→APP) EACCES and rename(OLD→APP) EACCES → lines [putting, stranded("Applications"), "END failed"]; no bootstrap line; apps holds OLD_NAME (build 4) alone
  });
  it("a finish that fails starts the jobs again and says to open the app once", async () => {
    // finish → { code: "root" } → agentsBack lines; [ …, unfinished("1.0.5", 5, "Applications"), "END unfinished"]; apps/APP_FILE says 5
  });
  it("a copy that stayed open, or a Mac busy again, changes nothing", async () => { /* --quit open → [open, "END open"]; idle "x" until past until → [busy, "END busy"]; each: apps as it was, no launchctl bootout or bootstrap line */ });
  it("a newer copy in Applications by the swap stops it", async () => { /* apps/APP_FILE says build 6 → [newer(6, 5), "END newer"]; no bootout line; no run.lock, no updating.json; apps as it was */ });
  it("a Mac set up from a checkout, or never set up, gets the new copy's window and keeps its jobs", async () => { /* open called with apps/APP_FILE; [putting, window("1.0.5", 5, "Applications"), "END window"]; no bootout or bootstrap line; open → false gives windowShut; no settings → the same, no launchctl line */ });
  it("copies in Downloads and on the Desktop go to the Trash after the finish, through a program a time limit stops", async () => {
    // a run that answers the process.execPath call with { status: null, signal: "SIGKILL", error: { code: "ETIMEDOUT" } } → left("Downloads"), the copy still there, and still installed, "END installed"
  });
  ```
  In `tool/tests/upkeep.test.js`, "finishWith keeps the engine's input open…": add a run with `fromUpkeep: false` whose recorded argv ends with `"--protocol", "1"`.
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/take-over-finish.test.js tests/upkeep.test.js`: the new tests fail (`swap` prints the usage; `--from-upkeep` is always passed).
- [ ] **Step 3: Write the code.** As in Interfaces.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/take-over-finish.test.js tests/take-over-begin.test.js tests/upkeep.test.js tests/upkeep-record.test.js`.
- [ ] **Step 5: Commit.** `git add tool/take-over.js tool/upkeep.js tool/tests/take-over-finish.test.js tool/tests/upkeep.test.js`, then `git commit -m "feat: the take-over's swap: the new copy in place, the old ones in the Trash, the setting, the finish and its sentence" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 5: The program knows --take-over: TakeOver.swift's decisions, launchOf, and the launch words

**Files:**
- Create: `tool/studio-app/Sources/TakeOver.swift`
- Modify: `tool/studio-app/Sources/Core.swift` (`grep -n "enum Launch\|func launchOf" tool/studio-app/Sources/Core.swift`), `tool/studio-app/Sources/main.swift` (its `switch`), `tool/studio-app/Check/main.swift` (`grep -n "func checkLaunch" tool/studio-app/Check/main.swift`, and its closing `switch`), `tool/tests/studio-app-check.js` (`SOURCE_NAMES`), `tool/studio-app/ship.js` (`grep -n "export const LAUNCH_WORDS" tool/studio-app/ship.js`)
- Test: `tool/tests/studio-app-take-over.test.js` (new), `tool/tests/studio-app-core.test.js`, `tool/tests/studio-app-ship-js.test.js`

**Interfaces:**
- Consumes: `Command`, `toolsFolder(app:)`, `studioFolder(app:)`, `engineCommand(run:app:)` (Core.swift).
- Produces:
  - Core.swift: `case takeOver([String])` in `Launch`; in `launchOf`, `if arguments.first == "--take-over" { return .takeOver(Array(arguments.dropFirst())) }` before the guard, the word a literal inside `func launchOf(`. (The job's label is get-studio.sh's alone: no Swift names it.)
  - TakeOver.swift (imports only Foundation):
    - `struct TakeOverWords: Equatable { let early: Bool }`; `func takeOverWords(_ rest: [String]) -> TakeOverWords?`: `[]` → `early: false`; `["--updates", "early"]` → `early: true`; anything else nil.
    - `func takeOverPhase(_ phase: String, words: TakeOverWords, holder: Int32, quit: String? = nil, until: Int64? = nil) -> [String]`: `[phase, "--holder", "\(holder)"]`, then `["--quit", quit, "--until", "\(until)"]` when both are given, then `["--updates", "early"]` when `early`.
    - `func takeOverCommand(app: String, arguments: [String]) -> Command?`: the app's node on `<studio>/tool/take-over.js` and `arguments`; nil where `engineCommand(run: .status, app:)` is nil.
    - `enum TakeOverNext: Equatable { case swap(until: Int64), end }`; `func takeOverNext(_ out: String) -> TakeOverNext?`: the last non-empty line as a JSON object, exactly `{"next":"end"}` or `{"next":"swap","until":<whole number>}`; nil for anything else.
    - `enum QuitAct: Equatable { case done, wait, gaveUp }`; `func quitAct(others: Bool, now: Int64, until: Int64) -> QuitAct`: no others → `.done`; else `now >= until` → `.gaveUp`; else `.wait`. Times in ms since 1970.
    - `func toAsk(running: [Int32], me: Int32, asked: Set<Int32>) -> [Int32]`: the pids of `running`, in their order, that are not `me` and not in `asked`: the copies to send a quit, each once, a copy opened since the last turn among them.
  - main.swift, for now: `case .takeOver: exit(2)` before anything of AppKit (Task 6 makes it `exit(runTakeOver(app: Bundle.main.bundlePath, rest: rest))`).
  - `checkLaunch` emits `{ "takeOver": rest }`. studio-check commands, a function and a `case` each: `take-over-words [<word>…]` (emits `{ early }` or null), `take-over-phase <phase> <holder> <early yes|no> [<quit> <until>]` (the list), `take-over-command <app> [<word>…]` (`{ program, arguments }` or null), `take-over-next` (stdin; emits `{ swap: <until> }`, `"end"` or null), `quit-act <others yes|no> <now> <until>` (the case's name), `to-ask <me> <running, comma-separated> <asked, comma-separated>` (the list).
  - `SOURCE_NAMES` gains `"TakeOver.swift"` at its end. `ship.js`: `LAUNCH_WORDS = ["--agent", "--upkeep", "--take-over"]`.

- [ ] **Step 1: Write the failing test.** `tool/tests/studio-app-take-over.test.js`, in `tool/tests/studio-app-upkeep.test.js`'s pattern (`ask` over `check`, `{ skip: noChecker }`, one compile in `before`):
  ```js
  it("takes --updates early and nothing else", () => { /* [] → { early: false }; ["--updates","early"] → { early: true }; ["--updates","proven"], ["x"], ["--updates"] → null */ });
  it("says each phase's words", () => {
    // take-over-phase begin 4242 no → ["begin","--holder","4242"]; begin 4242 yes → [..., "--updates","early"]
    // swap 4242 yes done 1800000 → ["swap","--holder","4242","--quit","done","--until","1800000","--updates","early"]
    // take-over-command APP begin → { program: `${TOOLS}/node`, arguments: [`${STUDIO}/tool/take-over.js`, "begin"] }; a relative app → null
  });
  it("reads take-over.js's line, and nothing else", () => {
    // '{"next":"swap","until":1800000}\n' → { swap: 1800000 }; a log line then '{"next":"end"}' → "end"
    // "", "{", '{"next":"swap"}', '{"next":"swap","until":1.5}', '{"next":"go"}', an extra key → null
  });
  it("waits for the other copies until the half hour is up", () => { /* quit-act no 5 10 → "done"; yes 5 10 → "wait"; yes 10 10 → "gaveUp" */ });
  it("says which copies to ask to quit, each once", () => { /* to-ask 10 "10,11,12" "11" → [12]; to-ask 10 "12,13" "" → [12, 13]; to-ask 10 "10" "" → []; to-ask 10 "" "" → [] */ });
  ```
  `studio-app-core.test.js`, beside `ask("launch", ["--upkeep"])`: `assert.deepEqual(ask("launch", ["--take-over"]), { takeOver: [] })` and `ask("launch", ["--take-over", "--updates", "early"])` → `{ takeOver: ["--updates", "early"] }`. `studio-app-ship-js.test.js`: both `LAUNCH_WORDS` pins become `["--agent", "--upkeep", "--take-over"]`; the commented and empty texts give all three; add the real text with `"--take-over"` replaced by `"--take-overs"` inside `launchOf` → `["--take-over"]`.
- [ ] **Step 2: Run it and see it fail.** On a Mac: `cd tool && node --test tests/studio-app-take-over.test.js tests/studio-app-core.test.js` fails (`studio-check does not know the command "take-over-words"`, `{ end: true }` for `--take-over`); `node --test tests/studio-app-ship-js.test.js` fails on `LAUNCH_WORDS`.
- [ ] **Step 3: Write the code.** As in Interfaces. Core.swift's `launchOf` comment names the third word.
- [ ] **Step 4: Run it and see it pass.** On a Mac: `cd tool && node --test tests/studio-app-take-over.test.js tests/studio-app-core.test.js tests/studio-app-ship-js.test.js tests/studio-app-upkeep.test.js tests/studio-app-model.test.js`.
- [ ] **Step 5: Commit.** `git add tool/studio-app/Sources/TakeOver.swift tool/studio-app/Sources/Core.swift tool/studio-app/Sources/main.swift tool/studio-app/Check/main.swift tool/tests/studio-app-check.js tool/studio-app/ship.js tool/tests/studio-app-take-over.test.js tool/tests/studio-app-core.test.js tool/tests/studio-app-ship-js.test.js`, then `git commit -m "feat: the program knows --take-over; its decisions in TakeOver.swift, and the launch words gain it" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 6: TakeOverMain.swift: begin, the other copies asked to quit, swap

**Files:**
- Create: `tool/studio-app/Sources/TakeOverMain.swift`
- Modify: `tool/studio-app/Sources/main.swift`
- Test: `tool/tests/studio-app-model.test.js` (`describe("the app's sources"`, helpers `source`, `codeOf`)

**Interfaces:**
- Consumes: Task 5's names (`toAsk` among them); `otherCopies(_:me:)` (Upkeep.swift); `updatingCommands(app:)`, `updateMarkEvery`, `lookLimit` (Updates.swift); `checkEvery` (Core.swift); `runToEnd` (Uninstall.swift).
- Produces, in TakeOverMain.swift (Foundation, and AppKit for `NSRunningApplication` only; never an `NSApplication`; never `exit`):
  - `func runTakeOver(app: String, rest: [String]) -> Int32`:
    1. `takeOverWords(rest)` nil → 2.
    2. The other copies asked to quit: the pids of `NSRunningApplication.runningApplications(withBundleIdentifier: "com.thebrimm.video-studio")`, read afresh; each pid that `toAsk(running:, me: getpid(), asked:)` gives is sent `terminate()` and added to `asked`. This comes before `begin`: a window at a setup question holds the one-run lock, and asked to quit it cancels its run and quits within five seconds (`quitRule`, `cancelWaitLimit`), so `begin` can take the lock.
    3. `begin`: `runToEnd(takeOverCommand(app:, arguments: takeOverPhase("begin", words:, holder: getpid())), environment: ProcessInfo.processInfo.environment)` with **no limit** (it may wait half an hour); its `err` written to `FileHandle.standardError`. Status not 0, or `takeOverNext` nil → 1. `.end` → 0.
    4. `.swap(until)`: each turn: the marker (`updatingCommands(app:).begin`, `runToEnd(…, limit: lookLimit)`) once `updateMarkEvery` seconds have passed; the copies asked as in 2 (a copy opened since is asked once too); `quitAct(others: otherCopies(<the turn's pids>, me: getpid()), now: <ms since 1970>, until:)`; `.done` → quit `"done"`; `.gaveUp` → quit `"open"`; `.wait` → the main run loop turned in its default mode for `checkEvery` seconds (a repeating timer that does nothing keeps a source on it, as `runSilentUpdate` does).
    5. `swap`: `runToEnd` of `takeOverPhase("swap", words:, holder: getpid(), quit:, until:)`, no limit, its `err` passed on; status 0 → 0, else 1.
    A copy opened while `begin` waits, whose own setup or Repair then takes the lock, is asked only once `begin` ends; `begin` then gives up at the half hour (Decided here 3).
  - main.swift: `case .takeOver(let rest): exit(runTakeOver(app: Bundle.main.bundlePath, rest: rest))`, before anything of AppKit. Its top comment names four ways it is started.

- [ ] **Step 1: Write the failing test.** In `studio-app-model.test.js`:
  ```js
  it("the take-over's program asks the other copies to quit before begin, and lets node do the rest", () => {
    const text = codeOf(source("TakeOverMain.swift"));
    for (const name of ["takeOverWords(", "takeOverPhase(", "takeOverCommand(", "takeOverNext(", "quitAct(", "otherCopies(", "toAsk(", "updatingCommands(app:", "runToEnd(", ".terminate()", "\"begin\"", "\"swap\""]) assert.ok(text.includes(name), name);
    for (const word of ["Process()", "NSApplication", "exit(", "FileManager.default.moveItem", "trashItem"]) assert.ok(!text.includes(word), word);
    assert.ok(text.indexOf("toAsk(") < text.indexOf('takeOverPhase("begin"'), "the copies are asked before begin");
  });
  it("the take-over's two node runs have no limit, and the marker's has lookLimit", () => {
    // every runToEnd( call whose command is takeOverCommand has no "limit:"; the one of updatingCommands has "limit: lookLimit"
  });
  ```
  "main.swift answers --agent before anything of AppKit": the names before the first `NSApplication` gain `runTakeOver`.
- [ ] **Step 2: Run it and see it fail.** On a Mac: `cd tool && node --test tests/studio-app-model.test.js`: the new and changed tests fail.
- [ ] **Step 3: Write the code.** As in Interfaces. The file's head comment says that macOS lets an app replace another of the same team, that this program is the new copy, started as a launchd job of its own, that it only asks the other copies to quit, and why it asks before `begin` and then at each turn.
- [ ] **Step 4: Run it and see it pass.** On a Mac: `cd tool && node --test tests/studio-app-model.test.js tests/studio-app-core.test.js tests/studio-app-take-over.test.js`; with `BRIMM_SPARKLE` set, the Sparkle typecheck too.
- [ ] **Step 5: Commit.** `git add tool/studio-app/Sources/TakeOverMain.swift tool/studio-app/Sources/main.swift tool/tests/studio-app-model.test.js`, then `git commit -m "feat: --take-over asks the other copies to quit, runs take-over.js's begin, waits for the copies and runs its swap" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 7: get-studio.sh

**Files:**
- Create: `tool/studio-app/get-studio.sh`
- Test: `tool/tests/get-studio.test.js` (new; skips off darwin, saying why, as `studio-app-release.test.js:22` does)

**Interfaces:**
- Consumes: the feed's shape (`release.js`, `RELEASES_URL`), `FEED` (`build-info.js`), `appcastTo` (`tests/studio-app-ship-world.js`).
- Produces: `zsh get-studio.sh [--team <team>] [--build <n>] [--updates early]`. `--team` is ten capital letters or digits; `--build` a whole number above 0. Anything else: `Say: zsh get-studio.sh [--team <team>] [--build <n>] [--updates early]`, 2. In order, each failure saying its sentence and ending 1 unless said:
  1. `uname -s` not Darwin → "This is for a Mac." `PATH=${BRIMM_GET_PATH:-/usr/bin:/bin:/usr/sbin:/sbin}`; `root=$HOME/Library/Application Support/BRIMM Video/install`, made. Its own lock, so that two lines pasted at once never share `$root/$n`: `mkdir "$root/get-studio.lock"`, then `$$` written into its `pid`; a lock already there whose `pid` lives (`kill -0`) → the "already being installed" sentence of step 2, and 1; one whose holder has gone is removed and made again. A trap on EXIT removes it (its job, if one runs on, is guarded by step 2).
  2. `launchctl print gui/$(id -u)/com.thebrimm.take-over`: 0 and a line `state = running` → "BRIMM Video Studio is already being installed on this Mac. Wait for it to finish, then paste the line again."; 0 otherwise → `launchctl bootout` of it, and on.
  3. `curl -fsS --proto =https --max-time 60 -o $root/appcast.xml https://updates.thebrimminsights.com/appcast.xml` fails → "The update host could not be reached, so nothing was changed. Check this Mac's internet connection, then paste the line again."
  4. The items, split at `</item>`: each one's `<sparkle:version>`, whether it holds `<sparkle:channel>`, and its first `<enclosure` with no `sparkle:deltaFrom`, its `url` and `length`. With `--build n`: that item, else "Build n of BRIMM Video Studio is not on the update host, so nothing was changed."; without: the highest build with no channel, else "No release of BRIMM Video Studio is ready for this Mac yet, so nothing was changed." A url that does not start with `https://updates.thebrimminsights.com/releases/` and end with `.zip`, or a length that is not a whole number → "The update host named a download that is not BRIMM Video Studio's, so nothing was changed."
  5. Each `*.app` at the top of `${BRIMM_GET_APPLICATIONS:-/Applications}` and `$HOME/Applications` whose `CFBundleIdentifier` (`plutil -extract … raw -o -`) is `com.thebrimm.video-studio` and whose `CFBundleVersion` is a whole number above n → "This Mac has build m of BRIMM Video Studio, newer than build n. Nothing was changed.", ending **0**.
  6. "Downloading BRIMM Video Studio, build n." `dir=$root/$n`, emptied and made; `curl -fsS --proto =https --max-time 1800 -o $dir/download.zip <url>`; `stat -f %z` must be the length; `ditto -x -k $dir/download.zip $dir`; `$dir/BRIMM Video Studio.app` a folder. Any of these fails → "The download did not come whole, so nothing was changed. Paste the line again." and `$dir` removed.
  7. The checks, each failing as "The download is not a BRIMM Video Studio this line trusts (<what>), so nothing was changed." with `$dir` removed: `codesign --verify --deep --strict` (`its seal`); the `TeamIdentifier=` line of `codesign -dv --verbose=2` equals `--team`, or, with no `--team`, that of `<Applications>/BRIMM Video Studio.app` (`its team`; with neither: "The line names no team, and no copy of BRIMM Video Studio is in Applications to take it from, so nothing was changed."); `spctl -a -t exec -vv` says `source=Notarized Developer ID` (`its notarization`); `CFBundleIdentifier` (`its name`); `CFBundleVersion` is n (`its build`).
  8. "Handing over to the new copy." The job file `$root/com.thebrimm.take-over.plist`: `Label` `com.thebrimm.take-over`, `ProgramArguments` (`$dir/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio`, `--take-over`, and `--updates`, `early` when given), `RunAtLoad` true, `LimitLoadToSessionType` `Aqua`, `StandardOutPath` and `StandardErrorPath` `$root/take-over.log`, each value through an xml escape of zsh's own (`&`, `<`, `>`, by `${v//…/…}`, as `install.sh`'s `xml` does with `sed`, which this script does not use); no `KeepAlive`. `plutil -lint` it; remove `$root/take-over.txt`; `launchctl bootstrap gui/$(id -u) <file>` fails → "macOS did not start the new copy, so nothing was changed." and `$dir` removed.
  9. Every 2 s up to `${BRIMM_GET_LIMIT:-7200}` seconds: each new whole line of `take-over.txt` printed, but an `END` line, which ends the wait. The job no longer running (`launchctl print` without `state = running`) with no `END` after one more read → "The install ended without saying how. Open BRIMM Video Studio to see how this Mac stands." The limit passing → "BRIMM Video Studio is still being installed, and goes on by itself. This window can be closed.", with the job left loaded and nothing removed.
  10. After `END <code>`: it waits up to `${BRIMM_GET_END_WAIT:-60}` seconds for the job to end. Once it has ended, it boots it out, and removes the job file, `take-over.txt`, `appcast.xml` and `$dir`, and `take-over.log` but for `END failed`, `unfinished` or `refused`. A job still running then is left loaded, with its job file and `$dir`, which it runs from; the next line's step 2 boots it out once it has ended. Ends 0 for `installed`, `window`, `newer`; else 1.

- [ ] **Step 1: Write the failing test.** `tool/tests/get-studio.test.js`, a world on darwin: a made-up home; `apps` (`BRIMM_GET_APPLICATIONS`); a stand-in folder first in `BRIMM_GET_PATH` (then `/usr/bin:/bin`, for the real `plutil`, `ditto`, `stat`); two made-up apps (real XML Info.plist with `com.thebrimm.video-studio`, CFBundleVersion "5" in one and "6" in the other), each zipped with the real `ditto -c -k --keepParent`. Stand-ins, each writing `name args` into `ran`: `curl` serves the feed URL from `FEED_FILE` and each build's zip URL from that build's zip (and fails with 22 when `CURL_FAIL` is the URL); `codesign` (`FAIL_CODESIGN`, `-dv` prints `TeamIdentifier=${TEAM_SAYS:-TEAMTEST01}` on stderr); `spctl` (`SPCTL_SAYS`); `launchctl`: `print` answers from `$WORLD/job-pid` (alive: `state = running`), `$WORLD/job-loaded` (`state = not running`) or 113; `bootstrap` touches `job-loaded`, copies the job file to `$WORLD/job.plist` for the test to read, and starts the test's `job.zsh` in the background with the job file's `ProgramArguments` (read with the real `plutil`), writing its pid; `job.zsh` appends `JOB_SAYS`'s lines to `take-over.txt`, 0.2 s apart, and ends; `bootout` removes `job-loaded`. The feed is `appcastTo(6, { betaFrom: 6 })` with the `length="1"` of builds 5 and 6 each put to its own zip's size.
  ```js
  it("takes the newest proven build, hands over, prints the lines and tidies up", () => {
    // JOB_SAYS "Putting the new copy in place.\nBRIMM Video Studio 1.0.5, build 5, is installed and set up. Nothing more needs doing.\nEND installed"
    // zsh get-studio.sh --team TEAMTEST01 → 0; stdout lines ["Downloading BRIMM Video Studio, build 5.", "Handing over to the new copy.", the two JOB_SAYS sentences]
    // $WORLD/job.plist's ProgramArguments (real plutil) [`${root}/5/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio`, "--take-over"]; RunAtLoad true; no KeepAlive
    // ran holds bootstrap then bootout; afterwards root holds no "5", no job file, no take-over.txt
  });
  it("--build takes that build whatever its tag, and --updates early reaches the job", () => { /* --build 6 --updates early → the build 6 zip fetched and checked (its CFBundleVersion "6"), root/6 made; ProgramArguments end with "--updates", "early" */ });
  it("a newer copy in Applications stops before the download", () => { /* apps/BRIMM Video Studio.app CFBundleVersion "7" → 0, the newer sentence, no curl of the zip, no launchctl bootstrap */ });
  it("a feed that cannot be read, no proven build, an unknown build or a stranger's url change nothing", () => { /* each sentence, 1, no zip fetched */ });
  it("a download that is not whole, or not trusted, is removed and nothing is started", () => {
    // length 2 → "did not come whole"; FAIL_CODESIGN → (its seal); TEAM_SAYS OTHERTEAM1 → (its team); SPCTL_SAYS "source=Developer ID" → (its notarization);
    // the app's CFBundleVersion "4" → (its build); each: 1, root/5 gone, no bootstrap
  });
  it("a job still running is not disturbed; one left loaded is booted out first", () => { /* job-pid alive → the already sentence, 1, no curl; job-loaded only → bootout before the feed */ });
  it("two lines pasted at once: the second says the install is under way and changes nothing", () => {
    // root/get-studio.lock/pid holding the test's own pid → the already sentence, 1, no curl, root/5 untouched; a pid that has ended → the lock taken, the run goes on, and no lock is left after it
  });
  it("a job that ends without END is said, and a limit that passes leaves the job running", () => {
    // JOB_SAYS "Putting the new copy in place." → the noEnd sentence, 1
    // BRIMM_GET_LIMIT 1, a job.zsh that sleeps 5 s → the still sentence, 1, no bootout, the job file still there
  });
  it("a job still running after its END is left loaded, with its folder", () => {
    // BRIMM_GET_END_WAIT 1, a job.zsh that writes its lines with END installed and then sleeps 5 s → 0, no bootout, the job file and root/5 still there
  });
  it("names the update host's addresses as release.js and build-info.js have them", () => { /* the script's text includes FEED and RELEASES_URL (Linux too) */ });
  it("any other words say how it is called", () => { /* --team lowercase, --build 0, --updates proven, --x → 2, the usage line */ });
  ```
- [ ] **Step 2: Run it and see it fail.** On a Mac: `cd tool && node --test tests/get-studio.test.js` fails: the script is not there.
- [ ] **Step 3: Write the code.** As in Interfaces. Its head comment says what it is for, that it uses only what every Mac has, why the new copy is started as a launchd job of its own, that two runs never overlap (its lock), and that it never boots out a job that is still running nor removes the folder one runs from.
- [ ] **Step 4: Run it and see it pass.** On a Mac: the command of Step 2.
- [ ] **Step 5: Commit.** `git add tool/studio-app/get-studio.sh tool/tests/get-studio.test.js`, then `git commit -m "feat: get-studio.sh downloads and checks the newest build and hands over to it" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 8: ship.sh puts get-studio.sh on the update host and prints the line to paste

**Files:**
- Modify: `tool/studio-app/ship.js` (beside `launchWordsMissing`, and its command line: `grep -n 'which === "launch-words"' tool/studio-app/ship.js`), `tool/studio-app/ship.sh` (step 7: `grep -n 'limited 7 codesign --verify' tool/studio-app/ship.sh`; step 9: `grep -n '^moved="The live feed changed' tool/studio-app/ship.sh`; the end: `grep -n '^say "Published BRIMM Video Studio' tool/studio-app/ship.sh`), `tool/tests/studio-app-ship-world.js` (the `codesign` stand-in)
- Test: `tool/tests/studio-app-ship-js.test.js`, `tool/tests/studio-app-ship-publish.test.js`

**Interfaces:**
- Produces, in `ship.js`:
  - `getStudioUrl(sha256)` → `https://updates.thebrimminsights.com/get-studio/${sha256}.sh`: each script at an address named by its own SHA-256, so that no put ever replaces a script a line already names.
  - `teamOf(text)` → the value of the first line `TeamIdentifier=<10 of A-Z0-9>`, or null.
  - `pastedLine({ sha256, team, build = null, updates = null })` → exactly, on one line: `f=$(mktemp -t get-studio) && curl -fsS --proto =https -o "$f" https://updates.thebrimminsights.com/get-studio/<sha256>.sh && if echo "<sha256>  $f" | shasum -a 256 -c --status -; then zsh "$f" --team <team><more>; else echo "This installer is not the one the line names, so it was not run. Ask Jason for the newest line."; fi; rm -f "$f"`, `<more>` being ` --build <n> --updates early` when `build` and `updates: "early"` are given, else "". Throws for a `sha256` not 64 lower-case hex, a `team` not ten of A-Z0-9, or one of `build`/`updates` without the other.
  - Commands: `node ship.js team <file>` (the team, or "The app's team could not be read from its signature." and 1); `node ship.js get-studio-url <sha256>` (the address; a fault ends 2); `node ship.js pasted-line <sha256> <team> [<build> early]` (the line; a fault ends 2).
- In `ship.sh`:
  - Step 7, after `codesign --verify`: `limited 7 codesign -dv --verbose=2 "$copy" 2> $run/signed.txt` and `team=$(node $here/ship.js team $run/signed.txt) || check_failed "the team of its signature"`.
  - Step 9, after the loop over the enclosures and before `moved=`: `script=$repo/tool/studio-app/get-studio.sh`, `script_sha=$(sha256_of "$script")`, `script_url=$(node $here/ship.js get-studio-url $script_sha)`. When `curl -sf --max-time 120` of `$script_url` gives a file of that SHA-256, it says "get-studio.sh on the update host is this release's already." and puts nothing. Otherwise `limited 9 cf r2 objects put get-studio/$script_sha.sh --bucket-name $bucket --file "$script" --content-type text/plain` (failing: `undo_at 9 "get-studio.sh could not be put on the update host. The appcast was not put, and the releases folder is as it was before this run."`), then read back, its SHA-256 compared (different: `undo_at 9 "get-studio.sh came back from the update host different from the one put. The appcast was not put, and the releases folder is as it was before this run."`). Since the address is new, a run that stops after this put (the feed moved or unreadable, the appcast not landed) leaves every line already handed out as it was; a bad copy left there is put again by the next run, which finds its SHA-256 different.
  - Just before the "Published …" line: `say "The line that installs it on a new Mac, or over an older copy, once it is promoted:"`, the proven line, `say "The line for Jason's MacBook, which takes build $next now and sets it to early:"`, the early line (`pasted-line $script_sha $team $next early`). The "Published …" line stays the run's last, so every test that pins it last (`grep -rn "at(-1), done(\|lastTwo(r), \[done(" tool/tests`) stands as it is, the outer copy's `worktreeLeft` after it included.
  - The world (`tool/tests/studio-app-ship-world.js`): its `codesign` stand-in, given `-dv`, prints `TeamIdentifier=${TEAM_SAYS:-TEAMTEST01}` on stderr; its list of the files copied into the made-up repository (`grep -n '"ship.sh", "ship.js", "release.js"' tool/tests/studio-app-ship-world.js`) gains `get-studio.sh`. Its `curl` already serves any key of the made-up bucket by its path, and its `cf` already makes a key's folder.

- [ ] **Step 1: Write the failing test.** `studio-app-ship-js.test.js`:
  ```js
  it("reads the team from codesign's words", () => { /* "Executable=…\nTeamIdentifier=TEAMTEST01\n" → "TEAMTEST01"; "TeamIdentifier=not set" → null; "" → null */ });
  it("makes the line to paste, carrying the script's SHA-256 in its address and its check, and the team", () => {
    // getStudioUrl("a".repeat(64)) === `https://updates.thebrimminsights.com/get-studio/${"a".repeat(64)}.sh`
    // pastedLine({ sha256: "a".repeat(64), team: "TEAMTEST01" }) === the exact proven line; with build 6, updates "early" ends `--team TEAMTEST01 --build 6 --updates early; else echo …; fi; rm -f "$f"`
    // bad sha, bad team, build without updates → throws
  });
  it("a script whose SHA-256 is not the line's is not run", { skip: notAMac }, () => {
    // a stand-in curl on PATH copies a script that prints "ran $*" to the -o file; zsh -c <line with its real SHA-256> → stdout "ran --team TEAMTEST01"
    // with another SHA-256 → stdout the refusal sentence, "ran" absent; the temp file is gone either way
  });
  ```
  `studio-app-ship-publish.test.js`, "a release, in order": the cf lines are the zip's, then `cf r2 objects put get-studio/<sha>.sh --bucket-name brimm-studio-updates --file ${w.run}/source/tool/studio-app/get-studio.sh --content-type text/plain` (`<sha>` the repository script's SHA-256; `$run/source` is the run's worktree), then the appcast's; the bucket's `get-studio/<sha>.sh` is the repository's to the byte; the four lines just before the last are the two sentences and `pastedLine` of that SHA-256 with `TEAMTEST01` (proven, then `5 early`); `done(VERSION, 5)` stays the last line. New: "get-studio.sh already on the host as this release has it is not put again" (the bucket holds `get-studio/<sha>.sh` before the run: no cf line for it, the sentence said); "a get-studio.sh that comes back different stops before the appcast is put" (`CF_CORRUPT: ".sh"`: the sentence, no appcast put, the releases folder put back); "a run that stops after the script is put leaves the scripts already on the host as they were" (the bucket holds `get-studio/<sha of another text>.sh` before the run; `CF_MOVE_FEED` → `FEED_MOVED`, and that file is the same to the byte). "a delta is put …" gains the script's put between the delta's and the appcast's. No other test changes: the "Published …" line is still the run's last.
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/studio-app-ship-js.test.js` fails (no `pastedLine`); on a Mac `node --test tests/studio-app-ship-publish.test.js` fails on the cf lines.
- [ ] **Step 3: Write the code.** As in Interfaces. ship.sh's head comment gains one line: step 9 also puts get-studio.sh, at the address its SHA-256 names, before the appcast when it is not there already, and the run prints the lines to paste just before its last.
- [ ] **Step 4: Run it and see it pass.** On a Mac: `cd tool && node --test tests/studio-app-ship-js.test.js tests/studio-app-ship-publish.test.js tests/studio-app-ship.test.js tests/studio-app-ship-appcast.test.js tests/studio-app-ship-promote.test.js tests/studio-app-ship-limits.test.js tests/studio-app-ship-build.test.js`, unchanged but for the first two.
- [ ] **Step 5: Commit.** `git add tool/studio-app/ship.js tool/studio-app/ship.sh tool/tests/studio-app-ship-world.js tool/tests/studio-app-ship-js.test.js tool/tests/studio-app-ship-publish.test.js`, then `git commit -m "feat: ship.sh puts get-studio.sh on the update host at the address its SHA-256 names, and prints the line to paste with that SHA-256 and the team" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

---

The Reel Kit plan's Task 19 follows, in three tasks. Task 10 changes `tool/setup/engine.js`, which no Phase 5 task changes; Task 11 changes `tool/upkeep.js` and `tool/tests/upkeep.test.js`, which Task 4 also changes (there `finishWith`, here `decide` and `runDeps`), so Task 11 comes after Task 4.

### Task 9: The pinned Reel Kit already on a Mac, and its install with nobody choosing a download

**Files:**
- Modify: `tool/reel-kit-install.js` (beside `cutoutReady`: `grep -n "export const cutoutReady" tool/reel-kit-install.js`), `tool/tests/reel-kit-install.test.js` (its `world()` and what it needs move out: `grep -n "^function world(" tool/tests/reel-kit-install.test.js`)
- Create: `tool/tests/reel-kit-world.js` (not a test: `world()` and the stand-ins' sources, `standIn`, `q`, `sha`, the fixture's place and the cleanup of its roots, moved as they are, as `studio-app-ship-world.js` was split out)
- Test: `tool/tests/setup-reel-kit.test.js` (new, Linux; this task's part)

**Interfaces:**
- Consumes: `PIN`, `kitDir`, `filesUnder`, `manifestFingerprint`, `cutoutLayout` (`tool/reel-kit.js`); `pathsOf` (`tool/reel-kit-stages.js`); `installPlan`, `runInstall`, `reelKitReady`, `setUpCutout`, `cutoutDownloadBytes`, `installLockFile`, `workerLockOf` (this file); `takeEpisodeLock`, `releaseEpisodeLock` (`tool/detached.js`).
- Produces, in `tool/reel-kit-install.js`:
  - `pinnedDropOf(home, pin = PIN)` → `{ ok: true, kit, version, fingerprint, hyperframes, gsap, license }` or null: `kitDir(home, pin.version)` is a folder (no link), its licence (`pathsOf(home, pin, pin.version).license`) a file, and `manifestFingerprint(filesUnder(kit, { skip: <__pycache__ folders> }))` is `pin.fingerprint` (the kit stage's own look). `readDrop` is not used: it refuses a path inside `.toolchain`.
  - `reelKitToDo(home, { pin = PIN, mode = "installed", alive = isRunning } = {})` → null when `pinnedDropOf` is null or its plan is refused. Else `missing` is the plan's needed steps but `chrome` and `check` (both `here: () => false`, so `installPlan` marks them needed each time and the plan alone always finds work), and `ready` is `reelKitReady(home, { alive })`. `missing` empty and `ready` → null: Reel Kit is whole, its cutout among it (the cutout step's look is `cutoutReady`'s). Else `{ drop, plan, steps, cutoutOnly }`: `steps` is `missing`, or the `check` step alone when that is empty but Reel Kit is not ready (an install left half way, a check of another version); each `{ id, words, bytes }`, `bytes` its known download or null: `models`, the bytes of each pinned model with no file of its pinned size at its place; `cutout`, `cutoutDownloadBytes(pin)`, less the model's bytes when a file of its pinned size is where the cutout keeps it (`cutoutLayout(paths.cutout, pin).model`, which the stage copies); any other, null (the pin holds no size for it). `cutoutOnly`: `ready` and `missing` is the cutout alone.
  - `installPinned({ home, programs, started = () => {}, progress = () => {}, alive = isRunning, run, fetch, pin = PIN, mode = "installed" })` → `{ state: "none" | "busy" | "done" | "failed" }`, never throws: `reelKitToDo` null → `none`. `cutoutOnly` → `started(1)`, `progress({ step: "cutout", words, state: "running" })`, then `setUpCutout(home, { pin, fetch, run, alive })`: `done` or `fresh` → progress `done`, `done`; `skipped` → progress `skipped`, `busy`; `failed` → progress `failed`, `failed`. That path writes no install mark and runs neither Chrome's step nor Reel Kit's own render check. Otherwise: the install lock (`takeEpisodeLock(installLockFile(home), "reelkit setup", alive)`) or then the worker lock not taken → `busy`; else `started(plan.steps.length)`, then `runInstall({ home, drop, plan, programs, progress, run, fetch })`, `ok` → `done`, else `failed`; both locks let go in a `finally`.

- [ ] **Step 1: Write the failing test.** First `world()` and what it needs move from `tool/tests/reel-kit-install.test.js` into `tool/tests/reel-kit-world.js`, as they are, and that file imports them (its tests pass unchanged). Then `tool/tests/setup-reel-kit.test.js`, with the made-up kit, its pin (`w.pin`), its drop and its stand-in `run` and `fetch` from `world()`, the kit copied into `kitDir(home, w.pin.version)` with its licence where `pathsOf` names it, and `mode: "dev"` (installPlan takes a test's pin only on a dev Mac).
  ```js
  it("knows the pinned kit already on the Mac, by the kit stage's own look", () => {
    // pinnedDropOf(home, pin) → { ok: true, kit: kitDir(home, pin.version), … license }; a __pycache__ folder in the kit changes nothing
    // a changed file → null; no licence → null; kitDir a link → null; nothing there → null
  });
  it("says what each missing part downloads, where the pin knows it", () => {
    // the kit alone → steps include { id: "models", bytes: <the sum of w.pin's models' bytes> }, { id: "python", bytes: null }, { id: "cutout", bytes: cutoutDownloadBytes(w.pin) }, and neither "chrome" nor "check"
    // after a whole install with one model taken away → steps [{ id: "models", words: "Reel Kit's tracking and depth models", bytes: <that model's bytes> }], cutoutOnly false
    // after a whole install with the install mark written (installUnfinishedFile) → steps [{ id: "check", words: "Reel Kit's own check", bytes: null }]
  });
  it("does nothing on a Mac with no Reel Kit dropped in", async () => { /* installPinned → { state: "none" }; run and fetch never called; no lock file left */ });
  it("installs the pinned Reel Kit's Python world and models", async () => { /* stages missing → { state: "done" }; reelKitToDo afterwards null; the locks gone */ });
  it("a whole Reel Kit has nothing to do, though two of its steps are never here already", async () => {
    // after a whole install → reelKitToDo null; installPinned → { state: "none" }; run and fetch never called; no install mark written (installUnfinishedFile never there)
  });
  it("a Mac missing only its cutout sets up the cutout alone", async () => {
    // after a whole install, tools/cutout taken away → cutoutOnly true; installPinned → { state: "done" }; cutoutReady(home, w.pin);
    // no install mark at any time (the stand-in fetch looks), no setup.sh run, no "browser ensure"; started(1)
  });
  it("refuses a Reel Kit whose fingerprint is not the pin's", async () => { /* a changed kit → { state: "none" }, nothing run */ });
  it("Reel Kit in use on the Mac is left alone", async () => { /* the worker lock held by a live pid → { state: "busy" }, nothing run */ });
  it("a stage that fails leaves the version in use as it was", async () => { /* fetch fails for the models → { state: "failed" }; what was there is there */ });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/setup-reel-kit.test.js` fails: `pinnedDropOf` is not exported.
- [ ] **Step 3: Write the code.** As in Interfaces, with doc comments in the file's style; `reelKitToDo`'s says why `chrome` and `check` are left out.
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/setup-reel-kit.test.js tests/reel-kit-install.test.js`.
- [ ] **Step 5: Commit.** `git add tool/reel-kit-install.js tool/tests/reel-kit-world.js tool/tests/reel-kit-install.test.js tool/tests/setup-reel-kit.test.js`, then `git commit -m "feat(reel-kit): the pinned kit already on a Mac, and its install with nobody choosing a download" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 10: The setup engine installs Reel Kit, with a line on the Review page

**Files:**
- Modify: `tool/setup/install.js` (`grep -n "export const LABELS\|export async function stageChrome" tool/setup/install.js`), `tool/setup/protocol.js` (`grep -n "export const PARTS\|one of the seven" tool/setup/protocol.js`), `tool/setup/summary.js` (`grep -n "export function reviewSummary" tool/setup/summary.js`), `tool/setup/engine.js` (`grep -n "async function finish(\|async review(ctx, state)\|refreshReelKitPrograms = refreshReelKitHere,\|const NOTE = {\|fixed at version 1" tool/setup/engine.js`), `tool/tests/setup-harness.js` (`grep -n "export async function drive" tool/tests/setup-harness.js`), `tool/studio-app/dev/fake-engine.mjs` (`grep -n "^const LABELS\|^async function bars\|seven bars" tool/studio-app/dev/fake-engine.mjs`)
- Test: `tool/tests/setup-reel-kit.test.js`, `tool/tests/setup-protocol.test.js` (the `PARTS` pin and the test titled "one of the seven"), `tool/tests/setup-summary.test.js`, `tool/tests/setup-engine.test.js` ("a repair and an update": `grep -n "partsOf(events).keys()" tool/tests/setup-engine.test.js`), `tool/tests/studio-app-fake-engine.test.js` (`grep -n "PARTS\|seven bars" tool/tests/studio-app-fake-engine.test.js`). `tool/tests/setup-install.test.js`'s pin `Object.keys(LABELS)` equal to `PARTS` holds as it is, since both gain `reelkit` at the end.

**Interfaces:**
- Consumes: Task 9's `installPinned`, `reelKitToDo`; `findPrograms` (`tool/unedited.js`); `programHome` (`tool/home.js`).
- Produces:
  - `PARTS` gains `"reelkit"` at its end; `LABELS.reelkit = "Reel Kit"`. protocol.js's fault for an unknown part says `progress: part is not one of the protocol's parts` (no count). The shell needs no change: `State.take` keeps any part's bar in the order it comes (`grep -n "case .progress(let given)" tool/studio-app/Sources/State.swift`). engine.js's `refreshPart` comment drops "the protocol's parts are fixed at version 1": it sends no bar of its own.
  - The stand-in engine (`tool/studio-app/dev/fake-engine.mjs`), which keeps its own labels and bars: `LABELS.reelkit = "Reel Kit"`; its whole setup and its repair send a `reelkit` bar after the check's, and its update sends none, as the real engine's update never runs it; its "seven bars" become "eight bars" in its words.
  - `REEL_KIT_BUSY = "Reel Kit was in use on this Mac, so its setup is finished another time."` (an edit, a chat's install, the cutout or the programs' refresh, each holding Reel Kit's locks); `REEL_KIT_FAILED = "Reel Kit could not be finished on this Mac. The rest of BRIMM Video Studio is set up. Open BRIMM Video Studio and choose Repair to try Reel Kit again."` (both in `install.js`).
  - `stageReelKit({ home, tools, progress, load = () => import("../reel-kit-install.js") })` → `"none" | "skipped" | "done" | "failed"`, never throws. It takes no `signal` (Task 19 gave it one): it runs after `installerMayRun`, when a cancel is answered with the run's own outcome, so only the engine's end stops it; a log-out then leaves Reel Kit's install mark, which the next Repair or chat install clears. It sends nothing when `installPinned` says `none`. Otherwise its bar, part `reelkit`, label `LABELS.reelkit`: `running` with `done` 0 and `total` the count `installPinned` gives `started`, `done` one more at each step that ends `done`, `skipped` or `kept`; then `done`, or `skipped` with `REEL_KIT_BUSY`, or `failed` with `REEL_KIT_FAILED`. Its programs: `{ node: join(tools, "node"), npm: join(tools, "npm"), ffmpeg, ffprobe (findPrograms({ bin: tools, env: { HOME: programHome(home), PATH: "" } })), curl: "/usr/bin/curl", sh: "/bin/sh", tar: "/usr/bin/tar", unzip: "/usr/bin/ditto" }` (`reel-kit-commands.js`'s `programsOf`, from the app's tools).
  - `reviewSummary({ …, reelKit = null })`: when `reelKit` is `{ steps }` (`reelKitToDo`'s), a line after "HyperFrames tools": `line("Reel Kit", `Will be set up: ${parts}.`)`, `parts` each step's `words`, followed by ` (about ${Math.round(bytes / 1e6)} MB to download)` when its `bytes` are known, joined with ", " and a last " and ". Only what is missing is named, and only a size the pin knows is given.
  - The engine: `runSetup({ …, reelKit = { toDo: reelKitToDoHere, stage: stageReelKit } })`, `reelKitToDoHere(home)` loading `reel-kit-install.js` only when asked (as `refreshReelKitHere` does). The review step passes `reelKit: await ctx.reelKit.toDo(home)` (a throw counts as null). `finish`, for a `setup` or a `repair` only, right after `checkPart`: `const got = await ctx.reelKit.stage({ home, tools, progress: ctx.progress })`; `"failed"` adds the note `NOTE.reelKit` (= `REEL_KIT_FAILED`). An `update`, from the window, upkeep or the take-over, never runs it.
  - `drive(m, { …, reelKit })` in the harness, its default a stand-in that records calls and answers `toDo` null and `stage` `"none"`.

- [ ] **Step 1: Write the failing test.** In `setup-reel-kit.test.js` (the harness's `mac` and `drive`, as `setup-engine-reel-kit.test.js` uses them):
  ```js
  it("says the disk it takes on Review, before the yes", async () => {
    // reelKit.toDo → { steps: [{ id: "models", words: "Reel Kit's tracking and depth models", bytes: 120036738 }, { id: "whisper", words: "Reel Kit's transcription model", bytes: null },
    //   { id: "cutout", words: "Reel Kit's cutout model", bytes: 256093792 }] }: the review's lines include { label: "Reel Kit", value: "Will be set up: Reel Kit's tracking and depth models
    //   (about 120 MB to download), Reel Kit's transcription model and Reel Kit's cutout model (about 256 MB to download)." }
    // toDo → { steps: [the cutout alone, bytes 80096151] } → "Will be set up: Reel Kit's cutout model (about 80 MB to download)."; toDo → null: no "Reel Kit" line
  });
  it("installs it after the yes, after Studio Check, in a setup and a repair, and never in an update", async () => {
    // a setup and a repair call stage once each, after the check's bar; an update (and one with --from-upkeep) never calls it
  });
  it("its bar, and a failure that is a note, never the run's", async () => {
    // a stand-in load whose installPinned calls started(2), then progress for two steps ending done and skipped, and answers done → reelkit bars running 0/2, 1/2, 2/2, done; outcome "installed"
    // answers failed → the bar failed with REEL_KIT_FAILED, the done event's notes include it, code 0; busy → skipped with REEL_KIT_BUSY; none → no reelkit event at all
    // a stand-in that throws → "failed", code 0
  });
  ```
  `setup-protocol.test.js`: the `PARTS` pin gains `"reelkit"`, `eventFault({ ...progress, part: "reelkit" })` is `""`, and the title "one of the seven" becomes "one of the protocol's parts". `setup-summary.test.js`: the Reel Kit line with and without `reelKit`. `setup-engine.test.js`, "a repair and an update": the parts are `PARTS.filter((p) => p !== "reelkit")`, each done (the harness's Reel Kit answers none, and an update never runs it). `studio-app-fake-engine.test.js`: the whole scenario and the repair show `PARTS`, a `reelkit` bar among them (asserted by name, so the test fails before the stand-in changes; their titles say "the eight bars"); the update shows `PARTS.filter((p) => p !== "reelkit")`.
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/setup-reel-kit.test.js tests/setup-protocol.test.js tests/setup-summary.test.js tests/studio-app-fake-engine.test.js`: the new tests fail.
- [ ] **Step 3: Write the code.** As in Interfaces. `finish`'s doc comment names the part; `refreshPart`'s comment keeps its own rule (it sends no bar).
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/setup-reel-kit.test.js tests/setup-protocol.test.js tests/setup-summary.test.js tests/setup-engine.test.js tests/setup-engine-reel-kit.test.js tests/setup-engine-check.test.js tests/setup-install.test.js tests/studio-app-fake-engine.test.js` (on a Mac its shell part too).
- [ ] **Step 5: Commit.** `git add tool/setup/install.js tool/setup/protocol.js tool/setup/summary.js tool/setup/engine.js tool/tests/setup-harness.js tool/studio-app/dev/fake-engine.mjs tool/tests/setup-reel-kit.test.js tool/tests/setup-protocol.test.js tool/tests/setup-summary.test.js tool/tests/setup-engine.test.js tool/tests/studio-app-fake-engine.test.js`, then `git commit -m "feat(setup): install a pinned Reel Kit in a setup or a repair, saying the disk it takes on Review" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 11: The cutout, set up in upkeep's run once an update's outcome is recorded

Not in the engine's finish beside `refreshPart`, as first planned: there it held the engine and the one-run lock for up to thirty minutes after `done`, and upkeep records only once the engine has ended, so a log-out lost the record. Here, after `writeUpkeep`, it holds neither (Decided here 19).

**Files:**
- Modify: `tool/upkeep.js` (`grep -n "const result = await started\|export async function runDeps\|const loadRun" tool/upkeep.js`)
- Test: `tool/tests/upkeep.test.js` (its `world`, whose deps gain a `cutout` recorder that answers at once)

**Interfaces:**
- Consumes: `setUpCutout`, `reelKitReady` (`tool/reel-kit-install.js`, loaded only when called); `quietWhy` (`tool/busy.js`).
- Produces, in `tool/upkeep.js`:
  - `CUTOUT_TRIES = 12`, `CUTOUT_EVERY_MS = 5000`: the cutout waits at most a minute for a quiet Mac (the import the installer has just started is the usual reason it is not).
  - `export async function cutoutPart({ ready, quiet, setUp, wait, say })`, never throws: `await ready()` false (Reel Kit not set up whole: `reelKitReady`) → state `skipped`, with no wait; else up to `CUTOUT_TRIES` asks of `quiet()`, with `await wait(CUTOUT_EVERY_MS)` between; never "" → `skipped`; at the first "", `await setUp()`, its `state` when that is one of `fresh`, `skipped`, `done`, `failed`, else `failed` (a throw, a rejection or another value, as the engine's `refreshPart` counts them). It says `Reel Kit's cutout: <state>` once through `say`, and nothing else: never its why, never a path.
  - `decide`: right after a finish's result is written (`writeUpkeep(home, afterFinish(…))`), `if (result?.outcome === "updated") await deps.cutout();`, then `"none"` as before. A finish that ended any other way, a held finish, and every other run never call it.
  - `runDeps` gains `cutout: () => cutoutPart({ ready, quiet: () => quietWhy({ home, now: now() }), setUp, wait: (ms) => new Promise((done) => setTimeout(done, ms)), say: (line) => process.stderr.write(`${line}\n`) })`, its `ready` (`reelKitReady(home)`) and `setUp` (`setUpCutout(home)`, its default limit `CUTOUT_MS`) loading `reel-kit-install.js` only when called; a load that fails is a throw, so `failed`.
  - The engine has ended and holds nothing; upkeep holds no one-run lock here; `setUpCutout` takes Reel Kit's worker lock itself. A run with a home of its own never reaches it, since its finish gives `{ code: "busy" }`.

- [ ] **Step 1: Write the failing test.** In `tool/tests/upkeep.test.js`:
  ```js
  it("a finish that ends updated sets the cutout up after its outcome is recorded", async () => {
    // world({ setUp: 4, finish: async () => ({ outcome: "updated" }), cutout: a recorder that reads readUpkeep(home) when called }) →
    // cutout called once; the record it read already holds this finish's outcome for build 5 (afterFinish's); the run's line says next "none"
  });
  it("a finish that fails, a held finish and a run with no finish never set it up", async () => { /* finish → { code: "install" }; a held finish; setUp 5 → cutout never called */ });
  it("cutoutPart asks for Reel Kit set up whole, then a quiet Mac within a minute", async () => {
    // ready false → "skipped", quiet never asked, setUp never called, said ["Reel Kit's cutout: skipped"]
    // quiet answers ["x", "x", ""] → wait asked [5000, 5000], setUp once, said ["Reel Kit's cutout: fresh"]; quiet always "x" → wait asked eleven times, setUp never called, skipped
  });
  it("a cutout that throws, or says anything else, is written as failed, and only its state", async () => {
    // setUp throws with a path in its message → said ["Reel Kit's cutout: failed"], the path in no line; resolves { state: join(home, ".reel-kit") } → failed
  });
  it("the cutout runs after the record: the outcome is written before it starts", async () => {
    // a cutout that never resolves until the test lets it: readUpkeep(home).outcome is there before it resolves, and the run's line comes after
  });
  ```
- [ ] **Step 2: Run it and see it fail.** `cd tool && node --test tests/upkeep.test.js`: the new tests fail (`cutoutPart` is not exported, and `cutout` is never called).
- [ ] **Step 3: Write the code.** As in Interfaces. The doc comment says why it runs only here, after the record: 256 MB and up to thirty minutes must hold no person, no window, no engine and no one-run lock, and once the outcome is recorded a stop cannot change it; and why the gate is quiet, not idle (a chat that used Studio in the last ten minutes may start a Reel Kit edit, which the worker lock would refuse).
- [ ] **Step 4: Run it and see it pass.** `cd tool && node --test tests/upkeep.test.js tests/upkeep-record.test.js tests/reel-kit-install.test.js`.
- [ ] **Step 5: Commit.** `git add tool/upkeep.js tool/tests/upkeep.test.js`, then `git commit -m "feat(upkeep): an update upkeep finished sets up Reel Kit's cutout once its outcome is recorded, when the Mac is quiet" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 12: The documents of this phase

**Files:**
- Modify: `docs/superpowers/specs/2026-12-02-distribution-updates-and-checks-design.md` (section 8 and Trials 6, in dated brackets), `docs/setup/studio-app.md` ("A new Mac, or an older copy"), `docs/wiki/architecture.md`, `docs/wiki/data-model.md`, `docs/memory/decisions.md`, `tool/studio-app/README.md` (keep every sentence a test pins: `grep -rn "README" tool/tests`)

Done last, by one worker who reads the commits of Tasks 1 to 11: the install root and its files, the job's label, the result file's shape, the script's address named by its SHA-256 (in section 8's dated brackets, where the design names one `get-studio.sh`), the `reelkit` part, the cutout's rule, and each line of "Decided here" below with its reason, in `decisions.md` under "Distribution, updates and checks (2026-12-02)". `docs/setup/studio-app.md` says where the line comes from (the end of each release's run on the Mac Studio, carried by that release's by-hand page) and never holds a real line, since a real line carries the team, which the public repository never holds. Then `cd tool && node --test tests/old-installer-retired.test.js tests/install.test.js tests/setup-engine.test.js`, and commit with `git commit -m "docs: the take-over, get-studio.sh and Reel Kit in the install" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

---

## Trial 6 on Jason's MacBook (a by-hand page, not a worker's task)

Written as an artifact with release 2's by-hand page, after Jason's yes to release 2 and before it is published, and read back by the session (CLAUDE.md, every by-hand step). The MacBook runs release 1 by then (section 9 as corrected), with upkeep; the line is pasted soon after release 2 is published. If upkeep took release 2 first, the line still swaps an equal build, so the trial stands.

1. **Claude, on the Mac Studio:** from `ship.sh`'s lines just before its "Published" line, the early line (`--build <n> --updates early`), put on the page in a code block. Never pasted on the Mac Studio.
2. **Jason, on his MacBook:** the build in About BRIMM Video Studio (box). Leave its window open, to try the quit.
3. **Jason:** open Terminal, paste the line, press Return. Copy every line it prints into the box.
4. **Jason:** every question or notice macOS showed, word for word (box): App Management ("prevented from modifying apps"), Files and Folders (that BRIMM Video Studio "would like to access files in your Downloads folder", or on the Desktop: leave such a question unanswered until the line has printed its last line, then choose Allow), Automation, a background item. None is the hope.
5. **Jason:** Applications holds one BRIMM Video Studio, About says build n; the Trash holds the old one (box: yes or no, each).
6. **Claude, after:** `fleet.js` says Jason's MacBook is healthy on build n, `update` ok; the boxes read; findings into `docs/memory/gotchas.md`.

**If macOS refuses the swap**, the last line is `TAKE_OVER_SAY.refused`, word for word: `macOS did not let the new copy take the place of the old one, so the old one was left as it was. The way through: say "update Studio" in a chat on this Mac, then choose Install Update, then Install and Relaunch.` Jason follows it on the MacBook; the take-over stays in the release, and how Sallie's laptop then moves is his call (Decided here 21).

## Decided here, and Jason's to overturn

1. **The new copy starts as a launchd job of its own**: `launchctl bootstrap gui/<uid>` of `com.thebrimm.take-over.plist` in the install folder, `RunAtLoad`, no `KeepAlive`, booted out only once it has ended (a job still running a minute after its `END` line is left loaded, with the folder it runs from). Reason: macOS then counts it its own responsible process, as Sparkle's installer is, and a closed window or a timed-out wait can never stop a swap halfway.
2. **The script learns the outcome from a plain result file** (sentences, then `END <code>`), polled every 2 s for up to two hours, and leaves a running job alone at the limit: the job stays loaded and its download stays until it ends, and the next pasted line, which refuses while it runs, then boots it out and empties its folder. Reason: zsh reads lines with no node; the wait for a free Mac alone may be half an hour, and the finish a few minutes more.
3. **The Swift half only asks the other running copies to quit** (`NSRunningApplication.terminate()`, as a person's Quit): first before `begin`, then any copy not yet asked at each turn of its wait, within the same half hour, keeping the marker written; node does the rest in two runs, `begin` and `swap`, with the one-run lock taken in the Swift program's name (`--holder`). Reason: only an app sees and quits running applications; a window at a setup question holds the one-run lock, so it must be asked before `begin` waits for it; a lock in node's own name would lapse between the two runs. The cost: a line then refused (a development Mac, a step down) has closed a window for nothing, and a window opened during `begin`'s wait whose setup or Repair takes the lock is asked only once `begin` ends, which gives up at the half hour.
4. **Copies are found by Spotlight's bundle-identifier query in the four places, plus a listing of the two Applications folders for names holding "BRIMM"; Downloads and the Desktop only by Spotlight, and only at their top.** Reason: macOS guards those two folders and a listing would ask; a renamed copy elsewhere is left as any other place is. A read or a move there may still make macOS ask (Trial 6, step 4), so the read has a 10-second limit and the move, after the finish, a program of its own with a 30-second limit: an unanswered question holds nothing up, and the copy is left. Spotlight may not name such a copy to an app without access; it is left too.
5. **A copy is Studio's by `CFBundleIdentifier`, read with `plutil`.** One whose Info.plist cannot be read is left alone; one whose `CFBundleVersion` is not a whole number counts as older than any build and is replaced or Trashed. Reason: every build Studio has made carries a whole `CFBundleVersion`, so such a copy is broken.
6. **An equal build is taken over all the same; only a lower one stops.** Reason: the line then mends a damaged copy and finishes an unfinished one, and Trial 6 stands even if upkeep took release 2 first.
7. **The swap copies first** (`ditto` to `.BRIMM Video Studio.app.new`), then renames the old aside (`.old`), renames the new over, then Trashes the old; each failure puts back what it moved and removes only its own `.new`; the next run mends a half swap. Reason: the Mac is without a copy in place only between two renames in one folder. Should the put-back itself be refused, or the power go between the two renames, nothing is at `BRIMM Video Studio.app` and the jobs' program is missing until the line is pasted again, which puts the old copy back first; no job is started by the take-over meanwhile.
8. **The Trash is a rename into `~/.Trash` under a free name** (`BRIMM Video Studio 2.app`, …), a name already taken there passed over by the rename's own error, since macOS shields the Trash and nothing looks first; never a copy and delete across disks. A Trash that fails leaves the swapped-out copy hidden in Applications (`.old`) and says so; the next run Trashes it, or sets it aside under a free hidden name (`.BRIMM Video Studio.app.old 2`, …) so that it never blocks a swap, and tries those again each run. Reason: no Finder and no AppleScript, and nothing deleted outright; macOS's Put Back is not offered.
9. **The take-over waits while a marker it did not write is live, upkeep's note is fresh or upkeep's job is running, and looks at the last two once more after it takes the lock**, letting the lock go again for them. Reason: booting upkeep out mid-download would let Sparkle install under the swap; the note is fresh for five minutes while a download may last thirty; and an upkeep run that chose an update just before the take-over's marker was written writes its note after the take-over's first look.
10. **The old jobs are booted out only on a Mac set up from the app, and only just before the swap** (in `swap`, after its last wait and checks, not in `begin`); a Mac set up from a checkout or never set up keeps its jobs and gets the new copy's window. Reason: those jobs do not run a copy of the app; and while the other copies quit, the marker and the lock already keep imports and upkeep from starting, so a crash then leaves the jobs loaded, not unloaded until the next log-in.
11. **`--updates early` is written only where there are settings** (installed or takeover). Reason: settings.js refuses a file with no Mac and no folder; a new Mac is set to early after its setup.
12. **A finish that fails after a good swap bootstraps the old jobs' files again** and says to open the app once; a swap whose put-back failed starts none. Their program is always there: the target is the copy the settings name when it is in one of the two Applications folders, so the jobs' program is the copy replaced, and a copy the settings name anywhere else is Trashed only after a finish that ends well. Reason: the window's own update then finishes it, and a beta.4 Mac has no upkeep agent to.
13. **get-studio.sh removes the build's download once the job has ended; the take-over removes only other builds' leftovers.** Reason: the take-over runs from inside it.
14. **The script's own step-down check reads only the two Applications folders**; the take-over's is the rule. Reason: no download for nothing, and no listing of a guarded folder from Terminal.
15. **ship.sh puts get-studio.sh at an address named by its own SHA-256** (`get-studio/<sha256>.sh`, in place of section 8's one `get-studio.sh`), before the appcast and only when it is not there already, and prints both lines (proven, and the MacBook's early) just before its "Published" line, with that SHA-256 and the team read from the built app's signature. Reason: no script is ever put over one a line already names, so a release that stops after the put, or a later one, never breaks a line handed out before; the team never enters the repository. An older line runs its own script, which still takes the newest proven build; when a fix to the script must reach Macs, Jason hands out the new line.
16. **`LAUNCH_WORDS` gains `--take-over`**, so `--commit` can no longer undo to a commit from before this phase. Reason: such a build ends at once under the line. Jason may prefer to leave it out and accept a line that fails for an undone release.
17. **`stageReelKit` runs only in a setup or a repair from the window, after Studio Check, as the progress part `reelkit`** (a protocol 1 word, as `check` was), and only for what is missing. Reason: what it may download (Python, its packages, the transcription model, the models, the cutout: a gigabyte or more) and Reel Kit's own render check should not start with nobody there, and an update holds its window or upkeep's run, and the one-run lock, until it ends; Studio is whole without Reel Kit. A Repair has no Review page, so it downloads what is missing with no line before it. The window's quit no longer waits once the check's bar has come. A log-out mid-way leaves Reel Kit's install mark, as a stopped chat install does, which the next Repair or chat install clears; a Mac missing only its cutout gets the cutout's own stage, which leaves none.
18. **The Review line names each part of Reel Kit that is missing, with the size of its download where the pin knows it** (the tracking and depth models, and the cutout, each counted only for what is not already there). Python, its packages and the transcription model are named with no size, since the pin holds none for them; Chrome and Reel Kit's own check, which run each time, are not named but when the check is all there is to do.
19. **The cutout is set up in upkeep's own run, right after a finish that ended `updated` is recorded, when Reel Kit is set up whole (`reelKitReady`) and the Mac is quiet (`quietWhy`) within a minute**; never in the engine, a window's update, a repair, a setup or the take-over's finish. Reason: 256 MB and up to thirty minutes must hold no person, no window, no engine and no one-run lock, and once the outcome is recorded a stop cannot change it; quiet, since a chat that used Studio in the last ten minutes may start a Reel Kit edit. While it runs: upkeep's job stays at work (no other upkeep run; a pasted line waits); `setUpCutout` holds Reel Kit's worker lock, so a Reel Kit edit is refused and idle-why says a Reel Kit edit is at work (Check for Updates waits on that line, Uninstall is refused with it, a Repair's installer waits for it); a log-out stops it safely, and the next update's finish tries again. A Mac missing only its cutout also gets it from a chat's Reel Kit install or a Repair; trying it at any quiet upkeep run is one change in `decide`.
20. **The take-over waits for an idle Mac, not a quiet one**, as section 8 says. A chat that used Studio in the last ten minutes is told the Mac is being updated while the line works (the marker), and keeps the old skill until a new chat. Reason: the line was pasted by a person who means it now, and waiting for quiet would add up to ten minutes after any chat's command. Goal 6 ("nothing is installed while … a chat is using Studio") would rather wait: one change in `waitForQuiet`.
21. **If macOS refuses the swap on Jason's MacBook, how Sallie's laptop moves is Jason's call then**: by the same line, whose refusal changes nothing and names the way through, or by "update Studio" in her own chat, which she was told not to say until he says so (section 9). Jason does not have her laptop, so either reaches her through him.
22. **The cutout's state is not in the status file in this phase.** A check of it changes the status's schema (`CHECKS`) and `fleet.js`'s verdicts. Its record is `Reel Kit's cutout: <state>` in upkeep's log on that Mac, and `cutoutReady` is there for a later check.

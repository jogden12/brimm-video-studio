# Distribution, updates and checks (build plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. This file is the index: each phase has a plan of its own, whose steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A release of BRIMM Video Studio costs Jason one yes, each laptop updates itself when it is quiet and says how it stands, and nobody pastes a command to find out.

**Architecture:** The app, its zip on the update host and Sparkle stay. Around them: one release command on the Mac Studio (`ship.sh`), a channel that belongs to each Mac and each release and no longer to the version, a self-check each Mac runs and writes to a codes-only status file in the shared BRIMM Video folder, a reader for those files on the Mac Studio (`fleet.js`), and a second launch agent (`--upkeep`) that finishes updates with no window, runs the daily check and takes updates when the Mac is quiet. Every decision is in node, where the tests are; the Swift half of upkeep is only the updater's step.

**Tech Stack:** Node 22 or later, ES modules, `node:test`, no packages. zsh for the scripts. Swift (language mode 5, macOS 13 APIs, Foundation, AppKit, Sparkle 2.10.1) compiled by `swiftc` from the Command Line Tools. `git`, `plutil`, `ditto`, `xattr`, `codesign`, `spctl`, `syspolicy_check`, `gktool`, `xcrun notarytool`, `xcrun stapler`, `cf`, `curl`, `launchctl` on macOS, each a stand-in in the tests.

**Spec:** `docs/superpowers/specs/2026-12-02-distribution-updates-and-checks-design.md`. Executors read it with the phase's plan.

## The phases

Built in this order, each on top of the one before, on one branch. Each phase ends with the whole suite passing (`cd tool && node --test`).

| Phase | Plan | What it gives |
| --- | --- | --- |
| 1 | `2026-12-02-distribution-phase-1-releases-and-channels-plan.md` | `ship.sh`, `shipped.json`, the vendored programs' pin, promotion and its gates, each Mac's `updates`, the channel no longer the version's, the feed that cannot be moved |
| 2 | `2026-12-02-distribution-phase-2-studio-check-plan.md` | `health.js`, the guard's canned cases, the pipeline check, the status file, `fleet.js` and its list, promotion asking the early Mac's status, the engine's `check` part |
| 3 | `2026-12-02-distribution-phase-3-upkeep-and-silent-updates-plan.md` | `--upkeep`, the second agent, quiet, the one-run lock, the windowless updater, the window that does not open during an update, her folder's files written whole, the words that change |
| 4 | this file, "Phase 4" below | CLAUDE.md, the decisions, the README, the wiki, the earlier design's corrections, the new setup document |

No release is made, nothing is merged or pushed, and nothing is installed or loaded on any Mac, by this plan. Those wait for Jason's yes.

## Global Constraints

Every task of every phase includes these.

- Write the failing test first, then the code. Run one file while working (`cd tool && node --test tests/<file>`). Never run the whole suite from a task: the coordinator does, at the end of each phase.
- Node 22 or later, and no packages. No Xcode project, no Swift package, no macro. Only macOS 13 APIs. Every compile of the app's Swift uses `swiftc -O -swift-version 5 -target arm64-apple-macos13.0 -module-cache-path <folder>`; a typecheck swaps `-O` for `-typecheck`.
- **Nothing is installed, signed with the Developer ID, sent to Apple, published, or loaded into launchd by a test or by a worker.** Tests reach `codesign`, `security`, `xcrun`, `spctl`, `syspolicy_check`, `gktool`, `curl`, `launchctl`, `cf`, `git fetch`, `generate_appcast`, `ffmpeg`, `ffprobe`, `whisper-cli`, `say` and `claude` only as stand-ins that write `name args` into a `ran` file and print what the real one would. `ship.sh`, `build-app.sh`, `release.sh` and `install.sh` are run by a worker only with `--print` or inside a test's made-up world.
- **No test starts Sparkle, reaches the network or asks the keychain.** No test runs a program that is inside an app bundle a test built.
- **Each piece keeps its decisions in plain node that runs on Linux**, since CI runs the suite on ubuntu with a five-minute limit. A test that starts zsh, or needs a Mac's programs, skips itself off darwin and says why, as `tool/tests/studio-app-release.test.js:22` and `tool/tests/install.test.js:24` do. A test that needs the Command Line Tools asks `hasXcodeTools()` (`tool/helpers.js`).
- No test writes outside a folder made for it. A test's home is a new folder, never this Mac's home, and never a drop folder. No script writes into a watched folder, a drop folder or Dropbox (`refuse_watched`, `tool/studio-app/common.zsh`).
- **The update key's private half never appears** in a file, a script's output, a test or chat. No script runs `generate_keys` at all after Phase 1.
- **The lock is not changed.** No task edits `tool/studio/guard.sh`, `tool/studio/guard.mjs`, `tool/open-lock.js`, `tool/held.js` or `tool/loosened.js`, or changes the text `studioFiles` gives for her folder's `.claude/settings.json`. Phase 3 changes how `writeStudio` writes (a temp name, then a rename) and the skill's words about updates, and nothing else of `tool/studio.js` or `tool/studio/`.
- **The BRIMM Ops contract.** Do not change `tool/shared/`, `lib.js`, `run.js`, `guide.js`, `guide-note.js`, `handoff.js`, `handoff-v2.js` or the hand-off fixtures. `contract.test.js` passes with the same hashes. The skill's "Jason has a newer BRIMM Video Studio" line is kept word for word.
- **Commands stay compatible**: no `edit.js` command or flag, and no `unedited.js` argument, is removed or renamed.
- **The protocol stays version 1.** Its changes are a new word in a status's summary (`updates`, Phase 1), a new progress part (`check`, Phase 2) and a new option (`--from-upkeep`, Phase 3). The shell and the engine always come from one bundle.
- **The shell never reads the settings.** It learns what this Mac needs from `--run status`, and in upkeep from `upkeep.js`'s one line.
- The labels are `com.thebrimm.unedited`, `com.thebrimm.claude-check` and, from Phase 3, `com.thebrimm.upkeep`.
- Words a person reads say "BRIMM Video Studio", never "node", "Terminal", "engine" or "Sparkle". A line a person or a status file may read never names an episode's folder, a video's file, a client or an email. Sentences given in full in a plan are used exactly.
- The app's sources never log: no `print(`, `NSLog`, `os_log`, `Logger(` or `dump(` in `tool/studio-app/Sources/`.
- Only `SparkleUpdater.swift` names Sparkle's types, inside `#if canImport(Sparkle)`, and both halves of the file have the same members.
- Never read a `.env` file.
- Comments are plain, full-sentence English, as in the rest of `tool/`. British spelling in documents.
- The repo is public: no account label, no private path, no client's name and no team ID in a committed file. The update key's public half is public and is committed.
- **Another worker may be at work in this same checkout on other files.** Touch only the files your task names. Stage files by name, never `git add -A` or `git add .`. Never stash, reset, restore, check out or clean. If `git commit` says the index is locked, wait five seconds and try again. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Use paths relative to this checkout's root. Never name or `cd` to another checkout of the repository.
- **How git is run here.** This checkout is a worktree whose session checks every shell command that names git. Run each git command as one plain command of its own, from the checkout's root: no `cd … &&` before it, no `&&`, `;` or pipe after it, no `$(…)` and no heredoc in it. A commit message is given with `-m` flags on one line, the second being the Co-Authored-By line. A command the session refuses is split, never worked around. (Tests may run git themselves, inside their own temporary repositories: that is not checked.)
- Line numbers in the plans are as of commit 86a1422. Find each by the grep given.

## The names the phases share

A task's worker sees only its own plan. These are the names and shapes one phase makes and another uses. They are fixed here; a phase's plan repeats the ones it touches.

**Phase 1 makes**

- `tool/settings.js`: the setting `updates`, kept only as `"early"` or `"proven"`. `export const updatesOf = (settings) => (settings?.updates === "early" ? "early" : "proven")`. `settings.js set --updates early|proven`.
- The engine's status summary carries `updates: "early" | "proven"`. In Swift, `allowedChannels(updates: String) -> [String]` gives `["beta"]` for `"early"` and `[]` for anything else.
- `tool/update-check.js`: `checkForUpdate({ build, home, now, updates, maxAgeMs, fetch, timeoutMs, system })`, where `updates` is what `updatesOf` gives and `maxAgeMs` defaults to `UPDATE_EVERY_MS`.
- `tool/studio-app/ship.sh` and `tool/studio-app/ship.js`. The releases folder holds `shipped.json`:
  ```json
  { "version": 1, "releases": [ { "build": 5, "app": "1.0.0", "commit": "<40 hex>", "zip": "BRIMM-Video-Studio-1.0.0.zip", "sha256": "<64 hex>", "published": "2026-12-05T14:03:22.000Z", "promoted": null, "flags": [] } ] }
  ```
- `tool/studio-app/ship.js` holds the release's decisions, among them `LAUNCH_WORDS` (`["--agent"]`; Phase 3 adds `"--upkeep"`), `readShipped(file)` and `releaseOf(shipped, build)`.
- `ship.sh --promote <build>` asks `node tool/studio-app/fleet.js canary --build <n> --commit <40 hex> --published <ISO time> --releases <folder>`. Exit 0 means an early Mac has proved the build; exit 1 means not, with the reason on stdout. Until Phase 2 adds `fleet.js`, `--promote` refuses without `--without-canary` (`noFleet`). From Phase 2 on every checkout has `fleet.js`, `noFleet` is removed, and a `fleet.js` that is missing counts as not proved: `fleet.js could not be asked.`

**Phase 2 makes**

- `tool/settings.js`: `studioStatusFolder(root)`, which is `join(root, ".studio-status")`, and `statusFileName(machine)`, the Mac's name in lower case with each run of characters outside `a-z0-9` turned into one `-`, trimmed of `-`, plus `.json`, and `mac-<first 12 hex of the SHA-256 of the name>.json` when nothing is left.
- `tool/health-status.js`: `STATUS_SCHEMA = 1`, `CHECKS` (the checks' names in order), `CODES` (each check's closed list of failure codes; `update`'s holds `older` from this phase on), `SKIPS`, `statusFault(status)` (the reason a status will not do, or `""`), `localStatusFile(home)`.
- `tool/health.js`: `runHealth({ home, app, tools, build, now, deps })` gives a status object; `writeStatus(status, { home })` gives `{ local, shared }`, `shared` one of `written`, `unchanged`, `refused`, `no-root`, `in-drop`, `failed`; `studioCheck({ home, app, tools, build, now })` runs the check and writes the status; `node health.js run [--print]`.
- `tool/health-guard.js` (the canned guard cases and their runner) and `tool/health-pipeline.js` (the pipeline check).
- The engine's `finish` runs Studio Check as the progress part `check`.
- `tool/studio-app/fleet.js`: `node fleet.js [--json]`, `node fleet.js canary …` as above. Its list is `fleet.json` in the releases folder: `{ "version": 1, "macs": [ { "machine": "Jason's MacBook", "updates": "early" } ] }`.

**Phase 3 makes**

- `tool/busy.js`: `noteChat({ home, now })`, `quietWhy({ home, now, … })`, `CHAT_QUIET_MS = 600000`.
- `tool/run-lock.js`: the one-run lock.
- `tool/upkeep.js`: `node upkeep.js` prints exactly one JSON line, `{"next":"none"|"update"|"again","updates":"early"|"proven"}`, and ends with 0. `node upkeep.js begin`, `handed` and `ended --code <code>` keep the marker, the note and the update's outcome for the Swift half, which writes no file itself.
- `tool/install.sh`: `UPKEEP_LABEL="com.thebrimm.upkeep"`, `upkeep_agent`, `--from-upkeep`. `tool/setup/engine.js`: `--from-upkeep`, only with `--run update`.
- The check `upkeep`, after `job` in `CHECKS`, and the `update` check's codes `not-installed`, `needs-person` and `timeout`.
- Swift: `Launch.upkeep`; `launchOf` ends the program for an unknown word that starts with `--`; `Upkeep.swift` (Foundation only, in studio-check's `SOURCE_NAMES`); the windowless updater in `SparkleUpdater.swift`, run by `UpkeepMain.swift` as a plain program with a run loop and no application object.

## For the coordinator

- Phases 2 and 3 reach the Macs in one release: a status file whose checks are another build's is unreadable to `fleet.js`.
- Phase 3's Task 12, Step 6 (the notice seen by eye) is not a worker's step. It is one line of the by-hand page for the bridge, when Jason is at his MacBook.
- Release 1's by-hand page (an artifact, written with release 1 and not by a worker) has, before `ship.sh --version`, the step where Jason tells Sallie not to say "update Studio", nor to install an update in BRIMM Video Studio's own window, and to let the "A newer BRIMM Video Studio is ready" line go by, until he says so. Her 1.0.0-beta.4 offers her every release at the start of each chat (`docs/setup/studio-app.md`, "Until her laptop moves, Sallie waits for Jason's word"). [2 December, whole-branch review.]
- `fleet.js` does not yet say that the Claude app's own Claude Code changed since the last by-hand pass (the design's section 10): `shipped.json` holds no such record. It is left for a later change.

## Phase 4: the documents and rules

Done last, in one task, by a worker who reads the design's sections 11 and 12 and the three phases' commits.

- [ ] `CLAUDE.md`: the four additions of the design's section 11, word for word, and in "Stack" the second launch agent, `com.thebrimm.upkeep`.
- [ ] `docs/memory/decisions.md`: a new section, "Distribution, updates and checks (2026-12-02)", with the decisions of the design's "Decided for Jason" and the reason for each; lines 50 and 57 corrected in place with a dated bracket.
- [ ] `docs/memory/gotchas.md`: the trials' findings that a builder would otherwise meet again (the block that installs at once always relaunches; an update installs when the process ends; `generate_appcast --channel` tags only new builds; a job that boots itself out never loads itself again; the installer waits for the first running copy).
- [ ] `docs/memory/progress.md`: what is built, what waits for Jason's yes, and the bridge's four steps.
- [ ] `tool/studio-app/README.md`: the order of a release becomes `ship.sh`; keep every sentence a test pins (find them with `grep -rn "README" tool/tests`).
- [ ] `docs/wiki/architecture.md`, `docs/wiki/macs.md`, `docs/wiki/data-model.md`: upkeep, the status file and its place, `shipped.json`, `fleet.json`, each Mac's `updates`.
- [ ] `docs/superpowers/specs/2026-11-09-studio-mac-app-design.md`, section 5, and `docs/superpowers/plans/2026-11-09-studio-mac-app-phase-8-plan.md`, lines 48 and "Open for Jason" 1 and 3: corrected in place in dated brackets, "(2 December: …)".
- [ ] `docs/setup/studio-app.md`: the new, short setup document. `docs/setup/sallies-laptop.md` is left as it is.
- [ ] Run `cd tool && node --test tests/old-installer-retired.test.js tests/install.test.js tests/edit.test.js tests/unedited.test.js tests/settings.test.js tests/edit-update.test.js` and see them pass, then commit.

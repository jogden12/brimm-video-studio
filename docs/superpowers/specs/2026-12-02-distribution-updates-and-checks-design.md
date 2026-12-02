# Distribution, updates and checks: design

- **Status:** approved. Jason approved the direction on 2026-12-02 ("Yes, write it up") and then the design ("consider the design approved and move forward with design and writing code"). Nothing of it is built yet.
- **Date:** 2 December 2026.
- **Source:** the evening of 1 December at Sallie's laptop, and what was read and tried that night: eight research reports, four competing designs, three reviews of them, a critic, six readings of the code and three trials. The build plan is `docs/superpowers/plans/2026-12-02-distribution-updates-and-checks-plan.md`.

## Why

The app works. What surrounds it does not. On 1 December Jason sat at Sallie's laptop to move it to the Mac app, and it took the evening: a pre-check of 15 steps, a takeover check of 29, macOS's "is damaged and can't be opened" on the first unzipped copy, a check to find out why, and more checks still queued.

Counted from the Mac App By-Hand Checks page:

- 47 checks, 360 steps and 263 answer boxes since Phase 5.
- The two laptops' moves: 103 steps for the MacBook and 86 for Sallie's laptop.
- About 66 of those steps were a command pasted into Terminal whose output Jason typed back. Software could have read every one of them.
- About 28 steps of each install exist only because the app comes as a zip from a browser: the unzip, macOS's first-open check, the move to Applications, the copies left in Downloads.
- A release, as Phase 8 planned it, is about 12 release steps and about 37 rollout steps (check 43).

Most of that cost is policy and habit, not code. The setup engine already checks the copy, its signature, Claude Code and the background job by itself (`tool/setup/checks.js:41-58`, `tool/install.sh:1235-1270`). The steps were there because Claude, on the Mac Studio, cannot see a laptop, so every fact came through Jason's hands.

## What Jason decided

- 1 December, at step 24 of 29: "THIS IS FUCKING RIDICULOUS!! installing a glorified folder picker and basic app bundle shouldnt be this hard".
- 1 December: "there has to be a better way to distribute, update and install this relatively simple app. figure it out and let me know".
- 2 December, to the recommendation (keep the app and its updater; a one-command release, an app that checks itself and reports, silent updates with his MacBook first, a one-line installer later): "Yes, write it up".
- 2 December: "consider the design approved and move forward with design and writing code".

## Goals

1. A release costs Jason one yes.
2. He never again pastes a command to read a Mac's state, and never types its output back.
3. Sallie does nothing for an update, and sees nothing.
4. A new Mac costs one pasted line, then the setup window, then only what macOS and the sign-ins themselves ask.
5. When something is wrong on a laptop, Claude on the Mac Studio can say what, from what that Mac reported, and Jason hears of it without asking.
6. Nothing is installed while a video is being taken in or a chat is using Studio.

## Non-goals

- Remote access to the laptops, and device management. Both were weighed and turned down (Approaches).
- A second update system beside Sparkle.
- Signing in CI, or a virtual Mac to test installs in.
- Any change to the lock's own code. `tool/studio/guard.sh`, `guard.mjs`, `tool/open-lock.js`, `tool/held.js` and the settings her folder gets are not touched.
- An install for strangers. The BRIMM's three Macs are the fleet.

## Anti-goals

- A laptop that is broken or behind, and nobody hears of it.
- An update that lands in the middle of an import, or changes Studio under a chat that is using it.
- A status file that carries a client's name, an episode's name, a path, an email or a line of a log.
- A release that needs Jason at a laptop.
- Anything that sends, posts or publishes on Studio's behalf. An update feed and a status file are neither.

## Constraints

From CLAUDE.md and the code:

- "Nothing is installed on a Mac, and no launch agent is added or changed, without Jason's yes in chat first." This design keeps the rule and says what a release's yes covers (section 11).
- "Write a failing test first, then the code." No test calls the real `claude` program, the HyperFrames app, Apple's notary service, the keychain or Cloudflare: a stand-in says what each would print, as `tool/tests/studio-app-release.test.js:223-320` does today.
- The Mac Studio is the development Mac. It runs Studio from the git checkout, is marked `"mode": "dev"`, and the app refuses to take it over. Nothing here changes how it runs. Releases are made there, because the Developer ID identity, the notary profile and the update key are in its keychain and never leave it.
- The update key, the signing identity and the notary sign-in are never printed, never put in the repository, and never put in Dropbox.
- Words a person reads never say "node", "Terminal", "engine" or "Sparkle" (Phase 8 plan, line 26).
- The contract with BRIMM Ops is not touched: `tool/handoff-v2.js`, `tool/handoff.js`, `tool/guide.js`, `tool/guide-note.js`, `tool/shared/`, `tool/lib.js`, `tool/run.js`, the fixtures and `madeBy`.
- Nothing but a person makes the BRIMM Video folder (gotcha 66). Code checks `rootGone` (`tool/settings.js:59-65`) before it makes anything inside it.
- A line a person or a file may read never names an episode's folder (`tool/busy.js:7`).
- Sparkle 2.10.1 is pinned (`tool/studio-app/sparkle.pin.json`), and `SparkleUpdater.swift` is the one file that names it (`tool/tests/studio-app-model.test.js`).

## Approaches

Four designs were written from different starting points and attacked by three reviewers: one on whether it works on macOS 26 and 27 with Sparkle 2.10, one on security and privacy, one on what one fed-up maintainer then owns.

1. **Keep the app and Sparkle; automate what surrounds them.** One release command, an app that checks itself and reports, silent updates gated on the Mac being idle, the MacBook first. It adds no way into a laptop and no new trust. Its cost is one new background job and a windowless update path that must be tried on a real Mac. **Picked.**
2. **Give Claude hands on the laptops** (Remote Login over a private network, pushes from the Mac Studio). Turned down. Since macOS 13 only software of the same team may replace an app's bundle, so a push that swaps the app over SSH is likely refused, with nobody at the screen to allow it. It also opens Remote Login on the laptop that holds client sessions, and a new Mac would need five actions that are not macOS's own.
3. **A small notarized shell, with Studio's JavaScript delivered apart from it.** Turned down. It is a second update system to own for years, most releases would then rest on one key with no notarization, and a signature check at every guard call would make the lock fragile.
4. **Subtract.** Change Sparkle's switches, write one script, stop most checks. Most of this design is that one. On its own it leaned on opening the window app hidden once a day, which shows in the Dock, and on a person opening the app to finish an update.

Also weighed and turned down:

- **Device management.** Apple Business is free since April 2026, but it needs a business account and a Managed Apple Account on her laptop, returns no output from a Mac, and macOS 27 is cutting back the pre-approvals that would justify it. Mosyle's free tier would give a vendor root on her laptop.
- **An installer package.** It installs as root, and Sparkle then asks for a password at every update.
- **Signing in GitHub Actions.** The keys would sit in repository secrets, and required reviewers for a private repository need GitHub Enterprise.
- **Doing all the work on the Mac Studio.** Client recordings would leave her laptop.
- **A `claude -p` probe of the lock.** It tests the command-line Claude Code, and Sallie uses the Claude app's own copy; the model may not attempt the call; it leaves a chat under her account. It proves too little.

## The design

Four pieces, in the order they are built. The first three are built now. The fourth waits for the first new Mac.

### 1. One command for a release: `ship.sh`

`tool/studio-app/ship.sh` is the whole release. Claude runs it on the Mac Studio on Jason's yes for that release. It calls `build-app.sh` and `release.sh`, which keep their flags and their tests, and adds what was by hand.

`ship.sh --version <v> [--print]` does, in order, and stops at the first step that fails, saying which:

1. **A clean source.** It fetches `origin/main` and builds from that commit in a worktree of its own, under the builds folder. The Mac Studio's live checkout is not touched and need not be pulled for a release. `--commit <commit>` releases an earlier commit of `origin/main` instead, which is how a bad release is undone (below).
2. **The tests.** `node --test` in that worktree. All must pass.
3. **The number.** The build number is the feed's newest plus one. The local appcast and the live feed must agree on the newest, or it stops.
4. **Build and sign**, with `build-app.sh --sign`.
5. **Notarize, staple, zip again.** `xcrun notarytool submit … --keychain-profile "BRIMM notary" --wait`, with a time limit. On a rejection it prints what `notarytool log` says and stops. Then `stapler staple`, the same `ditto` zip again, and `stapler validate`. These are the lines `build-app.sh:243-250` only prints today.
6. **As a Mac would meet it.** It unzips a copy marked as a download (`com.apple.quarantine`) with `ditto` and asks of it: `codesign --verify --deep --strict`, `spctl -a -t exec -vv` (which must say `Notarized Developer ID`), `syspolicy_check distribution`, and that it holds as many files and links as the app that was built.
7. **The appcast**, with `release.sh`. Every release is tagged for the early channel (section 2). All of `release.sh`'s refusals stand.
8. **Publish.** Each file goes up with `cf r2 objects put`, the lines `release.sh:197-213` only prints today, in the same order: the zip and the small updates first, the appcast last. After each put it downloads the file and compares its SHA-256 with the local one. A put that fails, or a file that comes back different, stops the run before the appcast is put, so a Mac never sees a release whose files are not all there.
9. **The record.** It writes the release into `shipped.json` in the releases folder: build, version, commit, the zip's SHA-256, and when it was published.

`ship.sh --promote <build> [--print]` moves a published build to every Mac (section 2).

- `--print` says what a run would do and changes nothing, signs nothing and sends nothing, as every script here does.
- **Where things are.** The builds folder, the releases folder, the vendor folder and Sparkle's archive are options with defaults, the places they have on the Mac Studio today (`~/BRIMM Video Work/App builds`, `~/BRIMM Video Work/App releases`, `/Users/Shared/brimm-studio-vendor/vendor`, `~/Library/Caches/brimm-studio-app/sparkle/Sparkle-2.10.1.tar.xz`).
- **A step that waits.** A keychain question on the Mac Studio's screen would hold a step for ever with nobody there. Each step has a time limit, and a step that runs out says that a question may be waiting on the Mac Studio's screen.
- **Undoing a release.** Sparkle never installs an older build. A bad release is undone by releasing the last good commit again as the next build: `ship.sh --version <next> --commit <good commit>`. One yes.
- **What is removed.** The notarizing lines `build-app.sh` prints, and the publishing lines `release.sh` prints, become what `ship.sh` runs. `build-app.sh` and `release.sh` still work alone, for a build that is not released.

### 2. Early and proven: which Mac takes a release when

Today a build's channel is baked into it: a version with a pre-release part is a beta build, on the beta channel, and only such a version is (`tool/studio-app/build-info.js:38`, `tool/studio-app/release.js:88,114`, `tool/update-check.js:103-112`, `tool/studio-app/Sources/Updates.swift:124-129`). Both laptops run beta builds, so a release reaches both at once.

The channel becomes a matter of each Mac, and of each release, and no longer of the version:

- **Each Mac says how it takes new versions**, in its own settings: `updates: "early"`, or nothing, which means proven. An early Mac takes a release as soon as it is published. A proven Mac takes it once it has been promoted. Jason's MacBook is early. Sallie's laptop is proven.
- **Every release is published early.** Its item in the appcast carries `<sparkle:channel>beta</sparkle:channel>`. The tag keeps the name `beta`, since the builds on both laptops today already speak it.
- **Promoting a release takes that tag off its item.** A Mac on the proven channel then sees it.
- **The version says nothing about the channel.** The rule that pairs a pre-release version with the beta channel goes, from `build-info.js` and from `release.js`. `build.json` no longer carries a channel. `release.js` checks instead that the new item is tagged, and that no earlier item's tag changed in the run: a promoted item stays promoted.
- **Who reads the setting.** `allowedChannels` in `Updates.swift` reads this Mac's `updates` in place of `build.json`. `update-check.js` does the same for what `behind` says.
- **Who writes it.** `settings.js set --updates early|proven`. It is not an `edit.js` command, so a chat in her folder cannot change it: her folder's lock lets Claude run only `edit.js` (`tool/studio.js:68-90`). The update link (`brimm-video-studio://check-for-updates`) takes no word that could change the feed or the channel, as now (`tool/studio-app/Sources/Core.swift:178-184`).

**Promotion.** `ship.sh --promote <build>` promotes when all of this holds, and says which part does not:

- `shipped.json` holds the build, and it is not promoted yet.
- An early Mac's status file (section 3) is of this build and this commit, was written after the build was published, shows the update finished, and shows every check passed, the pipeline's among them.
- The build was published at least 24 hours ago. `--now` skips the wait, on Jason's word. `--without-canary` skips the status too, on Jason's word, for a week when the MacBook is shut.

It then takes the tag off that item in the local appcast, checks that nothing else in the file changed, puts the appcast, reads the live feed back, and records the time in `shipped.json`.

Tried on 2 December with Sparkle 2.10.1's own `generate_appcast`, a throwaway key and four made-up builds:

- **A promoted item stays promoted.** `--channel` is given only to builds the feed does not hold yet. A later run left every earlier item byte for byte as it was, tagged or not.
- **The appcast kept in the releases folder is the one source.** It is never made again from nothing: with no appcast every zip would be new, and every one would be tagged again.
- **Taking a tag off by hand breaks no signature.** Each item's signature covers its file, not the feed, and the feed is not signed, since no build sets `SURequireSignedFeed`. `release.js` refuses a feed that carries a signature of its own, so that this stays true.

### 3. Studio Check and the status file

**Studio Check** is what the by-hand checks were, done by the Mac itself. It is `tool/health.js`, run with the app's own programs. It runs at the end of every setup, repair and update, and once a day while nothing is at work (section 5). It asks nothing, shows nothing and changes nothing but its own two files.

What it checks, and the short word each failure is given:

| Check | What it asks | Failure codes |
| --- | --- | --- |
| `copy` | The app is whole and its seal holds: `copyFault` with `deep` (`tool/setup/checks.js:41-58`), which runs `codesign --verify --deep --strict`. | `damaged` |
| `notarized` | `spctl -a -t exec` accepts it as `Notarized Developer ID`. | `rejected` |
| `place` | It runs from an Applications folder and not from a holding place. | `translocated`, `elsewhere` |
| `job` | The import's launch agent is loaded and names this copy and this Mac's drop folders. | `missing`, `program`, `watch`, `not-loaded` |
| `upkeep` | The same for the upkeep job (section 5). | `missing`, `program`, `not-loaded` |
| `folder` | Her folder's four files are, byte for byte, what this build writes: `studioFiles` (`tool/studio.js:232-241`) with this Mac's settings, against `CLAUDE.md`, `.claude/settings.json`, the skill and `script.md`. `lockBroken` (`tool/studio.js:171`) names what differs in the lock. | `settings`, `skill`, `claude-md`, `script`, `hooks`, `guard`, `bypass`, `auto` |
| `guard` | A fixed list of tool calls, put to the guard as installed, gets the answers it should (below). | `wrong`, `could-not-run` |
| `pipeline` | A few seconds of sound and picture, made on the spot, go through the app's own ffprobe, ffmpeg and whisper-cli with the installed model, and a transcript comes out (below). | `ffprobe`, `ffmpeg`, `whisper`, `model`, `timeout`, `no-transcript` |
| `claude` | Claude Code is there, at or above the floor, and signed in: `claudeState` (`tool/setup/checks.js:231-252`). | `missing`, `old`, `signed-out` |
| `access` | What the import last found at its folders: the codes `tool/access.js:83-94` already keeps. | `refused`, `locked`, `missing`, `error` |
| `root` | The BRIMM Video folder and its Episodes folder are there. | `gone` |
| `disk` | At least 10 GB is free. | `low` |
| `update` | No update is waiting to be finished, and the last one ended well. | `unfinished`, `not-installed`, and the engine's own codes |

- **The guard, as installed.** The runner starts `/bin/sh` on the bundle's own `guard.sh` with the bundle's own node, as Claude Code does (`tool/studio.js:80`), with one canned hook input at a time on stdin. The folder it names is a made-up one inside a temporary home, and `HOME` is that temporary home too, so the guard reads and writes nothing of hers (`tool/open-lock.js:492-525` takes the home from the folder it is given). The cases are the strict lock's, which is the lock in effect on every Mac (`OPEN_LOCK_CLAUDE` is `null`, `tool/studio.js:45`): `edit.js` with this Mac's node in quotes is allowed; `date` is refused with the lock's own sentence; a read inside the folder passes and a read of `/etc/hosts` is refused; `Skill brimm-edit` is allowed and another skill refused; `Write`, a connector's tool and an unknown tool are refused; `AskUserQuestion` passes; `Artifact` is refused; input that is no JSON is refused; a node that is not there ends with 2. The list lives in the product (`tool/health-guard.js`), since the tests' own list (`tool/tests/guard-cases.js`) is not shipped.
- **The pipeline, without an import.** The clip is made in a temporary folder with ffmpeg's own test picture and macOS's `say`, so nothing is carried in the app. It is put through `probeArgs`, `ffmpegArgs` and `wordArgs` (`tool/cuts.js`, `tool/lib.js`) with `runProgram` and a time limit each, not through `uneditedFile`, so there is no settle wait, no banner, no panel, no line in the import's log, and nothing in Episodes, the work folder or a drop folder. It is judged on the transcript file, not on its words. It holds a lock of the import's own name while it runs, `brimm-transcribe-<16 hex>.lock` in `.runs`, so that an install or an update sees the Mac as busy (`tool/busy.js:184`). If the Mac is busy when it is due, it is skipped and says so.
- **Never a prompt with nobody there.** Each Mac's first Studio Check runs at the end of the update that brings it, with Jason at the Mac (section 9). If macOS asks anything, it asks then.

**The status file.** Studio Check writes what it found twice: to `status.json` in Studio's support folder, and to `<BRIMM Video>/.studio-status/<this Mac>.json`, where `<this Mac>` is the Mac's own Studio name made safe for a file name. The second is written only when the BRIMM Video folder is there, with the writer that is safe in Dropbox (`textWriter`, `tool/dropbox.js:242-256`), and only when something in it changed or a day has passed.

```json
{
  "schema": 1,
  "machine": "Sallie's laptop",
  "written": "2026-12-05T14",
  "macos": "27.0.1",
  "app": { "version": "1.0.0", "build": 5, "commit": "0a1b2c3" },
  "setUp": 5,
  "updates": "proven",
  "claudeCode": "2.1.300",
  "checks": { "copy": "ok", "notarized": "ok", "place": "ok", "job": "ok", "upkeep": "ok", "folder": "ok", "guard": "ok", "pipeline": "ok", "claude": "ok", "access": "ok", "root": "ok", "disk": "ok", "update": "ok" }
}
```

- **Codes only.** Every check's value is `ok`, `fail:<code>` or `skipped:<code>`, from the closed lists above. The file holds no path, no file's name, no episode's or person's name, no email and no line of a log. A test holds every value to that form and the keys to this set.
- **The Mac's name is the one name in it.** It is already in every episode folder's name in the same Dropbox folder, so a made-up number in its place would hide nothing.
- **The time is to the hour.** A file written every few minutes would be a record of when her laptop is awake.
- **Where it is.** `.studio-status` is at the root of BRIMM Video. No launch agent watches it: the import watches the drop folder only (`tool/install.sh:417-420`), and the code that names the folder refuses a place inside a drop folder. Its name starts with a dot, so Finder does not show it and BRIMM Ops' scan skips it (`app/engine/handoffs.js:95-109` there). BRIMM Ops watches the whole folder and looks again after each write, which costs it one listing a day.
- **If the folder is gone**, nothing is made: the local copy is still written, and the Mac Studio sees that Mac go quiet.

### 4. `fleet.js`: what the Mac Studio reads

`tool/studio-app/fleet.js` runs on the Mac Studio, from the checkout. It reads every status file (through `readThrough`, since a file there may be online-only, `tool/dropbox.js`), the live feed, and `shipped.json`, and says in a few lines how each Mac stands:

- **healthy**: its newest status shows every check passed, on the newest build of its channel.
- **unhealthy**: a check failed. It names the check and the code.
- **behind**: it runs an older build than its channel's newest, and has reported more than a day after that build reached its channel.
- **quiet**: it has not reported for 14 days. A shut laptop is quiet, not broken, so this is listed and is no alarm.

It also says whether a published build is ready to be promoted, and what it still waits for. `--json` gives the same for a script.

**How Jason hears.** Two ways, and neither needs him to ask:

- At the start of every Studio session on the Mac Studio, Claude runs `fleet.js` and says one line if a Mac is unhealthy or behind, or a build is ready to promote. CLAUDE.md says so.
- A scheduled task in the Claude app on the Mac Studio runs it twice a day. If a build is ready, it promotes it, which the release's yes covers. If a Mac is unhealthy or behind, or a build was promoted, it sends Jason a notification. Otherwise it says nothing. Setting the task up is a change on the Mac Studio, on Jason's yes, once.

If the Claude app is shut, nothing is lost: the status files are there for the next session.

### 5. Upkeep: the second background job

A second launch agent, `com.thebrimm.upkeep`, starts the app's own program with `--upkeep` every fifteen minutes while the Mac is awake. It is written by `install.sh` beside the import's agent, with `AssociatedBundleIdentifiers`, so macOS lists it under BRIMM Video Studio (`tool/install.sh:434-443`). It is a job of its own because a run under the import's label would see itself as an import at work (`tool/busy.js:206-229`).

Its keys: `StartInterval` 900; `KeepAlive` with `SuccessfulExit` false and `ThrottleInterval` 30, so that a run which ends with 75 is started again within about half a minute; `LimitLoadToSessionType` Aqua; a log of its own. That `KeepAlive` also runs it once when it is loaded and at each log-in. It has no `ProcessType`, as the import's agent has none: a background type would hold the pipeline check to the slow cores. A run ends with 0 when it is done or cannot go on, and with 75 only to be started again; launchd gives no exit code a meaning of its own, and never runs two copies of one job.

A run does at most three things, in this order, and most runs do none:

1. **Finish.** If the app is a newer build than the one that set this Mac up (`unfinished`, `tool/set-up.js:52`), it runs the engine's update run with no window: `engine.js --run update`, through `EngineClient`, holding its input open, since a closed input reads as a cancel (`tool/studio-app/Sources/AppModel.swift:67-69`). That run rewrites the import's agent and her folder as it does today (`tool/install.sh:1228-1237`), writes `set-up.json`, and runs Studio Check. If the Mac is busy it tries again in a minute.
2. **Check.** If no status was written today, or the build changed, and nothing is at work, it runs Studio Check.
3. **Update.** If a newer build is on this Mac's channel and the Mac is quiet, it takes it (section 6). It reads the feed with `update-check.js`, at most every three hours, so most runs start nothing of the updater.

- **Quiet** is stricter than idle. Nothing is at work (`idleWhy` is empty), and no chat has used Studio for ten minutes. `edit.js` notes the time of each command a chat runs, a time and nothing else, in Studio's support folder; `quietWhy` in `busy.js` reads it. A chat left open and untouched does not hold an update back for ever.
- **One run at a time.** A setup, a repair or an update run takes a lock in Studio's support folder. A second one, the window's or upkeep's, waits for it and then looks again. Today nothing stops two, and upkeep is started the moment the installer loads it, in the middle of the run that installs it.
- **It never reloads itself.** When the installer is run by upkeep, it writes upkeep's own agent file and leaves it loaded as it is, since `launchctl bootout` of a job from inside it ends the caller. A changed file takes effect at the next log-in, or when the app's window runs Repair.
- **The first two steps touch no window code.** Like `--agent` (`tool/studio-app/Sources/Agent.swift`), upkeep begins as a plain program that runs the app's own node on `tool/upkeep.js` and reads one line back. Only when that line says an update is to be taken does it become an application at all, and then one with no Dock icon and no window.
- **The Mac Studio has none.** `install.sh` writes this agent only for the app (`--app`). The development Mac's own install is as it was.

### 6. A silent update, step by step

Two of Sparkle's switches change in `tool/studio-app/build-info.js:77-79`: `SUAllowsAutomaticUpdates` and `SUAutomaticallyUpdate` become true. `SUEnableAutomaticChecks` stays false, so the updater runs no timer of its own and asks no permission: upkeep says when to look. The window app's Check for Updates… stays as it is, for a person who asks.

What follows was read from Sparkle 2.10.1's source on 2 December, and shapes the steps: an update that was downloaded in the background is installed when the app's process ends, with no window and without opening the app again; the block that installs at once always opens the app again, so it is not used; and the updater's installer waits for the first running copy of the app it finds, and asks every copy to quit.

When upkeep finds a newer build and the Mac is quiet:

1. It sees that no window of BRIMM Video Studio is open. If one is, it does nothing this run.
2. It writes the update marker, `updating.json` (`busy.js updating begin`), before the updater is asked anything, and writes it again every thirty seconds. While the marker is live no import starts and every `edit.js` command but `behind` and `update` says "BRIMM Video Studio is being updated on this Mac. Try again once it has finished." (`tool/busy.js:25`, `tool/edit.js:7365-7376`).
3. It waits for two idle answers in a row, as the window's check does (`gateNext`, `tool/studio-app/Sources/Updates.swift:26-47`). If the Mac is not idle within ten minutes it takes the marker away and tries at a later run.
4. Only now does it become an application, one with no Dock icon and no window, and start the updater with a user driver of its own that shows nothing and declines whatever would need a person. It asks the updater to check in the background. The updater downloads the update, checks its signature before it unpacks it (`SUVerifyUpdateBeforeExtraction`), and unpacks it.
5. The updater says the update will be installed when the app ends (`updater:willInstallUpdateOnQuit:immediateInstallationBlock:`). Upkeep leaves the block alone. It asks twice more whether the Mac is idle, writes a note beside the marker that says which build handed the install over, and ends with 75. The updater's installer, which was waiting for that process to end, swaps the bundle. Nothing is opened.
6. launchd starts upkeep again. A run that finds the note, and is still the build that wrote it, keeps the marker live and ends with 75 once more. A run that is a newer build finishes (section 5, step 1): the import's agent, her folder, `set-up.json`, Studio Check, the status file, and it takes the note away. If five minutes pass and the build has not changed, the install did not happen: upkeep takes the marker and the note away, records the failure for the status file, and ends with 0.

- **Why the marker comes first.** Once an update is unpacked, Sparkle installs it whenever the app's process ends, however it ends, and on macOS 26 and later it may not wait at all if it cannot tell that the process is the app. With the marker live from before the check, and the Mac idle when it was written, nothing can be at work at that moment whatever happens.
- **A window opened in those minutes** may be closed by the update, since the installer asks every copy to quit. It is rare, it loses nothing, and the app opens again as the new version.
- **If a person turned automatic updates off** in the update's own window, upkeep turns the switch on again before it looks. Whether a Mac updates by itself is Jason's to decide, in one place.
- **Never a release marked critical, informational or major.** Each of those makes Sparkle ask a person. `release.js` refuses them.
- **Between the swap and the finish**, about a minute, the app is new and her folder's files are the old build's. That is as Phase 7 designed it: commands stay backward-compatible for one release (the Mac app's design, section 5, "Compatibility"), the newest guard decides every call, and the old settings are as tight as they were. The lock is not made to close for that minute, because a finish that failed would then lock Sallie out of Studio until Jason acted. A finish that fails is reported instead: `update` fails in the status, `behind` says so in her next chat, and upkeep tries again.
- **A release that changes the lock's files** (the guard, its lists, or the settings her folder gets) gets one by-hand pass on the MacBook before it is promoted: the handful of asks only the Claude app can show. Section 10.

### 7. Words that change

Each of these tells her to act today. Each will say that Studio looks after itself:

- `UPDATE_SAY` (`tool/build.js:13`) and the guide's update line (`tool/setup/guide-template.html:80`): BRIMM Video Studio keeps itself up to date.
- `UNFINISHED` (`tool/set-up.js:11`): "BRIMM Video Studio was updated on this Mac and is finishing by itself. If this still shows in ten minutes, open BRIMM Video Studio once, then start a new chat."
- The skill (`tool/studio/SKILL.md:14,135`): Claude no longer offers "update Studio" when a newer version is ready. It says nothing of a newer version unless one has waited three days, and then says to tell Jason.
- `update` stays an `edit.js` command and still opens the app's check, as a way through if the silent path is stuck.

`tool/guide.js` and `tool/guide-note.js` say nothing of updates and are not touched.

### 8. A new Mac, and a Mac whose app will not start (later)

Not built now. All three Macs are installed.

- **`get-studio.sh`**, on the update host. The pasted line downloads it, checks it against a SHA-256 the line itself carries, and runs it. It reads the feed, downloads the newest promoted zip with `curl`, which marks nothing as a download, checks the copy (`codesign --verify --deep --strict`, the team `55KFXAR3UX`, `spctl`), puts it in Applications with `ditto`, and opens it. The setup window does the rest. There is no unzip, no first-open question, no move and no copy left in Downloads. It is for a Mac that has no copy: where one is there it says to drag it to the Trash first, since macOS lets only the app's own updater replace it.
- **`--doctor`**, the same script's second use, for a Mac whose app will not start and so cannot report. It reads what Terminal can read without the app (is the copy there, what `codesign` and `spctl` say of it, the two agents' state, macOS's version, free space) and writes it beside the status files, in codes. That case costs whoever is at the Mac one pasted line, and nothing is typed back.

### 9. The bridge from 1.0.0-beta.4

Both laptops run 1.0.0-beta.4. It never updates by itself, and its channel is its build's. So the first build of this design reaches each laptop by one last update done by hand: "update Studio" in a chat, Install Update, Install and Relaunch, and the app finishes on its Finishing the update page.

1. The first release is made with `ship.sh`. Its yes also covers the new launch agent on each laptop, and Jason is told so when asked.
2. Jason updates his MacBook, with it at hand when the release is published, since beta.4 offers a new build to both laptops at once. Its status file is the check of that update. Claude, in his MacBook's own checkout, sets it to early on his yes: `settings.js set --updates early`.
3. A second release follows, small or empty. The MacBook takes it by itself. That is the trial of the silent path (Trials), watched by Jason and read from the status file.
4. Sallie's laptop takes that proven build by its one last update by hand. From then on it follows the proven channel and updates by itself.

### 10. What stays by hand

- Jason's one yes for each release.
- The one last update by hand on each laptop.
- On the Mac Studio, once: if macOS asks whether `codesign`, `notarytool` or `generate_appcast` may use the keychain, Jason chooses Always Allow.
- When a release changes the lock's files: one short pass on the MacBook of the asks only the Claude app can show (a command in the terminal panel, publishing a page, a connector, a screenshot, and the mode menu), on a by-hand page of a handful of steps.
- On a new Mac: one pasted line, the setup window, macOS's own questions and the sign-ins.

What is no longer done by hand: the read-only checks before and after an install or an update, repeating on one Mac what another proved with the same build, and the rollout checks of each release.

### 11. Rules that change

- **CLAUDE.md, "Nothing is installed on a Mac…"** stays, with: "Jason's yes to a release is his yes to that version installing itself on each laptop. A release that adds or changes a launch agent says so when it asks."
- **CLAUDE.md, "Every by-hand step for Jason goes into an artifact…"** stays, with: "A by-hand step is written only for what needs a person's eyes or click. What a Mac can say about itself comes from its status file."
- **CLAUDE.md, "Run and test"** gains the release: one command, `tool/studio-app/ship.sh`, run by Claude on the Mac Studio on Jason's yes for that release; `--print` says what it would do.
- **`docs/memory/decisions.md`, line 50** (a yes for each of build, notarize and staple; notarizing kept out of the scripts) becomes: one yes for a release covers its build, signing, notarizing, publishing, and its promotion once an early Mac has proved it. Apple is sent exactly what it is sent today.
- **`docs/memory/decisions.md`, line 57** (a yes for every change on a Mac) keeps merges, pushes and installs by hand, and adds the release's yes as above.
- **The Phase 8 plan**: both laptops on beta (line 48, and "Open for Jason" 1) becomes the MacBook early and her laptop proven; a yes before each Install click ("Open for Jason" 3) is retired.
- **The Mac app's design**, section 5 (automatic installs off; the person decides) and its CLAUDE.md lines (publishing is his) are corrected in place, in dated brackets, as its earlier corrections are.

### 12. What becomes of Phase 8's unfinished work

- **The setup document** (Part 2, Task 6) is written for this design: short, with the pasted line for a new Mac, what the status file shows, and no "update Studio".
- **README, wiki and gotchas** (Task 7) and the **CLAUDE.md text** (Task 10) are this design's own documents.
- **The guard that lets node through only in quotes** (Part 3, Task 9) ships as an ordinary release after the bridge, with the by-hand pass of section 10, since it changes the lock. Check 42, which read each folder's node by hand, is the status file's `folder` check.
- **Check 43**, the rollout of the next build, is sections 2 and 9.
- **Checks 33, 35 and 40, and check 47**: a first video is the pipeline check and ordinary use; the lock is the `folder` and `guard` checks. Uninstall and a moved copy were proved in Studio Test and are not asked again.
- **The deploy keys** (checks 36 and 41): Claude deletes both in GitHub on Jason's yes, from the Mac Studio. The key files left on the laptops then open nothing, and go to the Trash whenever someone is next at each Mac, with the old copies (check 44).
- **The spike's two files on the update host** (check 45): Claude deletes them with `cf` on Jason's yes.

## Trials

What is not proven, and what settles each. None needs a by-hand page.

1. **A release with nobody at the Mac Studio.** Whether `codesign`, `notarytool` and `generate_appcast` run from Claude's session with no keychain question. The first real release shows it. If one asks, the step runs out of time and says so, and Jason allows it once.
2. **A windowless update on macOS 27.** Read from the source but not yet seen on a Mac: that the installer, when upkeep is started by launchd, takes upkeep's process for the app and waits for it; that the update is then installed with nothing on screen and nothing opened; that launchd starts upkeep again from the new copy without the agent being loaded again; that macOS's privacy grants and the background item survive the swap; and that adding the second agent shows no more than macOS's own notice. The MacBook's first silent update shows all of it (section 9, step 3), and its status file is the record. If the updater will not install that way, the fallback is the block that installs at once: the app then opens once after each update to finish, which is automatic but shows.
3. **An update on Sallie's laptop without a password.** Sparkle asks for one where the person may not write to the folder the app is in. Her one last update by hand shows it. If macOS asks, the app goes to the Applications folder in her home, where it does not.
4. **`say` from a launch agent.** If it makes no sound file there, the pipeline check uses a tone, and is judged on the programs running and not on a transcript.

## Phases

Each is a pull request of its own, merged on Jason's yes, with the whole suite passing.

1. **The release command**: `ship.sh`, the channel no longer the version's, promotion, `shipped.json`. First relief: releases stop being pasted.
2. **Studio Check**: `health.js`, the guard's canned cases, the pipeline check, the status file, `fleet.js`, the engine running the check at the end of each run. Second relief: no more commands pasted and typed back.
3. **Upkeep and silent updates**: the `--upkeep` mode, the second agent, quiet, the one-run lock, each Mac's channel, the updater's switches, the words of section 7.
4. **The documents and rules**: sections 11 and 12.
5. **Later**: `get-studio.sh` and its `--doctor`.

## Left to the builder

- Where exactly `ship.sh` keeps its worktree, and whether it is kept between releases.
- The names of functions, and how `health.js` is split into files.
- The exact canned inputs of the guard's cases, within the list in section 3.
- The time limits of each step and each program.
- How the one-run lock waits, and what the window shows while it does.
- Whether the Getting Started guide's PDF is made again after a finish with no window. It need not be.
- The wording of `fleet.js`'s lines, and of the sentences in section 7 beyond the one given.
- Whether the scheduled task's notification names the Mac or only says to look.

## Decided for Jason, and his to overturn

He asked for it to be figured out, so these were. Each is one line to change.

1. **The lock's code is not touched**, and her folder is not closed for the minute between an update and its finish (section 6).
2. **The keys stay in the Mac Studio's login keychain**, with Apple's own tools and Sparkle's allowed to use them without asking. A separate keychain that locks itself would ask for a password at every release. What guards a release is that `build-app.sh` builds only what is on `origin/main`, that a merge needs Jason's yes, and that a release needs it too.
3. **A release is built from a clean copy of `origin/main`**, not from the Mac Studio's live checkout, so a release never waits for that checkout to be pulled.
4. **Promotion waits a day** after publishing, and for the MacBook's status. Jason can say "promote now".
5. **Status files are named for the Mac**, not for a random number.
6. **Upkeep runs every fifteen minutes, and quiet is ten minutes** without a chat's command.
7. **The scheduled task promotes by itself** once a build is proven, and tells him. The other choice is that it only tells him, and he says yes again.
8. **The deploy keys' files and the old copies stay on the laptops** until someone is next there. Deleting the keys in GitHub is what ends them.

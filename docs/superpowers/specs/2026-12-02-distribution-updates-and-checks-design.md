# Distribution, updates and checks: design

- **Status:** approved. Jason approved the direction on 2026-12-02 ("Yes, write it up") and then the design ("consider the design approved and move forward with design and writing code"). Nothing of it is built yet. (Later on 2 December: Phases 1 to 4 are built and reviewed on the branch `worktree-distribution-design`, not merged; Phase 5 comes in the second release.)
- **Date:** 2 December 2026.
- **Source:** the evening of 1 December at Sallie's laptop, and what was read and tried that night: eight research reports, four competing designs and three reviews of them, six readings of the code, three trials, and four reviews of this document. The build plan is `docs/superpowers/plans/2026-12-02-distribution-updates-and-checks-plan.md`.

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
- Any change to what the lock decides, or to what her folder is given. `tool/studio/guard.sh`, `guard.mjs`, `tool/open-lock.js`, `tool/held.js` and the text of her folder's files stay as they are. One thing near them changes: how her folder's files are written (section 5).
- An install for strangers. The BRIMM's three Macs are the fleet.

## Anti-goals

- A laptop that is broken or behind, and nobody hears of it.
- An update that lands in the middle of an import, or changes Studio under a chat that is using it.
- A status file that carries a client's name, an episode's name, a path, an email or a line of a log.
- A release that needs Jason at a laptop.
- Anything that sends, posts or publishes on Studio's behalf. An update feed and a status file are neither (section 11).

## Constraints

From CLAUDE.md and the code:

- "Nothing is installed on a Mac, and no launch agent is added or changed, without Jason's yes in chat first." This design keeps the rule and says what a release's yes covers (section 11).
- "Write a failing test first, then the code." No test calls the real `claude` program, the HyperFrames app, Apple's notary service, the keychain or Cloudflare: a stand-in says what each would print, as `tool/tests/studio-app-release.test.js:223-320` does today.
- **Each piece keeps its decisions in plain node that CI runs on Linux**: the status file's shape and codes, the fleet's verdicts, promotion's edit of the appcast and its checks, quiet, upkeep's choice of step, and the health checks with their programs given as stand-ins. Tests that start zsh, ffmpeg, `say`, `codesign` or `launchctl` are skipped off a Mac, as `release.sh`'s and `install.sh`'s are, and are run on the Mac Studio before each merge.
- The Mac Studio is the development Mac. It runs Studio from the git checkout, is marked `"mode": "dev"`, and the app refuses to take it over. Nothing here changes how it runs: it gets no upkeep job, runs no Studio Check and writes no status file. Releases are made there, because the Developer ID identity, the notary profile and the update key are in its keychain and never leave it.
- The update key, the signing identity and the notary sign-in are never printed, never put in the repository, and never put in Dropbox.
- Words a person reads never say "node", "Terminal", "engine" or "Sparkle" (Phase 8 plan, line 26).
- The contract with BRIMM Ops is not touched: `tool/handoff-v2.js`, `tool/handoff.js`, `tool/guide.js`, `tool/guide-note.js`, `tool/shared/`, `tool/lib.js`, `tool/run.js`, the fixtures and `madeBy`. Studio Check uses `ffmpegArgs` from `lib.js` and `runProgram` from `run.js` as they are. The skill's "Jason has a newer BRIMM Video Studio" line, which BRIMM Ops' guide quotes, is kept word for word.
- Nothing but a person makes the BRIMM Video folder (gotcha 66). Code checks `rootGone` (`tool/settings.js:59-65`) before it makes anything inside it.
- A line a person or a file may read never names an episode's folder (`tool/busy.js:7`).
- Sparkle 2.10.1 is pinned (`tool/studio-app/sparkle.pin.json`), and `SparkleUpdater.swift` is the one file that names it (`tool/tests/studio-app-model.test.js:324-334`).
- The setup engine's protocol stays version 1.

## Approaches

Four designs were written from different starting points and attacked by three reviewers: one on whether it works on macOS 26 and 27 with Sparkle 2.10, one on security and privacy, one on what one fed-up maintainer then owns.

1. **Keep the app and Sparkle; automate what surrounds them.** One release command, an app that checks itself and reports, silent updates gated on the Mac being idle, the MacBook first. It adds no way into a laptop. Its cost is one new background job and a windowless update path that must be tried on a real Mac. **Picked.**
2. **Give Claude hands on the laptops** (Remote Login over a private network, pushes from the Mac Studio). Turned down. Since macOS 13 only software of the same team may replace an app's bundle, so a push that swaps the app over SSH is likely refused, with nobody at the screen to allow it. It also opens Remote Login on the laptop that holds client sessions, and a new Mac would need five actions that are not macOS's own.
3. **A small notarized shell, with Studio's JavaScript delivered apart from it.** Turned down. It is a second update system to own for years, most releases would then rest on one key with no notarization, and a signature check at every guard call would make the lock fragile.
4. **Subtract.** Change Sparkle's switches, write one script, stop most checks. Most of this design is that one. On its own it leaned on opening the window app hidden once a day, which shows in the Dock, and on a person opening the app to finish an update.

Also weighed and turned down:

- **Device management.** Apple Business is free since April 2026, but it needs a business account and a Managed Apple Account on her laptop, returns no output from a Mac, and macOS 27 is cutting back the pre-approvals that would justify it. Mosyle's free tier would give a vendor root on her laptop.
- **An installer package.** It installs as root, and Sparkle then asks for a password at every update.
- **Signing in GitHub Actions.** The keys would sit in repository secrets, and required reviewers for a private repository need GitHub Enterprise.
- **Doing all the work on the Mac Studio.** Client recordings would leave her laptop.
- **A `claude -p` probe of the lock.** It tests the command-line Claude Code, and Sallie uses the Claude app's own copy; the model may not attempt the call; it leaves a chat under her account. It proves too little.
- **Closing her folder between an update and its finish.** A finish that failed would lock Sallie out of Studio until Jason acted (section 6).

## The design

Four pieces, in the order they are built. The first three are built now. The fourth waits for the first new Mac. No release is made until the first three are merged.

### 1. One command for a release: `ship.sh`

`tool/studio-app/ship.sh` is the whole release. Claude runs it on the Mac Studio on Jason's yes for that release. It calls `build-app.sh` and `release.sh`, which keep their flags and their tests, and adds what was by hand.

`ship.sh --version <v> [--print]` does, in order, and stops at the first step that fails, saying which:

1. **A clean source.** It fetches `origin/main`, makes a worktree of its own at that commit under the builds folder, and from there on runs that worktree's own `ship.sh`, `build-app.sh` and `release.sh`, never the copy it was started from. The Mac Studio's live checkout is not touched and need not be pulled for a release. It never passes `--any-commit`. `--commit <commit>` releases an earlier commit instead, which is how a bad release is undone (below).
2. **The tests.** `node --test` in that worktree. All must pass.
3. **The vendored programs.** node, ffmpeg, ffprobe and whisper-cli come from a folder outside git, sealed by a file in that same folder (`tool/studio-app/vendor.js:92-93`). A new pin in the repository, `vendor-built.pin.json`, holds each program's SHA-256, and the build stops if one differs. So nothing reaches a release that a commit does not name.
4. **The number.** The build number is the feed's newest plus one. The local appcast and the live feed must agree on the newest, or it stops.
5. **Build and sign**, with `build-app.sh --sign`.
6. **Notarize, staple, zip again.** `xcrun notarytool submit … --keychain-profile "BRIMM notary" --wait --timeout 30m --output-format json`. It keeps the submission's id in the run's folder: if the wait runs out, the next run waits on that id (`notarytool wait`) and does not submit again. Accepted is read from the answer's `status`. On a rejection it prints what `notarytool log <id>` says and stops. Then `stapler staple`, the same `ditto` zip again, and `stapler validate`. These are the lines `build-app.sh:243-250` only prints today.
7. **The zip, its seal and its ticket.** It unzips a copy with `ditto`, marks the app as a download (`xattr -w com.apple.quarantine`), and asks of it: `codesign --verify --deep --strict`, `stapler validate`, `spctl -a -t exec -vv` (which must say `Notarized Developer ID`), `syspolicy_check distribution`, `gktool scan`, and that it holds as many files and links as the app that was built. This proves that the zip carries a whole, sealed, ticketed app. It does not act out a browser and Archive Utility, which updates never use and a new Mac no longer will (section 8).
8. **The appcast**, with `release.sh`. Every release is tagged for the early channel (section 2). All of `release.sh`'s refusals stand, with two changes: it compares the app's update key with the public half pinned in `sparkle.pin.json` and no longer asks the keychain for it (`release.sh:138-142` runs `generate_keys -p` today), and it then checks the new zip's signature against that pinned key, which proves the keychain's key is the right one.
9. **Publish.** Each file goes up with `cf r2 objects put`, the lines `release.sh:197-213` only prints today, in the same order: the zip and the small updates first, the appcast last. After each put it downloads the file and compares its SHA-256 with the local one. A put that fails, or a file that comes back different, stops the run before the appcast is put, so a Mac never sees a release whose files are not all there.
10. **The record.** It writes the release into `shipped.json` in the releases folder: build, version, commit, the zip's SHA-256, and when it was published.

`ship.sh --promote <build> [--print]` moves a published build to every Mac (section 2).

- `--print` says what a run would do and changes nothing, signs nothing and sends nothing, as every script here does.
- **Where things are.** The builds folder, the releases folder, the vendor folder and Sparkle's archive are options with defaults, the places they have on the Mac Studio today (`~/BRIMM Video Work/App builds`, `~/BRIMM Video Work/App releases`, `/Users/Shared/brimm-studio-vendor/vendor`, `~/Library/Caches/brimm-studio-app/sparkle/Sparkle-2.10.1.tar.xz`).
- **A step that waits.** A keychain question on the Mac Studio's screen would hold a step for ever with nobody there. Each step has a time limit of its own, and a step that runs out says that a question may be waiting on the Mac Studio's screen.
- **Undoing a release.** Sparkle never installs an older build. A bad release is undone by releasing the last good commit again as the next build: `ship.sh --version <next> --commit <good commit>`. One yes. The commit must be an ancestor of `origin/main`, and its app must know every word the laptops' launch agents start it with (`--agent`, `--upkeep`): `ship.sh` reads that from the commit's own `Core.swift` and refuses an older one, since an app that does not know a word opens its window instead (`tool/studio-app/Sources/Core.swift:107-110`). [3 December, release 2: the words are `--agent`, `--upkeep` and `--take-over` (`tool/studio-app/ship.js` `LAUNCH_WORDS`), since the pasted line starts the app with `--take-over`; `launchOf` is in `Core.swift` at lines 131 to 137, the three words at 132 to 134. So no commit from before release 2 can be released again, and from release 2 on a bad release is undone only by a newer commit on `main` that puts the fault right but keeps `--take-over`, released as a build at or above `get-studio.sh`'s `lowest`, as `docs/setup/studio-app.md` (Undoing a release) says. `ship.sh` is started from a copy at `origin/main`, whose `ship.js` step 1 checks.]
- **What is removed.** The notarizing lines `build-app.sh` prints, and the publishing lines `release.sh` prints, become what `ship.sh` runs. `build-app.sh` and `release.sh` still work alone, for a build that is not released.

### 2. Early and proven: which Mac takes a release when

Today a build's channel is baked into it: a version with a pre-release part is a beta build, on the beta channel, and only such a version is (`tool/studio-app/build-info.js:38`, `tool/studio-app/release.js:88,114`, `tool/update-check.js:103-112`, `tool/studio-app/Sources/Updates.swift:124-129`). Both laptops run beta builds, so a release reaches both at once.

The channel becomes a matter of each Mac, and of each release, and no longer of the version:

- **Each Mac says how it takes new versions**, in its own settings: `updates: "early"`, or anything else, which means proven. An early Mac takes a release as soon as it is published. A proven Mac takes it once it has been promoted. Jason's MacBook is early. Sallie's laptop is proven.
- **Every release is published early.** Its item in the appcast carries `<sparkle:channel>beta</sparkle:channel>`. The tag keeps the name `beta`, since the builds on both laptops today already speak it.
- **Promoting a release takes that tag off its item.** A Mac on the proven channel then sees it.
- **The version says nothing about the channel.** The rule that pairs a pre-release version with the beta channel goes, from `build-info.js` and from `release.js`. `build-app.sh` and `build-info.js` lose `--channel`, and `build.json` no longer carries one. `buildOf` still gives a `channel`, always "stable" where the file has none (`tool/build.js:81-83`), so its callers and their tests are untouched; nothing decides by it any more.
- **Who reads the setting.** The app's Swift never reads the settings (it learns what this Mac needs from the engine's status run). So the status says it: `early` or `proven`, from settings that `settingsFault` has passed. `allowedChannels` in `Updates.swift` takes that word in place of `build.json`. `update-check.js` reads the setting itself. [2 December, whole-branch review: it reads no settings. `checkForUpdate` takes the word from its caller, as `updates`: upkeep passes `updatesOf` of the settings it read, and a call without one counts as proven.]
- **Who writes it.** `settings.js set --updates early|proven`. `SETTABLE` gains it, `settingsFault` refuses any other value, `show` prints it, and the help of `set`, `write` and `plan` names it (`tool/settings.js:166-197`, `:889-922`, `:1073-1103`). It is not an `edit.js` command, so a chat in her folder cannot change it: her folder's lock lets Claude run only `edit.js` (`tool/studio.js:68-90`).
- **The feed cannot be moved.** Sparkle reads a feed address from the app's own preferences before its Info.plist, unless the app tells it the address. `SparkleUpdater` tells it, always the Info.plist's, and clears any address kept in the preferences. The update link (`brimm-video-studio://check-for-updates`) takes no word that could change the feed or the channel, as now (`tool/studio-app/Sources/Core.swift:178-184`).
- **Never an item that makes Sparkle ask a person.** `release.js` refuses an appcast that marks an item critical, informational or major, or that carries `sparkle:phasedRolloutInterval` or `sparkle:minimumAutoupdateVersion`.

**Promotion.** `ship.sh --promote <build>` promotes when all of this holds, and says which part does not:

- `shipped.json` holds the build, and it is not promoted yet.
- An early Mac's status file (sections 3 and 4) is of this build and this commit, shows the update finished, and shows every check passed. A check that was skipped has not passed. The status's hour is not before the hour the build was published; the build and commit are the proof that it came after.
- The build was published at least 24 hours ago.
- If the build's commit changes any of the lock's files since the last promoted build's commit, Jason has done the by-hand pass of section 10 and said so. `ship.sh` works the difference out itself with `git diff`, over a list kept in the code: everything in `tool/studio/`, and every module the lock runs (`tool/studio.js`, and each file `tool/studio/guard.mjs` and `tool/studio.js` import, through the whole chain of relative imports), which `ship.js`'s `LOCK_FILES` names and a test keeps in step with the code.

Three flags set a condition aside, each only on Jason's own word in chat, each recorded in `shipped.json`: `--now` skips the day's wait; `--without-canary` skips the early Mac's status, for a week when the MacBook is shut, and the wait still holds unless `--now` is given too; `--lock-checked` says the by-hand pass was done. The scheduled task of section 4 never passes any of them.

It then takes the tag off that item in the local appcast, checks that nothing else in the file changed, puts the appcast, reads the live feed back, and records the time in `shipped.json`.

Tried on 2 December with Sparkle 2.10.1's own `generate_appcast`, a throwaway key and four made-up builds:

- **A promoted item stays promoted.** `--channel` is given only to builds the feed does not hold yet. A later run left every earlier item byte for byte as it was, tagged or not. `release.js` checks it at every release all the same: no earlier item's tag may change in a run.
- **The appcast kept in the releases folder is the one source.** It is never made again from nothing: with no appcast every zip would be new, and every one would be tagged again.
- **Taking a tag off by hand breaks no signature.** Each item's signature covers its file, not the feed, and the feed is not signed, since no build sets `SURequireSignedFeed`. `release.js` refuses a feed that carries a signature of its own, so that this stays true.

**What the feed's keeper can do.** The feed is not signed, and Sparkle compares only the build number the feed states. Whoever can write the update host can therefore take a tag off, or point a high number at an older signed zip, and every Mac would follow. That is so today, with a person's click in between; from now on nobody clicks. So a Mac says when it has gone backwards (section 3), and section 13 says plainly who can write the host.

### 3. Studio Check and the status file

**Studio Check** is what the by-hand checks were, done by the Mac itself. It is `tool/health.js`, run with the app's own programs, on a Mac the app has set up. It runs at the end of every setup, repair and update, and once a day while nothing is at work (section 5). It asks nothing, shows nothing and changes nothing but its own files.

The engine runs it in `finish`, after `set-up.json` is written, as a new part of its progress, `check`, which never fails the run (`tool/setup/engine.js:310-327`, `tool/setup/protocol.js:9-11`, and the same list in `State.swift`).

What it checks, and the short word each failure is given:

| Check | What it asks | Failure codes |
| --- | --- | --- |
| `copy` | The app is whole and its seal holds: `copyFault` with `deep` (`tool/setup/checks.js:41-58`), which runs `codesign --verify --deep --strict`. | `damaged` |
| `notarized` | `spctl -a -t exec` accepts it as `Notarized Developer ID`. | `rejected`, and from 16 Dec 2026 `unnotarized` (no ticket found), `timeout`, `could-not-run` |
| `place` | It runs from an Applications folder and not from a holding place. | `translocated`, `elsewhere` |
| `job` | The import's launch agent is loaded and names this copy and this Mac's drop folders. | `missing`, `program`, `watch`, `not-loaded` |
| `upkeep` | The upkeep job's file is the one this build writes, and the job is loaded (section 5). | `missing`, `program`, `not-loaded` |
| `folder` | Her folder's four files are, byte for byte, what this build writes: `studioFiles` (`tool/studio.js:232-241`) with this Mac's settings, against `CLAUDE.md`, `.claude/settings.json`, the skill and `script.md`. `lockBroken` (`tool/studio.js:171`) names what differs in the lock, and `loosened.js`'s strict checks name what would loosen it from outside the four files. | `missing`, `settings`, `skill`, `claude-md`, `script`, `hooks`, `guard`, `bypass`, `auto`, `local`, `user-hooks`, `managed-hooks` |
| `guard` | A fixed list of tool calls, put to the guard as installed, gets the answers it should (below). | `wrong`, `could-not-run` |
| `pipeline` | A few seconds of sound and picture, made on the spot, go through the app's own ffprobe, ffmpeg and whisper-cli with the installed model, and a transcript comes out (below). | `ffprobe`, `ffmpeg`, `whisper`, `model`, `timeout`, `no-transcript` |
| `claude` | Claude Code is there, at or above the floor, and signed in: `claudeState` (`tool/setup/checks.js:231-252`). | `missing`, `old`, `signed-out` |
| `access` | The state the import last found at each of its places, and nothing else of that note: `tool/access.js:83-94` keeps paths beside the states, which are never read here. | `refused`, `locked`, `missing`, `error` |
| `root` | The BRIMM Video folder and its Episodes folder are there. | `gone` |
| `disk` | At least 10 GB is free. | `low` |
| `update` | No update is waiting to be finished, the last one ended well, and this Mac has not gone back to an older build than it has run. | `unfinished`, `not-installed`, `needs-person`, `timeout`, `stopped`, `older`, and the code alone of the engine's error (`tool/setup/protocol.js:10`) |

A check that could not be made says `skipped`, with one of `busy`, `no-root`, `no-folder` or `not-due`.

- **The guard, as installed.** The runner starts `/bin/sh` on the bundle's own `guard.sh` with the bundle's own node, as Claude Code does (`tool/studio.js:80`), with one canned hook input at a time on stdin. It makes a home of its own with `mkdtemp`, mode 0700, and takes it away afterwards. The folder it names is a made-up one inside that home; the child's `HOME` is that home and its working folder that folder; and the child is given no `BRIMM_VIDEO_HOME`, `CLAUDE_CONFIG_DIR`, `CLAUDECODE` or `CLAUDE_CODE_SESSION_ID`. So the guard reads and writes nothing of hers (`tool/open-lock.js:492-525` takes the home from the folder it is given). Its folder and its cases come from `tool/health-guard.js` alone, never from an argument or a file, and no `edit.js` command runs it. The cases are the strict lock's, which is the lock in effect on every Mac (`OPEN_LOCK_CLAUDE` is `null`, `tool/studio.js:45`): `edit.js` with this Mac's node in quotes is allowed; `date` is refused with the lock's own sentence; a read inside the folder passes and a read of `/etc/hosts` is refused; `Skill brimm-edit` is allowed and another skill refused; `Write`, a connector's tool and an unknown tool are refused; `AskUserQuestion` passes; `Artifact` is refused; input that is no JSON is refused; a node that is not there ends with 2.
- **The pipeline, without an import.** The clip is made in a temporary folder with ffmpeg's own test picture and macOS's `say`, so nothing is carried in the app. It is put through `probeArgs`, `ffmpegArgs` and `wordArgs` (`tool/cuts.js`, `tool/lib.js`) with `runProgram` and a time limit each, not through `uneditedFile`, so there is no settle wait, no banner, no panel, no line in the import's log, and nothing in Episodes, the work folder or a drop folder. It is judged on the transcript file, not on its words. It holds a lock of the import's own name while it runs, `brimm-transcribe-<16 hex>.lock` in `.runs`, so that an install or an update sees the Mac as busy (`tool/busy.js:184`). If the Mac is busy when it is due, it is skipped and says so, and upkeep runs the check again at its next quiet run.
- **Never a prompt with nobody there.** Each Mac's first Studio Check runs at the end of the update that brings it, with Jason at the Mac (section 9). If macOS asks anything, it asks then.

**The status file.** Studio Check writes what it found twice: to `status.json` in Studio's support folder, and to `<BRIMM Video>/.studio-status/<this Mac>.json`, where `<this Mac>` is the Mac's own Studio name made safe for a file name. The second is written only when the BRIMM Video folder is there, with the writer that is safe in Dropbox (`textWriter(…)(to, text, { replace: true })`, `tool/dropbox.js:242-256`), and only when something in it changed or a day has passed.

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
  "claudeApp": "2.1.312",
  "checks": { "copy": "ok", "notarized": "ok", "place": "ok", "job": "ok", "upkeep": "ok", "folder": "ok", "guard": "ok", "pipeline": "ok", "claude": "ok", "access": "ok", "root": "ok", "disk": "ok", "update": "ok" }
}
```

- **Codes only.** Every check's value is `ok`, `fail:<code>` or `skipped:<code>`, from the closed lists above. An engine error's message, advice and details are never read, only its code. The file holds no path, no file's name, no episode's or person's name, no email and no line of a log. One test holds every value to that form and the keys to this set. Another runs Studio Check on a made-up Mac whose episode folders, drop files and access note carry made-up clients' names, and finds none of them in either file.
- **The Mac's name is the one name in it.** It is already in every episode folder's name in the same Dropbox folder, so a made-up number in its place would hide nothing.
- **Two versions of Claude Code.** `claudeCode` is the command-line one, which the import uses. `claudeApp` is the Claude app's own copy, which her chats use, read as `tool/loosened.js` reads it today, digits and dots only. They update by themselves and apart.
- **The time is to the hour, and the file is written at most once a day and on a change.** Dropbox keeps each write's exact time and its earlier versions, so the file is a record of one waking hour a day. Written every few minutes it would be a record of every one. [2 December, whole-branch review: as "The status file" above says, it is written each time something in it but the hour changed, and once a day when nothing has (`writeShared`, `tool/health.js`).]
- **Where it is.** `studioStatusFolder(root)` in `settings.js` names `.studio-status` at the root of BRIMM Video, beside `importingFolder`. No launch agent watches it: the import watches the drop folder only (`tool/install.sh:417-420`), and the function refuses a place inside a drop folder. Its name starts with a dot, so Finder does not show it and BRIMM Ops' scan skips it (`app/engine/handoffs.js:95-109` there). BRIMM Ops watches the whole folder and looks again after each write, which costs it one listing a day.
- **If the folder is gone**, nothing is made: the local copy is still written, and the Mac Studio sees that Mac go quiet.

### 4. `fleet.js`: what the Mac Studio reads

`tool/studio-app/fleet.js` runs on the Mac Studio, from the checkout. It reads the status files (through `readThrough`, since a file there may be online-only, `tool/dropbox.js`), the live feed, and `shipped.json`.

**A status file proves nothing.** Anything that can write the BRIMM Video folder can forge one or delete one: every linked device and app, and any chat outside her folder. And what `fleet.js` prints is read by Claude, in sessions that can sign and publish. So:

- `fleet.js` knows the Macs by a list kept on the Mac Studio, `fleet.json` in the releases folder: each Mac's name and whether it is early or proven. It reads a file only when its name is on that list and its `machine` makes that name's file name.
- It holds every value to the schema: versions as digits and dots, the time as an hour, each check from its closed list. Any other file, key or value is counted as `unreadable` and never printed. It prints no text taken from a file but the listed names and the checked values.
- A forged status can do one thing: bring forward the promotion of a build Jason's yes already covers, and never by less than the day's wait.

How each Mac stands:

- **healthy**: its newest status shows every check passed, on the newest build of its channel.
- **unhealthy**: a check failed. It names the check and the code. A Mac whose build number went down, or whose `updates` is not what the list says, is unhealthy too.
- **behind**: it runs an older build than its channel's newest, and has reported more than a day after that build reached its channel.
- **quiet**: it has not reported for three days. A shut laptop is quiet, not broken. A Mac that was unhealthy or behind when it went quiet, or was the Mac a published build waits for, is said at once.

It also says whether a published build is ready to be promoted, and what it still waits for. `--json` gives the same for a script.

**How Jason hears.** Two ways, and neither needs him to ask:

- At the start of every Studio session on the Mac Studio, Claude runs `fleet.js` and says one line if a Mac is unhealthy, behind or quiet, or a build is ready to promote. CLAUDE.md says so.
- A scheduled task in the Claude app on the Mac Studio runs it twice a day. It may run two commands and no other, and its permissions say so: `fleet.js --json`, and `ship.sh --promote <build>` with the build a whole number from `fleet.js`'s own answer. If a build is ready, it promotes it, which the release's yes covers. If a Mac is unhealthy or behind, a Mac has been quiet a week, or a build was promoted, it sends Jason a notification that names a Mac and a code at most. Otherwise it says nothing. Setting the task up is a change on the Mac Studio, on Jason's yes, once.

If the Claude app is shut, nothing is lost: the status files are there for the next session.

### 5. Upkeep: the second background job

A second launch agent, `com.thebrimm.upkeep`, starts the app's own program with `--upkeep` every fifteen minutes while the Mac is awake. It is a job of its own because a run under the import's label would see itself as an import at work (`tool/busy.js:206-229`).

Its keys: `StartInterval` 900; `KeepAlive` with `SuccessfulExit` false and `ThrottleInterval` 30, so that a run which ends with 75 is started again, at once if it ran longer than half a minute and otherwise half a minute after it started; `LimitLoadToSessionType` Aqua; `AssociatedBundleIdentifiers`, so macOS lists it under BRIMM Video Studio (`tool/install.sh:434-443`); a log of its own. That `KeepAlive` also runs it once when it is loaded and at each log-in. It has no `ProcessType`, as the import's agent has none: a background type would hold the pipeline check to the slow cores. A run ends with 75 only where section 6 says so, and with 0 every other time; launchd gives no exit code a meaning of its own, and never runs two copies of one job.

**Two halves.** Like `--agent` (`tool/studio-app/Sources/Agent.swift`), upkeep begins as a plain program that touches no window code: it runs the app's own node on `tool/upkeep.js` and reads one line back. That line says what is left for the Swift half, which is only ever the updater's step of section 6. Everything else is node's, where the tests are.

A run of `upkeep.js` does at most three things, in this order, and most runs do none:

1. **Finish.** If the app is a newer build than the one that set this Mac up (`unfinished`, `tool/set-up.js:52`), and nothing is at work, it starts the engine's update run itself: `engine.js --run update --from-upkeep`, with node's `spawn`, keeping the engine's input open and never writing to it, since a closed input reads as a cancel (`tool/studio-app/Sources/AppModel.swift:66-67`). Until the engine's installer runs (its installer bar running), a finish that has sent no event that changes something (a new step, a part's state or a bar's done) for thirty minutes has its input ended, as a cancel, and is recorded as `timeout`; once the installer runs there is no limit. It reads the engine's lines to its `done` or `error`, and keeps that outcome or code for the status file. That run rewrites the import's agent and her folder as it does today (`tool/install.sh:1228-1237`), writes `set-up.json`, and runs Studio Check. If the Mac is busy, upkeep does not start the engine: it ends, and the next run tries. A finish that fails three times for one build, or ends without `set-up.json` written, is recorded and not tried again until the build changes or a day has passed, since each try loads the import's agent again and asks Claude once.
2. **Check.** If no status was written today, or the build changed, or the last status holds a skipped check, or its updates are not what this Mac's settings say, and nothing is at work, it runs Studio Check.
3. **Update.** If a newer build is on this Mac's channel and the Mac is quiet, its line tells the Swift half to take it (section 6). It asks `checkForUpdate` with a longest age of its own, three hours (`behind` keeps its day, `UPDATE_EVERY_MS`, `tool/update-check.js:8`), so most runs start nothing of the updater.

- **Quiet** is stricter than idle. Nothing is at work (`idleWhy` is empty), and no chat has used Studio for ten minutes. `edit.js` notes the time at the start of each command a chat runs (when `CLAUDECODE` is set), one time and nothing else, in Studio's support folder; `quietWhy` in `busy.js` reads it. A note that cannot be read counts as not quiet; no note counts as quiet. A chat that keeps using Studio delays an update but can never force one, and after a day `fleet.js` says the Mac is behind.
- **One run at a time.** A setup, a repair or an update run takes a lock in Studio's support folder, in node, so that the window's runs and upkeep's both honour it. A second run waits for it, shown as the installer's part waiting, and then looks again; it adds no error code. `upkeep.js` ends at once when the lock is held. Uninstall waits for it too. Today nothing stops two runs, and upkeep is started the moment the installer loads it, in the middle of the run that installs it. [2 December, whole-branch review: Uninstall does not wait for a run that holds the lock when it is chosen. Its first ask, `busy.js idle-why`, ends at once with the lock's line, and nothing is stopped. Only a run that takes the lock after that ask is waited for, by `run-lock.js`, which runs `install.sh --remove`.]
- **The marker during a finish.** Upkeep does not write the update marker once the engine has started. The engine takes the marker away where it does today, before the installer runs (`tool/setup/engine.js:280-282`), and a run that fails takes it away as today (`:642-646`).
- **Her folder's files are written whole.** A finish with nobody there may run while the Claude app is open. `writeStudio` writes each file over the old one today; it will write to a name beside it and rename that into place, as `writeSettings` does (`tool/settings.js:316-331`), so a chat that starts just then never reads half a `settings.json`. What is written does not change.

**In `install.sh`.** It gains `UPKEEP_LABEL`, `UPKEEP_FILE` and an `upkeep_agent` function beside `agent`, used only for the app (`--app`).

- A real run writes and lints the file right after the import's agent and before the check of Claude, then boots the job out and bootstraps it. `--print` shows it under a header of its own.
- **It never reloads upkeep from inside upkeep.** `launchctl bootout` of a job from inside it ends the caller before it can load the job again. The engine takes `--from-upkeep`, only with `--run update`, and passes it to `install.sh` (the environment is built afresh at each step and would not carry a word, `tool/setup/install.js:422-432`). With it, `install.sh` writes and lints upkeep's file and leaves the job loaded as it is. A changed file takes effect at the next log-in, or when the window runs Repair.
- `--remove` boots upkeep out and deletes its file too, and `--remove --print` lists it (`tool/install.sh:528-550`). A real run without `--app` does the same, so a Mac put back on a git checkout has no upkeep left to take it back for the app.
- The pins of `tool/tests/install.test.js` that count bootstraps and bootouts, and that hold the exact text of `--print` and `--remove`, change with this.

**In the Swift.** `Launch` gains `.upkeep`. A new `Upkeep.swift` that imports only Foundation holds upkeep's decisions, and is added to studio-check's sources with cases of its own (`tool/tests/studio-app-check.js:15`). `SparkleUpdater.swift` gains the windowless updater of section 6, in both halves of the file. And `launchOf` changes for good: a first word that starts with `--` and is not known ends the program at once with 0. Today any word but `--agent` opens the window (`Core.swift:107-110`), so an app older than this one, started with `--upkeep`, opens its window every quarter of an hour. That is why `ship.sh` refuses to release such a commit (section 1), and why an older copy is never put in place by hand.

### 6. A silent update, step by step

Two of Sparkle's switches change in `tool/studio-app/build-info.js:77-79`: `SUAllowsAutomaticUpdates` and `SUAutomaticallyUpdate` become true. `SUEnableAutomaticChecks` stays false, so the updater runs no timer of its own and asks no permission: upkeep says when to look. In the window app, `SparkleUpdater` also refuses any check in the background (`updater:mayPerformUpdateCheck:error:`): only upkeep looks without being asked. The window's Check for Updates… stays as it is, for a person who asks.

What follows was read from Sparkle 2.10.1's source on 2 December, and shapes the steps:

- An update that was downloaded in the background is installed when the app's process ends, however it ends, with no window and without opening the app again.
- The block that installs at once always opens the app again, so it is not used. Telling Sparkle not to relaunch cancels the install.
- The installer waits for the first running copy of the app it finds, and asks every copy to quit. If it finds none, or cannot tell that a process is the app, as can happen on macOS 26 and later, it installs at once.
- So an install can land at three moments: when upkeep ends, the moment the update is unpacked, or when some other copy of the app ends. The steps make all three safe.

**The rule everything rests on.** The updater is never started unless the update marker is live and the Mac was idle when it was written. While the marker is live no import starts and every `edit.js` command but `behind` and `update` says "BRIMM Video Studio is being updated on this Mac. Try again once it has finished." (`tool/busy.js:25`, `tool/edit.js:7365-7376`). Then nothing can be at work whenever the install lands.

**The note.** Beside the marker, upkeep keeps a note of its own while an update is under way: which build began it. It is written when the update begins and once more at the hand-over, and its file's time is never otherwise touched. [2 December, whole-branch review: its file's time is also set, with nothing written, when the updater says it is installing now: the Swift half does that just before it ends with 75 (`UpkeepMain.swift`).]

When `upkeep.js` says to take an update:

1. **No other copy.** Upkeep looks for a running copy of the app. If there is one, it does nothing this run.
2. **Marker and note.** It writes the marker (`busy.js updating begin`) and the note, and looks for another copy once more. If one has appeared, it takes both away and ends.
3. **Idle.** It waits for two idle answers in a row, as the window's check does (`gateNext`, `tool/studio-app/Sources/Updates.swift:26-47`), writing the marker again every thirty seconds. If more than a minute passes between two writes, the Mac slept: it writes the marker at once and starts the count again. If the Mac is not idle within ten minutes, it takes the marker and the note away and ends.
4. **The updater.** It turns automatic updates on in the app's preferences and clears any version a person skipped there, since a skipped version is never offered in the background. It starts the updater with a user driver of its own (below) and asks it to check in the background. The updater downloads the update, checks its signature before it unpacks it (`SUVerifyUpdateBeforeExtraction`), and unpacks it.
5. **What the updater says next.** Upkeep waits for the first of four things:
   - *It will install when the app ends* (`updater:willInstallUpdateOnQuit:immediateInstallationBlock:`). Upkeep answers yes and leaves the block alone. Step 6.
   - *It is installing now*, with no such word before it (`updater:willInstallUpdate:`). The bundle is being swapped under upkeep. It writes the note again and ends with 75 at once, starting nothing more from the bundle.
   - *The cycle has ended with nothing to install*: no update after all, a download or a check that failed, or an update that needs a person. Upkeep takes the marker and the note away, asks the import to look (`busy.js updating end --look`), records the code and ends with 0.
   - *Thirty minutes have passed.* It cancels the download and does as for the third.
6. **The hand-over.** Upkeep asks twice more whether the Mac is idle. While anything is at work it does not end, however long that is: it keeps the marker live and keeps asking. It looks for another copy of the app, and waits for that to close. Then it writes the note again and ends with 75. The installer, which was waiting for that process to end, swaps the bundle. Nothing is opened.
7. **After the swap.** launchd starts upkeep again. A run that finds the note, before it does anything else:
   - is the build that wrote it, and the note is less than five minutes old: the swap has not landed yet. It writes the marker again and ends with 75.
   - is a newer build: it finishes (section 5, step 1), and takes the note away at the end.
   - is the build that wrote it, and the note is older than five minutes: the install did not happen. It takes the marker and the note away, asks the import to look, records `not-installed`, and ends with 0.

**The driver that shows nothing.** In a background check with automatic updates on, Sparkle calls the user driver only when it wants a person: an update it may not install without a password, one marked critical or major, or one kept from an earlier try. Upkeep's driver answers every call that waits for an answer, or the cycle would never end, and it never answers Skip or Install.

| Sparkle asks the driver to | Upkeep's driver |
| --- | --- |
| ask permission to check | answers no checks and no profile |
| show an update that was found | answers Dismiss, and records `needs-person` |
| show that the update is ready to install and relaunch | answers Dismiss |
| show that no update was found, or an error | acknowledges it, and records the error's code |
| show that a download began | keeps the block that cancels it, for the thirty-minute limit |
| show release notes, progress, installing, or dismiss | does nothing |
| show that the update was installed | acknowledges it |

**The window during an update.** A copy of the app that is started while the note is there does not open. Before it makes a window or becomes an application, it shows a notice of macOS's own, "BRIMM Video Studio is updating itself. Open it again in a minute.", and ends. So the installer never has a window that stays open to wait for, and a window opened by chance in those minutes cannot hold an install back until some later hour.

**Whether upkeep's updater step is a plain program or an application.** A plain program with a run loop, no Dock icon and no place among the running applications is the simplest, if Sparkle's updater runs in one: a probe says so before the Swift is written (Trials). If it must be an application, it is one with the accessory policy, and two more rules hold: asked to quit, it writes the note and ends with 75, never through the application's own quit, which would end with 0; and asked to open, or handed the update link, it shows the notice above.

**Between the swap and the finish.** The app is new and her folder's files are the old build's until the finish, usually under a minute. An open chat keeps its old skill, and its hooks as they were when it started, for as long as it stays open. So every release keeps, with no time limit:

- the places of `guard.sh`, node and `edit.js` inside the bundle, and the hook's arguments (`tool/studio.js:80`). A test pins them; changing them is a lock change.
- every `edit.js` command and flag, and every spelling of node, that the skill of the last promoted build uses.
- no answer of the guard that leans on a settings rule the old folder does not have.

The newest guard decides every call, and the old settings are as tight as they were. The lock is not made to close for that minute, because a finish that failed would then lock Sallie out of Studio until Jason acted. A finish that fails is reported instead: `update` fails in the status, `behind` says so in her next chat, and upkeep tries again.

A release that narrows what the guard lets through, such as the guard that takes node only in quotes, is promoted only when every Mac's status shows `folder` passed on a build that already writes the new spelling.

### 7. Words that change

Each of these tells her to act today. Each will say that Studio looks after itself, and none will tell her to update:

- `behind` no longer says that a newer version is ready, and the skill no longer tells Claude to offer "update Studio" (`tool/studio/SKILL.md:14,135`, and the same lines of `SKILL-open.md`). Whether a Mac is behind is `fleet.js`'s to say, to Jason.
- `UNFINISHED` (`tool/set-up.js:11`): "BRIMM Video Studio was updated on this Mac and is finishing by itself. If this still shows in ten minutes, open BRIMM Video Studio once, then start a new chat."
- `UPDATE_SAY` (`tool/build.js:13`) and the guide's update line (`tool/setup/guide-template.html:80`): BRIMM Video Studio keeps itself up to date.
- The refusal of an episode a newer build wrote (`NEWER_SAY`, `tool/build.js:25`, used in `edit.js`, `reading.js` and `reel-candidates.js`) keeps something to do: "the episode was written by a newer BRIMM Video Studio, which reaches this Mac by itself within a day or two. Until then, ask Jason."
- `update` stays an `edit.js` command and still opens the app's check, as a way through if the silent path is stuck.

The tests that pin these sentences change with them: `tool/tests/studio.test.js:539-550`, `set-up.test.js:59`, `build.test.js:110`, `setup-guide.test.js:35,110`, and those of `update-check`, `edit-update` and `behind-installed`.

`tool/guide.js` and `tool/guide-note.js` say nothing of updates and are not touched.

### 8. One pasted line installs over any copy (2 December, from Jason)

[2 December: this section was "later", and said to put an older copy in the Trash first. Jason asked that the install "detect old versions of brimm video studio and write over them without user intervention or issues", and that it be tried by installing on his MacBook. It is built now, as Phase 5.]

**What it gives.** One line pasted into Terminal, on any Mac: one with no copy, one with 1.0.0-beta.4 or any older build, one with a copy in Downloads or left on the Desktop. It ends with the newest build in Applications, set up or finished, its status file written, and nothing on screen but Terminal's own lines. Or it ends with one plain sentence saying why not, and the Mac as it was. Nobody clicks, unzips, drags or answers anything, but on a Mac never set up, where the setup window must ask its questions.

[2 December, as built in Phase 5: copies are looked for only in Applications and the home's own Applications folder (Jason: "Only Applications"), so a copy in Downloads or on the Desktop is left where it is, never read, moved or named. A development Mac, such as the Mac Studio, or settings that cannot be judged, end the line before it makes, loads or downloads anything. Every choice made in building it is in the Phase 5 plan's "Decided here" (`docs/superpowers/plans/2026-12-02-distribution-phase-5-take-over-plan.md`), each with its reason, and `docs/memory/decisions.md` keeps them. The brackets below say where the build differs from this section.]

**Why the new copy does the replacing.** macOS does not let a program such as Terminal change or remove an app in Applications without a permission a person must grant (App Management). It does let an app replace another app signed by the same developer: that is how the app's own updater has replaced it three times on these Macs. So the script only fetches, checks and starts the new copy; the new copy, signed by the same team as the old one, replaces it.

**`get-studio.sh`**, kept in the repository and put on the update host by `ship.sh` beside the appcast, at `https://updates.thebrimminsights.com/get-studio.sh`. The pasted line downloads it with `curl`, checks it against a SHA-256 the line itself carries, so a script changed on the host is never run, and runs it with `zsh`. It uses only what every Mac has (`curl`, `ditto`, `codesign`, `spctl`, `plutil`, `shasum`, `launchctl`): a Mac with no copy has no node. In order:

1. **Which build.** It reads the feed and takes the newest item this Mac may take: the proven channel, or the build the line names (`--build <n>`), whatever its tag. The line for Jason's MacBook names the build, so that the MacBook takes an early release before it is promoted.
2. **No step down.** It reads the build of each copy already on the Mac (below) and stops when the one it would install is lower than the highest of them: "This Mac has build <m> of BRIMM Video Studio, newer than build <n>. Nothing was changed."
3. **The download.** It downloads the zip with `curl`, which marks nothing as a download, into Studio's own install folder, `~/Library/Application Support/BRIMM Video/install/<build>/`, checks its length against the feed's, and unpacks it there with `ditto`. Nothing goes to Downloads, so there is no quarantine, no first-open question and no "damaged" dialog.
4. **The checks.** `codesign --verify --deep --strict`; its team is the line's (`--team`), or that of the copy already in Applications when the line names none; `spctl` says Notarized Developer ID; its bundle identifier is Studio's; its build is the one chosen. The team is in the line and never in the repository.
5. **The hand-over.** It starts the new copy with `--take-over` as a one-shot launchd job (`launchctl bootstrap` of a job file in the install folder, taken away when the job ends), so that the new copy is its own responsible process for macOS, as the updater's installer is, and not Terminal's child. It waits for the job's result file and prints its lines.

[2 December, as built in Phase 5 (`tool/studio-app/get-studio.sh`):

- **No one `get-studio.sh` on the host.** `ship.sh` puts each script at an address named by its own SHA-256, `https://updates.thebrimminsights.com/get-studio/<sha256>.sh`, at step 9 before the appcast, so no put ever replaces a script a line already names; it is put and read back unless the host serves those bytes there already. The line fetches it into a temporary file, checks it with `shasum -a 256 -c`, runs it as `/bin/zsh -f` only when it matches ("This installer is not the one the line names, so it was not run. Ask Jason for the newest line." otherwise), and removes the file either way. The script takes `--team <team>`, required, `--build <n> --zip <sha256>` together, and `--updates early`. `ship.sh` prints two lines after its record, just before its "Published" line: the proven line (the team alone), which takes the newest promoted build, and the MacBook's line, which names the release's build and carries its zip's SHA-256, which the download must match, with `--updates early`. The team is read from the built app's signature (`ship.js team`), so it never enters the repository.
- **The stops before anything else.** First the settings, by `plutil` alone: a settings file whose `version` is not 1 ends with "This Mac's BRIMM Video settings cannot be read, so nothing was changed.", and one whose `mode` is `dev` (by `plutil` or by the file's text) with "This Mac runs BRIMM Video Studio from its development copy, and the app does not take it over. Nothing was changed.", before the install folder, its lock, any `launchctl` or any `curl`. Then the script's own lock (`get-studio.lock` in the install folder), so two lines pasted at once never run together; a take-over job still running ends the line ("already being installed"), and one that has ended but is still loaded is booted out: the script boots out only its own take-over job, and only once it has ended. Then the feed, read into the install folder, and the build: never one below the script's `lowest` (6, release 2's, the first that knows `--take-over`; `ship.sh` stops a release below it), the newest untagged build at or above it without `--build`, and with `--build` that build whatever its tag; its download must be a zip directly under `releases/`, its name only of the characters `release.js` allows there (`URL_NAME`), so no subfolder and nothing curl would glob. A build is 1 to 9 digits with no leading 0, and every number from the feed, a file or the line is checked as digits before use.
- **The install folder** is `~/Library/Application Support/BRIMM Video/install/`, and each run downloads into a folder of its own in it, `<build>-<pid>-<random>/`, not `install/<build>/`. A run folder that `mkdir` could not make is never removed (it is another run's). The download has a stall limit and half an hour at most, its length is the feed's, and with `--zip` its SHA-256 is the line's.
- **The checks are one requirement, and the team is never taken from a copy on the Mac.** `codesign --verify --deep --strict -R "=anchor apple generic and identifier \"com.thebrimm.video-studio\" and certificate 1[field.1.2.840.113635.100.6.2.6] and certificate leaf[field.1.2.840.113635.100.6.1.13] and certificate leaf[subject.OU] = \"<team>\""`: Apple's anchor, Developer ID, the line's team and Studio's identifier at once. Then the new copy must satisfy the designated requirement of each copy at `BRIMM Video Studio.app` in the two Applications folders whose requirement names a team, since macOS keys the privacy grants to it ("The new copy of BRIMM Video Studio is not signed the way the one in Applications is, so nothing was changed."); its name and build; that it holds `take-over.js`; and last `spctl`. A failure up to and including that assessment removes the run's folder.
- **The step down reads only the two Applications folders**, and in them only folders whose names end `.app` and hold "brimm" in any case, never a link, so no other app's Info.plist is opened. A newer copy ends with 0 and the sentence of step 2.
- **The job and its result.** The job is `com.thebrimm.take-over`, its file `com.thebrimm.take-over.plist` in the install folder (mode 0644, never in `~/Library/LaunchAgents`): `ProgramArguments` the new copy's program, `--take-over` and, when given, `--updates early`; `RunAtLoad`; `LimitLoadToSessionType` Aqua; `AssociatedBundleIdentifiers` Studio's identifier; `StandardOutPath` and `StandardErrorPath` `take-over.log` beside it; no `KeepAlive`. The result file is `take-over.txt` beside it: one sentence a line, then `END <code>` (`installed`, `window`, `newer`, `busy`, `open`, `refused`, `dev`, `failed` or `unfinished`). The script prints each new line, looking every two seconds for up to two hours. At that limit it says the install goes on by itself and leaves the job alone; a job that ended with no `END` is said by what the two Applications folders hold now. After `END` it waits up to a minute for the job to end, boots it out, and removes the job file, the result file, the feed and the log (the log is kept after `failed`, `unfinished` and `refused`). It ends with 0 for `installed`, `window` and `newer`.
- **The script never changes, renames or removes a bundle once it has handed over** (Jason's ruling of 15:45): since macOS 13 Gatekeeper guards a checked app from other teams' code, and the script is Terminal's child. The take-over, BRIMM's own code, removes its own run folder after its `END`, and its `begin` removes every earlier one (step 6 below).]

[3 December, after the whole-branch review (`get-studio.sh`, and `ship.js` `pastedLine`):

- **The line's fetch** is an `if`: curl has a minute to reach the update host and two minutes in all (`--connect-timeout 60 --max-time 120`), and a fetch that fails prints "The update host could not be reached, so nothing was changed. Check this Mac's internet connection, then paste the line again." and runs nothing; curl's own error line can show above it. The file is removed whatever happens. [3 December, review: only when the person's shell gets to the line's last command, `rm -f "$f"`. Closing the window, or Control-C during the fetch, leaves the file in this Mac's temporary folder, which macOS clears. The line itself is unchanged.]
- **A job has ended** only when `launchctl print` shows `state = not running` with `runs` above 0, and is gone when `launchctl print` cannot find it; any other, one about to start included, is live. At the start a live job ends the line ("already being installed"), and in the wait for its own job the script looks at a live one again.
- **What a stop, or a signal (Control-C, or the window closed), leaves before the hand-over:** the install folder, its lock let go, with what earlier runs left in it but the feed, which goes, and, once step 10 has begun, an earlier run's job file and result file, which step 10 replaces and removes. This run's folder goes too, with its download and its copy, until the copy has passed its assessment; from then on it is left for the next take-over's `begin`, as this run's job file is when a signal comes between its writing and the hand-over. From the hand-over on, a signal only lets the lock go.
- **New sentences.** An install folder, its lock or a run folder that cannot be made: "BRIMM Video Studio's install folder on this Mac could not be made ready, so nothing was changed. Ask Jason." A job that ended with no `END` on a Mac that had no copy and still has none: "The install stopped before BRIMM Video Studio was put on this Mac, so nothing was changed. Paste the line again." The older copy is said to be hidden only when its hidden name holds a folder and not a link.
- **The zip's SHA-256** is read from standard input, so a home whose name holds a backslash or a new line still matches.
- Words it does not take: "Say: /bin/zsh -f get-studio.sh --team <team> [--build <n> --zip <sha256>] [--updates early]", ending 2 [3 December, review3 B4: "The line's words are not right: copy the whole line again from Jason's message.", ending 2, naming no path]. A test hook, `BRIMM_GET_EVERY`, sets the time between two looks at the job in tenths of a second (20, two seconds, by default; half of it after `END`).]

**`--take-over`**, a new first word of the app's program, like `--upkeep`: a plain program with no window. Its decisions and its file work are in node, `tool/take-over.js`, run with the new copy's own node; the Swift half only quits the app's other running copies. In order:

1. **The copies.** It finds every copy of the app on the Mac by its bundle identifier: in `/Applications`, `~/Applications`, and the top of `~/Downloads` and `~/Desktop`, with Spotlight's list where it answers. A copy in a git checkout, or any other place, is left alone.
2. **Nothing at work.** It writes the update marker, so that no import and no chat's command starts, and waits for an idle Mac (`idleWhy`, which also sees a Reel Kit job), writing the marker again as upkeep does. It takes the one-run lock. If the Mac is not idle within thirty minutes, it takes the marker away and ends: "Something was at work on this Mac for half an hour, so nothing was changed. Paste the line again later."
3. **The old copy's jobs and windows.** It boots out the import's agent and upkeep's, which run the old copy's program, and asks each running copy of the app to quit, as a person's Quit does. A copy that is in the middle of a setup or an update does not quit until that has ended; the take-over waits for it within the same thirty minutes.
4. **The swap.** The copy in Applications, if any, is renamed aside within the same folder; the new copy is put in place with `ditto` under a temporary name and renamed over; the old one goes to the Trash. A failure at any point puts the old copy back where it was and starts its jobs again. Older copies found elsewhere (step 1) go to the Trash too, so nobody opens one by chance. Nothing is ever deleted outright.
5. **The finish.** On a Mac already set up, it runs the new copy's engine with `--run update` and nobody there, as upkeep's finish does (section 5), which rewrites the import's agent and her folder, adds upkeep's agent, and runs Studio Check. On a Mac set up from a git checkout (the engine's takeover) or never set up, it opens the new copy's window, whose setup needs a person. The line may also say `--updates early`, which the take-over writes into the settings before the finish: the line for Jason's MacBook does.
6. **The end.** It takes the marker away, lets the lock go, asks the import to look, removes the install folder, and writes its result for the script: one sentence, such as "BRIMM Video Studio 1.0.5, build 5, is installed and set up. Nothing more needs doing." When macOS refuses the swap, the old copy stays as it was and the sentence says so and names the way through that always works: "update Studio" in a chat, the old copy's own updater.

[2 December, as built in Phase 5 (`tool/take-over.js`, `take-over-copies.js`, `take-over-swap.js`; the Swift half `TakeOverMain.swift` and `TakeOver.swift`). The node half has three phases, `may`, `begin` and `swap`, and the Swift half runs them in turn:

- **`may` comes first and only reads**, so a refused line closes no window. It refuses, in order: a development Mac or settings it cannot use (`dev`, `failed`); a copy that cannot read its own build file; a step down, counting the build that last set the Mac up (`set-up.json`); anything at the target that is not a plain folder holding Studio, a link included, which is never read through ("Something that is not BRIMM Video Studio is named BRIMM Video Studio.app in Applications, so nothing was changed."); and a new copy not signed as the one it would replace (`unlike`). Only then does the Swift half ask the app's other running copies to quit (`NSRunningApplication.terminate()`, as a person's Quit, never forced), and `begin` runs.
- **Step 1, the copies, is "Only Applications" (Jason):** `/Applications` and `~/Applications`, by listing names that end `.app` and hold "brimm" in any case, by `CFBundleIdentifier`. No Spotlight, Downloads or Desktop: a copy there, or one the settings name anywhere else, is never read, moved or named, and `set-up.json`'s build stands for it in the step down.
- **Step 2:** `begin` removes every earlier run's folder in the install folder; waits while an update is in other hands (a marker it did not write is live, upkeep's note is fresh, or upkeep's job runs with its note there or another run holding the one-run lock); writes the marker; waits for an idle Mac; takes the one-run lock in the Swift program's name, so it is held across `begin` and `swap`; and looks again for an update in other hands. "Waiting for this Mac to be free: something is at work on it." is written when the Mac is not idle, and also when another live run holds the one-run lock, so a long wait is never silent. The Swift half then waits for the other copies to quit, asking any not yet asked at each turn, within the same half hour (`open`: "A copy of BRIMM Video Studio that is open did not quit within half an hour, so nothing was changed. Quit it, then paste the line again.").
- **Step 3: no job is booted out or loaded** (the coordinator's ruling). While the marker is live the import does not start, and while the take-over holds the one-run lock upkeep ends at once, as in release 1's silent update; the finish's installer reloads both. So a take-over that stops at any point leaves both launch agents loaded.
- **Step 4, the swap:** `swap` waits for a free Mac again with the lock kept, then reads the target's build twice, thirty seconds apart, until two reads agree (an update a window held lands as it quits, and is judged as a step down), asks again whether the Mac is idle and upkeep at work, mends a half swap an earlier run left, and judges the refusals again. Then "Putting the new copy in place.": it makes the hidden name `.BRIMM Video Studio.app.new` as an empty folder first, so an account that may not change Applications is refused (`locked`, which also names an administrator's password) before anything is copied; copies the new copy there with `ditto` (ten minutes at most); checks it there with `codesign --verify --deep --strict` against the replaced copy's designated requirement, or its own where none is replaced (on 2 December, on the Mac Studio, build 5's copy verified deep and strict at that hidden name and again after the rename into place); renames the old one aside (`.BRIMM Video Studio.app.old`) and the new one over; and puts the old one in the Trash by `/usr/bin/trash -s`, Apple's own call, in a program of its own with thirty seconds, from a staging folder under its visible name (a rename into `~/.Trash` only where that program is missing, macOS 13 and 14). A Trash that fails leaves the old copy hidden in Applications (`.BRIMM Video Studio.app.old`, then `… .old <n>`), says so, and is tried again at the next run. Every other copy in the two Applications folders goes to the Trash too, compared with the copy now in place by device and inode, never by name; the copy the settings name keeps its place until the finish ends well, since the jobs run its program until then. Nothing is ever deleted outright.
- **Step 5, the finish:** on a Mac set up from the app, the take-over lets the lock go, says "Finishing the install on this Mac. This can take a few minutes.", and runs the new copy's engine with `--run update` and nobody there, as upkeep's finish does (`upkeep.js` `finishWith`, here not from upkeep), whose installer rewrites and reloads both jobs. `--updates early` is written only where there are settings: a Mac never set up stays proven until it is ("This Mac has no settings yet, so it takes proven releases until it is set up."). A finish that fails after a good swap leaves the jobs loaded and says to open the app once (`unfinished`).
- **Step 6, the end:** every end writes its sentence and then `END <code>` to `take-over.txt`, and removes the take-over's own run folder last. The installed sentence asks for a new chat: "BRIMM Video Studio <version>, build <n>, is installed and set up. Start a new chat in Claude so it reads this version." On a Mac not set up from the app (never set up, or set up from a git checkout before the app) the lock and the marker are let go and the new copy's window is opened (`window`), whose setup needs a person.
- The take-over works only on the Mac's own home: it refuses `BRIMM_VIDEO_HOME`.]

[3 December, after the whole-branch review (`take-over.js`, `take-over-swap.js`):

- **The mend is made in both Applications folders** before the refusals are judged again, since a hidden copy is not one the look for copies finds. A hidden old copy whose put-back is refused again, in either folder, ends the line with "The older copy of BRIMM Video Studio is hidden in <place>, and this Mac did not let it be put back, so nothing was changed. Ask Jason." (`END failed`), since the same rename was just refused; any other rename the mend could not make ends with "The new copy could not be put in place, so the old one was left as it was. Paste the line again." (`END failed`). A Trash in the mend that leaves the old copy in its staging folder sets it aside from there.
- **A link is left alone:** a link at `.BRIMM Video Studio.trash`, `.BRIMM Video Studio.app.old` or an `… .old <n>` name is never looked into, renamed or Trashed.
- **The marker through the finish:** the take-over writes it as the finish starts and every thirty seconds while it runs, until the engine says its installer runs, when the engine takes the marker away itself; once the finish has ended the take-over takes it away and asks the import to look, once. The finish is `take-over.js` `finishAt`: `finishWith` with the new copy's own node and engine, and no `--from-upkeep`.]

What a person sees: the lines in Terminal, and at most macOS's own notice that BRIMM Video Studio added an item that runs in the background, which is upkeep's agent, once.

**`--doctor`** stays for later: the same script's second use, for a Mac whose app will not start and so cannot report. It reads what Terminal can read without the app (is the copy there, what `codesign` and `spctl` say of it, the two agents' state, macOS's version, free space) and writes `<this Mac>.doctor.json` beside the status files, in the status file's schema and codes, with no program's output copied into it, and only if the BRIMM Video folder is there.

### 9. The bridge from 1.0.0-beta.4

Both laptops run 1.0.0-beta.4. It never updates by itself, its channel is its build's, and it is offered every item on the feed, tagged or not. So the first build of this design reaches each laptop by one last step done by hand. [2 December: that step is now the one pasted line of section 8, which takes over beta.4 with no click. "update Studio" in a chat, Install Update, Install and Relaunch stays as the way through if macOS refuses the swap. Jason does not have Sallie's laptop: her checks are skipped, and her laptop takes the new build later by the same line. The MacBook goes first, as below.] [2 December, Phase 5: the MacBook left 1.0.0-beta.4 by the three clicks, with release 1, and the line comes in release 2. How Sallie's laptop leaves 1.0.0-beta.4 is open, and Jason's to say (the Phase 5 plan's Decided 21). Recommended: the three clicks ("update Studio", Install Update, Install and Relaunch), on his word, while the newest item on the feed is the build he wants her on, since that route took the MacBook from the same beta.4 on 2 December and the line has never run over beta.4. If he chooses the line, a rehearsal over 1.0.0-beta.3 in the Mac Studio's Studio Test account, with Jason at that screen, comes first.]

1. The first release is made with `ship.sh`, once the first three pieces are merged. Its yes also covers the new launch agent on each laptop, and Jason is told so when asked.
2. Jason updates his MacBook, with it at hand when the release is published. Its status file is the check of that update. Claude, in his MacBook's own checkout, sets it to early on his yes: `settings.js set --updates early`. This release changes the lock's files (the skill's words, `settings.js`), so it gets the by-hand pass of section 10 while he is there. [2 December, whole-branch review: not in a checkout. The MacBook runs Studio from the app, and a checkout from before this design does not know `--updates`, so the command is the app's own node with the app's own `settings.js`: `"/Applications/BRIMM Video Studio.app/Contents/Resources/node/bin/node" "/Applications/BRIMM Video Studio.app/Contents/Resources/Studio/tool/settings.js" set --updates early` (`docs/setup/studio-app.md`, step 4).]
3. A second release follows, small or empty. The MacBook takes it by itself. That is the trial of the silent path (Trials), watched by Jason and read from the status file. It is then promoted.
4. Sallie's laptop takes that proven build by its one last update by hand. Because beta.4 is offered the feed's newest item whatever its tag, this is done while the newest item is the promoted one, and no early release is published until it is done. From then on her laptop follows the proven channel and updates by itself. [2 December: Jason's plan publishes releases 1 to 3 before her laptop moves, so the guard of no early release is gone. In its place, before release 1 is published, Jason tells Sallie not to say "update Studio" until he says so, since her beta.4 offers her each release at the start of every chat; it is a step on release 1's by-hand page (`docs/setup/studio-app.md`).]

### 10. What stays by hand

- Jason's one yes for each release.
- The one pasted line on each laptop that runs beta.4 (section 8). [2 December: it was the one last update by hand.] [2 December, Phase 5: the MacBook left beta.4 by the three clicks, with release 1, and how Sallie's laptop leaves it is Jason's to say (section 9). The line is for a new Mac, an older copy, and Trial 6.]
- On the Mac Studio, once: if macOS asks whether `codesign`, `notarytool` or `generate_appcast` may use the keychain, Jason chooses Always Allow. For those three only (section 13).
- When a release changes the lock's files, or when the Claude app's own Claude Code has changed on the MacBook since the last pass (`fleet.js` says so): one short pass on the MacBook of the asks only the Claude app can show (the date; a file outside the folder; a command in the terminal panel; publishing a page; a connector; a screenshot; the mode menu), on a by-hand page of a handful of steps. Then `--lock-checked`.
- On a new Mac: one pasted line, the setup window, macOS's own questions and the sign-ins.

What is no longer done by hand: the read-only checks before and after an install or an update, repeating on one Mac what another proved with the same build, and the rollout checks of each release.

### 11. Rules that change

- **CLAUDE.md, "Nothing is installed on a Mac…"** stays, with: "Jason's yes to a release is his yes to that version installing itself on each laptop. A release that adds or changes a launch agent says so when it asks."
- **CLAUDE.md, "Studio itself never posts, sends or publishes anything"** stays, with: "Publishing a release of the app to its update host, on Jason's yes, and a notification to Jason that names a Mac and a code at most, are not posting: neither carries anything of a video, a session or a client."
- **CLAUDE.md, "Every by-hand step for Jason goes into an artifact…"** stays, with: "A by-hand step is written only for what needs a person's eyes or click. What a Mac can say about itself comes from its status file."
- **CLAUDE.md, "Run and test"** gains the release: one command, `tool/studio-app/ship.sh`, run by Claude on the Mac Studio on Jason's yes for that release; `--print` says what it would do. And at the start of a session on the Mac Studio Claude runs `fleet.js`.
- **`docs/memory/decisions.md`, line 50** (a yes for each of build, notarize and staple; notarizing kept out of the scripts) becomes: one yes for a release covers its build, signing, notarizing, publishing, and its promotion once an early Mac has proved it. Apple is sent exactly what it is sent today.
- **`docs/memory/decisions.md`, line 57** (a yes for every change on a Mac) keeps merges, pushes and installs by hand, and adds the release's yes as above.
- **The Phase 8 plan**: both laptops on beta (line 48, and "Open for Jason" 1) becomes the MacBook early and her laptop proven; a yes before each Install click ("Open for Jason" 3) is retired.
- **The Mac app's design**, section 5 (automatic installs off; the person decides) and its CLAUDE.md lines (publishing is his) are corrected in place, in dated brackets, as its earlier corrections are.

### 12. What becomes of Phase 8's unfinished work

- **The setup document** (Part 2, Task 6) is a new, short file written for this design, with the pasted line for a new Mac, what the status file shows, and no "update Studio". `docs/setup/sallies-laptop.md` is kept as the record of how her laptop was set up, since tests pin its steps (`tool/tests/install.test.js:759-860`, `edit.test.js:138`, `unedited.test.js:2343`). The README keeps every sentence a test pins.
- **README, wiki and gotchas** (Task 7) and the **CLAUDE.md text** (Task 10) are this design's own documents.
- **The guard that lets node through only in quotes** (Part 3, Task 9) ships as an ordinary release after the bridge, under section 6's rule for a guard that narrows. Check 42, which read each folder's node by hand, is the status file's `folder` check.
- **Check 43**, the rollout of the next build, is sections 2 and 9.
- **Checks 33, 35 and 40, and check 47**: a first video is the pipeline check and ordinary use; the lock is the `folder` and `guard` checks and the pass of section 10. Uninstall and a moved copy were proved in Studio Test and are not asked again.
- **The deploy keys** (checks 36 and 41): Claude deletes both in GitHub on Jason's yes, from the Mac Studio. The key files left on the laptops then open nothing, and go to the Trash whenever someone is next at each Mac, with the old copies (check 44).
- **The spike's two files on the update host** (check 45): Claude deletes them with `cf` on Jason's yes.

### 13. What this trusts, said plainly

Today a person installs each update on each laptop. After this design nobody does. So what stands between the Mac Studio and Sallie's laptop matters more than it did:

- **The keychain.** With Always Allow, any program that runs as Jason on the Mac Studio can sign as his Developer ID, notarize under his account and sign an update, without a question. That is the price of a release that needs nobody at the Mac Studio; a keychain that locks itself would ask for a password at every one. The allowance is for `codesign`, `notarytool` and `generate_appcast` only, never for `generate_keys`, which could write the update key out: `release.sh` no longer runs it (section 1).
- **The update host.** The Mac Studio's `cf` sign-in can write the bucket, as it can today. Whoever holds it can publish to the feed, and can decide what each Mac is offered (section 2). A token limited to that one bucket would narrow what `ship.sh` itself uses, but protects nothing while the wider sign-in is also on the Mac. That is Jason's to change in Cloudflare if he wants it.
- **What gets signed.** `ship.sh` builds only a commit of `origin/main`, with that commit's own scripts and programs whose hashes that commit names. A merge needs Jason's yes, and so does a release.
- **What is not there.** No way into a laptop is added: no remote login, no management, nothing a laptop listens for. A laptop only fetches a signed update and writes a status file.

## Trials

What is not proven, and what settles each. None needs a by-hand page.

1. **A release with nobody at the Mac Studio.** Whether `codesign`, `notarytool` and `generate_appcast` run from Claude's session with no keychain question. The first real release shows it. If one asks, the step runs out of time and says so, and Jason allows it once.
2. **The updater in a plain program.** Whether Sparkle's updater starts, looks at a feed and ends its cycle in a program that is no application. A probe in a scratch folder, with a made-up app, a throwaway key and a feed that offers nothing, shows it without installing anything. It decides the shape of upkeep's Swift half (section 6).
3. **A windowless update on macOS 27.** Read from the source but not yet seen on a Mac: which of section 6's three moments the install lands at when upkeep is started by launchd; that it is installed with nothing on screen and nothing opened; that launchd starts upkeep again from the new copy without the agent being loaded again; that macOS's privacy grants and the background item survive the swap; and that adding the second agent shows no more than macOS's own notice. The MacBook's first silent update shows all of it (section 9, step 3), and its status file is the record. If the updater will not install that way, the fallback is the block that installs at once: the app then opens once after each update to finish, which is automatic but shows.
4. **An update on Sallie's laptop without a password.** Sparkle asks for one where the person may not write to the folder the app is in. Her one last update by hand shows it. If macOS asks, the app goes to the Applications folder in her home, where it does not.
5. **`say` from a launch agent.** If it makes no sound file there, the pipeline check uses a tone, and is judged on the programs running and not on a transcript.
6. **The take-over on macOS 27** (section 8). Apple documents that an app may be replaced by another signed by the same team, and developers report exceptions. Whether the new copy, started as a launchd job of its own, renames the old copy in Applications aside, puts itself in place and Trashes the old one with no App Management question. Jason's MacBook shows it, with its beta.4. If macOS refuses, the take-over changes nothing and says so, and "update Studio" is the way through. [2 December, Phase 5: the MacBook runs release 1 (build 5) now, so the trial is a take-over from build 5 to release 2's build (Jason: "Install over release 1"). Before release 2 is published the MacBook is set to proven, so upkeep cannot take release 2 first, and it is pasted the line that names release 2's build and its zip's SHA-256, with `--updates early`. Jason notes every notice macOS shows with the app it names (App Management, Automation, "Background Items Added"; none is the hope), what Applications, the Trash, the Dock and Login Items hold after, and `fleet.js` then reads the MacBook's status. If macOS refuses the swap, the MacBook is set back to early before the `refused` sentence's way through. What it cannot show: a take-over over beta.4 (no upkeep job, older quit rules) and Sallie's account. The steps are the Phase 5 plan's "Trial 6 on Jason's MacBook", written as an artifact with release 2's by-hand page; Trial 7, on the same page after it, is Reel Kit set up by itself on the MacBook, once Jason has said yes to putting its zip in BRIMM Video.]

## Phases

Each is its own run of commits, with the whole suite passing at its end. Nothing is merged, and no release is made, without Jason's yes.

1. **Releases and channels**: `ship.sh`, `shipped.json`, the vendored programs' pin, promotion and its gates, each Mac's `updates`, the channel no longer the version's, the feed that cannot be moved. First relief: releases stop being pasted.
2. **Studio Check**: `health.js`, the guard's canned cases, the pipeline check, the status file, `fleet.js` and its list, promotion asking the early Mac's status, the engine running the check at the end of each run. Second relief: no more commands pasted and typed back.
3. **Upkeep and silent updates**: the `--upkeep` mode, the second agent, quiet, the one-run lock, the updater's switches and its windowless step, the window that does not open during an update, her folder's files written whole, the words of section 7.
4. **The documents and rules**: sections 11 and 12.
5. **One pasted line installs over any copy** (2 December): `get-studio.sh`, `--take-over`, `tool/take-over.js`, and `ship.sh` putting the script on the update host. With it, from the Reel Kit work merged on main: the update's finish refreshes Reel Kit's programs (`refreshReelKitPrograms`), `idleWhy` sees a Reel Kit job (`workerLockOf`), and the setup engine installs Reel Kit (the Reel Kit plan's Task 19). Built before the documents, which then cover it. [2 December, as built (release 2; `docs/superpowers/plans/2026-12-02-distribution-phase-5-take-over-plan.md`): `get-studio.sh` (with `lowest=6`), `--take-over` (`tool/take-over.js`, `take-over-copies.js`, `take-over-swap.js`, the app's `TakeOverMain.swift` and `TakeOver.swift`), and `ship.sh` holding each release to the script's `lowest`, putting the script at `get-studio/<sha256>.sh` and printing the lines to paste. `install.sh` writes the import's and upkeep's job files whole (`write_whole`: a temporary file in Studio's support folder, `plutil -lint`, then renamed over; never a temporary file in `~/Library/LaunchAgents`). In place of Task 19's engine stage, Reel Kit sets itself up with nobody there: upkeep's quiet chore (`upkeep.js` `reelKitChore`) runs one stage on each quiet run that takes no update (`reel-kit-install.js` `quietStep`), from the shared zip Claude puts in BRIMM Video on Jason's yes (`.reel-kit/reel-kit-<version>.zip`, whose presence is the switch), every download resuming and giving up when stalled; `upkeep.json`'s `reelKit` keeps how far it got, and `reelkit status` says it. A chat install whose cutout's stage alone fails keeps everything else, so a first install ends set up without the cutout (CI-6); on the Mac Studio, which runs no upkeep, only running the install again from a chat then sets the cutout up. No engine stage, no `reelkit` progress part, no Review line: a new Mac's setup leaves Reel Kit to the chore too (open for Jason, the plan's Decided 26).] [3 December, after the whole-branch review (the plan's "Changed on 3 December"): `write_whole` makes each job file mode 644 before its check, whatever the installer's umask. A failed stage of the chore waits an hour, and a day after three failures in a row, only on the build that failed: a new build is tried at once, with three tries of its own; a wait for room is held an hour on its build. While Reel Kit is not ready, `reelkit status` says when the chore cannot go on by itself, a wait for room or three failures in a row, each ending "ask Jason", and an edit then hears that Reel Kit isn't set up; on a Mac the chore set up, it says Reel Kit's credit line once. A chat install of the version in use that ends whole takes `.downloads` away, but the cutout's parts when it left the cutout out.]
6. **Later**: `--doctor`.

## Left to the builder

- Where exactly `ship.sh` keeps its worktree, and whether it is kept between releases.
- The names of functions and files not given here, and how `health.js` is split.
- The exact canned inputs of the guard's cases, within the list in section 3.
- The time limits of each step and each program.
- How the one-run lock waits.
- The wording of `fleet.js`'s lines, and of the sentences in section 7 beyond those given.
- How the window's notice during an update is shown, so long as the copy that shows it never becomes a running application that stays.
- Whether the Getting Started guide's PDF is made again after a finish with no window. It need not be.

## Settled while the plans were written (2 December)

The three phase plans were each drafted, reviewed against the code and revised. Where they found that a sentence above could not be built as written, the plan's choice stands, and is listed at each plan's end. The ones that change what a person would expect:

- **The updater's step is a plain program** (Trial 2 was run): Sparkle's updater started, read a feed and ended its cycle in a program that is no application and is not among the running applications. So the two extra rules for an application in section 6 are not needed, and the installer will usually find no copy to wait for and install the moment the update is unpacked.
- **The window stays shut only for a fresh note or a live marker** (section 6). A note left behind by a crash would otherwise keep Sallie out of the app for good. The note counts for five minutes; upkeep keeps the marker live for as long as it runs.
- **Once unpacking has begun, the thirty-minute limit no longer ends the update** (section 6, step 5). Ending then would install with the marker taken away. Upkeep allows ten more minutes and then goes to the hand-over.
- **After the updater ends with nothing installed, upkeep waits three hours** before it chooses an update again, so that a kept answer read offline cannot start the updater every quarter of an hour.
- **The first promotion needs `--lock-checked`** (section 2): nothing was promoted before it, so there is nothing to compare the lock's files with. The bridge's release has the by-hand pass in any case.
- **`--commit` releases only a commit that has `ship.sh`** (section 1): the release runs that commit's own scripts.
- **A Mac within a day of a newer build reaching its channel is healthy, and a skipped check does not make a Mac unhealthy** (section 4), though a skipped check still proves no build. A status file that cannot be read makes its Mac unhealthy.
- **A Mac's status file is named for it, or `mac-` and twelve characters of a hash** where its name has no plain letter or digit (section 3). A version in a status may end in `-alpha.N`, `-beta.N` or `-rc.N`.
- **In the engine's run, `copy` is taken from the install's own deep check** made moments earlier, and the pipeline check waits up to a minute for the import the installer has just started (section 3).
- **`fleet.js` does not yet say that the Claude app's Claude Code changed since the last by-hand pass** (section 10). Nothing records the version at that pass yet.

## Settled by the reviews (2 December)

The code of Phases 1 to 3 was reviewed (Phases 1 and 2 together, then Phase 3) and each finding that held was fixed. Where a ruling changed what a section above says a person would see or a Mac would do, the code follows the ruling:

- **Section 1, step 3:** the GPL source zip the licences name must be on the update host.
- **Section 1, step 4:** the releases folder's appcast must be the live feed byte for byte, not only agree on the newest build. A release takes only a version a status can carry (three numbers, with `-alpha.N`, `-beta.N` or `-rc.N` allowed).
- **Section 1, step 9, and section 2, "Promotion":** a put of the appcast is judged by the live feed read back, never by cf's exit code. A promotion whose put landed but was not recorded is run again with the same command, and records, only while the promoted appcast is not yet moved over the releases folder's appcast. Once it is, a run again is refused (the item is no longer tagged), and the record command the run printed (`ship.js promoted …`) is the way.
- **Section 1, step 10:** when the record fails after the appcast is live, `ship.sh` prints the record command ready to paste.
- **Sections 1 and 2:** a release and a promotion share one lock in the releases folder; a run that finds it held ends with 1 and changes nothing. A promotion first checks that the releases folder's appcast is the live feed.
- **Section 2, "Promotion":** the lock gate counts a file moved or renamed out of the lock under its old name too.
- **Section 2, "Promotion" (2 December, whole-branch review):** the lock's files are everything in `tool/studio/` and every module the lock runs, through the whole chain of relative imports from `tool/studio/guard.mjs` and `tool/studio.js`, and no longer five named files: a change to a module the guard loads, such as `tool/never.js`, needs the by-hand pass too. `ship.js`'s `LOCK_FILES` names them, and a test walks the chain and names any module the list misses.
- **Section 2:** `release.js` also refuses an appcast that has lost an item it had before the run.
- **Section 2, "Who reads the setting":** the app remembers the last `updates` word a status gave it, and uses it when a status run ends with none.
- **Section 3, the table:** `pipeline` gains `could-not-run`, for a fault that is no program's.
- **Section 3:** her folder missing while Claude Code is there and new enough is `fail:missing`, not a skip.
- **Section 3, "The status file":** a status that fails the schema is written to neither copy; the shared copy is read only when Dropbox has it whole; a shared copy dated in the future is written over.
- **Section 3, the engine's `check`:** a quit or a logout during Studio Check goes ahead without waiting for it, so the status file may then be a day stale.
- **Section 4:** a Mac is behind only when the time its channel's newest build reached the channel is known. A status dated more than an hour ahead is unreadable. `fleet.js` says so when `shipped.json` cannot be used, and still prints each Mac's standing. The canary says "cannot be read" for an unreadable file. (That a file is matched by the file name both names make is written into section 4.)
- **Section 5, "One run at a time":** the lock is taken by an exclusive create, not a link, since the hard-link rule allows only two named places; a lock not yet written counts as held for ten seconds.
- **Section 5, "Quiet":** `idleWhy` also counts a live Reel Kit job (its worker lock), so no update lands under one, and the finish refreshes Reel Kit's programs (`refreshReelKitPrograms`). Both come in the first release, with main merged in, ahead of Phase 5.
- **Section 6, step 5:** a cycle that ends with no error after unpacking began is handed over as an update that waits for the quit.
- **Section 6, step 7, and "The window during an update":** the note counts as fresh only from five minutes before now to five minutes after. When upkeep's node half cannot be run or read while the note is fresh, the run ends with 75, so launchd starts it again within half a minute.
- **Constraints:** a sentence only the operator of a release reads, on the Mac Studio (`ship.sh`, `release.sh`, `build-app.sh`), may say Sparkle.
- **Section 9 (Jason's plan, 2 December):** section 8 comes in the second release, not the first. The first release reaches the MacBook's 1.0.0-beta.4 by "update Studio", Install Update, then Install and Relaunch, as this section first said; the second release's pasted line is tried on the MacBook before that release arrives by itself, and so soon after it is published, since upkeep may take it first (`docs/setup/studio-app.md`, "A new Mac, or an older copy"); and a small third release, which arrives silently, is the trial of the silent path. Sallie's laptop takes the new build later, by the pasted line. [2 December, Phase 5: the race is gone. Before release 2 is published the MacBook is set to proven, so upkeep cannot take it first, and the MacBook's line names release 2's build and its zip's SHA-256 (Trials, 6). How Sallie's laptop moves is Jason's to say (section 9).]

## Decided for Jason, and his to overturn

He asked for it to be figured out, so these were. Each is one line to change.

1. **What the lock decides is not touched**, and her folder is not closed for the minute between an update and its finish (section 6).
2. **The keys stay in the Mac Studio's login keychain**, with three tools allowed to use them without asking (section 13). The recommendation he approved spoke of a separate keychain that locks itself; this design does not have one, because it would ask for a password at every release.
3. **A release is built from a clean copy of `origin/main`**, not from the Mac Studio's live checkout, so a release never waits for that checkout to be pulled.
4. **Promotion waits a day** after publishing, and for the MacBook's status. Jason can say "promote now".
5. **Status files are named for the Mac**, not for a random number.
6. **Upkeep runs every fifteen minutes, and quiet is ten minutes** without a chat's command.
7. **The scheduled task promotes by itself** once a build is proven, and tells him. The other choice is that it only tells him, and he says yes again.
8. **The deploy keys' files and the old copies stay on the laptops** until someone is next there. Deleting the keys in GitHub is what ends them.
9. **Her Claude no longer mentions a newer version at all.** Whether a Mac is behind is said to Jason, on the Mac Studio.
10. **The take-over puts old copies in the Trash**, never deletes them, and takes them from Applications, the home's Applications, Downloads and the Desktop only. A copy in a git checkout or anywhere else is left alone (section 8). [2 December, Phase 5: Jason, "Only Applications": the two Applications folders only. Downloads and the Desktop are never read, and a copy there is left where it is. The Trash is Apple's own `/usr/bin/trash -s`.]
11. **The take-over never installs a lower build** than the highest copy on the Mac, and waits at most thirty minutes for the Mac to be idle before it gives up and changes nothing.
12. **The pasted line carries the team** the new copy must be signed by, since the repository is public and holds no team ID; and the script's SHA-256, so that a changed script on the host is never run. [2 December, Phase 5: the team is required (`--team`), never taken from a copy on the Mac; the script's SHA-256 also names its address on the update host (`get-studio/<sha256>.sh`); and the MacBook's line carries its build's zip SHA-256 too (`--zip`).]

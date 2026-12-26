# Gotchas

Mistakes made or nearly made on Studio, and how not to repeat them. Seeded on 2026-11-10 from Jason's project memory.

## The live Mac Studio

- **The Mac Studio's import runs from its main checkout.** Never `cd` into it or switch its branch: work in a worktree, and run that checkout's scripts by absolute path. Pull it (`git pull --ff-only`) only on Jason's yes, and only while no import or run is at work (check `status` and the pending folder first). After a pull that changes her folder's files, re-write it with `node tool/settings.js studio --node /opt/homebrew/bin/node`.
- **A new file in a drop folder starts the tool.** Never save test footage or originals in a drop folder (the default is `~/BRIMM Video Work/Drop`).
- **A dropped copy of the same recording becomes a new episode.** Studio has no delete command.
- **`brew upgrade node` loses macOS's Files and Folders answer**: Homebrew's node is ad-hoc signed, so its identity is its cdhash and its path is the versioned Cellar path. The launch agent then stopped importing with no word to anyone; #48 added the notice. Check it at the next upgrade (B1).
- **A folder written by older code is "out of date", not "changed"**: nothing changes until `settings.js studio` re-writes it, and a chat already open keeps its old settings.
- **A user-scope MCP server (`~/.mcp.json`) makes any Claude Code session under `~` write `.claude/settings.local.json`**, which Studio's strict-lock check flags. Add one only with `claude mcp add --scope local` in a project.
- **The HyperFrames app updates itself about six times a day**; its "Automatic updates" switch gates installing while away.

## The HyperFrames app

- **It never loads a project's `.claude/settings.json`**: only the project's notes, the app's own `--disallowedTools` and the user's `~/.claude/settings.json` apply there.
- **It transcribes every video it opens, in the cloud** (ElevenLabs' `scribe-v2`, in `.hyperframes/transcripts/`), even when `transcript.json` is there. A session clip must not be opened in the app.
- **Its agent may move the recording**: adding a 3-second title card, it set the a-roll to `data-start="3"`. Read the a-roll's placement from `index.html`; never assume the recording's clock is the timeline's.
- **Storyboard first**: the agent may put a change on its Storyboard and leave `index.html` alone until "Build the video", so an export before that lacks the change.
- **Going back**: asked to go back, the agent may remove a change with a new forward change, so `history --json` marks nothing undone. The project's rules point it to `hyperframes history undo --who claude`.
- **Its transcript says "Brim"**: the house spellings belong in `brimm/spellings.json` too.
- **Its exports land in `~/Downloads`**, which on the Mac Studio is a link into Dropbox.
- **`hyperframes open` opens a project only once the app is past its welcome question.** `"opened": true` means only that macOS's `open -b` handed the folder over. In a new account (spike S6, 2026-11-10) the app sat on "What do you want to make?" and only listed the project under "On this Mac, not imported yet". Past it (check 5, Studio Test, 2026-11-11), the app opened each project at once, whether it was quit or open on its home screen, and imported it as a link back to `~/BRIMM Video Work` (in `~/.hyperframes-studio`, its default projects folder), as on the Mac Studio. So the setup and the Getting Started guide say to answer it once.
- **With two copies of HyperFrames on a Mac** (one in `/Applications`, one in `~/Applications`, the same id), macOS picks which one `open -b` starts: in Studio Test it started the `/Applications` copy while the app was quit (check 5, 2026-11-11). Both share the account's settings and HeyGen sign-in.
- **The HeyGen command line never reads the app's sign-in**: only `HEYGEN_API_KEY`, `HYPERFRAMES_API_KEY`, `HEYGEN_ACCESS_TOKEN` or `~/.heygen/credentials`. The app needs a HeyGen sign-in on first run (spike S6).

- **It names a project by its folder's link, and renames a duplicate without a word.** The name it shows is the base name of the project's link in its projects folder (Studio's folder name); it reads none from `meta.json` or `package.json`. A name already there (NFC, case ignored) becomes "<name> 2", and renaming in the app renames only the link. Studio finds exports by the project's name, so `nameTaken` refuses a taken name first.
  - **Source:** app 0.1.0 b1722 read 2026-12-14 (`main/folderImport.mjs`), the project-names work. **Times:** 1.
- **A name she gives can be her video file's own name.** `filesName` is true for "Pricing talk" from Pricing talk.mp4 even after `name`, so `app` asked her name again forever until `name` marked it `chosen`.
  - **Source:** the project-names work, 2026-12-14, caught by a reading test. **Times:** 1.
- **A brand kit's context cache lags its media cache.** When a new file is added to a kit, the media cache (`~/Library/Application Support/HyperFrames/brand-kits/<id>/`) takes it at once and can keep the old one beside it, but the documents the app gives its agent (`brand-kit-context/doc-rules-v1/<id>/<revision>/`) are rebuilt only when the app next runs its agent. Each Mac holds only what its own app last fetched. So neither cache alone says what the agent will read: `kit-check.js` calls a kit behind only when both say so, and the line says to remove the old file before adding the new one, since a media cache holding both reads as in step.
  - **Source:** 15 Dec 2026, the design file's spec: revision 37 held the old `DESIGN-2026.md` while the media cache held the new one. **Times:** 1.

## Pictures, sound and fonts

- **The Mac Studio's ffmpeg has no `zscale`.** HDR goes through VideoToolbox; frames from it skip ffmpeg's autorotate, so the chain must rotate after `hwdownload`. The frames leave labelled `bt2020nc` and match Apple's only through what ffmpeg does at the encoder: check any chain change against Apple's own still.
- **A working copy's key is the raw's size and time**, so copies made before a change to the look keep the old picture until they are taken away and made again.
- **fontsource's Josefin Sans woff2 files name their family "Josefin Sans Thin"**: use the Google Fonts TTFs wherever the app reads a font file itself (a brand kit).
- **The first caption can start at 0:00 in a silent lead-in**; `lib.js`'s silence finder only sees 5 s or more (fixed in #23 so captions never start in a silence).
- **Changing `normalWords` (`tool/handoff.js`) breaks every stored fingerprint** (`versions.js` `fingerprintOf`).

## Dropbox and Finder

- **Dropbox may bring back part of a trashed folder minutes later**: check a minute or two after a move to the Trash that the folder stays gone.
- **The Trash cannot be looked in, and a rename into it says nothing when it replaces a file.** macOS shields `~/.Trash` (`take-over-copies.js`), so "a free name there" cannot be looked for. A folder's rename refuses a folder that holds anything (`ENOTEMPTY`), so what goes to the Trash goes as one folder, renamed whole, trying the next number (`trash.js`).
- **`ditto` writes a temporary `.BC.T_…` file in the destination and renames it over the final name**, for a new file and an old one alike, so it never copies into a Dropbox folder, the releases backup included; nor do `rsync` or `cp -R`. Put each file in as `dropbox.js` does: deleted first, cloned in with `/bin/cp -c` on one disk, and checked again at least 15 minutes later (found by the release 2 rules sweep, 3 Dec).
- **Free space**: the Move to Studio app's look under-counts (purgeable space); HyperFrames' doctor and Studio's guide said about twice as much.
- **On this macOS, `cp -X` and `ditto --noqtn` keep the quarantine flag**; only a redirect copy drops it. Zip with `ditto --norsrc --noextattr`, or `._` files get in.
- **Finder's delete follows a link.** `tell application "Finder" to delete (POSIX file p as alias)` on a symbolic link moves the link's target to the Trash, not the link: on a HyperFrames project's link, or a link into Dropbox (`~/Movies` and `~/Downloads` on the Mac Studio), it trashes the real folder. To trash a link itself, move the link: `mv -n <link> ~/.Trash/<name>` (outside Claude Code's sandbox). Look with `ls -l` first.
  - **Source:** 2026-12-15, this project's line in the global lessons inbox. **Times:** 1.
- **An online-only design file reads as "cannot be reached" under a launch agent.** A program a launch agent starts cannot make Dropbox bring down a file kept online only: its read is refused at once (EDEADLK, as `dropbox.js` says), and `design-store.js` counts that as "cannot be reached", while a chat's read brings the file down. Studio Check runs under upkeep, so a Mac whose Dropbox keeps `2026 BRIMM design` online only reports `design: fail:unread` though its chats read the file. The fix is Make available offline on that folder; a Mac that does not see the folder at all needs it shared, or the `designFile` setting.
  - **Source:** the style from one file, Task 3's note, 2026-12-15. **Times:** none yet; expected on Sallie's laptop.

## Signing and the Mac app

- **Signing on the Mac Studio (Command Line Tools, no Xcode) needed Apple's Developer ID G2 intermediate imported by hand.** Open Keychain Access from Apps; importing with iCloud selected hangs it (-25294).
- **The Move to Studio app clones Studio at the commit it was built from**: a code fix means rebuilding the app.
- **Claude Code keeps its sign-in in the keychain under the account's name, which it reads from `USER`.** An environment built from scratch must pass `USER` (and `LOGNAME`): the setup's `claudeEnv` had only `HOME`, `PATH` and `LANG`, so the setup signed in and read one keychain entry and Terminal another, and `claude auth logout` in Terminal left the setup signed in (check 3, Studio Test, 2026-11-10).
- **macOS's `script` exits at once when its input is a socket** ("tcgetattr/ioctl: Operation not supported on socket"). Node's stdio pipes are socketpairs, and on macOS a named FIFO is one too; a shell `|` pipe works. The setup's sign-in feeds `script` through `cat` and a shell pipe (#62, 2026-11-10).
- **The Code tab's `/status` shows no version** (Claude takes it as a question). The installer's print shows Claude Code's version.
- **A print operation run with `run()` and no shown window never returns, and writes to its file without end.** Run it with `runModal(for:delegate:didRun:contextInfo:)` on a window that is never shown. Its `didRun` callback comes on a background thread, so move to the main thread before finishing (Phase 6, the guide's PDF, 2026-11-11).
- **SwiftUI's `@State` does not compile with the Command Line Tools alone**: it expands as a macro whose plugin the tools lack. `@StateObject`, `@ObservedObject` and `@Binding` do, so keep a view's own state in a small `ObservableObject` (Phase 6, Task 14, 2026-11-11).
- **A question the window asks again on a timer must keep its sentence.** The Apps page asks the engine to look again every three seconds, and an engine that answers with the bare question wipes a refusal or a warning before anyone can read it. Keep a shown fault or warning through such a check while it still holds (Phase 6, Task 17, 2026-11-11; `tool/setup/engine.js`, the apps step).
- **A stand-in that shows a made-up fault reads as a bug.** Twice a sample in the stand-in engine was reported as a fault of the app. A stand-in follows the real rule in the real words, and a fault is seen by giving an answer that earns one (Phase 6, Tasks 16 and 17).
- **A test must never run a program inside an app bundle it built with a stand-in `codesign`.** The bundle is never sealed, so macOS shows "is damaged and can't be opened" on the screen and holds the process until someone answers. Test that a program can be run by its mode bits, and run what must run with the test's own node, outside the bundle (Phase 6, Task 15, 2026-11-11).
- **ffmpeg keeps its configure line, with the build folder's path, inside the binary**, and the GPL source zip is published: build vendored programs outside the home folder (`/Users/Shared/brimm-studio-vendor`), or the account's name ends up in published files (Phase 6, 2026-11-11).
- **Sparkle installs an update it has unpacked whenever the app ends**: a quit, a log-out, a crash. Its postpone hook can be skipped, and its quiet look does not find a version the person skipped. So the app waits for idle before Sparkle is asked at all, and holds every quit from then on (Phase 7, 2026-11-12; `Updates.swift`).
- **Sparkle watches one running app, never a background job started from the same program.** Nothing of Sparkle's stops or waits for the job: the marker (`updating.json`) and the wait for idle do (Phase 7).
- **A marker that dies with its process lets work start in the seconds before the swap.** The update's marker is live by its file's time, two minutes after it was last written, and is never a reason to call the Mac busy: if `idleWhy` read it, the app would wait on itself and the installer would refuse its own update run (Phase 7).
- **A rule added "after the existing ones" is never reached when the existing ones return first.** The plan's quit rule sat after a `case .now: return .terminateNow`, and a text test that only looked for the call still passed. Read the existing path to its return, and test each branch's own outcome (Phase 7 plan review, 2026-11-12).
- **A line-based guard in the tests can be tripped by a comparison and passed by a run.** The guard that lets no test ask this Mac's job to look matched a line that only compared the command. The real stop is in the code: `busy.js` makes that kick only when no `BRIMM_VIDEO_HOME` is set, which every test sets (Phase 7).
- **Without `BRIMM_SPARKLE` (or a fetched Sparkle) the typecheck of the Sparkle code skips**, and a suite that looks green has not compiled it. A run counts only when that test ran (Phase 7).
- **`value=$(command 2>&1)` glues a warning onto the value.** `build-app.sh` read the update key that way; take stdout alone and say stderr only on a failure (Phase 7).
- **`generate_appcast` makes an item for every zip in its folder, keeps three versions unless told otherwise, and only warns when the key does not match.** `release.sh` keeps the folder as state, passes `--maximum-versions 0`, compares the key first, and refuses an item the release did not make (Phase 7).
- **The move to Applications copies the app and leaves the one it was opened from** (`Mover.swift`). A downloaded app runs from a read-only copy macOS makes of it, so after an install from a download a second copy with the same id stays in Downloads, and unzipping again beside it makes "BRIMM Video Studio 2". Trash the leftover, and open a copy by its path, never by its id (Studio Test, checks 22 and 26, 2026-11-15).
- **A published file is checked without downloading it.** The bucket answers `curl -sI` with the file's size and, for a file put in one piece, its MD5 as the `etag`: compare both with the local file, and `diff` the feed itself against the local appcast. Read the feed before the appcast is put, too: it must show the build the release says was the newest (the first two releases, 2026-11-15).
- **On a takeover the old code runs until the very end.** The installer writes its marker file into the drop folder after its last look for work, and the old background job watches that folder: it starts once more before it is taken away. A chat that was open before keeps the old copy's skill, guard and code. So before Install: every chat in her Claude folder closed and Claude quit, and nothing in the drop folder but the marker. The 8 November installer also takes the job away without looking for work, so going back needs the same care (Phase 8 plan review, 2026-11-15).
- **Nothing but a person makes BRIMM Video's folder in Dropbox.** `mkdir -p "$root/Episodes"` in the installer and `mkdirSync(…, { recursive: true })` in the import each made a new, empty BRIMM Video folder when Dropbox was signed out or had moved, and a video was then filed where nothing syncs. The setup now looks at Review and again just before the installer; the import never makes the folder, leaves the video in the drop folder and posts one notice. A check made once, before minutes of other work, is not a check: look again at the moment of the write (Phase 8, Part 1's whole-branch review).
- **`cf` leaves a `.cloudflare` folder in the folder it is run from.** Run from a worktree it shows there as untracked: add files by name, and never add it (2026-11-15).
- **A SwiftUI hosting view that is a window's content view writes the window's size limits itself**: at each layout it sets `contentMinSize` to zero and `contentMaxSize` to no limit, even with `sizingOptions = []`, so a least size set on the window is gone and it can be dragged narrower than its panes fit. Keep it inside a plain view (`LibraryWindow.swift` `setContent`). The content view also turns on the window's `autorecalculatesKeyViewLoop`, so whatever holds it must do so too, or Shift-Tab stays in the chat's box and a field that comes later is never reached. A real window can be measured without showing it (`tests/studio-app-window.test.js`): a test binary writes a window's saved frame into this Mac's real preferences, so that test keeps them in memory (the library window at 927 wide, 2026-12-25).

## Releases, silent updates and Studio Check (2026-12-02)

What the distribution design's trials and its reviews found (`docs/superpowers/specs/2026-12-02-distribution-updates-and-checks-design.md`, "Trials" and sections 2 and 6).

- **Sparkle's block that installs at once always opens the app again**, and telling Sparkle not to relaunch cancels the install. A silent update never uses it: an update downloaded in the background is installed when the app's process ends, however it ends, with no window and nothing opened (read from Sparkle 2.10.1's source).
- **Sparkle's installer waits for the first running copy of the app it finds, and asks every copy to quit.** If it finds none, or cannot tell that a process is the app (macOS 26 and later), it installs at once. Upkeep's updater is a plain program, not a running application, so the install usually lands the moment the update is unpacked: the update marker must be live, and the Mac idle, before the updater is ever started.
- **Sparkle's updater runs in a plain program with a run loop, with no application object** (the probe of 2 December: it started, read a feed and ended its cycle). Upkeep's Swift half needs no Dock icon and no accessory policy.
- **`generate_appcast --channel` tags only builds the feed does not hold yet**, and leaves every earlier item byte for byte. With no appcast in the folder every zip is new and is tagged again, so the appcast in the releases folder is the one source and is never made again from nothing.
- **Taking a channel tag off an item by hand breaks no signature.** Each item's signature covers its file; the feed itself is not signed, since no build sets `SURequireSignedFeed`. `release.js` refuses a feed that carries a signature of its own, so that this stays true.
- **Sparkle reads a feed address kept in the app's preferences before the Info.plist's**, unless the app tells it one. `SparkleUpdater` always gives the Info.plist's and clears any kept address. A version a person skipped is never offered in the background, so upkeep clears it first.
- **A launch agent that boots itself out (`launchctl bootout` from inside its own job) ends before it can load itself again.** The installer never reloads upkeep from inside upkeep: with `--from-upkeep` it writes and lints upkeep's file and leaves the job loaded as it is, and a changed file takes effect at the next log-in or at Repair. The environment is built afresh at each step, so the word travels as an argument, not a variable.
- **A child of Foundation's `Process` sits in a process group of its own**, so launchd's TERM at a log-out or a boot-out reaches a job's Swift program alone, and node, left running, never runs its handler. A job's Swift program passes the signals on to node (`SignalPasser`, `runToEnd`'s `passingOn`), as the agent, upkeep and the take-over do (review 2, completeness-1, 3 December).
- **An app older than the one that knows `--upkeep` opens its window for any first word but `--agent`**, so started by upkeep's agent it would open every quarter of an hour. `ship.sh` refuses to release a commit whose `Core.swift` does not know every launch word, and an older copy is never put in place by hand.
- **A closed input reads to the setup as a cancel.** Upkeep starts the update run with its input open and never writes to it.
- **cf can fail, or run out of time, after the object has landed.** The live feed read back is the truth about a put of `appcast.xml`, never cf's exit code, and a promotion that landed unrecorded is run again to record it.
- **`git diff --name-only` names a rename by its new path only.** A file moved out of `tool/studio/` slipped past the lock gate. Use `--no-renames`, and `-c core.quotePath=false`, which leaves a name with other than plain letters unquoted.
- **In zsh, `[[ $a == $b ]]` with the right side unquoted is a pattern match when `glob_subst` is set, and a person's `~/.zshenv` can set it for every script.** `release.sh`'s key check let `*` match any key. Quote the right side: `[[ $pinned == "$app_key" ]]`.
- **A hard link is forbidden outside the places Jason named** (`tool/tests/no-hard-link.test.js`; since 18 Dec 2026 also `add.js` `giveName`, the copy put in place in the drop folder). Twice a link got past every task review and was caught only at the whole-suite run: the one-run lock (first linked into place; it is taken by an exclusive create) and Reel Kit's kept download parts (`be50a622`; cloned with `dropbox.js` `cloneFile` since `db27893b`). A third time in L2a's final fix round: a review finding proposed `linkSync` to give a name in the drop folder exclusively, and it was taken back (`23ef9f3b`) until Jason allowed that one line on 18 Dec. Run the policy tests that scan the whole tree (`no-hard-link`, `contract` and the like) with every scoped run and every review.
- **A test once ran macOS's real `say` and asked the real launchd** (the first `health-wiring` test, through the default pipeline and `idleWhy`). While the Mac's own import was at work it waited a minute and failed as busy. It now stands in for the pipeline's run and pins only the wiring: a test reaches a Mac's program only as a stand-in.
- **A test file whose tests run one after another holds the whole suite.** The ship.sh tests took 383 of the suite's 511 seconds in one file; split into six files that run side by side (`studio-app-ship-*.test.js`, their world in `studio-app-ship-world.js`), the suite took 266.
- **A file every chat command writes (`chat-used.json`) broke eleven "nothing is written" tests** that snapshot a whole made-up tree. A new file written on every run is checked against the tests that snapshot the tree, and those leave out the note by name.
- **macOS writes a curly apostrophe in a Mac's name** (Jason’s MacBook) while a list typed by hand has a straight one. Compare Macs by the file name both make (`statusFileName`), never by spelling.
- **A status written with a clock that was ahead looks fresh for ever**, and an update note dated in the future keeps the Mac "being updated". Every time read back from a file is held to a window around now, on both sides.
- **A stat never brings an online-only Dropbox file down; a read does, and can hang.** The shared status is read only when `isWhole` says Dropbox has it whole.
- **A logout during Studio Check goes ahead after five seconds**, and macOS may end the setup before the status file is written; the last run is already recorded, so only the status is a day stale. The setup passes over a broken stderr as it does a broken stdout, since a write after the app has quit would otherwise end it before its status and done.

## Git, CI and pull requests

- **CI runs that "fail" in about 50 s with 0 jobs are GitHub not starting them**: re-run.
- **Stacked PRs must be retargeted to `main` after each merge**; branches are not deleted on merge.
- **Each merge of main into a PR branch** regenerates `tool/tests/fixtures/today-says.json` (`cd tool && UPDATE_TODAY=1 node --test tests/edit-labels.test.js`, help-only) and updates the architecture spec's Status line.
- **The repo is public**: committed docs leave out the Dropbox account label, absolute local paths, client names, keys and tokens.
- **Subagents take the session's folder at the moment they start**, and a hook lets them write only in that worktree. While agents are being started, the session stays in the build's worktree (use subshells and `git -C` for anything elsewhere); a task started while the session was in another worktree could commit nothing (Phase 6, 2026-11-11).
- **The whole suite takes about four minutes of silence**, which read as a stall when every implementer ran it. Implementers run their own test files; the whole suite runs once between tasks, on a separate checkout at the commit under test (Phase 6, 2026-11-11).

## Writing by-hand checks

- **Placeholders broke nearly every step** (2026-11-02): write each command whole, one action per step, with the exact output to expect or each possible output and what to do next.
- **Every command starts with the `cd` into Studio's `tool` folder**: `node edit.js` fails from the repo's top folder.
- **Say where output appears**: Studio's notices are Mac notifications titled "BRIMM unedited video" (hidden if Script Editor's notifications are off), never Terminal output; `guide "<video>" tell` waits in Terminal instead.
- **A video opened straight in HyperFrames is not an episode**: a check that needs one says how to make it from the drop folder.
- **Several sessions publish the By-Hand Checks page**: change only your own group, and re-read the live page before each publish. Subagents report their steps to the coordinator and never publish the page.
- **Say which account each step is done in, and whose step it is.** A check whose last step was in Studio Test was read as wholly there: a command with `$HOME` in it, run in that account, looked for the checkout in a home that has none ("can't open input file"; it changed nothing). Name the account at every step where it changes, and start a step of Claude's with "Claude" (Phase 7, check 23, 2026-11-15).
- **Claude cannot reach another account's Downloads or Trash, or see its screen.** Clearing up there is a step of Jason's, written on the page as Finder actions. From the developer's account these can be read: the other account's Applications folder (the installed copy's Info.plist and seal), every account's running processes, and the Mac's log (Phase 7, checks 22 to 26).
- **What someone did on screen is in the Mac's log, so read it before recording the step.** macOS's question for a downloaded app is syspolicyd's "Prompt shown" and "Marked application as user approved"; an app opening or closing is launchd's "Successfully spawned" and loginwindow's "appDeath"; an update being installed starts with Sparkle's Autoupdate being spawned (2026-11-15).

## From past reviews (harvested 2026-11-10)

Lessons from the repo's review notes, the 5 Nov team review, the Mac app reviews and the build ledgers (25 files). "Times" counts how often a finding came up. Open ones are also in `progress.md`, "Open from past reviews".

### Security and privacy

- **Lesson:** A guard on a client's material is checked at every later step (join, copy, move into `media/`), not only when the item arrives, and every guard fails closed.
  - **Why:** A footage part escaped the session hold once its match was answered later as a session, and was still joined and copied; `mayGoIn` was not fail-closed for a part in a conflicted episode. Fixed (`partHeld`).
  - **Source:** HyperFrames-led path ledger (2026-11-04). **Times:** 6.
- **Lesson:** Text built for Claude or Sallie (results, errors, logs, test pins) is cleaned of gated file names before it is built, with a leak test and a control.
  - **Why:** A failed join's result printed raw part names, and a test pinned the raw name. Fixed (`lateClean`).
  - **Source:** HyperFrames-led path ledger (2026-11-04). **Times:** 3.
- **Lesson:** `BRIMM_VIDEO_HOME` (or any override that moves state) gates the real home's sensitive places too, and a set-but-empty or relative value is refused, never quietly dropped.
  - **Why:** Its first version gated only the scratch copies of `~/.ssh`, Keychains and Dropbox: a Critical, found in review. A quiet fallback would point a test at live state.
  - **Source:** HyperFrames-led path ledger (2026-11-05); team review, reliability (2026-11-05). **Times:** 4.
- **Lesson:** A scratch-home test or check can still poke the real launch agent (`afterJoin` kickstarts `com.thebrimm.unedited`): keep tests away from it or say they touch it.
  - **Why:** H7's scratch joins kickstarted the live agent; harmless that time.
  - **Source:** `docs/superpowers/notes/2026-11-05-h7-findings.md`. **Times:** 1.
- **Lesson:** Claude Code's sandbox is not a secret store: test each layer (permission rules, sandbox, hook) on its own, and never take an environment variable, session id or process mark as proof of confinement.
  - **Why:** K0 found process arguments readable through libproc, the app's environment reaching every sandboxed command, hard links reading gated files, WebFetch reaching 127.0.0.1, a `Read()` deny not stopping `cat`, `nice`/`env -u` escaping, `SANDBOX_RUNTIME` removable, session ids rewritable by a hook, and no Glob/Grep tools in 2.1.308.
  - **Source:** `docs/superpowers/notes/2026-10-26-lock-k0-findings.md`. **Times:** 13.
- **Lesson:** A narrow `denyRead` of the tool's folders needs `allowRead` for its temp folder, shell snapshots and app data, or every `cat` and `node` fails; heredocs stay broken, so use the Write tool.
  - **Source:** lock K0 findings (2026-10-26). **Times:** 1.
- **Lesson:** The Reel Kit worker's own file tools (Read, Write, Edit, Glob, Grep) run outside Claude Code's sandbox: only the PreToolUse hook's real-path check holds them, and a Glob or Grep pattern is not judged by real path. Keep the hook's table the limit for them, and never widen a file rule on the sandbox's word.
  - **Why:** The sandbox wraps commands only; final review A of Reel Kit in Studio (2026-11-23) named it a known limit.
  - **Source:** Reel Kit in Studio final review A. **Times:** 1.
- **Lesson:** A process a worker starts with `setsid` (or anything that leaves its process group) survives the group kill: `killGroup` stops only the group, and `stopHolders` names holders in the log but stops none.
  - **Why:** Known limit from final review A of Reel Kit in Studio (2026-11-23); the per-step checks (ownEntries, sweepOwn) are what is left.
  - **Source:** Reel Kit in Studio final review A. **Times:** 1.
- **Lesson:** Before a rule is built around the commands a worker runs, find every place the kit it runs starts that program itself: a rule on the worker's own commands (the hook, a command let out of the sandbox) never reaches a child of a script.
  - **Why:** RK21's first plan was one HyperFrames wrapper in `sandbox.excludedCommands`. Reel Kit's `storyboard.py`, `fxsandbox.py`, `fxclip.py` and `board.py` start HyperFrames from inside Python, through the `npx` on PATH, so no storyboard could have been made. Found by reading Reel Kit's `common.py` before building.
  - **Source:** Reel Kit build ledger, "RK21, option 1 built" (2026-12-01). **Times:** 1.
- **Lesson:** A program a test stands in for is passed all the way down: when a function hands only named `deps` on to the next, a new one left out runs the real program in the test, with no failure to say so.
  - **Why:** `runJob` passes `work` a list of its own; `sandboxExec` was not on it, so one test of the worker's HyperFrames calls ran macOS's real `sandbox-exec` on the stand-in (seen only because the real profile refused the stand-in's log). Fixed before it was committed.
  - **Source:** Reel Kit build ledger, "RK21, option 1 built" (2026-12-01). **Times:** 1.
- **Lesson:** Code outside a sandbox that answers code inside it writes its answers where the sandboxed code can read and never write, and only reads in the folder the sandboxed code writes: never a write, a delete or a move there.
  - **Why:** The worker may write its temp folder, so an answer written beside a request could be led anywhere by a link put in its place. Studio's HyperFrames answers go to `.reel-kit/tools/studio/hf-answers/`, and it stops serving once the requests' folder is no longer the one it made.
  - **Source:** Reel Kit build ledger, "RK21, option 1 built" (2026-12-01). **Times:** 1.
- **Lesson:** Before a program is run for untrusted code, read what the program itself reads at start and takes from its words: a rule about words that "name a file inside the project" is not a table of the program's shapes.
  - **Why:** HyperFrames 0.8.139 loads `.env` from the folder it is run in (its browser's program, node's options), takes a bare word as the project folder (the video rendered from a card's folder), and describes a snapshot's frames with a model on the web unless told `--describe false`. The guard merged on 2026-11-24 let all three through. Found by reading its bundled code, not its help.
  - **Source:** RK21 design review and the HyperFrames command-line sweep (2026-12-01). **Times:** 1.
- **Lesson:** A test's helper that ends a process never takes pid 0 or below, and a stand-in never starts a child in a group of its own that nothing stops.
  - **Why:** `process.kill(0, "SIGKILL")` ends the test run's own process group: a `finally` did it with a pid never read, and took the whole run (and the shell's next commands) with it. And a stand-in's detached "asker" outlived five test runs, polling for three hours each.
  - **Source:** Reel Kit build ledger, "RK21, option 1 built" (2026-12-01). **Times:** 2.
- **Lesson:** Never put a headless run's allow rules on its command line (`--allowedTools`): in `-p` a settings file that fails its check is passed over silently, and the command-line allow list then holds without the file's sandbox and hook. Allow rules live only in the settings file. Deny rules go on the command line only as bare tool names (`--disallowedTools Bash`): Claude Code 2.1.334 parts each value at a space, a comma and the first `)`, so a rule with a path in it is broken up there, and is the settings file's alone (RK7-3, 2 December review).
  - **Source:** Reel Kit in Studio final review A1 (2026-11-23). **Times:** 1.
- **Lesson:** Words withdrawn from BRIMM Ops are cleared in every copy (the second backup place, and Dropbox's version history by hand), and the withdraw tool says loudly when it stopped early.
  - **Why:** It returned early with no local `backups/` and exited 0 when the second place was unset; Dropbox keeps old versions 30 to 180 days. Fixed in the Ops round.
  - **Source:** review-changes ledger (2026-11-05/06). **Times:** 4.
- **Lesson:** Agent-written text in a project (HTML, words on the picture) is data, and a bare "yes" never confirms content she hasn't seen.
  - **Why:** The first `--yes` handed off words she never saw; now only shown lines are taken.
  - **Source:** build-plan ledger, PR 8 (2026-10-29). **Times:** 2.

### Data and records

- **Lesson:** Open any file another program or Dropbox writes the safe way: refuse links and named pipes, open non-blocking, `fstat` type and size before reading.
  - **Why:** Pipes or swapped-in links in a project, Downloads or history hung `guide`, `finish` and the words reader, or read past caps. Fixed with one shared helper.
  - **Source:** build-plan ledger, PRs 8, 10, 11, 15, 16 (2026-10-29). **Times:** 5.
- **Lesson:** Match a file name the way the Mac's disk does, not with `toLowerCase`: fold with `normalize("NFKC").toUpperCase().toLowerCase()` for a name not made yet, and for one on the disk compare device and inode with the plain spelling's `lstat`.
  - **Why:** APFS folds by Unicode's full case folding: `AGENTſ.md` (long s) opens `AGENTS.md` and `ﬆudio.json` opens `studio.json`, so the Reel Kit worker's guard and the look over its project both missed them.
  - **Source:** Reel Kit in Studio, Task 10, fix round 6 (2026-11-23). **Times:** 1.
- **Lesson:** Code that moves or deletes outside a sandbox, in a folder sandboxed code wrote, checks each step against the last (real path, device, inode) just before it acts, and first stops whatever still holds the folder open.
  - **Why:** A process that left the worker's process group could swap a project folder for a link between the walk and the `rename`, and steer the move to a folder in the home. Node has no `renameat`, so a small window stays.
  - **Source:** Reel Kit in Studio, Task 10, fix round 6 (2026-11-23). **Times:** 1.
- **Lesson:** Before deleting her files, re-check the path at the delete, compare by device and inode, recurse only into real folders, and refuse when the folder may hold the only copy.
  - **Why:** On the case-insensitive disk a folder named two ways lost a session clip's media; a project swapped for a link led `rm` into a decoy.
  - **Source:** build-plan ledger, PR 15 (2026-10-29). **Times:** 3.
- **Lesson:** Order versions by the shared record's listing, never by file times or a Mac's clock, and a late check never re-puts a record another Mac wrote in the window.
  - **Why:** Two Criticals: a Mac behind Dropbox deleted the other Mac's newer snapshot; a late check put a hand-off back over another Mac's spelling.
  - **Source:** build-plan ledger, PRs 9 and 11 (2026-10-29). **Times:** 3.
- **Lesson:** Never delete-then-copy, and check before moving: build the new beside the old, swap, put the old back on failure, and say truthfully what is where.
  - **Why:** A failed hand-off clone left no hand-off; set-aside work sat only under `set aside/` while she read "nothing was deleted"; `plan … set` wrote files ahead of a refused record.
  - **Source:** build-plan ledger (PRs 9, 11, 18); HyperFrames-led path and review-changes ledgers. **Times:** 8.
- **Lesson:** A new record layout uses a version older code reads as "newer, leave alone", checked against the real old code.
  - **Why:** At layout 4 the old import reused a plan's folder and deleted its `record/`; plans stay at layout 5.
  - **Source:** HyperFrames-led path ledger (2026-11-03 to 05). **Times:** 4.
- **Lesson:** A registry (`storyboards.json`) that holds a page of kind `guide` is unreadable to any Studio without the guide in the side panel: `wellMade` refuses a kind it does not know, and `readRegistry` then returns null for the whole file, so on that Mac the opening refuses every publish, open and comment call and `stagePage` throws, and storyboards and style boards stop working until the entry goes. A revert of that change keeps `guide` in `KINDS` (and in `ship.js` `PAGE_KINDS`), or takes the guide's entry out of each Mac's `storyboards.json`. Releasing an earlier commit again (`ship.sh --commit`, the documented undo of a release, docs/setup/studio-app.md) counts as such a revert when the commit is from before that change: `ship.sh` refuses one whose `KINDS` lacks a kind of `PAGE_KINDS`, so that undo is a revert merged to `main` that keeps `guide`, released as the next build. A trial of it runs only on a Mac where both the command that stages the page and the guard that reads the registry are that change.
  - **Why:** Every `prompts page` and `prompts how` writes the `guide` entry, on every Mac where she asks for the guide, far more often than a style board, which carries the same exposure. The strict whole-file read is on purpose: any trouble reading the registry refuses every call. A trial of the branch's `prompts page` against a real home, while that Mac's guard (its live checkout, or its installed app) is older, would leave its storyboards refused. The undo of a release is the likeliest way a Mac meets it: the release that carries the guide carries other changes too, and an undo is done in a hurry, for a reason of its own.
  - **Source:** the guide in the side panel, Task 5's review (Minor 1) and the final review (Important 1), 2026-12-13. **Times:** 2.
- **Lesson:** Resolving a conflict rewrites everything that follows from the kept record (the plan's files, history), files first and record last, setting old files aside.
  - **Why:** After `resolve --keep B` the teleprompter kept A's text; a conflicted plan was a dead end.
  - **Source:** H7 findings; HyperFrames-led path and review-changes ledgers (2026-11-04 to 06). **Times:** 5.
- **Lesson:** Don't apply a Dropbox-damage size check to a file a person edits by hand.
  - **Why:** A mark typed in TextEdit autosaved into `teleprompter.txt` and made the plan "Not right". Fixed: her script opens as a copy.
  - **Source:** H7 findings; team review (ux, reliability, arch, 2026-11-05). **Times:** 4.
- **Lesson:** Rewording display text never changes a stored or matched string, and exceptions are decided by file or field, never by matching a printed sentence.
  - **Why:** Status steps are stored and read by older code; R5's script exception matched `problem.startsWith(…)`, which R4c's rewording would have broken.
  - **Source:** review-changes ledger (2026-11-05/06). **Times:** 5.
- **Lesson:** Transcript and cue times are on the timeline's clock, and a cue whose anchor is cut is placed by its own words, at every site that places it.
  - **Why:** A 3 s title card made every line 3 s early; cue placement repeated at three call sites needed a parity test.
  - **Source:** build-plan ledger (2026-10-30); HyperFrames-led path and Final Cut ledgers. **Times:** 6.
- **Lesson:** Give the app's agent whole cut ranges by time, not word ids.
  - **Why:** Pause cuts have no word ids, so the opening never reached `cut-suggestions.json` (check 77); a first fix cut missed speech, so it was bounded to under 1.5 s.
  - **Source:** check-83 ledger; review-changes ledger (2026-11-06). **Times:** 3.
- **Lesson:** Whisper invents closing phrases in quiet tails, so ownership of the last stretch of sound is decided explicitly, case by case.
  - **Why:** The closing-words fix took three rounds (a real "Bye." after a breath, a long caption starting early, a word at the edge). Merged as #43.
  - **Source:** review-changes ledger (2026-11-06). **Times:** 3.
- **Lesson:** Start a word halfway into the transcriber's time, never earlier than its cut-plan phrase, and keep `-nfa` (flash attention silently drops DTW times).
  - **Why:** Words after a pause started in the pause (median 0.12 s, p90 0.44 s); A0 had measured the `.srt` path, not Studio's DTW one.
  - **Source:** `word-times-findings.md` (2026-10-28). **Times:** 1.
- **Lesson:** Match a stored item (an export, a late-wait entry) by identity and time, never by name or size alone.
  - **Why:** An old export in Downloads blocked a second finish or went out stale; late-wait entries matched by size only.
  - **Source:** build-plan ledger (PR 7); review-changes ledger. **Times:** 4.
- **Lesson:** Settings that name a checkout never decide which code runs: resolve from the running file (`thisCheckout()`).
  - **Why:** Detached runs launched brimm-video's `edit.js` (help, exit 2, no lock) and records named the wrong commit (#22).
  - **Source:** build-plan ledger (2026-10-30). **Times:** 2.
- **Lesson:** A device number (`st_dev`) is a disk's for one mount only: never hold a file to one that was stored. Store it if a reader needs it; hold a stored file to its inode, size, change time and bytes; and hold device and inode together only between two looks of one run. The change time is no use for a file Studio renames or links, or one that is given a new attribute: each changes it, so such a file is held to its inode, size and modification time (`duplicates.js` `noteOf`).
  - **Why:** macOS gives a disk its number when it mounts it (the Mac Studio's: 16777229 until the restart of 22 Dec, 16777231 since). After a restart every note Studio had made of its own files in a Reel Kit project counted as not Studio's: an open was refused once, or an edit failed for good. No test saw it, since each noted and looked in one process on one mount. In a test, change the stored number, or mount a disk image twice with a RAM disk holding its first number meanwhile (mounted again with nothing in between, it gets the same number).
  - **Source:** The sweep of 25 Dec 2026 (`claude/fix-own-restart`; the staged pages' registry had the same fault, `claude/fix-restaged-page`, and so had the "Add it anyway" mark, `claude/fix-anyway-mark`). **Times:** 3.

### Architecture

- **Lesson:** One place answers each question (a refusal sequence, a name, a path, a parser); a copy gets a drift or parity test.
  - **Why:** Repeated copies: `joinFor`/`joinRun`, two `plainName`s, two `launchctl print` parsers, `modelPath`, `ruleOpts`, `writerOf`, `secureLink`, `thousandth`, `MOST_OFFERS`, `bareFileName`.
  - **Source:** every ledger; Mac app reviews; H7 findings. **Times:** 20.
- **Lesson:** Every mode-dependent line that names a program, a person or an install step goes through one helper (`lookerOf`, `repairLine`, `forThisMac`).
  - **Why:** About 15 lines named node, Jason or `install.sh` on an installed Mac (#58); about 20 more still do.
  - **Source:** Mac app review findings and fixes (2026-11-09/10). **Times:** 4.
- **Lesson:** Break import cycles when they are made, by moving shared helpers to a leaf module; a module two others need never imports `edit.js`.
  - **Why:** `footage.js`↔`plan.js`, `reel-candidates.js`↔`reels.js`; `app.js` can't import `edit.js`.
  - **Source:** HyperFrames-led path and Final Cut ledgers; review-changes plan. **Times:** 7.
- **Lesson:** When a feature is deleted, move the kept parts' tests first and pin the kept exports.
  - **Why:** F7 had to move `ask`'s kept tests (the only cover of `makePreviews`' sound map) out of a file it deleted; three kept branches lost tests until review.
  - **Source:** Final Cut retired ledger (2026-11-06). **Times:** 4.
- **Lesson:** Re-check a plan against the newest main before building, and drop tasks a merge already did.
  - **Why:** Phase 5's plan ignored #58: Task 3 would have duplicated the access-wording API.
  - **Source:** `phase-5-plan-review.md` (2026-11-10). **Times:** 2.
- **Lesson:** A safety check fails toward "busy", never "idle", on error.
  - **Why:** `busy.js`'s catch-all and stdin read answered idle; Importants, fixed.
  - **Source:** Phase 4 ledger; Phase 5 plan review. **Times:** 3.
- **Lesson:** `busy.js` checks every folder a lock can live in, by its exact name (16 hex), not a wildcard.
  - **Source:** Mac app review findings and fixes. **Times:** 4.
- **Lesson:** Rules the app's agent must obey go in the project's notes, and one owner makes each thing (Studio makes Reels; the notes tell the agent never to).
  - **Why:** The app put its own Reel project in `~/.hyperframes-studio` with a whole-original copy; settings deny rules were inert there.
  - **Source:** build-plan ledger (PR 5); HyperFrames-led path ledger; team review. **Times:** 7.

### Testing

- **Lesson:** Write the failing test first and show it failing on the old code; a test that passes at once is a pin, not a fix.
  - **Why:** Builders wrote code first again and again; several new tests passed on the base because the path could not produce the new words. Mutation and revert checks proved real coverage.
  - **Source:** every ledger (2026-10-28 to 11-10). **Times:** 40+.
- **Lesson:** Mutation-check each risky rule (remove it, see a test fail); reviewers run new tests against a copy of the old code.
  - **Why:** Mutation runs found unpinned rules in PRs 9, 11, 16 and H4 (62 mutants).
  - **Source:** build-plan and HyperFrames-led path ledgers; Mac app reviews. **Times:** 8.
- **Lesson:** Test the real path she takes, not an inner function that only fires in a race, and never write "no run can reach this" without trying.
  - **Why:** R1d's `notWholeYet` showed only in a race; a "unreachable" `NEWER` wrap in `finish.js` was reproduced.
  - **Source:** review-changes ledger; Mac app review fixes; build-plan ledger. **Times:** 5.
- **Lesson:** `guard.test.js` and other timing tests flake under load: re-run the file alone before believing a red.
  - **Why:** The SIGHUP/SIGTERM watchdog test failed under load many times (once on CI) and passed alone every time.
  - **Source:** build-plan, HyperFrames-led path, review-changes and Final Cut ledgers. **Times:** 14.
- **Lesson:** Stand-ins don't cover the real programs: list what is owed by hand (real ffmpeg, `sips`, the app, the launch agent) and run it.
  - **Why:** H7 and Phase 1's real runs found what the suite couldn't.
  - **Source:** every ledger; team review, reliability. **Times:** 8.
- **Lesson:** No test reads the real temp folder, home, `launchctl` or installer environment.
  - **Why:** `printOnly` set no HOME (Important, fixed); a real-`launchctl` check is still open on Phase 5.
  - **Source:** Mac app review fixes; Phase 5 ledger. **Times:** 3.
- **Lesson:** A test's title says what it asserts, and a test that compares code with itself pins nothing.
  - **Source:** every ledger; H7 findings. **Times:** 11.
- **Lesson:** The coordinator runs the whole suite on the final commit after each merge and compares counts.
  - **Why:** A merge-resolution slip was caught only by another PR's tests.
  - **Source:** build-plan ledger; Phase 4 and review-fixes ledgers. **Times:** 9.

### Deployment

- **Lesson:** When Studio and BRIMM Ops share words (the guide's quotes, button names), change both in the same step and publish together.
  - **Why:** Studio's guide quoted a button the published page didn't have yet; R4a's rename needed a matching Ops commit.
  - **Source:** review-changes and HyperFrames-led path ledgers; build-plan ledger. **Times:** 20.
- **Lesson:** Merge one PR at a time, merge main into the next, regenerate generated files, rerun the suite, and check the final tree equals the tested head.
  - **Why:** PRs 8 to 11 clashed in README, plan, spec and `edit.js`.
  - **Source:** build-plan ledger (2026-10-29, 11-02). **Times:** 5.
- **Lesson:** The auto-mode classifier may block a pull on a live Mac as a production deploy: wait for Jason's own run.
  - **Source:** HyperFrames-led path ledger (check 69). **Times:** 1.
- **Lesson:** The app's Export dialog starts on Cloud since its 4 Nov update: tell her to pick "This Mac" right before exporting.
  - **Source:** HyperFrames-led path ledger; team review (ux, reliability, flow). **Times:** 5.

### UI (her words)

- **Lesson:** Every line she reads is true at that moment: no promise of a retry that can't help, an action the gate refuses, a time already past, or "being made" when nothing started.
  - **Why:** 12+ fixes in the build plan alone; "ready about 17:06" opened at 17:17 because it ignored the late check.
  - **Source:** build-plan, HyperFrames-led path and review-changes ledgers; team review; H7 findings. **Times:** 25.
- **Lesson:** Say what happened and what she can try; "Ask Jason" only where nothing is hers to try, never raw JSON or builder words ("late check", "Not right").
  - **Source:** team review (ux); H7 findings; review-changes plan and ledger. **Times:** 11.
- **Lesson:** Never print a path or a command for her to type: give her the phrase to say.
  - **Source:** HyperFrames-led path ledger (`refs use`). **Times:** 2.
- **Lesson:** Ask each question once and check every state has a way forward (brute-force the guide's states).
  - **Why:** "Session?" was asked up to three times and "Done?" up to five; brute-force runs found stages with no next step.
  - **Source:** team review (flow, ux); build-plan ledger. **Times:** 6.
- **Lesson:** A by-hand check's words match what the code really prints: run it against real output before publishing the page.
  - **Source:** every ledger; H7 findings. **Times:** 7.

### AI and prompting

- **Lesson:** Card order and card text come from Studio's own output, not the model's paraphrase: the skill asks a card again exactly as printed and never rewords a declined one.
  - **Why:** The chat improvised after a declined card, ran `footage` before the not-a-session card, called drop times "filming times", and wrote "Reel" for "real".
  - **Source:** team review (ux, reliability, arch, flow); H7 findings; review-changes plan. **Times:** 10.
- **Lesson:** Keep the skill's rows short and cap them by characters, from one shared constant; each command on one line.
  - **Why:** The line cap was raised four times (to 270) and is repeated in three tests; a multi-line command was refused by the guard.
  - **Source:** every ledger; review-changes plan. **Times:** 8.
- **Lesson:** In the Claude app's Code tab there is no `/status`: typing it autofills `/status-report`, a plugin's skill. Read Claude Code's version from `~/Library/Application Support/Claude/claude-code/` (the newest folder is the one the Code tab runs).
  - **Why:** The strict-lock check's first step said to read `/status`; on the MacBook it offered the plugin instead.
  - **Source:** MacBook travel setup, step 8, 2026-11-24. **Times:** 1.
- **Lesson:** A by-hand step that shows a `node --test` summary pipes it through `tail -8`, not `tail -4`: the last four lines are cancelled, skipped, todo and duration, with no pass or fail.
  - **Why:** BRIMM Ops' two runs on the MacBook came back without their counts and had to be run again.
  - **Source:** MacBook travel setup, step 4, 2026-11-24. **Times:** 1.
- **Lesson:** A look at a path followed by a write through the path is never safe when sandboxed code may write the folder: it can swap the folder for a link between the two. Go into the folder once and use only its own names (`reel-kit-state.js` `pinned`), for writes, deletes, moves and reads that are trusted alike.
  - **Why:** `ours()` looked at the project with lstat and `writeState` then resolved the path again; two sceptics landed a `studio.json` in another folder in about half their runs. The same shape was in the status file, her notes, the app's notes, the look's moves and the render's copy.
  - **Source:** RK21 branch review, A1, 2026-12-01. **Times:** 1.
- **Lesson:** A stand-in that is cleaner than the program it stands for hides what the real one does. When the real program is known to leave something behind (Claude Code makes `<working folder>/.claude/.cc-writes/` at each start), the stand-in leaves it too.
  - **Why:** The look took Claude Code's own `.claude` for a planted name, so every job run with the real `claude` would have ended `failed`, why `own`, on main too. No test showed it; with the stand-in changed, 25 failed at once.
  - **Source:** RK21 branch review, A6, 2026-12-01. **Times:** 1.
- **Lesson:** A pid or a process group's number is only good at the moment it is read. Before a signal that comes later (after a grace, at a call's end), check it is still that process by when it started, from one `ps` listing; and never stop again a child that has already ended.
  - **Why:** `stopCall` sent SIGKILL to group numbers up to five seconds old, and was run on calls whose leader had been reaped.
  - **Source:** RK21 branch review, A2, 2026-12-01. **Times:** 1.
- **Lesson:** A test of code that signals processes by made-up numbers is given a stand-in `kill`: with the real one, a made-up group number is some real process's on this Mac. Write the code that takes the stand-in before the test is ever run.
  - **Why:** The tests of the stale-number rule use pids like 4000 and 5001; run against code with no `kill` to hand in, they would have signalled whatever had those numbers.
  - **Source:** RK21 branch review, A2's tests, 2026-12-01. **Times:** 1.
- **Lesson:** A program a test must never run (macOS's `sandbox-exec`) is never a default below the layer that knows it is a real run. Take it as a parameter with no default, and make the real one a throw under node's test runner (`reel-kit-profile.js` `sandboxProgram`).
  - **Why:** The default was fixed at one hop (runJob to work) and still there at the next (`jobDeps`), arming twenty servers in three test files with the real program.
  - **Source:** RK21 branch review, A5, 2026-12-01. **Times:** 2.
- **Lesson:** A test that gives a stand-in a few hundred milliseconds to start fails on a busy Mac. Let the stand-in end the run itself (a scenario that stops at a step), or give the clock seconds, and run the whole suite when no other session is running tests.
  - **Why:** With the coordinating session's own agents running tests beside it, the load average passed 80 and two tests with 400 ms and 600 ms limits failed; both pass alone.
  - **Source:** RK21 branch review's fix wave, 2026-12-02. **Times:** 1.
- **Lesson:** A real path taken inside a pinned folder is used as it is, everywhere after: never handed to something that resolves it again (`realpathSync`, a program that looks the folder up by its path). The second look is by path, and the path can lead elsewhere by then.
  - **Why:** `localPage` took the storyboard's real path inside the pin and `pageProfile` resolved it again several steps later: a link put there in between made her whole home the local page's to read. `serve.py`, handed the project, also fell back to the project's root.
  - **Source:** RK21 third list, R1, 2026-12-02. **Times:** 1.
- **Lesson:** Two spellings of one folder are told to be one by device and inode (`statSync`), not by `realpath`. On a Mac `/System/Volumes/Data/Users/<name>` is the home and `realpathSync.native` leaves that spelling as typed; `process.cwd()` is the path as it was gone into, not the folder the process is in.
  - **Why:** The RK21 harness took the real home through the Data volume for a made-up one, so its stand-ins would have run against the real home; and a comment claimed a read "by the folder the process is in" that was a read by the old path.
  - **Source:** RK21 third list, R5 and R9, 2026-12-02. **Times:** 1.
- **Lesson:** "Asked to stop" is not "stopped". Before work that must not run beside a process (a job beside the page that serves its folder), wait until nothing is left in its group, kill what will not go, and refuse when it is still there or can't be told from another process. And never leave running a process whose record (pid and start) could not be kept: nothing can stop it later.
  - **Why:** `go` and `revise` sent the local page one SIGTERM, never looked, and started their worker; a page whose start `ps` had not given was recorded with no start and could never be stopped at all.
  - **Source:** RK21 third list, R6, 2026-12-02. **Times:** 1.
- **Lesson:** A test's wait is bounded by the clock (`Date.now()`), never by a count of rounds, and is shorter than anything that would make the test pass by itself (a stand-in that ends after 20 seconds). After writing a test for a guard, remove the guard once and see it fail.
  - **Why:** The test that a page with no record is killed at once passed with the kill removed: 500 rounds of "sleep 10 ms" each also ran `ps`, which made the wait 20 to 40 seconds, longer than the stand-in page lives.
  - **Source:** RK21 third list's own check, 2026-12-02. **Times:** 1.
- **Lesson:** A comment about what a read holds is checked by running the swap, not by reading the code. In Node, `process.cwd()` is the real path at its first call after a `chdir` and a remembered string after that; a path taken inside a pinned folder and resolved again later follows a link put there in between. Give the reader what the folder is (device and inode) and have it refuse another.
  - **Why:** Two reviewers read `show`'s staging and came to opposite answers about `process.cwd()`; a probe showed both orderings, and that another pack's board was staged as the change's. The reworded comment had claimed the link was refused.
  - **Source:** RK21 third list, R9 and its check, 2026-12-02. **Times:** 1.
- **Lesson:** A record that names the one process that may be stopped (the local page's) is never written over while the process it names may still be up. Close that one first, and refuse the new start when it can't be closed.
  - **Why:** A second local page's record replaced the first's while the first was still up; nothing named the first again, and a job was started beside it.
  - **Source:** RK21 third list's own check, 2026-12-02. **Times:** 1.
- **Lesson:** Before trusting a stand-in for a program's side effects, read where the real program makes them, in its own code. Claude Code makes `.claude/.cc-writes` not only where it is started but in every folder its shell is in as a command starts, and denies sandboxed code any write to it.
  - **Why:** The stand-in made the folder at its start only, so no test met one in `public/`, where Reel Kit's `fxsandbox.py` links every entry into an effect's sandbox. The first real run found it.
  - **Source:** RK21's second run, 2026-12-02. **Times:** 2 (the first: lock-k0's item 8, the folder itself).
- **Lesson:** When a real run and a probe are both under way, build only what both outcomes need. Two cures were built for "the link can be made" and "the link is refused" while the probe ran; the probe then showed a third fact (a helper agent loses its folder) and one small change at the cause replaced both.
  - **Why:** The look's rule for a link named `.claude` and the guard's clearing of Claude Code's folder were written, tested, committed and taken out again within three hours. The fix at the cause was that the worker never runs a command outside the project's folder.
  - **Source:** RK21's second run, 2026-12-02. **Times:** 1.
- **Lesson:** What tools a headless `claude` has is read from its first line in a real run, and from its program's text, never from memory of an older version. Name the tools at the launch (`--tools`) so that the list is Studio's, not the build's.
  - **Why:** Claude Code 2.1.318 offers no Glob and no Grep unless the launch names them, and nine tools the worker never needs. WORKER.md promised Glob and Grep; the hook had cases for them that nothing reached; the real worker could list no folder.
  - **Source:** RK21's second run, 2026-12-02. **Times:** 1.
- **Lesson:** A record that gates work ("is something still running?") needs a way to go stale by itself. Flush it to the disk before it is renamed into place, and let one that can't be read count as nothing once it is older than the Mac's last start: nothing started before a restart is still running.
  - **Why:** The local page's record, written with a rename and no fsync, could be left unreadable by a power loss; `localNow` then said "can't be told" for ever, and every go, revise and new page was refused until someone deleted the file by hand.
  - **Source:** the coordinating session's check of the third RK21 wave, 2026-12-02. **Times:** 1.
- **Lesson:** A sandbox profile is written for the one program it holds, not copied from a wider one. The local page's Python needs a dozen system places; a render's list (all of `/Library`, `/private/etc`, `/opt/homebrew`) let the page serve `/etc/hosts` through a link.
  - **Why:** Seen in the page's first run under the real sandbox: links into the home were refused, a link to a system file was served.
  - **Source:** RK21's second run, the page check, 2026-12-02. **Times:** 1.
- **Lesson:** When a rule takes away a way of working (here: the worker's `cd`), read every brief that depended on it for what it now does instead. A bare file name in Reel Kit's briefs (`x.jpg`, `still.jpg`) now lands in the project's top folder, and a check that was refused for one reason (`npx` with no `--in`) can hide that it would be refused for another.
  - **Why:** The `--in` change passed its own tests; its review found the card brief's `ffprobe -select_streams v:0` refused, bare names landing in the project, and four network tests that had become vacuous.
  - **Source:** this wave's own check of 4f089a1, 2026-12-02. **Times:** 1.
- **Lesson:** To keep an option away from a Python script, refuse every start of its name, not the name alone: argparse takes `--cap`, `--c` and `--capture=…` for `--capture`.
  - **Why:** The guard lets the worker run room-doors' `gen.py` but never its `--capture`, which starts a browser. A refusal of the whole word would have let `--cap` through.
  - **Source:** effects' own scripts, 2026-12-02. **Times:** 1.
- **Lesson:** A check that no mutant can fail is held by another check: find which, and take the weaker one out rather than keep two.
  - **Why:** The effect guard's path depth and spelling checks, and its longest-name sort, each survived their mutant; the name, script-list and real-path checks already held every case. They were taken out, and a test now pins the property the lookup rests on (no name is another's start before a dash).
  - **Source:** effects' own scripts, 2026-12-02. **Times:** 1.
- **Lesson:** Studio's HyperFrames broker asks the Mac itself whether a call's asker still runs (`isRunning`), never a caller's `alive`. A fake or stale `alive` reads every asker as gone: the broker stops each call, answers none, and the npx that asked waits until the run is over.
  - **Why:** Giving `serveHyperframes` the render's `alive` (a test's fake, for the lock's holder) hung the final render's lock test: the npx never got an answer, and only the render's three-hour limit would have ended it.
  - **Source:** the final render's no-network follow-up, 2026-12-02. **Times:** 1.
- **Lesson:** Run a new sandbox profile once under macOS's own sandbox-exec, on a throwaway input, before calling it done. A program looks at things a reading of its code passes over: HyperFrames stats the ffmpeg path it is given (a link in Reel Kit's `tools/bin`) before running it, and onnxruntime's CoreML writes to macOS's per-user temp folder (`/var/folders/…/T`), not `TMPDIR`.
  - **Why:** The cutout's profile passed every unit test and still failed at once for real ("ffmpeg and ffprobe are required"); and CoreML fell back to the CPU, halving the speed the ten-minute cap was weighed against.
  - **Source:** the cutout's scratch run, 2026-12-02. **Times:** 1.
- **Lesson:** Never take a temp folder that sandboxed code can reach away and make it again (`rm`, then `mkdir -p`). Make its parent, then the folder itself without `recursive`, so that a name planted in between throws; better, take a fresh one from `mkdtempSync`.
  - **Why:** RENDER-1: a process left by a failed render, still in its profile, planted a link between the two steps and won 16 of 20 rounds; the next render's copy and write root then went through it.
  - **Source:** the 2 December review, RENDER-1. **Times:** 1.
- **Lesson:** Claude Code 2.1.334 does not end a command at its time limit: it moves it to the background, where it runs on. 2.1.335 stops it ten minutes after moving it, and its answer says so ("If it is still running after 10m in the background, it will be stopped"), so a command may run about twenty minutes in all (a foreground helper agent's command is still ended when the helper reports, with no further ten minutes: a synchronous subagent's, in its own text); that further limit is under a flag of Claude Code's own, so nothing counts on it either (RK20, RW-1). Whatever counts on "the command ends at ten minutes" needs a limit of its own (Studio's broker stops the cutout at `reel-kit-hf.js`'s `CUTOUT_MS`). Don't switch background tasks off for it: that takes the helper agents away too.
  - **Why:** Read in claude.exe's own text (RK7-1, E1); the cutout's ten-minute cap held nothing until Studio had its own (cutout-serve-6).
  - **Source:** the 2 December review. **Times:** 1.
- **Lesson:** A pid is only a number. Judge a lock's or a mark's holder by the Mac's boot time and the process's own start, and never let a pid that sandboxed code wrote (a request's asker) decide how long Studio works for it.
  - **Why:** After a shutdown a reused pid read as live work (seam-1, CI-4); a request naming the worker's own claude kept eight cutouts running for the job's four hours (cutout-serve-6).
  - **Source:** the 2 December review. **Times:** 2.
- **Lesson:** In a sandbox-exec profile, `(allow user-preference-read)` opens every preference domain whose name the code knows, through cfprefsd, even with the plist files denied; and a bare `(allow process-exec)` starts any program, since starting one needs no read of it. Give preference reads only to what needs them, and name the programs (`literal`, real paths).
  - **Why:** Under the render's Python profile `defaults read com.apple.finder` gave 96,830 bytes (Finder's recent folders, a gated place); a program the cutout's profile could not read still ran under it (RENDER-3, cutout-serve-5).
  - **Source:** the 2 December review. **Times:** 1.
- **Lesson:** To find what a program needs under a sandbox-exec profile, read the kernel's denials for that run: `/usr/bin/log show --start "<time>" --predicate 'eventMessage CONTAINS[c] "deny" AND eventMessage CONTAINS "node(<pid>)"'`. CoreML's needs (the cutout, 4 Dec) showed up only there: `file-issue-extension` and `mach-lookup com.apple.appleneuralengine`, whose absence makes CoreML run 10x slower than the CPU rather than fail. And drop one allowance at a time when narrowing: two of the first three variants dropped a needed rule too and proved nothing.
  - **Source:** the cutout's CoreML, 2026-12-04. **Times:** 1.
- **Lesson:** Inside the worker's sandbox CoreML can't save its compiled model (it writes to macOS's per-user temp folder whatever `TMPDIR` says), so depth runs on the CPU (`REEL_KIT_DEPTH_CPU=1`); and a long `CLAUDE_CODE_TMPDIR` gives a command's sandbox `/private/tmp/claude-<uid>` whole, shared by every Claude Code on the Mac.
  - **Source:** the 2 December review, RK7-5 and RK7-7. **Times:** 1.
- **Lesson:** A runner that holds the Mac catches SIGTERM, SIGINT and SIGHUP (`detached.js` `catchStops`), stops what it started (the render, its HyperFrames calls, the worker's claude), lets go of the lock and the record, and only then ends by that signal (`endBy`). A test's stand-in for a program that starts a session of its own takes its whole group with it once orphaned.
  - **Why:** A dead final-render runner left render.py and its npx waiting for about six hours (LEFT-1a); a cut-off test run left its render running (LEFT-1c).
  - **Source:** the 2 December review. **Times:** 1.
- **Lesson:** zsh runs backticks inside double quotes, in a `git commit -m "…"` too. Put text with backticks in single quotes or a heredoc with a quoted delimiter.
  - **Why:** A commit message naming `claude` in backticks ran the real `claude` once during the review's fix pull request.
  - **Source:** the review's fix pull request, 2 December. **Times:** 1.
- **Lesson:** A line the worker puts in `NEEDS` is not only shown on the storyboard: `reelkit status` repeats it and opens `from-you/` for it, and her skill tells her to drop something there. A line that asks her for nothing to send is one Studio knows word for word (`CUTOUT_LEFT_OUT`), so that no folder opens for it.
  - **Why:** The cutout's line (cutout-serve-1) would have opened an empty folder for "Ask Jason".
  - **Source:** the review's fix pull request, 2 December. **Times:** 1.
- **Lesson:** A name the worker's commands can't carry (`!`, `$`, a backtick, `"`, `\`, `[` or `]`, or an odd space such as the narrow no-break space macOS puts before PM in a screenshot's name; and what Claude Code 2.1.334 calls too complex anywhere in a command, quoted or not: a number range such as `<1-5>`, `~[`, and an `=` that starts a word, at the start of a command or after a space, `;`, `&` or `|`, and comes before a letter or `_`, as in `a =b`) makes every command that holds it fail. Any other `=` makes some fail: under auto-allow Claude Code auto-allows no command a word of which holds one (one starting with `-` aside, and the few `EQUALS`' comment names), and judges it as with the setting off, by the allow list and its own checks: the allow list admits Reel Kit's Python, ffmpeg, ffprobe, HyperFrames' npx and a `/bin/cp` (`Bash(/bin/cp *)`), but its own checks refuse a copy with a flag such as `-R` or a source outside the project, or a glob or brace in any path of it (Claude Code counts a copy's source as written too, and checks the paths of `cp`, `mv`, `rm` and the like, never what ffmpeg, Python or npx write). Studio names project folders and `from-you/` files plainly, every `=` dashed, and the title keeps her words.
  - **Source:** the 2 December review, RK7-4, and the review of its fix pull request (too-complex, and R3-1 in its third round). **Times:** 3.
- **Lesson:** Claude Code (2.1.334) keeps its own temp folder, `<CLAUDE_CODE_TMPDIR>/claude-<uid>`, only while that is at most 44 bytes; with a longer one it gives every command the shared `/tmp/claude-<uid>`. Studio's short folder for a worker, `/private/tmp/claude-<uid>/r<six letters or digits>` (`freshClaudeTmp`), fits a user id of up to four digits (42 bytes for 501): on a Mac whose user id has five or more (a managed or directory account) no Reel Kit worker job starts, each failing `tmp` by name. The Mac Studio's user is 501 (checked 2 December), as a Mac's first account's is.
  - **Why:** RK7-7 made the folder short, and the limit was written down only in a test (TR-1).
  - **Source:** the review of the fix pull request, 2 December, TR-1. **Times:** 1.
- **Lesson:** A TERM during upkeep's own finish ends node at once, but the engine shares node's stderr, so the Swift program (`runToEnd`, which reads stderr to its end) waits on until the engine ends or launchd's SIGKILL twenty seconds on. The engine is cancelled before it installs (node's exit closes its stdin), afterFinish's record is not written, and the next run finishes the update.
  - **Why:** A log-out or a restart during a finish: a stand-in's Swift program ended 8 s after the TERM (the 6b06b448 re-check, UP-1). Holding the signal over the finish, as `take-over.js` does, is parked for release 3.
  - **Source:** the coordinator's re-check of release 2, 3 December, UP-1. **Times:** 1.
- **Lesson:** launchd's SIGKILL, at its default twenty seconds after the TERM, reaches only the Swift program's process group. Node, in a group of its own, runs on until its next write to stdout or stderr fails (EPIPE), and ends there: so `take-over.js`, holding a signal through a finish of minutes, ends at its next line, not at its safe point.
  - **Why:** The Swift half ignores the signals it passes on (`SignalPasser`'s SIG_IGN), and neither job sets ExitTimeOut, which would need Jason's yes. Real launchd at a log-out is not tested; ExitTimeOut or EPIPE handling is parked for release 3.
  - **Source:** the coordinator's re-check of release 2, 3 December, UP-2. **Times:** 1.
- **Lesson:** A seam that only tests fill (`ctx.base ?? { HOME: home }`) hides what the real caller never gives. Make the value with the product's own function (`reelKitBase`), and have every harness use that function too, never a copy built beside it. And assert the value that matters, through the real path: a stand-in that logs a variable only as "set" proves nothing about it. The worker's claude needs the Mac user's name as USER to find its Keychain sign-in: Claude Code 2.1.335 looks it up by the account `process.env.USER || os.userInfo().username`, and with no USER it said "Not logged in" (LOGNAME alone doesn't help). It also needs the real home: under BRIMM_VIDEO_HOME's made-up one the login keychain is out of its search, so no real worker runs there.
  - **Why:** RK7's first real edit stopped at intake, "Not logged in · Please run /login": nothing in the product set `ctx.base`, so runJob gave claude no USER. reel-kit-worker.test.js set `ctx.base` itself, with no USER either; the tests through editMain ran the worker as the product does, with no USER, and none checked it (the stand-in logged USER only as "set"); and RK21's harness built its own base with USER, so the real-worker check (RK20) passed.
  - **Source:** RK7's first edit, 3 December, RK7-11. **Times:** 1.
- **Lesson:** zsh doesn't split an unquoted `$v` into words: `env -i $v claude …` with `v="USER=x LOGNAME=x"` sets USER to `x LOGNAME=x`. Use `${=v}` or an array when a probe builds a command's environment.
  - **Why:** A probe of the worker's sign-in read "USER and LOGNAME together fail" until the split was fixed; they work.
  - **Source:** RK7-11's probe, 3 December. **Times:** 1.
- **Lesson:** A storyboard's files.json lists everything Reel Kit copied into it, the brand's font licences (`fonts/OFL-*.txt`) among them; `stagePage` refused any type outside KEPT_TYPES, and `reelkit storyboard` swallowed the throw into "couldn't be made ready to show: ask Jason". Test staging against a storyboard as the real fonts folder makes it, and say a staging throw's cause somewhere Claude can read.
  - **Why:** RK7's first storyboard never reached the side panel; her chat fell back to the local page after two tries. The tests' storyboard had only `.ttf` and `.jpg`.
  - **Source:** RK7, 4 December. **Times:** 1.
- **Lesson:** A change to the shipped style pack (`tool/brand/reel-kit/STYLE.md`) never reaches a Mac whose pack is already hers: `syncPack` copies her own pack and never reads the shipped one again. A rule the worker must follow on every Mac goes in `WORKER.md` too.
  - **Why:** RK7's worker wrapped words in an inline navy `<span style>`: the shipped pack's "Never" line had squashed the brand's "over the picture" rule, so white words over a pale wall looked forbidden. The pack's line was fixed, and the rule put in WORKER.md, which every run reads fresh.
  - **Source:** RK7, 4 December. **Times:** 1.
- **Lesson:** A brand change to the shipped pack needs its whole board regenerated, not only its words: `brand.css` by `tool/reel-kit/style-offline.py` and `board/` by Reel Kit's `board.py --pack`, its six JPEGs included, with every font the pack names in `tool/brand/fonts/` and `FAMILIES` widened in the same commit. And "Show my style" still shows her old pack until she says "carry my style over" and yes. Since the style comes from one file, `node tool/design-sync.js check` says when the pack is out of step with the design file (a release stops at step 1 until it is in step), and `patch` writes the file's colours into `style.json` and `STYLE.md`; `brand.css` and the board are still remade as above (`docs/setup/studio-app.md`, "When the design file changes").
  - **Why:** The board's pictures are renders in the pack's colours: a new `index.html` beside v1 JPEGs would still show navy, and `packFault` refuses any font family outside `FAMILIES`, so a pack naming Bodoni Moda before the list took it would have stopped `syncPack` before every Reel Kit edit and refused the carry.
  - **Source:** The move to design system 2.0, 15 December. **Times:** 1.
- **Lesson:** Passing Reel Kit's QA does not prove a render has no wrong frames. Its "no flash, no wrong frame" check is a person or model reading cut sheets at the cuts, and a headless render never does that. Studio now checks every frame itself (`reel-kit-frames.js`). A frame check must pass Reel Kit's deliberate effects (impact-frame's two-frame strobes) and its previews' edge cuts. A rule that judged the first and last frames on their neighbours alone flagged 4 of Reel Kit's 83 previews, and post-wall and search-suggest hide their layer for exactly a cut frame (CUTF), so a flag on one of the edit's cuts is passed.
  - **Why:** RK7's ce2211 render had the page at 82 s in frames 1 and 4, and both QA and Jason's first viewing missed it until he saw a flash.
  - **Source:** RK7, 4 December. **Times:** 1.

## whisper

- **`-mc 0` turns off the prompt too.** whisper.cpp builds the prompt only when the text context is above 0, so `-mc 0` drops `--prompt`, and with it the show's spellings. To carry nothing over but keep a prompt, give `-mc` just above the prompt's token count and `--carry-initial-prompt` (`cuts.js importWordArgs`).
- **Clips of an edit must follow the edit's timeline.** A clip built from the recording either side of one cut plays what the next cut removed: the first listening page did, and its labels were wrong.

## Delete from Dropbox… (L4c)

- **Lesson:** Code from before a delete puts the recording back. Where the Mac's copy stayed, `originals.js` copies it into `Original files/` again at a run's start or hand-off, and then deletes the Mac's copy. So once L4c is out, no release from before it is released again (`ship.sh` refuses a commit with no `tool/deleted-note.js`), and `main` never goes back past it: undo a bad L4c with a revert that keeps the "nothing puts it back" code.
  - **Why:** Nothing in the old code reads the mark or the note.
  - **Source:** The L4c plan, 23 Dec. **Times:** 1.
- **Lesson:** The mark is kept twice, in the record and in this Mac's `deleted.json`. Dropbox can take a record's change back (`undone`), an older `resolve` can keep the other side, and a stopped delete writes the note alone; each leaves a record that lists the file, and `oweMissing` would copy it back.
  - **Why:** A record write is not durable until Dropbox has kept it.
  - **Source:** The L4c plan and build, 23 Dec. **Times:** 1.
- **Lesson:** A test that "nothing puts it back" can pass with no guard at all: moving the clock 200 days lapses Jason's 90-day Dropbox word, and then nothing is copied for another reason. Give the word again in the test world, and see each test fail without its guard.
  - **Source:** The L4c build, 23 Dec. **Times:** 1.
- **Lesson:** Git 2.54 starts a background repack once a repository holds enough loose objects, and a test's cleanup then fails with `ENOTEMPTY` on a test that passes alone. One more file in the ship tests' made-up repository was enough. Set `maintenance.auto false` and `gc.auto 0` in any made-up repository.
  - **Source:** The L4c build, 23 Dec. **Times:** 1.

## Her chat in the window (L5 part 2)

- **Lesson:** SwiftUI's `Text("\(x)")` reads Markdown, so a word of hers, Claude's or a title is drawn with `Text(verbatim:)`.
  - **Source:** The L5 part 2 plan and build, 23 Dec. **Times:** 1.
- **Lesson:** The host's block names start again at b1 with each open, and go on counting within one; a stand-in that restarted them for each reply wrote one reply over another in the window.
  - **Source:** The L5 part 2 pictures, 23 Dec. **Times:** 1.
- **Lesson:** A request sent while an opening is under way waits behind it in the host, `{do: "end"}` too; closing stdin is what ends it then.
  - **Source:** The L5 part 2 plan, 23 Dec. **Times:** 1.
- **Lesson:** A preference set in a `ScrollView`'s content did not reach `onPreferenceChange` here, so new words were never followed. A `GeometryReader` with `onChange(of: frame)` did. No test saw it; the pictures did.
  - **Source:** The L5 part 2 pictures, 23 Dec. **Times:** 1.
- **Lesson:** `.buttonStyle(.plain)` fades a disabled button, so a picked option that is then turned off can hardly be read, most in dark.
  - **Source:** The L5 part 2 build, 23 Dec. **Times:** 1.
- **Lesson:** `CFFIXED_USER_HOME` does not move a stand-in app's saved preferences: its window frame is written under the real home. Give it the frame as an argument (`"-NSWindow Frame Library" "<frame>"`) and put the saved one back afterwards.
  - **Source:** The L5 part 2 pictures, 23 Dec. **Times:** 1.

## Her chat becomes the app's (L5 part 3)

- **Lesson:** `WKWebView.loadFileURL(_:allowingReadAccessTo:)` does not hold a page in its folder: one drew a picture from the folder beside its own. A content rule that lets through only the page's folder does.
  - **Source:** The L5 part 3 plan's trial, 23 Dec. **Times:** 1.
- **Lesson:** WebKit opens a connection to a clicked link's host before it asks the app whether to go there, past the content rule. Sending the view's connections to a port where nothing listens (macOS 14+) stops it, except for this Mac's own addresses.
  - **Source:** The L5 part 3 page test, 23 Dec. **Times:** 1.
- **Lesson:** Caching a view's display leaves a `WKWebView` empty: a picture of a window with one needs the view's own snapshot.
  - **Source:** The L5 part 3 pictures, 23 Dec. **Times:** 1.
- **Lesson:** A new sign-in to Claude Code turns teachings from sessions off on that Mac until the training check is done again. Say so before asking for one.
  - **Source:** The L5 part 3 plan, 23 Dec. **Times:** 1.
- **Lesson:** Keep in the cloud only cannot work where Dropbox keeps the BRIMM Video folder on the Mac (its "available offline"): macOS refuses to free the file ("content policy prevention" in the system log), and Studio says "Couldn't make <name> cloud only." On such a Mac, Finder's Make online-only on the one file works.
  - **Source:** The real delete test on the Mac Studio, 24 Dec. **Times:** 1.
- **Lesson:** The Deleted files page of dropbox.com groups files deleted together under the first name, so a recording deleted with Delete from Dropbox… is listed as "<id>.jpg and 1 more file", its poster's name. In its `Original files` folder there, the gear, Folder settings, Show deleted files lists it by its own name.
  - **Source:** The real delete test, 24 Dec: Jason could not find the recordings by name. **Times:** 1.
- **Lesson:** By-hand steps that compare two Macs must say how to tell which Mac one is at: Show in Finder on a kept copy is right on the Mac that took the video in and never shows on another.
  - **Source:** The real delete test, 24 Dec. **Times:** 1.
- **Lesson:** `CLAUDE_CODE_TMPDIR` means two things to a command of Studio's: the temp base of the one Claude Code session the command runs in, and this Mac's base, under which is the folder every session shares (`<base>/claude-<uid>`). They were the same until her chat moved into the app: its `claude` is given a folder of its own, `/private/tmp/claude-<uid>/c<six>`, and every command the chat runs inherits it, the jobs it starts too. Read as the Mac's base, a Reel Kit worker's folder was to be made inside the chat's (61 bytes, over Claude Code's 44), so no edit started from her chat, and the gate would have named a folder inside the chat's own in place of the shared one. Only `claude-tmp.js` reads the variable now: `sessionTmpOf` for what is the session's own (the guard's read of its background output), `macTmpOf` for the Mac's (`factsOf`); a test refuses any other read in `tool/`.
  - **Why:** Tests gave the worker's folder a stand-in maker and the facts a temp base of their own, so none ran a job with the chat's environment; and the chat's self-test holds Claude Code to the lock and ran no command of Studio's.
  - **Source:** The first real edit from her chat in the app, 25 Dec (`failed`, `tmp`). **Times:** 1.
- **Lesson:** A size is said by one rule everywhere: `Library.swift` `sizeWords` and `kinds.js` `sizeText` and `partText`, held to `tool/tests/fixtures/size-words.json` by `tool/tests/size-words.test.js`. Change neither alone. Memory caps (`guard.js`) and exact counts of bytes are not sizes in this sense.
  - **Source:** The real delete test, 24 Dec: 204 KB in the list and 199 KB in the dialog, for one file. **Times:** 1.
- **Lesson:** In SwiftUI a stack offers two flexible children half the room each, whatever their words, and a Text given less than its widest word breaks inside it. A row of a name and a button shares its width by a rule (`buttonShare`, `NameAndButton`). A plain List keeps 17 points of its pane from its rows, and 34 where scroll bars are always shown. A layout can be measured off screen with ImageRenderer.
  - **Source:** "HYPERFRA/MES" in the list at the window's least width, 24 Dec. **Times:** 1.
- **Lesson:** On the Mac Studio the app's window runs Node from the live checkout, so a fix in `tool/` is in the window there only after a pull, and a test app built from a branch does not carry it. To try one of Studio's commands as her chat in the app runs it, give it the chat's environment (`chat-lock.js` `chatEnv`, a fresh folder from `freshClaudeTmp` with "c", and `CLAUDECODE`), and run main's code first as the control.
  - **Source:** The Reel Kit fix's real check, 25 Dec. **Times:** 1.
- **Lesson:** A picture of the app's window taken while it is behind other windows shows a page pane blank, and a cut that seems not to play. Bring the app to the front before judging a page beside the chat.
  - **Source:** Check 2, 25 Dec. **Times:** 1.

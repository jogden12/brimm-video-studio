# tool/studio-app: BRIMM Video Studio.app and its build

This folder is the Mac app's own: the Swift shell, the stand-in engine for looking at its windows, and the scripts that build and release it: `build-vendor.sh`, `fetch-sparkle.sh`, `build-app.sh`, `release.sh` and `ship.sh`, which runs the whole release. Beside them is `get-studio.sh`, the script the pasted line runs on a Mac, which `ship.sh` puts on the update host (below). The folder is never put in the app. What the app carries of Studio is the rest of `tool/`, taken from one commit.

- `Sources/` is the app (SwiftUI in one AppKit window). The files that import only Foundation hold every decision that can be wrong quietly; `Check/main.swift` builds them into `studio-check`, which the tests ask. `UpkeepMain.swift` and `Upkeep.swift` are the app's `--upkeep` mode, the upkeep agent's Swift half, which only ever runs the updater's step; `SparkleUpdater.swift`, the one file that names Sparkle, holds the window's updater and upkeep's windowless one. `TakeOverMain.swift` and `TakeOver.swift` are the app's `--take-over` mode: they run `tool/take-over.js`'s phases, `may`, `begin` and `swap`, where every decision about the Mac and all the file work are made, and between them only ask the app's other running copies to quit, as a person's Quit does, and wait for them. `TakeOver.swift` holds the mode's own decisions (its words, what each phase's line means, which copies it asks and for how long), which `studio-check` asks.
- `dev/fake-engine.mjs` is a stand-in engine that speaks the protocol and does nothing else. `dev/fake-chat.mjs` stands in for the chat's host, `chat-host.js`, and runs no Claude Code. The app shows her chat (`chatShipped`): it is where she talks to Claude, the Claude app's chat on an installed Mac ends two weeks after the first good one here (`settings.js set --claude-app keep` keeps it), and a stand-in build never starts the real host. `sample-guide.js` fills the real Getting Started guide with sample details, for the stand-in to hand over as its guide.
- `build-info.js` writes `build.json` and `Info.plist`. `vendor.pin.json` and `vendor.js` say what is vendored, and seal and check the vendor folder; `vendor-built.pin.json` holds the SHA-256 of each of the four programs as built, and a build stops when one differs. `sparkle.pin.json` and `sparkle.js` say which Sparkle archive the app carries, by its SHA-256, and hold the update key's public half. `release.js` says whether a build may be released and checks the appcast a release writes. `ship.js` holds the release's decisions: the next build number, `shipped.json`, promotion's edit of the appcast and its gates, the words a commit's app must know (`LAUNCH_WORDS`), and the pasted line (`pastedLine`, `getStudioUrl`, and `teamOf` and `lowestOf`, which read the team from the app's signature and the first build the line installs from `get-studio.sh`). `fleet.js` is what the Mac Studio reads of the installed Macs: their status files, the live feed and `shipped.json`. `common.zsh` holds what the scripts share. `node.entitlements` is node's alone: the app itself has none.

## The scripts

`build-vendor.sh` makes the programs the app carries that are not its own (node, ffmpeg, ffprobe, whisper-cli), once, into a sealed folder, with the GPL source zip:

```
zsh tool/studio-app/build-vendor.sh --out /Users/Shared/brimm-studio-vendor [--print | --fetch]
```

The folder is never in the home folder: ffmpeg keeps its configure line, paths and all, inside itself, and the source zip prints the same lines, so the path must name no person. It is empty, or one an earlier run made: the script deletes nothing in a folder it did not make.

`fetch-sparkle.sh` fetches Sparkle's pinned archive and unpacks a copy of it beside it. What it fetches is data until its SHA-256 is the pin's: one that is not is set aside and never unpacked. An archive already there with the pin's SHA-256 is kept and not fetched again:

```
zsh tool/studio-app/fetch-sparkle.sh [--out <folder>] [--print]
```

Without `--out` it uses `~/Library/Caches/brimm-studio-app/sparkle`, and leaves `Sparkle-<version>.tar.xz` and the unpacked `Sparkle-<version>/` there.

`build-app.sh` makes `BRIMM Video Studio.app` and `BRIMM-Video-Studio-<version>.zip` in `<folder>`, from the commit that is checked out, that sealed folder and Sparkle's archive, and replaces only those two:

```
zsh tool/studio-app/build-app.sh --out <folder> --version <semver> --build <n> --vendor <folder> --sparkle <archive>
                                 [--sign] [--any-commit] [--print] [--fake-engine]
```

- `--sparkle` is the archive `fetch-sparkle.sh` fetched. The build refuses one whose SHA-256 is not `sparkle.pin.json`'s, and checks it again before it unpacks it. It also refuses while the pin has no update key's public half, which goes into `Info.plist`. The bundle gets `Contents/Frameworks/Sparkle.framework`, with its links, and `Contents/Resources/Licenses/Sparkle-LICENSE`. Sparkle's parts are signed after node's programs and before the app, in the order Sparkle's own documentation gives.
- A build carries no channel. Since 2 December the channel is each Mac's and each release's, not the version's: every release is published early (its appcast item tagged `beta`), a promotion takes the tag off, and each Mac's own `updates` setting (`settings.js set --updates early|proven`) says which it takes. `build.json` holds no channel, and `buildOf` gives "stable" for one with none.
- `--sign` signs inside-out with the one Developer ID Application identity in the keychain, found by name and given to codesign by its SHA-1, so that an expired certificate of the same name is never taken for it. Without it every program is sealed ad hoc, for this Mac's tests only.
- `--any-commit` builds a commit that is not on `origin/main`. Changes in `tool/` that are not committed are always refused.
- `--print` says what it would do and does none of it.
- `--fake-engine` puts the stand-in engine in place of Studio's tool, for looking at the windows, and the stand-ins for the scripts the window runs, the chat's host among them, with the real guide's page beside it, made by `sample-guide.js` from the commit's own `setup/guide.js`. Such a build holds no installer, sets up nothing and is never signed with the Developer ID.
- Every build, a stand-in's too, carries the library window's fonts: `BodoniModa-normal-600.ttf` (Bodoni Moda is one variable font, so that file is the whole family), `JosefinSans-normal-400.ttf` and `JosefinSans-normal-500.ttf`, copied from the commit's `tool/brand/fonts` into `Contents/Resources/Fonts` before a stand-in takes `tool/` away, with `OFL-bodoni-moda.txt` and `OFL-josefin-sans.txt` in `Contents/Resources/Licenses`. `Info.plist`'s `ATSApplicationFontsPath` (`Fonts`) has macOS register them for the app alone. Which font, weight and size each kind of the window's words takes is `Sources/LibraryType.swift`, and `studio-check fonts <folder>` registers a folder's fonts as macOS would and says what each kind resolves to (`tests/studio-app-model.test.js`). The setup, repair, update and status screens keep the system font.

No script writes into a folder the background job watches, the drop folder or Dropbox. Notarizing sends the app to Apple, so `build-app.sh` alone never does it: with `--sign` it prints the commands, and after them the release's command line. In a release, `ship.sh` runs those commands itself.

## Who runs them

Claude runs `ship.sh` for real on the Mac Studio, on Jason's yes for that release, and runs every script with `--print`, or inside a test (`tool/tests/studio-app-build.test.js`, `studio-app-vendor.test.js`, `studio-app-sparkle.test.js`, `studio-app-release.test.js` and the seven `studio-app-ship*.test.js` files, with stand-ins for swiftc, codesign, security, xcrun, spctl, syspolicy_check, gktool, git fetch, curl, cf and generate_appcast). `get-studio.sh` runs for real only from its pasted line, on the Mac the line is for; otherwise it runs only inside `tool/tests/get-studio.test.js`'s own made-up world (a home, an Applications folder, and stand-ins for curl, codesign, spctl and launchctl). A vendor build, a fetch of Sparkle and opening the app are by-hand steps, each on Jason's yes. No script runs `generate_keys`.

The tests that typecheck the app's Swift against Sparkle need Sparkle's framework: `BRIMM_SPARKLE` set to a folder that holds `Sparkle.framework`, or else the copy `fetch-sparkle.sh` unpacked into `~/Library/Caches/brimm-studio-app/sparkle/Sparkle-<version>/`. With neither they skip themselves and say so, and such a run does not count as a run with Sparkle.

## Before the first release, once

1. The vendor folder: `build-vendor.sh --out /Users/Shared/brimm-studio-vendor`. About fifteen minutes and 170 MB of downloads. It ends by naming the sealed folder and the source zip. A pin that moves makes the folder unusable, and it is built again, and `vendor-built.pin.json` then takes the new programs' SHA-256 in a commit of its own.
2. Sparkle's archive, once for each pin: `fetch-sparkle.sh`.
3. On the Mac Studio, if macOS asks whether `codesign`, `notarytool` or `generate_appcast` may use the keychain, Jason chooses Always Allow, for those three only.

A build that is not released (to look at the windows, say) is still made with `build-app.sh` alone: `build-app.sh --out <folder> --version <semver> --build <n> --vendor /Users/Shared/brimm-studio-vendor/vendor --sparkle ~/Library/Caches/brimm-studio-app/sparkle/Sparkle-<version>.tar.xz`.

## A release: `ship.sh`

`ship.sh` is the whole release, run on the Mac Studio on Jason's yes for that release:

```
zsh tool/studio-app/ship.sh --version <v> [--commit <40 hex>] [--without-design-check] [--print] [--builds <folder>]
                            [--releases <folder>] [--vendor <folder>] [--sparkle <archive>] [--step-limit <step>=<seconds>]…
```

It stops at the first step that fails and says which:

1. **A clean source.** It fetches `origin/main` and makes a worktree of its own at that commit under the builds folder, then runs that worktree's own `ship.sh`, `build-app.sh` and `release.sh`, never the copy it was started from. The Mac Studio's live checkout is not touched. The started copy must be at `origin/main`, since step 1 judges the commit's launch words and kinds of page by that copy's `ship.js`: after its fetch, step 1 checks that the started copy's `ship.js` is `origin/main`'s, by its git blob, and stops otherwise, saying to start `ship.sh` from a copy at `origin/main`. `--commit` releases an earlier commit of `origin/main` instead, which is how a bad release is undone (as the next build: the updater never installs an older one); the commit must have a `ship.sh` of its own, and its app must know every word Studio's own jobs on each Mac start it with (`--agent`, `--upkeep` and `--take-over`), or those jobs would not do their work, and the run says to release a newer commit. So no commit from before release 2 can be released again. Every release's commit, `--commit`'s or `origin/main`'s, must also have a `storyboard-opening.js` whose `KINDS` knows each kind of page a Mac's `storyboards.json` may hold (`ship.js` `PAGE_KINDS`: `storyboard`, `style-board` and `guide`), since a Studio that meets a page of a kind it does not know reads the whole file as none and refuses every storyboard on that Mac. So no commit from before the guide in her side panel can be released again either: a release is undone past it with a revert merged to `main` that keeps `guide` in `KINDS` (`docs/setup/studio-app.md`, "Undoing a release"). Last, the started copy's `design-sync.js check` holds the commit's Reel Kit starting style (`tool/brand/reel-kit/style.json`) to the design file this Mac's settings name, read fresh, by the colours' jobs and the design's typefaces; a starting style out of step with it, or a design file that cannot be reached or fails Studio's check, stops the run with `design-sync.js`'s own lines, which say what to run (`docs/setup/studio-app.md`, "When the design file changes"). `--without-design-check` skips this check, only on Jason's own word: when the Mac Studio cannot read the design file, or for an undo whose good commit's starting style is from before the design file changed. The run then says the style was not checked, and `--print` with it says step 1 will not check it.
2. **The tests**, in that worktree. All must pass.
3. **The vendored programs**, against `vendor-built.pin.json`, and the GPL source zip the licences name must be on the update host.
4. **The number**: the feed's newest build plus one. The releases folder's appcast must be the live feed, byte for byte. A version must be one a Mac's status can carry: three numbers, with `-alpha.N`, `-beta.N` or `-rc.N` allowed. The build must be at least `get-studio.sh`'s `lowest`, the first build the pasted line installs, or the release stops and says to set it.
5. **Build and sign**, with `build-app.sh --sign`. What it says is kept in the run's folder, `build-said.txt`, and shown only up to its "Version …, build …." line: never its "Signed as" line, which names the signing identity, nor its by-hand notarizing, which step 6 does. A failure shows its last lines, without that line, and says where the rest is kept.
6. **Notarize, staple, zip again.** The submission's id is kept in the run's folder, so a run whose wait ran out waits on that id next time and does not submit again. A rejection prints Apple's log.
7. **The zip's checks.** A copy unzipped and marked as a download must pass `codesign --verify --deep --strict`, `stapler validate`, `spctl` (Notarized Developer ID), `syspolicy_check distribution` and `gktool scan`, and hold as many files and links as the app that was built. The team its signature names is read for the lines to paste, and a signature that names none fails the step.
8. **The appcast**, with `release.sh`. Every release is tagged for the early Macs.
9. **Publish.** Each file goes up with `cf r2 objects put` and is downloaded again and compared, the zip and its deltas first and the appcast last. Before the appcast, `get-studio.sh` goes up at the address its own SHA-256 names, `get-studio/<sha256>.sh`, so that no put ever replaces a script a line already names: it is put and read back, as the files are, unless the update host serves those bytes there already. cf's exit code is never the truth about the appcast's put: the live feed read back is.
10. **The record**: the release goes into `shipped.json` in the releases folder (build, version, commit, the zip's SHA-256, when it was published). When this fails after the appcast is live, the record command is printed ready to paste, and the run stops there. Once it is recorded, just before its "Published" line, the run prints the two lines to paste: the one for a new Mac or an older copy, which takes the newest promoted build, and the one for Jason's MacBook, which takes this build at once, checked against its zip's SHA-256, and sets it to early. Each carries the team, so neither is ever written in this repository: the release's by-hand page carries them. A run that stops before its record prints neither. If it stopped before the appcast was put, the same command, run again once the releases folder is as it was (put back by the run itself, or by hand after a stop no trap sees, below), prints them; if after, the feed has its version, so the command run again prints the record command at step 4 instead, and once the build is recorded `node tool/studio-app/ship.js pasted-line <sha256> <team> [<build> <zip sha256> [early]]` makes them, from `get-studio.sh`'s SHA-256 and the team the app's signature names.

Each step has a time limit of its own, since a keychain question on the Mac Studio's screen would hold it for ever: a step that runs out says that a question may be waiting there. `--print` says the ten steps and does nothing.

Claude runs `ship.sh` in the background, since its whole run can take more than an hour, and reads its output when it ends. The last line of a release that ends well, and of a promotion, is "Refresh the releases folder's backup now.": the copy of the releases folder kept with the Mac Studio's backups is refreshed after every change to the folder, a release, a promotion or a by-hand record (`ship.js record` or `promoted`) among them, as `docs/setup/studio-app.md` says. A run that was stopped is run again with the same command, and what it finds depends on how it was stopped: [3 December, review5: never stop a running release's background task. Stopping it sends TERM, then SIGKILL about a second and a half later, which may cut the putting back (`put_back`) short, and the tests never send that SIGKILL. After any stop, compare the releases folder with the run's `releases-before.txt`, and follow the steps for a stop no trap sees, below.]

- **A failure, a time-out, Control-C or TERM** (the background task stopped; its SIGKILL a moment later is a stop no trap sees, as the paragraph above says) while steps 8 and 9 change the releases folder puts the folder back as it was before step 8, and says so; the same command then runs again from there. Once the appcast is put, any of them prints the record command to paste. A signal that comes in the moment just before the appcast's put prints it too, though nothing was put: if the live feed still offers the build before, put the folder back by hand as the next point describes, and run the same command again.
- **A stop no trap sees** (SIGKILL, power loss) leaves the releases folder as it was at that moment. Before the appcast was put, the run again stops at step 4: with step 4's sentence for an unfinished release (release.sh's marker) when release.sh was still at work, or, after it ended, saying the releases folder's appcast and the live feed disagree. Then put the folder back by hand from the run's folder (`<builds>/release-<version>`), which keeps `appcast.kept.xml` and `releases-before.txt`: copy `appcast.kept.xml` over the releases folder's `appcast.xml`, take out of the releases folder every name `releases-before.txt` does not list (the new build's zip and deltas, `unfinished-release.txt` and `appcast.xml.before` among them), and run the same command again. After the appcast was put, the folder is left as it is: the live feed has the build, and the run again prints, at step 4, the record command the run kept in its folder (`record-line.txt`), to paste.

A published build reaches the proven Macs by a promotion, on Jason's own word in chat:

```
zsh tool/studio-app/ship.sh --promote <build> [--now] [--without-canary] [--lock-checked] [--print]
```

It promotes only when `shipped.json` holds the build and it is not promoted yet; an early Mac's status file is of that build and commit, written since it was published, with every check passed (`fleet.js canary`); the build was published at least a day ago; and, when the build changes any of the lock's files since the last promoted build (everything in `tool/studio/`, and every module the lock runs: `studio.js` and each file that `tool/studio/guard.mjs` and `studio.js` import, through the whole chain, which `ship.js`'s `LOCK_FILES` names and a test keeps in step with the code), Jason has done the by-hand pass on the MacBook. The first promotion always needs `--lock-checked`, since nothing was promoted before it. `--now`, `--without-canary` and `--lock-checked` each set one condition aside, only on Jason's own word, and `shipped.json` records them. A promotion takes the `beta` tag off that item, puts the appcast and reads the live feed back. One whose put landed but was not recorded is run again with the same command, and records, only while the promoted appcast is not yet moved over the releases folder's appcast. Once it is, the run prints the record command to paste, which is the way. A release and a promotion share one lock in the releases folder, `.ship-lock`: a run that finds it held ends with 1 and changes nothing.

`fleet.js` reads what the installed Macs report:

```
node tool/studio-app/fleet.js [--json]
```

It knows the Macs by `fleet.json` in the releases folder (`{ "version": 1, "macs": [ { "machine": "Jason's MacBook", "updates": "early" } ] }`), reads each one's status file in BRIMM Video's `.studio-status`, and says for each whether it is healthy, unhealthy, behind or quiet, and whether a build is ready to promote.

## `release.sh` alone

`release.sh` copies the stapled zip into the releases folder, has Sparkle's `generate_appcast` write the signed appcast there, checks it with the reader Studio's own update check uses (`release.js`, with `update-check.js`'s), and prints what to publish. `ship.sh` runs it at step 8 and publishes; run alone, it never publishes:

```
zsh tool/studio-app/release.sh --app <the stapled app> --releases <folder> --sparkle <archive> [--source <the GPL source zip>]
                               [--first-release] [--print]
```

- `--app` is the notarized, stapled app, with its zip made again after stapling beside it.
- `--releases` is kept from one release to the next, never in the home's Dropbox or a watched folder: `generate_appcast` makes deltas from the earlier zips in it and keeps its own appcast there. Every release stays in the feed and in the folder: `generate_appcast` is run with `--maximum-versions 0`, so it drops no item and moves no zip into `old_updates/`, and the appcast's length cap is what bounds the feed. The script deletes nothing in the folder but its own files, `unfinished-release.txt`, `appcast.xml.before` and `appcast.xml.before.part`, once a run has ended well. It keeps the appcast as `appcast.xml.before` before it writes `unfinished-release.txt`. A run that stopped leaves them, and the next run stops until the folder is put right as `unfinished-release.txt`'s sentence says.
- `--sparkle` is Sparkle's pinned archive, as `fetch-sparkle.sh` fetched it: it holds `generate_appcast`.
- `--source` is the GPL source zip `build-vendor.sh` made, published beside the release.
- `--first-release` says the folder has no appcast yet. Without it, a folder with no `appcast.xml` is refused, so that a mistyped or lost folder is never taken for the first release; with it, a folder that has one is refused.
- After its run it checks the appcast as Studio reads it: this build's item, tagged `beta`, each download signed and under `releases/`, no item for a build this release did not make and the earlier appcast did not have (a stray zip in the folder), no earlier item lost, and no earlier item's tag changed. It prints the feed's newest build before this release, to be checked against the live feed before the appcast is put.
- Before anything it refuses a build number not above every item's in the feed, a version or zip the feed already has, a zip made before stapling, and an archive that is not Sparkle's pinned one. It refuses an appcast that carries a signature of its own (a promotion takes a tag off one item, which such a signature would no longer match), and one that marks an item critical, informational or major, or rolls it out in phases, since a Mac would then ask a person or wait.
- It never reads the update key and never runs `generate_keys`: it compares the app's `SUPublicEDKey` with the public half pinned in `sparkle.pin.json`, and then checks the new zip's signature against that pin, which proves the keychain's key is the right one. `generate_appcast` signs with the key in the login keychain, so macOS may ask whether it may use the keychain.
- `--print` says what it would do, makes no folder and starts neither `generate_appcast`, `xcrun` nor `cf`.

## The by-hand checks

What a Mac can say about itself now comes from its status file, not from a by-hand check. The checks of Phases 6 to 8 are on the Mac App By-Hand Checks page (https://claude.ai/artifact/VQVsatRKKwwYpzKW3GZPdA), each with its commands and a place for its result: the build's in the Phase 6 group, and Sparkle's, the update's and the release's in the Phase 7 group on the same page. How a Mac is released to, updated and checked since 2 December: `docs/setup/studio-app.md`.

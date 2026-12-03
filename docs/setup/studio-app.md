# BRIMM Video Studio: releases, updates and checks

For Jason. Since the release of 2 December, a Mac that BRIMM Video Studio.app set up looks after itself: it takes each new version by itself when nothing is at work, checks itself every day, and writes what it found where the Mac Studio can read it. Nobody pastes a command to find out how a Mac stands, and Sallie does nothing for an update and sees nothing. Why, and what was weighed: `docs/superpowers/specs/2026-12-02-distribution-updates-and-checks-design.md`. How a laptop was set up before the app: `docs/setup/sallies-laptop.md`, kept as the record.

The Mac Studio is the development Mac. It runs Studio from its git checkout, and has no upkeep job, no Studio Check and no status file. Releases are made there, since the signing identity, the notary sign-in and the update key are in its keychain and never leave it.

## What each Mac reports

**Studio Check** is what the by-hand checks were, done by the Mac itself. It runs at the end of every setup, repair and update, and once a day while nothing is at work. It asks nothing, shows nothing, and changes nothing but its own files. It looks at:

- the app: whole, its seal holding, notarized, and run from an Applications folder;
- the two background jobs: the import's and upkeep's, each loaded and naming this copy;
- her BRIMM Video Studio folder: its four files exactly as this build writes them, and its lock giving the answers it should to a fixed list of asks;
- a few seconds of sound and picture, made on the spot, taken through the app's own programs to a transcript;
- Claude Code: there, new enough, and signed in;
- the import's access to its folders, BRIMM Video and its Episodes folder in Dropbox, and at least 10 GB free;
- the last update: finished, ended well, and no step back to an older build.

**The status file.** Studio Check writes what it found in two places: on the Mac, as `status.json` in `~/Library/Application Support/BRIMM Video/`, and in Dropbox, as `.studio-status/<this Mac>.json` in the BRIMM Video folder, where Finder does not show it. The Dropbox copy is written only when that folder is there: each time something in it but the hour has changed, and once a day when nothing has. Its time is to the hour. It holds codes only: each check is `ok`, `fail:` and a short code, or `skipped:` and why. It never holds a path, a file's or an episode's name, a person's name, an email or a line of a log. The Mac's own name is the one name in it.

**How Jason hears.** At the start of every session on the Mac Studio, Claude reads the status files with `fleet.js` and says one line when a Mac is unhealthy, behind or quiet, or a build is ready to promote:

- **healthy**: every check passed, on the newest build of its channel (a Mac within a day of a new build is still healthy);
- **unhealthy**: a check failed, named with its code, or the status file cannot be read;
- **behind**: an older build, reported more than a day after the newer one reached its channel;
- **quiet**: no report for three days. A shut laptop is quiet, not broken.

`fleet.js` knows the Macs by a list on the Mac Studio, `fleet.json` in the releases folder (`~/BRIMM Video Work/App releases`), with each Mac's name and whether it is early or proven. It reads the status file of no Mac that is not on that list, and prints nothing from a file but the names on it and the checked codes.

## How a release is made

One command on the Mac Studio, run by Claude on Jason's yes for that release:

```
zsh tool/studio-app/ship.sh --version <version> --print   # what it would do; it changes nothing
zsh tool/studio-app/ship.sh --version <version>           # the release
```

It builds from a clean copy of `origin/main`, runs every test, builds and signs the app, has Apple notarize it, checks the zip, writes the update feed, publishes it to `updates.thebrimminsights.com`, and records the release in `shipped.json` in the releases folder. From release 2 on it also puts the pasted line's script, `get-studio.sh`, on the update host before the feed, and ends by printing the lines to paste ("A new Mac, or an older copy", below). It stops at the first step that fails and says which. A step that waits too long says that a question may be waiting on the Mac Studio's screen.

- **The yes.** Jason's yes to a release is his yes to that version installing itself on each laptop. A release that adds or changes a launch agent says so when it asks: the release of 2 December adds upkeep's.
- **The keychain, once.** At the first release macOS may ask whether `codesign`, `notarytool` or `generate_appcast` may use the keychain. Jason chooses Always Allow, for those three only.
- **Early first, then proven.** Every release goes first to the early Macs. It reaches the proven Macs when it is promoted, `ship.sh --promote <build>`, on Jason's word: at least a day after it was published, once an early Mac's status file shows that build with every check passed. "Promote now" (`--now`) skips the day's wait, and `--without-canary` the early Mac's report, each only on his own word.
- **When a release changes the lock.** If a build changes her folder's lock since the last promoted build, Jason first does a short pass on the MacBook of the asks only the Claude app can show (a page of a handful of steps), and the promotion is then given `--lock-checked`. The first promotion always needs it.
- **Undoing a release.** The updater never installs an older build, so a bad release is undone by releasing the last good commit again as the next build: `ship.sh --version <next version> --commit <good commit>`. One yes. From release 2 on, only a commit whose app knows `--take-over` can be released again, since the pasted line starts the app with it: `ship.sh` refuses an earlier one.
- **The releases folder's copy in Dropbox.** After each release that ends well, Claude refreshes the copy of the releases folder kept with the Mac Studio's backups in Dropbox as `dropbox.js` puts files in: once the two folders are checked to be on one disk, each new or changed file is deleted there first and cloned in whole with `/bin/cp -c`, and a file no longer in the releases folder is deleted from the copy, never with `ditto`, `rsync` or `cp -R` over it (they write a temporary name in it and rename it); then it checks that the copy matches, at once and again at least 15 minutes after the last file: Jason backs up with Dropbox, and the releases folder itself is kept out of Dropbox.

## How a Mac takes updates now

By itself. A second background job, upkeep (`com.thebrimm.upkeep`), runs every fifteen minutes while the Mac is awake. It finishes an update that has landed, runs the day's Studio Check, and takes a newer build once the Mac is quiet: nothing being taken in or made ready, no Reel Kit job at work, and no chat that has used Studio in the last ten minutes. A chat that keeps using Studio puts an update off; it can never force one.

- **Nothing shows.** The app does not open. While an update lands, Studio's commands in a chat say: "BRIMM Video Studio is being updated on this Mac. Try again once it has finished." If someone opens the app in those minutes, it shows "BRIMM Video Studio is updating itself. Open it again in a minute." and closes.
- **Early or proven.** Each Mac says how it takes new versions, in its own settings. An early Mac takes a release as soon as it is published; a proven Mac takes it once it is promoted. A Mac with no setting is proven. Jason's MacBook is early and Sallie's laptop is proven. Claude sets it with one command on that Mac (the app's own `settings.js`, `set --updates early` or `proven`, as in step 4 below); a chat in her folder cannot change it.
- **Her Claude says nothing of versions** (from release 1 on; on 1.0.0-beta.4 it still offers each release, below). Whether a Mac is behind is said to Jason, on the Mac Studio.
- **When a finish fails**, the status file says so (its `update` check fails), and upkeep tries again.
- **Reel Kit sets itself up** (from release 2). Once Claude has put the pinned Reel Kit's zip in BRIMM Video, as `.reel-kit/reel-kit-<version>.zip`, on Jason's yes (which starts it on every laptop: about 2.4 GB down and 3 GB on disk each), upkeep sets Reel Kit up a part at a time, one part on each quiet run that takes no update, twenty minutes at most a part. Taking the zip away stops it (a few minutes later, look that Dropbox has not brought it back). While Dropbox has not brought the zip down whole (a BRIMM Video folder kept online-only, say), upkeep asks Dropbox for it at most once a day, and uses it only once it is whole. It needs room for 2 GB beyond Studio Check's 10 GB, downloads that are cut off go on from where they stopped, and a part that fails is tried again an hour later, or a day later after three failures in a row. Those failures are counted for each build, so a new build tries again at once; a wait for more room is looked at again an hour later. Reel Kit's own check runs once, with nobody there, after every other part but the cutout. In a chat, "How is the Reel Kit setup going?" gives how far it has got ("…a part at a time while the Mac is quiet: 4 of 11 parts are done."), says so once it is set up, with Reel Kit's credit line the first time, and says when it cannot go on by itself, and to ask Jason: "Reel Kit 1.2.0 is set up part way on this Mac (4 of 11 parts) and needs more free room on it to go on: ask Jason." (before its first part, "Reel Kit 1.2.0 needs more free room on this Mac before it can be set up: ask Jason."), or, after three failures in a row, "Reel Kit 1.2.0 couldn't be set up by itself on this Mac (4 of 11 parts are done): ask Jason." (when all three came before its first part, "Reel Kit 1.2.0 couldn't be set up by itself on this Mac: ask Jason."). Upkeep's log has a `Reel Kit:` line for each quiet run that takes no update and in which the chore was due, with its reason and curl's code when it has them, such as `Reel Kit: bin waiting (room)` or `Reel Kit: models failed (failing, curl 22)`, and before it `Reel Kit: asked Dropbox for the kit's zip (whole)` or `(not yet)` on a run that asked for the zip, and `Reel Kit: could not stop what a dead job left (<code>)` on one whose stop of a dead Reel Kit job failed. The status file has no check for it. The Mac Studio runs no upkeep: there Reel Kit is installed from a chat, as before, and when an install there says its cutout couldn't be set up and will be set up later by itself, only running the install again from a chat sets it up.

## Bringing a Mac on 1.0.0-beta.4 over, today

1.0.0-beta.4 never updates by itself. So a Mac that runs it takes the release of 2 December by hand, once, with the Mac at hand once the release is published:

1. In a chat in that Mac's BRIMM Video Studio folder, say "update Studio".
2. In the window that opens, choose Install Update, then Install and Relaunch.
3. The app opens again on the new build and finishes the update itself: it adds the upkeep job, writes her folder again, and runs Studio Check, which writes the Mac's first status file. macOS may show its own notice, once, that BRIMM Video Studio added an item that runs in the background. If macOS asks anything during that first check, it asks now, with someone there.
4. Claude on the Mac Studio reads the new status file. On Jason's MacBook only, Claude then sets it to early, on the MacBook, with the app's own node and the app's own `settings.js`, since that Mac runs Studio from the app and not from a git checkout (a checkout from before this release does not know `--updates`):

   ```
   "/Applications/BRIMM Video Studio.app/Contents/Resources/node/bin/node" "/Applications/BRIMM Video Studio.app/Contents/Resources/Studio/tool/settings.js" set --updates early
   ```

Jason's MacBook goes first, on 2 December. Because that release changes the lock's files, the short pass on the MacBook follows, and the notice the app shows during an update is seen once by eye. Sallie's laptop waits: Jason does not have it, and how it moves later, by these three clicks or by the pasted line below, is his to say (the design's section 9).

From then on that Mac takes every update by itself. It is never asked to update again.

**Until her laptop moves, Sallie waits for Jason's word.** Her 1.0.0-beta.4 counts every build on the feed, promoted or not. So for each release, from the day it is published, her Claude says at the start of every chat that "A newer BRIMM Video Studio is ready", and that she can say "update Studio" whenever it suits. If she does, a build that has not been promoted installs on her laptop: it skips the promotion's gates and the short pass on the MacBook, and any question macOS asks (a password, the notice of an item that runs in the background) comes with only her there. So before release 1 is published, Jason tells her not to say "update Studio", nor to install an update in BRIMM Video Studio's own window, and to let that line go by, until he says so. It is a step on release 1's by-hand page, before `ship.sh` runs. The harm is bounded: once her laptop is on release 1 it has no `updates` setting, so it is proven, later early builds wait for their promotion, and her Claude no longer offers an update. He gives his word for release 2's pasted line, or for "update Studio" only while the newest build on the feed is a promoted one (the design's section 9, step 4).

## A new Mac, or an older copy

Release 2 brings one line, pasted into Terminal and run, that installs the newest build: on a Mac with no copy, or over an older copy in Applications or in the home's own Applications folder. Nobody unzips, drags or answers anything, but on a Mac never set up, where the setup window asks what a new Mac must. A copy anywhere else, in Downloads or on the Desktop, is never read, moved or named, and stays where it is. Until release 2, a new Mac is set up from the app's zip, as before.

**Where the line comes from.** `ship.sh` prints two lines at the end of each release's run on the Mac Studio, just before its "Published" line:

- the line for a new Mac or an older copy, which takes the newest promoted build. It works once a build of 6 or more is promoted, since the line installs no build older than the first that can install itself (`get-studio.sh`'s `lowest`: 6, release 2's own);
- the line for Jason's MacBook, which names the release's build and carries its zip's SHA-256, so it takes that build at once, before it is promoted, and sets the MacBook to early.

A run that stops before its record prints neither. If it stopped before the feed was put, the same command, run again, prints them; if after, the release is not run again (the feed has its version), and Claude makes them with `node tool/studio-app/ship.js pasted-line`, from `get-studio.sh`'s SHA-256 and the team. Each line carries the team that signs BRIMM Video Studio, which this public repository never holds. So a real line is never written here, nor in a commit, a gotcha or a memory file: the release's by-hand page carries it, and it is pasted only on the Mac it is for, never on the Mac Studio, which refuses it in any case.

**What the line does.** It fetches `get-studio.sh` from the update host, at the address the script's own SHA-256 names, and runs it only when it is that very script; otherwise it says "This installer is not the one the line names, so it was not run. Ask Jason for the newest line." The host has a minute to answer and two minutes in all, and a fetch that fails says "The update host could not be reached, so nothing was changed. Check this Mac's internet connection, then paste the line again." and runs nothing. The fetched file is removed when the line ends, by its last command, which the window runs only if it gets there: closing the window, or Control-C during the fetch, can leave it in this Mac's temporary folder, which macOS clears. The script changes nothing when pasted in a window where sudo was run ("This window works as the Mac's administrator, after sudo, so nothing was changed. Paste the line in a new window."), on the development Mac, or on a Mac whose settings it cannot read, and never puts a build in place of a newer one ("This Mac has build <m> of BRIMM Video Studio, newer than build <n>. Nothing was changed."). It downloads the build into a folder of its own in Studio's install folder (`~/Library/Application Support/BRIMM Video/install/`), never Downloads; checks that it is notarized, signed by the line's team, and signed as the copy it replaces is, so that macOS's permissions carry over; and hands over to the new copy. The new copy waits until nothing is at work, puts itself in place of the old copy, puts the old copy in the Trash, and finishes the install as an update does. On a Mac not set up from the app (a new Mac, most often), its window opens instead, to set the Mac up.

**What Terminal shows.** "Downloading BRIMM Video Studio, build <n>.", "Handing over to the new copy.", then the new copy's lines as they come ("Waiting for this Mac to be free: something is at work on it.", "Putting the new copy in place.", "The older copy in Applications was put in the Trash.", "Finishing the install on this Mac. This can take a few minutes."), and last one sentence. On a Mac set up from the app, it is "BRIMM Video Studio <version>, build <n>, is installed and set up. Start a new chat in Claude so it reads this version." When a download fails, the line's own fetch of the script included, curl's own error line, such as `curl: (6) Could not resolve host: …`, can show above the sentence that says what to do. When the line ends any other way, its last sentence says what happened and what to do next. Something at work on the Mac for half an hour ends it with nothing changed, to be pasted again later. Two more endings ask for Jason: "BRIMM Video Studio's install folder on this Mac could not be made ready, so nothing was changed. Ask Jason.", and, when an earlier install stopped part way and this Mac will not let the older copy be put back, "The older copy of BRIMM Video Studio is hidden in Applications, and this Mac did not let it be put back, so nothing was changed. Ask Jason." (or "your own Applications folder"). Closing the window, or Control-C, before Terminal says "Handing over to the new copy." changes nothing in Applications; a moment after that line the install goes on by itself, whatever the window does. If macOS will not let the new copy replace the old one, the sentence names the way through: "update Studio" in a chat on that Mac, then Install Update, then Install and Relaunch, with an administrator's name and password where the Mac's account may not change Applications. After two hours Terminal says "BRIMM Video Studio is still being installed, and goes on by itself. This window can be closed."

**Jason's MacBook tries it first**, with release 2 (the design's Trial 6). Before release 2 is published, the MacBook is set to proven (by Jason, or by a session on it on his yes), so that upkeep cannot take release 2 first; then it is pasted its own line, which names release 2's build. The steps, with a box for each answer, are on release 2's by-hand page. How Sallie's laptop moves from 1.0.0-beta.4 is Jason's to say (the design's section 9).

## What stays by hand

- Jason's yes for each release.
- Before release 1 is published: Jason tells Sallie to wait for his word before she says "update Studio".
- On the Mac Studio, once: Always Allow for the three keychain tools.
- When a release changes the lock's files: the short pass on the MacBook.
- On a new Mac: the pasted line (from the next release), the setup window, macOS's own questions and the sign-ins.

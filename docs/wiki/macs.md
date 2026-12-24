# The Macs

Which Macs run Studio, how each is set up, and where Sallie's steps live. Moved here from `CLAUDE.md` on 2026-11-10; the rules themselves stay in `CLAUDE.md`.

## Both Macs

Both Macs edit in the HyperFrames app. A0 installed it on the Mac Studio first; Sallie's laptop followed, on Jason's yes.

- **Each Mac picks its own drop folder and exports folder** (Phase 3, 6 November 2026; the default drop folder is `~/BRIMM Video Work/Drop`).
- **A video's own files stay on the Mac that took it in until its hand-off**, but for its recording, which is copied into `Original files` in the episode's folder in Dropbox at its import, a session's too (L3a, 18 Dec 2026), while Jason's Dropbox check is current; the Mac's copy is deleted after the hand-off once Dropbox says it is uploaded, and the recording stays in `Original files` until Sallie deletes it from the library window (Delete from Dropbox…, L4c), after which the Mac's copy, where it still has one, is never taken or uploaded by Studio. On the other Macs a session's copy, or a video's held beside one, is kept online-only, and, by Claude's call for Jason to overturn, a video's whose words matched one (decisions.md, L3a call 8). Edits are not handed between Macs. Episodes from before the switch keep the old way.
- **Final Cut is retired from Studio** (6 November 2026, Jason: "Retire it now"). Final Cut can still open HyperFrames' MOV export by hand.
- **Reel Kit's worker needs a user id of four digits or fewer** (Claude Code's temp folder must fit 44 bytes: `docs/memory/gotchas.md`, TR-1). The Mac Studio's user is 501 (checked 2 December), as a Mac's first account's is; a Mac whose user has five or more digits (a managed or directory account) starts no Reel Kit job.

## Updates, Studio Check and status files (from the release of 2 December)

How it works: `docs/setup/studio-app.md`; the code: `architecture.md`, "Releases, silent updates and Studio Check".

- **Each laptop the app set up looks after itself.** Its second launch agent, `com.thebrimm.upkeep`, finishes an update, runs Studio Check once a day and takes a new build while the Mac is quiet. Studio Check writes the Mac's status twice: `status.json` in its own `~/Library/Application Support/BRIMM Video/`, and a file named for the Mac in `.studio-status` in BRIMM Video in Dropbox (`jason-s-macbook.json`, say), which the Mac Studio reads.
- **Each Mac's `updates` setting** says how it takes new versions: early (as soon as a release is published) or proven (once it is promoted; also a Mac with no setting). Jason's MacBook is to be early, Sallie's laptop proven.
- **The Mac Studio makes the releases and reads the laptops.** Its keychain holds the signing identity, the notary sign-in and the update key; `ship.sh` runs there. Its releases folder, `~/BRIMM Video Work/App releases`, holds the appcast, every release's zip and deltas, `shipped.json` (each release and its promotion) and `fleet.json` (the Macs `fleet.js` reads, each early or proven); keep it and back it up. Each release's run folder is in `~/BRIMM Video Work/App builds`. At the start of each session there, Claude runs `fleet.js`.

## The Mac Studio

- **Since 2026-11-03 its launch agent, `com.thebrimm.unedited`, runs from Studio's main checkout, `~/Claude Code/brimm-video-studio`** (check 40, Jason's "Yes, switch it"). Studio's installer kept that label and replaced brimm-video's agent in place, on Jason's yes. Its settings name that checkout, `"app": "hyperframes"` and the light import.
- **Its drop folder is `~/BRIMM Video Work/Drop`** and its exports go to `~/Downloads` (since check 93, 2026-11-07); the old Dropbox `Drop/Mac Studio` is no longer watched.
- **The HyperFrames app's own projects folder** is `HyperFrames`, in `BRIMM Video`, in The BRIMM DB in Dropbox (Jason, 2026-11-05; set in `~/Library/Application Support/HyperFrames/projects-folder.json`, which has the full path). It is not a watched folder. Projects started in the app live there. When Studio opens one of its projects in the app, the app puts a link to it in that folder, and the project's files stay in `~/BRIMM Video Work`. The app's old folder, `~/.hyperframes-studio`, keeps the links it held before the change.
- **Its chat in the Claude app does not end** with the release that puts Chat in the app (L5): the two weeks count only on a Mac the app installed (`build.json`), and this one runs the git checkout.
- **The Mac app keeps it a git checkout** (`"mode": "dev"`); every other Mac runs the app's own copy. It has no upkeep agent, runs no Studio Check and writes no status file.

## Sallie's laptop

- **Moved from brimm-video to Studio on 2026-11-08** with the Move to Studio app (checks 74 and 41 to 45, Jason driving it, Claude reading his pastes): drop folder `~/BRIMM Video Work/Drop`, exports to Downloads, the strict lock, HyperFrames on. Its old Dropbox drop folder, `Drop/Sallie's laptop`, is deleted. Left: checks 46 to 48 and the open boxes of 41 and 43 (`docs/memory/progress.md`).
- **Before the move** her laptop was set up on 2026-10-15 and ran brimm-video's light import from 2026-10-26, with its drop folder at `Drop/Sallie's laptop`, and its read-only deploy key was brimm-video's. Studio now has its own read-only deploy key for her laptop; deleting brimm-video's key on GitHub is check 48, on Jason's yes.
- **Her setup doc** is `docs/setup/sallies-laptop.md`, which still describes brimm-video and is kept as the record of how her laptop was set up. The move itself is `docs/setup/move-to-studio-app.md`.
- **Since 1 December it runs BRIMM Video Studio.app 1.0.0-beta.4**, taken over that evening (the evening the distribution design's "Why" describes). beta.4 never updates by itself and counts every build on the feed, so until it moves her Claude says at the start of every chat that a newer version is ready and that she can say "update Studio". Taking it would install a build not yet promoted, past the MacBook's short pass of the lock and with only her there for macOS's questions, so before release 1 is published Jason tells her to wait for his word (`docs/setup/studio-app.md`). Jason does not have her laptop now: its remaining checks are skipped, and it takes the new build later, by the pasted line of the second release of the distribution design. It is to be proven.

## Jason's MacBook

Moved to Studio on 2026-11-08 (check 80), set up fresh as "Jason's MacBook" by the Move to Studio app. Taken over by BRIMM Video Studio.app, and on 1.0.0-beta.4 since 2026-11-24, with a dev clone beside it for tests only. It takes the release of 2 December by "update Studio" in a chat, Install Update, then Install and Relaunch, the last update by hand it needs; it is then set to early, and is the Mac whose status file proves each release before it is promoted.

## Pages outside the repo

- **The Studio By-Hand Checks page:** https://claude.ai/artifact/TmFpCY7GfR1KWw9hcftzrT. Every by-hand step for Jason is a numbered check there. Moving her laptop to Studio is checks 40 to 48 (the Mac Studio's own move, check 40, was done on 2026-11-03).
- **Her guide is the BRIMM Ops guide:** https://claude.ai/artifact/Vu5JmADhftiEsPz4KYN4e4, published from brimm-operations' `docs/guide/brimm-ops-guide.html`. **BRIMM Ops itself is a Mac app since 2026-11-14**, on both Macs; its old claude.ai page is kept read-only and cannot save. Its own setup and records: brimm-operations' README and `docs/wiki/`. The BRIMM Video Guide it replaced was retired on 2026-11-03: its link points to the BRIMM Ops guide. The old page "One Video, Start to Finish" was retired on 2026-12-15 (Jason): it is replaced by a pointer to the BRIMM Ops guide.

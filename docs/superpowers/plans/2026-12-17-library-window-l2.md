# The library window, step L2: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sallie drops videos onto BRIMM Video Studio (the window, the sidebar box, the Dock icon, "+ Add videos" or ⌘O). A sheet shows where they come from, with no file or folder name. She chooses Copy or Move, and Studio puts each one whole into her drop folder, where today's import takes it in. A duplicate never becomes a second video without her say.

**Architecture:** Node keeps every rule. A new app-only script, `tool/add.js`, does two things. `look` sorts the files by place, reads their size and length, and checks for duplicates and Zoom downloads. `add` copies or moves each file whole into the drop folder, reporting progress as JSON lines and stopping cleanly when stdin closes. A new leaf module, `tool/duplicates.js`, holds the size-and-length match, the walk over Episodes that the import already makes, the "held beside a session" rule, and the one-day "Add it anyway" mark, so `add.js`, the import and `edit.js` share one copy of each. The Swift app collects drops, draws the sheet and the progress rows from `add.js`'s lines, and asks before a quit during a copy. There are two PRs: L2a (Node: `add.js` and the import's duplicate check) and L2b (the window: drop, sheet, rows, Info.plist). Then one release.

**Tech Stack:** Node 22+ with `node:test` (no npm packages); Swift 5 with SwiftUI and AppKit, macOS 13 floor, Command Line Tools only; zsh build scripts.

**Spec:** `docs/superpowers/specs/2026-12-16-library-window-design.md`: 5.9 (L2), the rules of sections 2, 3 and 4, L2's parts of 6, 7 and 8 (items 9 and 12), and Appendix A. The spec cites main `987decd0`. This plan cites main `3fab1727` (L1 merged). Where a line moved, the plan says so; for example, the spec's Zoom test at filing.js:1607-1613 is now filing.js:1614-1618.

## Global Constraints

- **Branches and work.**
  - Work in worktrees, never in `~/Claude Code/brimm-video-studio`.
  - One branch per PR: `claude/library-l2a` from `main`, and `claude/library-l2b` cut from `claude/library-l2a`.
  - Lanes run on their own branches (see Lanes) and are joined into their PR's branch one at a time, with the whole suite run after each join.
  - Never read a `.env` file.
- **Tests and commits.**
  - A failing test comes first, committed as "Tests first: …", then the code.
  - Every commit is `git commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.
  - No npm packages.
  - No test calls the real `claude`, HyperFrames, HeyGen, `/usr/bin/trash` or the Dropbox reader. Each is a stand-in passed through `deps`.
- **No real drop folder.**
  - Tests, experiments and pictures never write into a real drop folder or a real Downloads, Desktop or Dropbox.
  - Worlds are made-up homes: `tests/episodes.js` `setup()`, the `local()` world of `tests/unedited.test.js:3045`, and `tests/local-world.js` `makeLocal`.
  - A test that spawns `node add.js` gives it `HOME` and `BRIMM_VIDEO_HOME` set to the world's home, with `CLAUDECODE` deleted, and first asserts that `dropFolderOf(readSettings(t.home).settings, t.home)` is under the world's folder (Task 8). A child process never gets a JavaScript stand-in, so nothing it needs may come from one.
  - `add.js` is never run against a real Mac's drop folder by Claude. Real behaviour is a known risk (Review Focus and each PR's risks).
- **Contract files and lock files do not change.**
  - Contract files: `tool/handoff.js`, `tool/handoff-v2.js`, the `tests/fixtures/handoff-*` fixtures, `tool/shared/`, `tool/lib.js`, `tool/run.js`, `tool/guide.js`, `tool/guide-note.js`. `madeBy` stays `brimm-video <commit>`.
  - Lock files (ship.js `LOCK_FILES` :61-87 and `LOCK_FOLDER` `tool/studio/`) are only imported, never edited: `settings.js`, `dropbox.js`, `places.js`, `episode.js`, `gate.js`, `lib.js`, `where.js`, `helpers.js`.
  - Each PR ends with `lockPathsIn` of its diff `[]`, so no release needs the lock pass (design §7).
  - `lib.js`'s names-passed-over rule (`isMedia`, lib.js:17-21) is used, never edited.
- **One place answers each question** (design §3, gotchas.md:236, :242).
  - `duplicates.js` is a true leaf: it imports only `episode.js`, `dropbox.js`, `settings.js`, `gate.js` and `drop-key.js`. It never imports `library.js`, `filing.js`, `edit.js`, `finish.js` or `unedited.js`, so `filing.js` can import it without a cycle (library.js:19 → app.js → unedited.js → filing.js).
  - `dropKey` moves to a new leaf, `tool/drop-key.js`, and `library.js` re-exports it.
- **Who runs `add.js`.**
  - Only the app runs it. It is in no `gate.js` list and not in her chat's lock: the lock allows `edit.js` alone (studio.js:91, :148, :162).
  - It refuses when `CLAUDECODE` is `"1"` or a `claude` is above it in the process chain (chain.js `chainUp` and `claudeAbove`, as loosened.js:134 does), since a command can take `CLAUDECODE` out of its own environment. The process table is a `deps.ps` stand-in in tests.
  - One `add.js add` runs at a time: it takes `adding.lock` in Studio's support folder with run.js `takeLock` (a contract file, only imported), and a second run ends 3 with no event. The app never starts a second while one runs (Task 16).
  - On the Mac Studio, the window runs it as it runs `edit.js` (L1's routing, decisions.md:324). That means the app's own node with `<checkout>/tool/add.js` once the checkout is learned, and nothing before that.
  - On other Macs, it is the app's own `tool/add.js`.
- **Dropbox.**
  - Nothing is ever removed from Dropbox: no Move out of it, no Trash of anything in it, no unlink.
  - A file is in Dropbox when `cloudFolder(real, home) === "Dropbox"` (settings.js:498, links followed), or when its real path is under the Dropbox top folder that holds `settings.root` (Task 4, `dropboxTop`), which catches a Dropbox kept on another volume. Such a file is only copied.
  - A write into a drop folder that is in Dropbox (`!isLocal(settings)`, settings.js:103) goes through `dropbox.js` `cloneIn` (:60), for Copy and Move alike.
- **Never through a link** (gotchas.md:188, :191, :197, :328).
  - Every step re-checks the path's device and inode against the ones it recorded first.
  - Node has no `*at()` calls, so every write, rename and removal in the drop folder is made inside reel-kit-state.js `pinned(dropFolder, fn, { root: "<dev>:<ino>" })` (:82), with names relative to it. `pinned` is synchronous, so a stream copy opens its file inside the pin and writes through the descriptor after it.
  - Files are opened `O_NOFOLLOW`, and new files are made `O_CREAT|O_EXCL|O_NOFOLLOW`. Nothing is ever cloned onto a path that exists: `cp -c` onto an existing file replaces it with a new inode, and onto a link swaps the link.
  - Nothing is ever unlinked but `add.js`'s own half-made file (checked by its own inode), its own empty half-made folder (`rmdirSync`, never recursive) and its own work copy under `runsFolder(home)/add-<pid>/`.
  - There are no hard links (`tests/no-hard-link.test.js`).
- **No names on screen.**
  - Nothing `look` prints holds a file name or a folder name. The window passes paths in, and `look` hands back indexes and `library.js`-style keys.
  - The sentinel `ZZCLIENTZZ` in file and folder names never appears in `look`'s line, in `add`'s events, in `add.js`'s stderr, or in the sheet that `studio-check add-look` draws. The app drains `add.js`'s stderr and never logs it.
- **The half-made place.** Each file is made in its own private folder in the drop folder, `.brimm-adding-<pid>-<n>/`, made with `mkdirSync` (which is exclusive) and checked with `lstat` (a folder, not a link, its device and inode recorded). The file inside is `video<ext>`, made by a stream copy with `O_CREAT|O_EXCL|O_NOFOLLOW` or by `cp -c` into that name, which does not exist yet. The folder is a dotname, so `isMedia`, the import's look, `dropWaiting` (edit.js:7281) and `guideDrops` (edit.js:7097) all pass it over. A whole file is renamed into the drop folder under its own name, and the empty folder removed. If the name is taken, it becomes `<stem> 2<ext>`, then `<stem> 3<ext>` and so on, up to 99. `add.js` never renames over a name it saw; the window between that look and the rename is a known risk (Node has no `RENAME_EXCL`).
- **Words.**
  - Every line a person reads is in `tool/tests/fixtures/library-words.json`:
    - add.js's lines go in a new `add` section (held by `tests/add-place.test.js`);
    - the window's lines go in `window` (held by `tests/studio-app-library.test.js:464-478`, which reads `enum LibraryWords`);
    - engine lines go in `engine`.
  - The two Info.plist volume questions are the one exception: macOS shows them, so they live in `build-info.js` as `VOLUME_USAGE`, pinned by `studio-app-build-info.test.js`, and are listed for Jason's word in L2b's PR.
  - Each new or changed line is also listed in a new `pending` array, and `status` reads "L1 approved by Jason word for word, 17 Dec 2026; the lines in pending await his word".
  - Before each PR merges, Jason approves its pending lines word for word. Then `pending` is emptied and `status` gets the date.
  - The full draft is in "Words for Jason's approval" below.
- **Swift.**
  - No `@State`: view state is a small `ObservableObject` (StatusViews.swift:108-110).
  - No XCTest. macOS 14 calls go behind `#available`. The typecheck shows no warnings.
  - Testable logic is Foundation-only, listed in `tests/studio-app-check.js:15` `SOURCE_NAMES`, and driven through `studio-check`.
  - `AppModel.swift` starts no `Process()` (studio-app-model.test.js:418, :721).
  - Brand 2.0 as in L1: square corners; Bodoni Moda only through `LibraryFont.heading` and `LibraryFont.name`; Josefin Sans elsewhere; no `.keyboardShortcut(.defaultAction)`, so Return never runs a step that writes.
- **Checks and merges.**
  - Checks are Claude's only. Anything only a person could check is a known risk in the PR description, never a step.
  - Each PR ends with:
    - `cd tool && node --test` → `# fail 0` (about 4 minutes);
    - CI green;
    - `lockPathsIn` of its diff `[]`;
    - its docs.
  - Merge only on Jason's yes.
  - No release, no install, no launch-agent change and no Mac Studio pull without his yes in chat.

## Review Focus

1. **A file still growing**, such as a screen recording in Downloads, or a download whose size changes between `look` and `add`. The request carries `look`'s `bytes` for each file. Expect `add` to compare the size now with it and refuse that file with "Couldn't add it: it changed while it was being added.", writing nothing, and to check the size again after the copy. A `.crdownload` is turned away at `look` by `isMedia`. Test in Task 6.
2. **A name already taken in the drop folder**: `Talk.mov` is waiting, and another `Talk.mov` is added. Expect the new one to land as `Talk 2.mov` and the first to be untouched. Test in Task 6.
3. **No room**: a 40 GB copy from a drive with 10 GB free. Expect the refusal "Couldn't add it: there isn't room on this Mac." before any byte is written (`statfs` of the drop folder, a stand-in in tests), and the same check before an online-only file is brought down, with no reader started. A clone or a rename needs no check. Test in Task 6.
4. **The app quits or crashes mid-copy**, so stdin closes. Expect `add.js` to stop, remove only its own half-made file and folder, leave the original where it was, and end with `done` `stopped: true`. The same happens on SIGTERM. A run killed outright leaves its half-made folder, which the next `add` sweeps. Tests in Task 8, and the sweep's in Task 6.
5. **One video dropped twice in one go**: two paths to one inode, such as a file and a link to it. Expect one item, one line and one copy. The second path gets a `null` item. Test in Task 5.

---

## Lanes

| Lane | Tasks | Branch | Files | Starts after |
|---|---|---|---|---|
| 0 | 0, 1 | `claude/library-l2a` | `drop-key.js`, `duplicates.js`, `library.js` (re-export), `filing.js` (Zoom exports, `holdingEpisode` on the shared walk), `edit.js` (`recordFilesIn`, `episodeAt` on the shared rule), their tests, `library-words.json` (`add`, `pending`, `status`), `library.test.js:148` | none |
| A, the import | 2, 3 | `claude/library-l2-import` | `filing.js`, `unedited.js`, edit.js `guideDrops`, `filing.test.js`, `unedited.test.js`, `edit-guide.test.js`, `edit-library.test.js` | Task 1 |
| B, add.js | 4-8 | `claude/library-l2-add` | `add.js`, `setup/protocol.js` (`jsonLine` export), `setup-protocol.test.js`, `tests/add*.test.js`, `tests/add-world.js` | Task 1 |
| C, plist and stand-in | 10, 11 | `claude/library-l2-plist` | `build-info.js`, `dev/fake-add.mjs`, `build-app.sh`, `studio-app-build-info.test.js`, `studio-app-build.test.js`, `tests/studio-app-fake-add.test.js` | Task 1 |
| D, Swift logic | 12, 13 | `claude/library-l2-swift` | `Adding.swift`, `AddClient.swift`, `Library.swift`, `Check/main.swift`, `studio-app-check.js`, `tests/studio-app-adding.test.js`, `tests/stand-ins/add-echo.mjs`, `studio-app-library.test.js` (:90 and :464-478 only), `library-words.json` (`window`, its `pending`) | Task 1 |
| E, the window | 14, 15, 16, 17 | `claude/library-l2b` | AppDelegate, AppModel, LibraryViews, LibraryWindow, `AddViews.swift`, `library.js` VIEWS, `dev/fake-library.mjs`, `library-words.json` (`engine`), brand, model and library tests | Task 9 (L2a's PR open), C and D joined |

- Lanes A to D branch from `claude/library-l2a` once Task 1 is committed, and touch disjoint files. Four builders can run at once. Lane E starts only after D is joined, so its edits to `studio-app-library.test.js` come after D's.
- **Task 0** exports the Zoom rule from `filing.js`, so lane B's `add.js` can import it before lane A is joined.
- **Task 1** writes every `add` word, with its `pending` entries. The words test (Task 4) therefore holds `add.js` to a list that is already there, and lanes A, B and C never edit the fixture.
- **Lane D's** window lines go into `window` and `pending` in Task 12. It is the only lane that edits `window`. All's changed engine line is added in Task 14.
- **Task 9** joins A and B into `claude/library-l2a` and adds the join's own tests. **Task 14**, before its Step 1, cuts `claude/library-l2b` from `claude/library-l2a` and joins C and D into it, one at a time, with the whole suite run after each.

---

## Words for Jason's approval (draft)

These are written into `library-words.json` by Task 1 (`add`) and Task 12 (`window`), and every one is listed in `pending`. Markers: `<n>` is a count; `<name>` is a library name (`library.js` `nameOf`); `<part>` is "1.2 of 4.2 GB" (`partWords`, Task 6).

**`add` (said by add.js; the window shows them as given)**
- Places: "From Downloads" · "From the Desktop" · "From Dropbox" · "From a drive" · "From another folder"
- Counts: "1 video" · "<n> videos" · "length when it's here"
- Notes on a line:
  - "Files in Dropbox are always copied."
  - "Already in your library as <name>"
  - "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer." (the import's own line, filing.js:1614, now on the window)
  - "Only videos can be added."
  - "This one is already in Studio's folders."
  - "Studio can't read this video."
- Under the lines:
  - "Move: Studio takes it out of Downloads once its own copy is whole." (Appendix A)
  - "Move: Studio takes it off the Desktop once its own copy is whole."
  - "Move: Studio puts the original in the drive's Trash once its own copy is whole." (offered only where the Trash can take it: Task 5)
  - "Move: Studio takes it out of its folder once its own copy is whole."
  - "Copy: the original stays where it is." (Appendix A)
- Rows:
  - "Adding · <part>"
  - "Bringing it from Dropbox · <part>" (a Dropbox file only; a file elsewhere that is not whole here reads "Adding · <part>")
  - "Added"
  - "Added. The original is still on the drive."
  - "Stopped."
- Failures:
  - "Couldn't add it: there isn't room on this Mac."
  - "Couldn't add it: it changed while it was being added."
  - "Couldn't add it: Dropbox didn't bring it to this Mac."
  - "Couldn't add it: your drop folder can't be reached."
  - "Couldn't add it: Studio can't read it."
  - "Couldn't look at these videos: your drop folder can't be reached."
  - "Couldn't look at these videos. Ask Jason." (the settings cannot be read, or anything else went wrong: nothing is hers to try)

**`window` (LibraryWords)**
- "Drop videos here" (sidebar box, idle)
- `addTitle(n)` = "Add 1 video" / "Add <n> videos" (the sheet's title and its button)
- "Move" · "Copy" · "Cancel" · "Show it" · "Add it anyway"
- "Drag the video from Finder, or save it first." (Appendix A)
- "Stop adding"
- "Add videos…" (the Videos menu, ⌘O)
- When quitting during a copy:
  - "Studio is still adding videos."
  - "Stop now and the copy that isn't finished is removed, or quit once adding is done."
  - "Stop and quit"
  - "Quit when done"
- Retired: "Add videos: open your drop folder" (`LibraryWords.openDropBox`, Library.swift:24), which "Drop videos here" replaces.

**`engine` (changed)**
- All's empty line, library.js:34: "No videos yet. Put a video in your drop folder and it shows here." becomes "No videos yet. Drop one here, or choose Add videos." (Appendix A).

**Info.plist (`build-info.js` `VOLUME_USAGE`, shown by macOS; not in the fixture)**
- `NSRemovableVolumesUsageDescription` and `NSNetworkVolumesUsageDescription`: "BRIMM Video Studio reads the videos you add from here, to copy them into your drop folder." The app's existing `USAGE` (build-info.js:18) speaks of the drop folder and exports, which is not true of a drive.

---

## File Structure

**L2a**
- Create `tool/drop-key.js`: `dropKey`, moved from library.js:249, which re-exports it. It imports only `node:crypto`.
- Create `tool/duplicates.js`, a leaf (Global Constraints). It holds:
  - `episodeFolders`, the walk over Episodes that `holdingEpisode` makes today (filing.js:563-593), now shared by it and `matchingEpisode`;
  - the size-and-length match over every record, read only when whole;
  - `sessionHoldOf`, the "held beside a session" and "unsure" rule of edit.js `episodeAt` (:679-706), now shared by it and `add.js`;
  - `recordFilesIn`, moved from edit.js:719-729;
  - the "Add it anyway" mark in the support folder.
- Create `tool/add.js`, the app-only script. It holds `ADD_WORDS`, `sourcePlace`, `dropboxTop`, `look`, `addFiles`, `partWords` and `addMain` behind `isMain`. It imports `duplicates.js`, `drop-key.js`, `filing.js` (`holdsZoom`, `ZOOM_HELD`), `settings.js`, `places.js` (`realOf`), `dropbox.js`, `lib.js` (`isMedia`), `kinds.js` (`sizeText`, `unlabelled`), `library.js` (`nameOf`, `rowKey`, `lengthWords`), `finish.js` (`linksOf`), `reel-kit-hf.js` (`footageSeconds`), `reel-kit-state.js` (`pinned`), `take-over-copies.js` (`trashCopy`), `unedited.js` (`findPrograms`), `chain.js` (`chainUp`, `claudeAbove`, `processTable`, `readProcesses`), `run.js` (`takeLock`), `home.js` (`studioHome`, `homeRefusal`) and `setup/protocol.js` (`readerOf`, `jsonLine`).
- Modify:
  - `tool/library.js`: `export { dropKey } from "./drop-key.js"`, in place of its own.
  - `tool/filing.js`: export `holdsZoom` and `ZOOM_HELD` (Task 0); `holdingEpisode` on `episodeFolders` (Task 0); `holdWords`; `hold` generalised and exported; `releaseHeld` keeps a duplicate hold; `heldBy`'s `anyway`; the import loop :1877.
  - `tool/unedited.js`: `workOn`'s duplicate hold after ffprobe, and spending the mark after filing.
  - `tool/edit.js`: import `recordFilesIn` and `sessionHoldOf`; `guideDrops` skips a duplicate-held file.
  - `tool/setup/protocol.js`: export `jsonLine`, used by `emitter`.
- Docs: `README.md` (a short "Adding videos" paragraph, no commands for her), `docs/wiki/architecture.md`, `docs/wiki/data-model.md` (`add-anyway.json`, `adding.lock`; a held status's `duplicate`), `docs/memory/decisions.md`, `docs/memory/progress.md`.
- Tests:
  - create `tests/duplicates.test.js`, `tests/add-world.js`, `tests/add-place.test.js`, `tests/add-look.test.js`, `tests/add.test.js`, `tests/add-move.test.js`, `tests/add-cancel.test.js`;
  - modify `tests/filing.test.js`, `tests/unedited.test.js`, `tests/edit-guide.test.js`, `tests/edit-library.test.js`, `tests/setup-protocol.test.js`, `tests/library.test.js:148`, `tests/fixtures/library-words.json`.

**L2b**
- Create:
  - `Sources/Adding.swift` (Foundation-only: decoding, sheet state, notes, rows, drop kinds, when a drop may be looked at, routing);
  - `Sources/AddClient.swift` (Foundation-only: the child with JSON lines, after `EngineClient.swift`);
  - `Sources/AddViews.swift` (the sheet);
  - `dev/fake-add.mjs`, `tests/stand-ins/add-echo.mjs`.
- Modify:
  - `Library.swift` (`LibraryWords`, `studioScript`, `dropBoxOf`);
  - `LibraryViews.swift`, `LibraryWindow.swift`, `AppDelegate.swift`, `AppModel.swift`;
  - `Check/main.swift`;
  - `build-info.js`, `build-app.sh`;
  - `tool/library.js` (All's empty line), `dev/fake-library.mjs`;
  - `README.md`, `docs/wiki/architecture.md`, `docs/memory/decisions.md`, `docs/memory/progress.md`.
- Tests:
  - create `tests/studio-app-adding.test.js`, `tests/studio-app-fake-add.test.js`;
  - modify `tests/studio-app-check.js:15`, `studio-app-build-info.test.js`, `studio-app-build.test.js:846-851`, `:506`, `studio-app-library.test.js:90`, `:464-478`, `:535`, `:570-578`, `:685`, `:881-905`, `studio-app-brand.test.js:28`, `:179`, `:197`, `studio-app-model.test.js:421-440`, `:526-527`, `:710-717`, `studio-app-fake-library.test.js`, `library.test.js:66`, `tests/fixtures/library/layout-a.json:17`.

---

# L2a: add.js and the import's duplicate check

### Task 0: Shared rules in one place, nothing changes (lane 0, first, alone)

**Files:**
- Create `tool/drop-key.js` and `tool/duplicates.js` (its first part).
- Modify:
  - `tool/library.js` (:249: `dropKey` re-exported from `drop-key.js`);
  - `tool/filing.js` (:1614 and :1618: export `ZOOM_HELD` and `holdsZoom`; :563-593: `holdingEpisode` walks with `episodeFolders`);
  - `tool/edit.js` (:719-729: delete `recordFilesIn` and import it; :679-706: `episodeAt`'s `held` and `unsure` getters read `sessionHoldOf`).
- Tests: `tests/duplicates.test.js` (new), `tests/filing.test.js`.

**Interfaces (Produces):**
- `drop-key.js`: `dropKey({ dev, ino }) -> string`, as it is.
- `duplicates.js`:
  - `recordFilesIn(folder) -> string[]`, moved as it is.
  - `episodeFolders(root, { skip = new Set() } = {}) -> Generator<{ name, skipped: true } | { name, folder, read, past, inForce, records }>`: the names of `episodesFolder(root)` sorted, dot-names out; for each, `read`, `past`, `inForce` and the shaped `records` (in force plus `recordCopies`) exactly as `holdingEpisode` builds them today. It throws `readdirSync`'s error, which each caller maps as `holdingEpisode` does (ENOENT → null, else `{ unknown: true }`).
  - `sessionHoldOf({ records, newer, folder, linked }) -> { held, unsure }`, where `linked: () => links` (finish.js `linksOf`'s answer, given by the caller, so `duplicates.js` never imports finish.js). Both are getters, worked out on first read, by the rule of edit.js :689-705 (`answered`, `sessionsBeside`, `skipped`).
- `filing.js`: `export const ZOOM_HELD`, `export const holdsZoom`.

- [ ] **Step 1: Write the failing tests**
  - `duplicates.test.js`: `it("walks Episodes as holdingEpisode did")`: a world with a plain folder, a conflicted copy, a dot-folder and a skipped folder; the generator gives them in name order, the skipped one as `{ skipped: true }`, no dot-folder.
  - `duplicates.test.js`: `it("says held beside a session, and unsure while a folder is set aside, as episodeAt did")`: for a session, a video held beside a session, an answered video while another folder is arriving, and a record a newer brimm-video wrote (`newer`), `sessionHoldOf` equals `episodeAtForTest`'s `held` and `unsure` for the same world.
  - `duplicates.test.js`: `it("imports only its leaves")`: the `from "./…"` names in `duplicates.js` are a subset of `episode.js`, `dropbox.js`, `settings.js`, `gate.js` and `drop-key.js`, and `drop-key.js` imports only `node:crypto`.
  - `filing.test.js`: `it("exports the Zoom rule and its words")`: `holdsZoom("GMT20261212-101500_Recording.mp4") === true`, and `ZOOM_HELD` equals the test's existing `HELD` (filing.test.js:646).
- [ ] **Step 2: Run** `cd tool && node --test tests/duplicates.test.js tests/filing.test.js` → FAIL ("Cannot find module '../duplicates.js'").
- [ ] **Step 3: Implement** the moves. `holdingEpisode`'s and `episodeAt`'s own words do not change.
- [ ] **Step 4: Run** `cd tool && node --test tests/duplicates.test.js tests/filing.test.js tests/library.test.js tests/edit-library*.test.js tests/edit-guide*.test.js tests/unedited.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `One walk over Episodes, one session-hold rule and one drop key, shared`.

### Task 1: `duplicates.js` match and mark, and the words (lane 0, after Task 0)

**Files:**
- Modify `tool/duplicates.js` and `tool/tests/duplicates.test.js`.
- Modify `tool/tests/fixtures/library-words.json` (`add`, `pending`, `status`) and `tool/tests/library.test.js:148` (the status pin).

**Interfaces (Produces):**
- `SAME_SECONDS = 0.1`.
- `matchingEpisode({ root, bytes, seconds, whole = isWhole }) -> { name, folder, record, twins } | { unknown: true } | null`. `twins` holds the names of the other folders whose record in force has the same `id` (a Dropbox conflicted copy, a hand copy). `add.js` passes them to `rowKey`.
  - It walks with `episodeFolders`.
  - A record matches when `video.bytes === bytes` and either `seconds` is null or `Math.abs(video.seconds - seconds) <= SAME_SECONDS`.
  - Records with `video: null` never match.
  - A folder with any record file (`recordFilesIn`) that `whole` says is not whole is not read, and makes the answer `{ unknown: true }` when nothing else matches.
  - `record` is the first gated copy (gate.js `gated`), else the record in force, as in `holdingEpisode`.
- `addAnywayFile(home)` = `join(dirname(settingsFile(home)), "add-anyway.json")`.
- `MARK_MS = 86400000`.
- `writeMark(home, key, { now = Date.now() } = {})`: written whole (`.writing`, then rename, as `noteSeen` filing.js:2073-2079), dropping entries older than `MARK_MS`.
- `markOf(home, path, { now = Date.now(), stat = statSync } = {}) -> string | null`: the key `dropKey(stat(path))` when a mark for it is younger than `MARK_MS`, else null.
- `spendMark(home, key)`: removes it.
- File shape: `{ version: 1, marks: [{ key, at }] }`.

- [ ] **Step 1: Write the failing tests** in `duplicates.test.js` (a `setup()` world, records through `episodeAs`):
  - `it("matches a renamed copy by size and length")`: a record `{ video: { file: "Talk.mov", bytes: 1000, seconds: 48.2 } }`; `matchingEpisode({ root, bytes: 1000, seconds: 48.25 })` gives its folder name. `seconds: 48.4` and `bytes: 1001` give `null`.
  - `it("matches by size alone when the length is not known")`: `seconds: null` gives the match.
  - `it("never matches a plan")`: `video: null`.
  - `it("reads no record that is not whole, and says unknown")`: `whole` returns false for one folder's record file. The answer is `{ unknown: true }`, and a `tests/watched-fs.js` reader records no read under that folder.
  - `it("names the gated copy first, and gives the twins")`: a conflicted copy of kind session is the `record` returned; a hand copy of the folder appears in `twins`.
  - `it("keeps a mark for a day, by the file's device and inode, and spends it once")`: `writeMark`, then `markOf` at +1 h gives the key, at +25 h gives null, and after `spendMark` gives null. The file holds no path or name.
  - The fixture: `it("lists every pending line in a section, once")`: each `pending` entry is in exactly one of `engine`, `window`, `add`, `replies`.
- [ ] **Step 2: Run** `cd tool && node --test tests/duplicates.test.js tests/library.test.js` → FAIL ("does not provide an export named 'matchingEpisode'").
- [ ] **Step 3: Implement** the match and the mark. Write the `add` section and the `pending` list from "Words for Jason's approval". The window and engine lines go into `pending` only when their tasks add them (Tasks 12 and 14). Set `status`, and update `library.test.js:148`'s pin to the new string.
- [ ] **Step 4: Run** `cd tool && node --test tests/duplicates.test.js tests/library.test.js tests/edit-library*.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `duplicates.js: a copy found by size and length, and the one-day mark`.

### Task 2: The import holds a renamed copy (lane A)

**Files:**
- Modify `tool/filing.js`:
  - :614-620: `episodeHolding` builds its sentence with a new exported `holdWords(held, { gatedAs, local })`, its words unchanged;
  - :1624: `export function hold(name, dir, deps, told = new Set(), { held = ZOOM_HELD, label = zoomTimeOf(name), duplicate = false } = {})`. Its status gets `held`, `label` and, when `duplicate`, `duplicate: true`. Its failure log (:1631) names the video by `label`;
  - :1641-1654: `releaseHeld` keeps a held status when `(holdsZoom(status.video) || status.duplicate === true) && size === status.bytes`;
  - :536: `heldBy({ …, anyway = false })`;
  - :1877: the loop passes `anyway: Boolean(markOf(episode.home, join(dir, name)))`.
- Modify `tool/unedited.js` `workOn` (:505): the check goes right after `facts` is read (:711), before the no-sound branch (:715), so a silent footage clip is checked too; and `afterFiling` (:662) spends the mark at its top, before its early `return`, so both branches spend it.
- Tests: `tests/filing.test.js` and `tests/unedited.test.js`, in the describe at :3031, which has the `local()` world at :3045.

**Interfaces:**
- Consumes `matchingEpisode`, `markOf`, `spendMark` (Task 1) and `dropKey` (Task 0).
- Produces:
  - `heldBy` with `anyway: true` skips `episodeHolding`, and skips a held status whose `duplicate === true`. Failed, problem, running and Zoom statuses still hold.
  - In `workOn`, when `episode && !into && facts` and `markOf(episode.home, file)` is null:
    - if `matchingEpisode({ root: episode.root, bytes: statSync(file).size, seconds: facts.duration })` gives a `{ name, record }`, the import calls `progress.drop()` and `hold(basename(file), dirname(file), deps, undefined, { held: holdWords({ name, record }, { local: Boolean(episode.local) }), label, duplicate: true })`, with `holdWords`'s default `gatedAs`;
    - it then returns `{ ok: true, name, held }`;
    - nothing is filed, and the drop file stays.
  - A marked import spends the mark in `afterFiling`.
  - Every later run is held by that status through `heldBy`, with no ffprobe, until `releaseHeld` drops it because the file left or changed size.

- [ ] **Step 1: Write the failing tests**
  - `it("holds a renamed copy of an imported video, in the same words as a same-name copy")`:
    - `local()`; put `Talk.mov` and import it; put the same bytes as `Renamed ZZCLIENTZZ.mov`; run again.
    - The result is held, with `held` matching `/^already imported as Video of 13 Oct, 10:00 \(Mac Studio\) \(.{6}\)\. It stays in the drop folder for you to delete\.$/`.
    - Episodes still holds one folder, and the drop folder holds the renamed file.
    - No log line holds `ZZCLIENTZZ`.
  - `it("probes a held copy once, and holds it by its status after that")`: a third run makes no ffprobe call (`t.calls` unchanged), and the status is still there, with `duplicate: true` and the import's label.
  - `it("lets the duplicate hold go when the file leaves or changes size")`: after the renamed file is removed, or rewritten one byte longer, the next run's `releaseHeld` takes the status away.
  - `it("checks a silent footage clip too")`: a renamed copy of a filed clip with no sound is held, not filed.
  - `it("imports a copy whose length differs by more than a tenth of a second")`: ffprobe stand-in `probed({ duration: "48.500000" })` against a record of 48.2 gives a second episode.
  - `it("imports a marked copy once, and spends the mark")`:
    - `writeMark(home, dropKey(statSync(renamed)))` before the run; the run gives a second episode, and `markOf` is null after it.
    - The same bytes under a third name, with no mark, are held.
  - `it("honours a mark over a same-name copy too, never over a failed import")`, through `heldBy` in `filing.test.js`.
  - `it("lets a mark lapse after a day")`, with a `now` of 25 hours on.
- [ ] **Step 2: Run** `cd tool && node --test tests/unedited.test.js tests/filing.test.js` → FAIL.
- [ ] **Step 3: Implement.** `edit.js:2249`'s `/already imported as (.*?)\. It stays/` keeps finding the name, since `holdWords` keeps the shape.
- [ ] **Step 4: Run** `cd tool && node --test tests/unedited.test.js tests/filing.test.js tests/importing.test.js tests/edit-labels.test.js tests/part-f-fixes.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `The import holds a renamed copy by size and length, and honours Add it anyway once`.

### Task 3: The library leaves out a copy the import holds (lane A)

**Files:** Modify `tool/edit.js` `guideDrops` (:7097; its loop is :7108-7128). Tests: `tests/edit-guide.test.js` and `tests/edit-library.test.js`.

**Interfaces:** For a drop file with a held status whose `duplicate === true` (and of its own size, as `mine` at :7119), `guideDrops` skips the file, as it skips one `holdingEpisode` holds (:7125-7128). A Zoom hold keeps its `zoom` state.

- [ ] **Step 1: Write the failing tests**
  - `it("lists no row for a copy held as a duplicate, and keeps the Zoom hold's row")`, in `edit-library.test.js`: a held status with `duplicate: true` gives no row; one without it gives a `zoom` row.
  - `it("still counts it in the drop folder's box")`: `drop.words` is "1 video is waiting in your drop folder.".
  - In `edit-guide.test.js`, `guide`'s overview leaves it out as it leaves out a same-name copy.
- [ ] **Step 2: Run** `cd tool && node --test tests/edit-guide.test.js tests/edit-library.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/edit-guide*.test.js tests/edit-library*.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `The library leaves out a drop file the import holds as a copy`.

### Task 4: `add.js`: where a file really is (lane B)

**Files:** Create `tool/add.js`, `tool/tests/add-world.js` and `tool/tests/add-place.test.js`.

**Interfaces:**
- `addWorld({ dropbox = true, dropDev = null } = {}) -> t`, on `setup()` plus `makeLocal`-style settings (`dropPath` = `~/BRIMM Video Work/Drop`). It adds:
  - a made-up `~/Library/CloudStorage/Dropbox-Test/` holding `settings.root` (as `tests/health-world.js:32`), `~/Downloads`, `~/Desktop` and `~/Elsewhere`;
  - `t.put(place, name, bytes)`, which writes a small file and returns its path;
  - `t.ctx`, the `add.js` context `{ home, settings, env, deps }`, with `deps` stand-ins: `stat`, `realpath`, `isWhole`, `ffprobe` (a path) and `run` (gives seconds), `statfs`, `clone`, `trash`, `canTrash`, `readAll`, `ps`, `now`;
  - `t.driveDev`, a `dev` the stand-in `stat` gives for paths under `~/Drive`; `dropDev`, when given, is the `dev` it gives for the drop folder.
- `dropboxTop(ctx) -> string | null`: from `realOf(settings.root)`, the nearest folder up whose parent is named `CloudStorage` and whose own name starts `Dropbox`, or which is `realOf(join(home, "Dropbox"))`; null when there is none.
- `sourcePlace(path, ctx) -> { place: "dropbox"|"downloads"|"desktop"|"drive"|"other", real, link: boolean }`. `real` is `realpathSync.native(path)`; `link` is `lstatSync(path).isSymbolicLink()`, of the dropped item itself. Checked in this order, on `real`:
  1. Dropbox: `cloudFolder(real, home) === "Dropbox"`, or under `dropboxTop(ctx)`.
  2. Downloads: under `realOf(downloadsFolder(home))`.
  3. Desktop: under `realOf(join(home, "Desktop"))`.
  4. Drive: `real` starts `/Volumes/`, or `stat(real).dev !== stat(home).dev`. Whether a copy is a clone is Task 6's own question, asked of the drop folder's device.
  5. Other.
- `ADD_WORDS`: every `add` line of the fixture.
  - Plain lines are strings: `places` (by place id), `lengthLater`, `dropboxNote`, `onlyVideos`, `inStudio`, `cantRead`, `moveNote` (by place id: `downloads`, `desktop`, `drive`, `other`), `copyNote`, `added`, `addedKept`, `stopped`, `failed` (by code), `lookFailed` (by code: `drop`, `settings`, `internal`, the last two the same line).
  - Interpolated ones are functions: `count(n)`, `adding(part)`, `bringing(part)`, `already(name)`.
- `how(place, { link, canTrash }) -> { how: "move"|"copy", fixed: boolean }`. Move is the default for Downloads and the Desktop. Copy is the default elsewhere. Dropbox, a dropped link, or a drive when `canTrash` is false, gives `{ how: "copy", fixed: true }`.

- [ ] **Step 1: Write the failing tests**
  - `it("follows links: on the Mac Studio, Downloads is Dropbox")`: `~/Downloads` is a symlink into the made-up Dropbox, as on the Mac Studio (spec 5.9), so a file in it is `dropbox` and gets `{ how: "copy", fixed: true }`.
  - `it("knows a Dropbox kept on another volume")`: `settings.root` is under a made-up `/…/Volumes-Test/X/Library/CloudStorage/Dropbox-Test` on another `dev`; a file there is `dropbox`, not `drive`.
  - `it("places Downloads and the Desktop for Move, a drive and another folder for Copy")`.
  - `it("places Downloads for Move when the drop folder is on another disk")`: `addWorld({ dropDev })`; a Downloads file is still `downloads`, Move.
  - `it("reads a home under a linked parent as itself")`: the world's home is reached through a symlinked parent folder (as `/var` is `/private/var` on a Mac); a plain Downloads file gives `link: false` and Move.
  - `it("works on the real file, and never moves a link")`: a link in `~/Elsewhere` to a file in Downloads gives `downloads`, `link: true`, and Copy, fixed.
  - `it("offers no Move from a drive whose Trash can't take it")`: `canTrash` false gives Copy, fixed.
  - `it("holds every word it can say to the approval list, both ways")`: the set of `ADD_WORDS` strings (functions called with markers) equals `library-words.json` `add`.
- [ ] **Step 2: Run** `cd tool && node --test tests/add-place.test.js` → FAIL.
- [ ] **Step 3: Implement** `dropboxTop`, `sourcePlace`, `how` and `ADD_WORDS`.
- [ ] **Step 4: Run** `cd tool && node --test tests/add-place.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `add.js: where a file really is, and its default`.

### Task 5: `add.js look` (lane B)

**Files:** Modify `tool/add.js`. Create `tool/tests/add-look.test.js`.

**Interfaces:**
- `look(paths: string[], ctx) -> Look`.
- `addMain(argv, { home, env, stdin, stdout, deps } = {}) -> Promise<number>`, as `editMain` takes them; the entry point gives `studioHome(env)` and refuses a bad `BRIMM_VIDEO_HOME` by `homeRefusal`. `node add.js look` reads one stdin line `{"paths":[…]}` and prints one line, `{"add":1,…}`. Under Claude (Global Constraints) it prints nothing and ends 2.
- `Look = { add: 1, videos, items, lines, copy }`. Its parts:
  - `items[i]`: `{ key, name, bytes, seconds }`, or `null` for a path that is no regular file, or one whose device and inode an earlier path had.
    - `key` is `dropKey` of the source's device and inode.
    - `name` is `unlabelled(file, bytes)` (kinds.js:87).
    - `seconds` is `footageSeconds(real, { ffprobe })` (reel-kit-hf.js:82), only when `ctx.deps.isWhole(real)`; else null.
  - `lines[]`: `{ place, words, detail, note, how, fixed, move, items: number[], duplicate: { name, show } | null, refused }`.
  - `copy`: `ADD_WORDS.copyNote`.
  - `videos`: the count of items whose name passes `isMedia`.
- How each item is placed, checked in this order:
  1. Turned away, one line each, `refused: true`, no controls:
     - not `isMedia` (folders too) → "Only videos can be added.", with no detail;
     - under `realOf` of the drop folder, `workFolder(home)` or `root` → "This one is already in Studio's folders.";
     - a stat or open error → "Studio can't read this video.";
     - `holdsZoom(name)` → `ZOOM_HELD`.
  2. A duplicate, one line each: `matchingEpisode({ root, bytes, seconds, whole: ctx.deps.isWhole })` matches.
     - `note` is `ADD_WORDS.already(name)`.
     - `name` is `nameOf({ kind: "video", record, held: hold.held || hold.unsure })`, where `hold` is `sessionHoldOf({ records, newer, folder, linked: () => linksOf(root, { skip }) })` (Task 0; finish.js:333), so it is the rule `episodeAt` uses.
     - `show` is `rowKey(record.id, match.name, match.twins)` (library.js:240).
     - `how` and `fixed` are the place's, as on any line.
     - `{ unknown: true }` is treated as no match: the import's own check comes later.
  3. The rest are grouped one line per place, in the order Downloads, Desktop, Dropbox, drive, other.
- A line's `detail`:
  - `count(n) · lengthWords(sum) · sizeText(sum)` when every item's length is known;
  - else `count(n) · sizeText(sum) · length when it's here`.
- A line's `note` is "Files in Dropbox are always copied." on a Dropbox line, and `""` on any other fixed line.
- A line's `move` is its place's Move line, or `""` when the line is `fixed`. `canTrash` is `ctx.deps.canTrash()`, by default `existsSync("/usr/bin/trash")`.
- Errors print `{ add: 1, error: { code: "drop"|"settings"|"internal", words } }` and end 0. An error thrown anywhere gives `internal` and no message: nothing it says is printed, on stdout or stderr.

- [ ] **Step 1: Write the failing tests**
  - `it("gives the sketch's three lines")`, matching 5.9's sketch:
    - Downloads: `move`, `fixed: false`, detail `"1 video · 0:48 · 310 MB"` with stand-in sizes and lengths.
    - Dropbox online-only (`isWhole` false): `"1 video · 4.2 GB · length when it's here"`, `fixed: true`, note "Files in Dropbox are always copied.".
    - Dropbox duplicate: note "Already in your library as Spring offer", `show` the record's row key, `fixed: true`.
  - `it("never says ZZCLIENTZZ")`: every file name and every folder (`~/Elsewhere/ZZCLIENTZZ/`, `~/Desktop/ZZCLIENTZZ files/`) holds it, and so does a matching session's own `name.text`. `JSON.stringify(look)` holds no `ZZCLIENTZZ` and no `/`.
  - `it("names a duplicate as the library does")`: for a session, a video held beside a session, and an answered video while another folder is arriving, `duplicate.name` equals the `name` of that record's row in `editMain(["library"])` for the same world.
  - `it("turns away a Zoom download, a non-video, a folder and a file already in the drop folder, before reading any length")`: no ffprobe call for them.
  - `it("opens no video to look")`: under `watched()`, no `openSync`/`readFileSync` of any dropped path (only `stat` and the ffprobe stand-in), and no ffprobe of a file not whole.
  - `it("changes no file")`: `snapshotOf` of home and root (library-world.js:134) is equal before and after.
  - `it("gives one item for one file dropped twice")` (Review Focus 5).
  - `it("offers a drive's Move only where the Trash can take it")`: `canTrash` false gives the drive line `fixed: true`, `move: ""`.
  - `it("says the drop folder can't be reached")`: with `dropPath` missing, the reply is the `drop` error.
  - `it("says nothing of an error it did not expect")`: a stand-in `stat` that throws `new Error("/x/ZZCLIENTZZ/Talk.mov")` gives `{ add: 1, error: { code: "internal", words } }`, and neither stdout nor stderr holds `ZZCLIENTZZ`.
  - `it("refuses under Claude")`: `CLAUDECODE=1` ends 2 with nothing printed; so does a `ps` stand-in with a `claude` above and no `CLAUDECODE`.
- [ ] **Step 2: Run** `cd tool && node --test tests/add-look.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/add-look.test.js tests/add-place.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `add.js look: the sheet's lines, with no name of a file or folder`.

### Task 6: `add.js add`: Copy, written whole and then renamed in (lane B)

**Files:** Modify `tool/add.js`, `tool/setup/protocol.js` (export `jsonLine(event) -> string`, the one-line form `emitter` writes at :142, which `emitter` then uses; `add.js` writes with `jsonLine` directly, since `eventFault` refuses add's events). Create `tool/tests/add.test.js`. Modify `tool/tests/setup-protocol.test.js`.

**Interfaces:**
- `node add.js add`: the first stdin line is `{"files":[{ index, path, key, bytes, how, anyway }]}`, with `key` and `bytes` from `look`'s `items[index]`. Events go out one JSON line each, through `jsonLine`:
  - `{ event: "progress", index, done, total, words }`, once with `done: 0` before each file's first byte, so its row has words at once;
  - `{ event: "added", index, key, words }`, where `key` is `dropKey` of the file now in the drop folder, the library row's key (edit.js:7301);
  - `{ event: "failed", index, code: "room"|"changed"|"dropbox"|"drop"|"read"|"refused", words }`;
  - `{ event: "stopped", index, words }`;
  - last, `{ event: "done", added: number, failed: number, stopped: boolean }` (counts of files).
- `addFiles(request, ctx, { emit, stopping }) -> Promise<void>`. First it takes `adding.lock` (Global Constraints) and makes the sweep (below). Then, for each file in turn:
  1. Re-look at it. It is refused (`refused`, with `look`'s note) when `look` would turn it away (a Zoom download, a non-video, a file in Studio's folders), when it is a duplicate and `anyway` is false, or when `how` is `move` on a fixed line.
  2. `changed` when its device and inode are not `key`, or its size now is not `bytes`.
  3. Check room, `statfs(dropFolder)`: free space at least size plus 1 GiB, unless the step is a clone or a rename. This comes before step 4, so no reader starts without room.
  4. When it is not whole: `(ctx.deps.readAll || readThrough)(real, { spawn: tapped })` (dropbox.js:194). `tapped` wraps `spawn` and reads the reader's byte-count lines for progress: `bringing(part)` for a Dropbox file, `adding(part)` for any other. dropbox.js is unchanged. Afterwards, `isWhole` again, or `dropbox` for a Dropbox file and `read` for any other.
  5. Inside `pinned(dropFolder, …, { root: <its recorded dev:ino> })`: `mkdirSync(".brimm-adding-<pid>-<n>")`, then `lstat` it (a folder, not a link) and record its device and inode.
  6. Same device as the drop folder: `clone(real, ".brimm-adding-<pid>-<n>/video<ext>")` (dropbox.js `cloneFile`, `/bin/cp -c`, inside the pin, into a name that does not exist), falling back to the stream copy. Another device: a stream copy from an `O_RDONLY|O_NOFOLLOW` descriptor whose `fstat` matches `key`, into `video<ext>` opened `O_CREAT|O_EXCL|O_NOFOLLOW` inside the pin, with `adding(part)` progress at most every `progressBytes` (default 64 MiB) and at the end.
  7. Open the made file `O_RDONLY|O_NOFOLLOW` inside the pin and record its `fstat` device and inode. Check its size against `bytes`.
  8. When `anyway`, `writeMark(home, dropKey(that fstat))` before the rename.
  9. Inside the pin again: re-check the half-made folder's and file's inodes, rename `video<ext>` to the first free name (Global Constraints), and `rmdirSync` the folder.
- A drop folder in Dropbox (`!isLocal`): the file is written whole in `runsFolder(home)/add-<pid>/` (steps 6-7 there), then `cloneIn` to the free name. The mark is written after the clone, keyed by the clone's own inode. The work copy and its folder are then removed.
- The sweep, at the start of every `add`: each `.brimm-adding-<pid>-*` folder in the drop folder, and each `runsFolder(home)/add-<pid>/`, whose `pid` is not running (run.js `isRunning`), is removed. A half-made folder is removed only when `lstat` shows a folder, not a link, holding only regular files named `video<ext>`; those are unlinked and the folder `rmdirSync`'d. Anything else is left.
- `partWords(done, total) -> "1.2 of 4.2 GB"`: both in the total's unit, from `sizeText` (kinds.js:73).

- [ ] **Step 1: Write the failing tests**
  - `it("copies from a drive whole, in its own hidden folder, then renames it in")`:
    - a stand-in `stat` gives the drive's `dev`;
    - at the first progress event after `done: 0`, the drop folder holds only `.brimm-adding-*/video.mov`, and `isMedia` of the folder's name is false;
    - at the end it holds the file's own name with the same bytes and no `.brimm-adding-*`, and `added.key` is `dropKey(lstatSync(final file))`;
    - the original is still there.
  - `it("clones a file on the same disk into a fresh name, never onto one")`: the `clone` stand-in is called once, its `to` does not exist when it is called, and no stream is opened.
  - `it("gives progress in words, and a first event at once")`: the first event for a file is `done: 0`; `words` of a 4.2 GB stand-in at 1.2 GB is "Adding · 1.2 of 4.2 GB".
  - `it("brings an online-only Dropbox file down first, with its own progress, and only copies it")`: the `readAll` stand-in emits byte counts, which give "Bringing it from Dropbox · …"; the source is untouched.
  - `it("brings a file elsewhere that is not whole with Adding words")`: a `~/Desktop` file with `isWhole` false gives "Adding · …", and a failing reader gives `read`, not `dropbox`.
  - `it("says Dropbox didn't bring it when the reader fails")`.
  - Review Focus 1: `it("refuses a file that grew since the look, writing nothing")`: the file is appended to between `look` and `add`, with the request's `bytes` from the look.
  - Review Focus 2: `it("never overwrites a name in the drop folder")`: `Talk.mov` waits, so the new one is `Talk 2.mov`.
  - Review Focus 3: `it("refuses when there isn't room, before writing")`; and `it("refuses an online-only file without room before bringing it down")`: no `readAll` call.
  - `it("refuses a duplicate without anyway, and with anyway writes the mark before the rename")`: when the import's world sees the file, `markOf` already gives its key, and that key is `dropKey(lstatSync(final file))`.
  - `it("refuses a Zoom download in a forged request, before writing anything")`.
  - `it("writes into a drop folder in Dropbox only through cloneIn, and leaves no work copy")`: a world with no `dropPath`; a `cloneIn` spy; no rename inside the Dropbox folder; `runsFolder(home)` holds no `add-*` afterwards.
  - `it("refuses to write through a link")`: the drop folder is swapped for a link between the look and the add, giving `drop`; nothing is written through it.
  - `it("sweeps a dead run's half-made folder and work copy, and nothing else")`: a `.brimm-adding-99999-1/video.mov` and a `runsFolder/add-99999/` (pid not running) go; a `.brimm-adding-99999-2` holding a link, and one of a running pid, stay.
  - `it("runs one add at a time")`: with `adding.lock` held by a running pid, `addMain(["add"])` ends 3 and prints nothing.
  - `it("never says ZZCLIENTZZ in an event")`.
  - `it("refuses add under Claude")`, as for `look`.
  - `setup-protocol.test.js`: `it("jsonLine is emitter's line")`: `emitter`'s output for a valid setup event (one `eventFault` accepts, as the file's own tests build) equals `jsonLine(event) + "\n"`, and a value holding U+2028 is escaped by both.
- [ ] **Step 2: Run** `cd tool && node --test tests/add.test.js tests/setup-protocol.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/add.test.js tests/setup-protocol.test.js tests/no-hard-link.test.js tests/no-xcode-tools.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `add.js add: each video whole in the drop folder, with progress`.

### Task 7: `add.js add`: Move (lane B)

**Files:** Modify `tool/add.js`. Create `tool/tests/add-move.test.js`.

**Interfaces:**
- `how: "move"`, a local drop folder on the same device as the source: after the checks of Task 6 (device, inode, size, not a link, the drop folder's id), the mark is written if `anyway`, and then, inside the pin, one `renameSync(real, free name)`. No half-made file is made.
- `how: "move"` in every other case (the source on another device, or a drop folder in Dropbox, `!isLocal`):
  1. The Copy of Task 6 (for Dropbox, its work copy and `cloneIn`), the size check, and the rename in.
  2. Re-check the source's device and inode, then `trashCopy(real, { home })` (take-over-copies.js:160).
  3. `{ trashed: true }` gives "Added". `{ trashed: false }` gives "Added. The original is still on the drive." for a drive, and "Added" with the original left for any other place (a Downloads or Desktop file always reaches the home's Trash). It is never unlinked.
- A Dropbox path is never renamed, trashed or unlinked by any step. A test spy fails on any of them.

- [ ] **Step 1: Write the failing tests**
  - `it("moves from Downloads by one rename, keeping the inode")`: `added.key` equals `look`'s `items[i].key`.
  - `it("moves from a drive only once its copy is whole, then to the drive's Trash")`: the `trash` stand-in is called after the rename, never before; the copy's bytes are checked first.
  - `it("keeps the original when the Trash can't take it, and says so")`.
  - `it("moves from Downloads into a drop folder in Dropbox through cloneIn, then to the Trash")`: a world with no `dropPath`; the `cloneIn` spy is called; the rename spy records no rename into the Dropbox folder; `trash` is called once, after the clone is checked.
  - `it("never removes anything in Dropbox")`: every Dropbox file of the world is put with `how: "move"`, with and without `anyway`; the `fs`/`trash` spy records no rename, unlink or trash of a Dropbox path; each is `refused`.
  - `it("moves no link")`.
- [ ] **Step 2: Run** `cd tool && node --test tests/add-move.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/add-move.test.js tests/add.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `add.js add: Move, and nothing removed from Dropbox`.

### Task 8: Stopping (lane B)

**Files:** Modify `tool/add.js` (`addMain`, which reads stdin through `readerOf`, setup/protocol.js:150). Create `tool/tests/add-cancel.test.js`.

**Interfaces:**
- A line `{"cancel":true}`, the end of stdin, or SIGTERM or SIGINT on `deps.signals` (an `EventEmitter`, `process` by default) all set `stopping`.
- The copy under way is destroyed. Inside the pin, its half-made file is unlinked only after an `lstat` shows the inode `add.js` recorded, and its folder is `rmdirSync`'d. It gets `stopped` "Stopped.". A clone cannot be stopped part way; it finishes, and is then removed the same way.
- Files not begun get no event.
- A Move from a drive that was renamed in but not yet trashed keeps its original.
- `done` comes last with `stopped: true`, and the process ends 0. `adding.lock` is released.

- [ ] **Step 1: Write the failing tests**
  - `it("removes only its own half-made file when stdin closes")`. This is Review Focus 4: `addMain` runs in-process with a `PassThrough` stdin that ends after the first progress event past `done: 0`. The drop folder then holds what it held before, the original is untouched, and the last event is `done` with `stopped: true`.
  - `it("stops on SIGTERM the same way")`: in-process, the `signals` stand-in emits `"SIGTERM"` after the first progress event; the same three checks hold.
  - `it("leaves a file already added, and begins no other")`.
  - `it("never removes a half-made file that is no longer its own")`: the file is swapped for another with the same name before the stop, and it stays.
  - `it("ends cleanly on a real SIGTERM, in a made-up home")`: `node add.js add` is spawned with `env: { ...process.env, HOME: t.home, BRIMM_VIDEO_HOME: t.home }` and `CLAUDECODE` deleted, after asserting that `dropFolderOf(readSettings(t.home).settings, t.home)` is under the world's folder. It is sent SIGTERM before any request line. It ends 0, its one line is `{"event":"done","added":0,"failed":0,"stopped":true}`, and the drop folder is unchanged. No test-only knob is read by `add.js`.
- [ ] **Step 2: Run** `cd tool && node --test tests/add-cancel.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/add*.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `add.js: Stop removes only its own half-made file`.

### Task 9: L2a's PR

- [ ] **Step 1: Join** lanes A and B into `claude/library-l2a` one at a time, with `cd tool && node --test` → `# fail 0` after each.
- [ ] **Step 2: The join's own tests** (5.9 "Done when"), in `tests/unedited.test.js`'s describe at :3031, on its `local()` world with a made-up Downloads, Dropbox and drive (the stand-in `stat` of Task 4). For each of Downloads with Move, Dropbox with Copy, and a drive with Copy:
  - `it("ends as today's import does: <place>")`: `look`, then `addFiles` in-process, then `uneditedFolder(t.drop, t.deps)`. There is one episode, the drop folder ends as it does for a Finder drop of the same file, and no `.brimm-adding-*` name is ever taken, logged or listed by `editMain(["library"])`.
  - `it("files a renamed copy added anyway, once")`: a duplicate added with `anyway` becomes a second episode, and a second drop of it is held.
  These pin the join; they are expected to pass at once. A failure is a bug to fix in this task, with its own failing test first.
  Run `cd tool && node --test tests/unedited.test.js` → PASS.
- [ ] **Step 3: Lock files.** Run `git diff --name-only main... | node -e 'import("./tool/studio-app/ship.js").then(({lockPathsIn})=>{let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(lockPathsIn(s.trim().split("\n"))))})'` → `[]`.
- [ ] **Step 4: Docs.**
  - `architecture.md`: `add.js` (app-only, `look` and `add`, its lines), `duplicates.js` and `drop-key.js` in the module map.
  - `data-model.md`: `add-anyway.json` and `adding.lock` in the support folder, `.brimm-adding-<pid>-<n>/` in the drop folder, and a held status's `duplicate: true`.
  - `decisions.md`: an "L2a" heading with Claude's calls 1-8 (below).
  - `progress.md`.
- [ ] **Step 5: Commit**, push, and open the PR. The description holds:
  - the pending lines, for Jason's word;
  - "no lock file changed", and no launch agent changed;
  - that the import's duplicate check changes code `com.thebrimm.unedited` already runs. It reaches the Mac Studio only when the live checkout is pulled, on his yes, while idle, and reaches the laptops with the release.
  - **Known risks:**
    - whether `cp -c` of a Dropbox file that is whole clones it or copies it;
    - whether reading a dragged file gives the background job the same access (plan §8.6);
    - on macOS 13 and 14 there is no `/usr/bin/trash`, so a drive's line offers Copy only;
    - a drop folder in Dropbox writes its mark just after `cloneIn`, a moment the import could look in first (both Macs' drop folders are local today);
    - Node has no `RENAME_EXCL`: a name that appears between the free-name look and the rename (a Finder drag at that moment) is written over. `adding.lock` stops two adds from racing each other; a Finder drag is the remaining window (gotchas.md:188);
    - `busy.js` does not know an add is under way, so a Mac Studio pull "while idle" could land during one. A running `add.js` has already loaded its code, and a pull changes no file it is writing.
  - Merge only on Jason's yes.

---

# L2b: the window

### Task 10: The Info.plist declares movies (lane C)

**Files:** Modify `tool/studio-app/build-info.js` (`infoPlist`, :46-81). Test: `tool/tests/studio-app-build-info.test.js`.

**Interfaces:**
- `CFBundleDocumentTypes`: one dict with `CFBundleTypeName` "Movie", `CFBundleTypeRole` "Viewer", `LSHandlerRank` "Alternate" and `LSItemContentTypes` `["public.movie"]`.
- `export const VOLUME_USAGE = "BRIMM Video Studio reads the videos you add from here, to copy them into your drop folder."`, given to `NSRemovableVolumesUsageDescription` and `NSNetworkVolumesUsageDescription`.

- [ ] **Step 1: Write the failing tests**, in the style of :68-85 and :150-176, the `plutil` ones with `{ skip: process.platform !== "darwin" }` as at :150, since CI runs on Ubuntu:
  - `plutil -extract CFBundleDocumentTypes.0.LSHandlerRank raw` gives `Alternate`, and `LSItemContentTypes.0` gives `public.movie`;
  - the two volume keys equal `VOLUME_USAGE`, word for word;
  - `plutil -lint` passes;
  - there is no `LSHandlerRank` of `Owner` or `Default` anywhere (a text test of `infoPlist`'s output, run everywhere).
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-build-info.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/studio-app-build-info.test.js tests/studio-app-release.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `The app opens movies, never as the Mac's default player`.

### Task 11: The stand-in `add.js` (lane C)

**Files:**
- Create `tool/studio-app/dev/fake-add.mjs` and `tool/tests/studio-app-fake-add.test.js`.
- Modify `build-app.sh` step 9 (:187-196: copy `fake-add.mjs` to `Studio/tool/add.js`; the print line at :107 names it), and `tests/studio-app-build.test.js:846-851` (the tree gains `add.js`) and `:506` (the print line).

**Interfaces:**
- It imports only `node:` modules.
- It reads `<TMPDIR>/brimm-fake-engine/add/scenario`, one of:
  - `mixed` (the sketch's three lines);
  - `refused` (Zoom, a non-video, a file already in Studio's folders);
  - `progress` (two files; progress every 200 ms until stdin ends, then `stopped` and `done`);
  - `failed` (`room`).
- It answers `look` and `add` with lines in Task 5's and Task 6's shapes. Every word is taken from `library-words.json` `add`.
- It appends `{ argv, request }` to `<TMPDIR>/brimm-fake-engine/library-ran/ran.jsonl`, and writes nothing else.

- [ ] **Step 1: Write the failing tests**:
  - each scenario's `look` parses, with the keys of Task 5;
  - its words are all in `add`;
  - `progress` ends with `done` `stopped: true` within 1 s of stdin's end;
  - it writes only inside its folders;
  - the `--fake-engine` tree is `["add.js", "edit.js", "package.json", "settings.js", "setup", "setup/engine.js", "setup/sample-guide.html"]`.
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-fake-add.test.js tests/studio-app-build.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/studio-app-fake-add.test.js tests/studio-app-build.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `The stand-in add.js, with four scenarios`.

### Task 12: `Adding.swift`: what the sheet and the rows show (lane D)

**Files:**
- Create `Sources/Adding.swift` (Foundation-only) and `tool/tests/studio-app-adding.test.js`, with fixtures `tests/fixtures/add/{mixed,refused,error,garbled}.json` and `events.jsonl`.
- Modify:
  - `Library.swift`: `LibraryWords` gains the window lines and loses `openDropBox`; `dropBoxOf` (:592-597) gives `(LibraryWords.dropHere, true)` when nothing waits; `studioScript`.
  - `tests/studio-app-library.test.js:90`: the box's idle answer is now `{ words: "Drop videos here", offer: true }`.
  - `tests/studio-app-check.js:15` (`SOURCE_NAMES` + `"Adding.swift"`, `"AddClient.swift"`).
  - `Check/main.swift` (the new words below).
  - `library-words.json` (`window`, `pending`).

**Interfaces:**
- New `LibraryWords` (from "Words for Jason's approval"):
  - `dropHere`, `addTitle(_ n: Int)`, `move`, `copy`, `cancel`, `showIt`, `addAnyway`, `promised`, `stopAdding`, `addVideosMenu`;
  - for a quit during a copy: `quitTitle`, `quitText`, `quitStop`, `quitWait`.
- Routing:
  - `func studioScript(app: String, dev: Bool, checkout: String?, script: String, arguments: [String]) -> Command?`. This is `studioCommand`'s body (Library.swift:122-128) with the script as a parameter. `studioCommand` calls it with `"edit.js"`.
  - `func addCommand(app: String, dev: Bool, checkout: String?, verb: AddVerb) -> Command?`, where `enum AddVerb: String { case look, add }`.
- The look:
  - `struct AddLook { videos: Int; items: [AddItem?]; lines: [AddLine]; copy: String }`.
  - `struct AddItem { key: String; name: String; bytes: Int }`.
  - `struct AddLine { words, detail, note, move: String; how: AddHow; fixed, refused: Bool; items: [Int]; duplicate: (name: String, show: String?)? }`.
  - `enum AddHow { case move, copy }`.
  - `enum AddLookRead { case look(AddLook), error(String), garbled }`, with `func readAddLook(_ line: String) -> AddLookRead`.
- The sheet:
  - `struct AddSheet { let look: AddLook; let paths: [String]; var how: [Int: AddHow]; var anyway: Set<Int> }`.
  - `var count: Int` counts the items on lines that are not refused and not duplicates, plus duplicates with `anyway`.
  - `var title: String` is `LibraryWords.addTitle(look.videos)`, and `var button: String` is `LibraryWords.addTitle(count)`.
  - `func notes() -> [String]`: the distinct `move` lines of counted lines set to Move (a duplicate counts once `anyway` is on), then `look.copy` when any counted line is Copy.
  - `func showable(_ line: Int, listed: Set<String>) -> String?`: the line's `duplicate.show` when `listed` (the library's row keys) holds it, else nil. "Show it" is drawn only when this is not nil.
  - `func request() -> String`: the JSON line of Task 6, each file with its item's `key` and `bytes`.
- Events:
  - `enum AddEvent { case progress(Int, String), added(Int, String, String), failed(Int, String), stopped(Int, String), done(added: Int, failed: Int, stopped: Bool) }`, with `func readAddEvent(_ line: String) -> AddEvent?`.
- Rows:
  - `struct AddingRow: Equatable { index: Int; name: String; words: String; key: String?; running: Bool; addedAt: Double? }`.
  - `func addingRows(_ sheet: AddSheet) -> [AddingRow]`: one row per counted item, made at once, with `words` "" until the first event.
  - `func addingShown(_ rows: [AddingRow], list: LibraryList?, now: Double) -> [AddingRow]` drops an added row once `list.videos` holds its key, or 60 s after `addedAt` (a held or quickly filed video may never be listed by that key).
- Drops:
  - `enum DropKind: Equatable { case files([String]), promised, nothing }`.
  - `func dropKind(paths: [String], types: [String], promiseTypes: [String]) -> DropKind`. Any file path gives `files`. Otherwise any type in `promiseTypes` (the caller passes AppKit's `NSFilePromiseReceiver.readableDraggedTypes`) gives `promised`. Anything else gives `nothing`.
  - `func dropReady(screen: Screen, onDevMac: Bool, checkout: String?, sheetOpen: Bool) -> Bool`: true only on `.library`, with no sheet up, and, on the dev Mac, once the checkout is known.
- Quitting: `func addQuit(adding: Bool) -> AddQuit`, where `enum AddQuit { case go, ask }` (not `now`, so the model test's text search for `case .now:` at studio-app-model.test.js:423-426 and :713 still finds `model.quit`'s).
- `studio-check` words:
  - `add-look` (stdin line, then `how`/`anyway` choices and the listed keys as arguments) prints `{ screen: "sheet"|"error"|"garbled", title, lines: [{ words, detail, note, control: "choice"|"fixed"|"anyway"|"none", choice: "move"|"copy"|null, show }], notes, button, enabled }`. A `fixed` line has `choice: "copy"`. An `anyway` line has `choice` null while it is off, and its place's choice (or `copy`, for a fixed place) once on;
  - `add-request`, `add-event`, `add-command <app> <dev|laptop> <checkout|none> <look|add>`, `adding-rows`, `adding-shown <now>`, `drop-kind`, `drop-ready <screen> <dev|laptop> <checkout|none> <sheet|none>`.

- [ ] **Step 1: Write the failing tests**
  - `it("draws the sketch's sheet")`, from `mixed.json`:
    - title "Add 3 videos" and button "Add 2 videos";
    - the Downloads line `choice` with `choice: "move"`, the Dropbox line `fixed` with `choice: "copy"` and its note, the duplicate `anyway` with `choice: null`;
    - notes are the Downloads Move line and the Copy line.
  - `it("counts a duplicate only once Add it anyway is on, and shows its choice then")`: button "Add 3 videos"; the duplicate line's `choice` is `copy` (its place is Dropbox); notes are unchanged.
  - `it("offers Show it only for a listed video")`: `show` is the key when it is among the listed keys, and null when it is not.
  - `it("disables Add when nothing would be added")`, from `refused.json`.
  - `it("sends each file's size with it")`: `add-request` holds `bytes` from `items`.
  - `it("never shows ZZCLIENTZZ")`: a fixture whose request paths hold it; no drawn field holds it.
  - `it("routes add.js as edit.js on the Mac Studio, and runs nothing before the checkout is known")`:
    - `add-command /A.app dev /c look` gives `/c/tool/add.js look`;
    - `dev none` gives `null`;
    - `laptop none` gives the app's own `tool/add.js`.
  - `it("keeps studioCommand as it was")`: the existing `studio-command` cases are unchanged.
  - `it("makes a row for each video at once, and drops it once listed or after a minute")`: `adding-rows` gives the counted items' names with `words` ""; `adding-shown` drops an added row whose key is listed, and one added 61 s before `now`.
  - `it("reads each event")`, from `events.jsonl`.
  - `it("tells files from a promise")`: `drop-kind` with a path gives `files`; with only `com.apple.NSFilePromiseItemMetaData` gives `promised`; with only `public.utf8-plain-text` gives `nothing`.
  - `it("looks at a drop only once the library is up")`: `drop-ready setup laptop none none` and `drop-ready library dev none none` are false, `drop-ready library laptop none sheet` is false, and `drop-ready library dev /c none` and `drop-ready library laptop none none` are true.
  - `it("holds every window line to the approval list")`: the existing test at studio-app-library.test.js:464-478, now with the new lines; and :90's idle box reads "Drop videos here".
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-adding.test.js tests/studio-app-library.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/studio-app-adding.test.js tests/studio-app-library.test.js` → PASS, and the typecheck shows no warnings.
- [ ] **Step 5: Commit** tests first, then `Adding.swift: the sheet, the rows and add.js's routing`.

### Task 13: `AddClient.swift` (lane D)

**Files:** Create `Sources/AddClient.swift` (Foundation-only, after `EngineClient.swift:11-153`) and `tool/tests/stand-ins/add-echo.mjs`. Modify `Check/main.swift` (`add-client`) and `tests/studio-app-adding.test.js`.

**Interfaces:**
- `final class AddClient`, with `init(command: Command, environment: [String: String])`.
- Callbacks `onLine: (String) -> Void` and `onEnd: (Int32) -> Void`, both on main, and `onEnd` exactly once.
- `func start(request: String) -> Bool`, `func cancel()` (closes stdin), `func stop()` (SIGTERM).
- It reads stdout with `LineSplitter` (Core.swift:32-60), drains stderr and drops it (never logged, never shown), and sets `signal(SIGPIPE, SIG_IGN)`. The owner keeps it until `onEnd`.
- `add-echo.mjs` echoes the request's file count as progress lines, writes one line holding `ZZCLIENTZZ` to stderr, and on the end of stdin prints `{"event":"done","added":0,"failed":0,"stopped":true}`.

- [ ] **Step 1: Write the failing test** (Mac only, `{ skip: process.platform !== "darwin" }`): `it("reads lines as they come, and a cancel ends it with done stopped")`. `studio-check add-client <node> add-echo.mjs --cancel-after 1` prints the lines seen and code 0, the last line is `done` `stopped`, and nothing it prints holds `ZZCLIENTZZ`.
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-adding.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/studio-app-adding.test.js` → PASS, typecheck clean.
- [ ] **Step 5: Commit** tests first, then `AddClient: add.js as a child, read line by line, stopped by closing its input`.

### Task 14: The ways in (lane E)

**Files:**
- Modify:
  - `AppDelegate.swift`: `application(_:open:)` at :155-166 also takes file URLs; the Videos menu in `makeMainMenu` (:24-71) gains "Add videos…" with ⌘O; `validateMenuItem` (:174-181); the `$screen` sink's `screenChanged` (:127, :204) calls `model.flushDrops()`.
  - `AppModel.swift`: `addVideos()`, `dropped(_:)`, `promised()`, `pendingDrops`, `flushDrops()`, and the look run through `AddClient`; `flushDrops()` is also called where the checkout is learned (:681, `if learn { self.checkout = learned.checkout }`).
  - `LibraryViews.swift`: `.onDrop(of:delegate:)` on `LibraryPage` (:8-34), the `DropBox` (:173-198) idle words and its click, and a `LibraryDropDelegate`.
  - `LibraryWindow.swift`: the add item at :92-94 is enabled, with act `model.addVideos()`.
  - `tool/library.js:34`: All's empty line, plus the `engine` and `pending` fixture lines.
  - Every copy of that line: `dev/fake-library.mjs:39`, `tests/library.test.js:66`, `tests/studio-app-library.test.js:685`, `tests/fixtures/library/layout-a.json:17`.
- Tests: `studio-app-library.test.js:535` (now asserts the item is not disabled and calls `addVideos`), `:570-578` (the ⌘O item), `studio-app-model.test.js:526-527` (`application(_:open:)` still keeps `model.fake` and now calls `dropped`), `library.test.js`, `studio-app-fake-library.test.js`.

**Interfaces:**
- `func addVideos()`: an `NSOpenPanel` with `canChooseFiles = true`, `canChooseDirectories = false`, `allowsMultipleSelection = true` and `allowedContentTypes = [.movie]`. Its paths go to `dropped`.
- `func dropped(_ paths: [String])`:
  - While `!dropReady(screen:onDevMac:checkout:sheetOpen: addSheet != nil)`, the paths are appended to `pendingDrops` (held for this run only; nothing written).
  - Otherwise it runs `addCommand(…, verb: .look)` through `AddClient` with `{"paths":[…]}`, and sets `@Published var addSheet: AddSheet?` from `readAddLook`.
  - An error puts its words in the foot (`libraryState.said`).
- `func flushDrops()`: when `dropReady(…)`, it takes all of `pendingDrops`, in order and without repeats, and gives them to `dropped` as one drop. It is called by the `$screen` sink, where the checkout is learned, and when the sheet closes.
- `func promised()` puts `LibraryWords.promised` in the foot.
- The drop delegate collects `public.file-url` paths and the item types, and calls `dropKind(paths:types:promiseTypes: NSFilePromiseReceiver.readableDraggedTypes)`. While targeted, the box's dashed border turns Lavender, through a small `ObservableObject`.
- The DropBox's idle words are "Drop videos here", and its click is `model.addVideos()`. While videos wait, it shows Node's `drop.words` and still takes drops.

- [ ] **Step 1: Write the failing tests** (text and `studio-check`):
  - `LibraryWindow.swift` no longer has `.disabled(true)` after `addVideos`;
  - the Videos menu holds `title: LibraryWords.addVideosMenu, … keyEquivalent: "o"`;
  - `addVideos`'s slice sets `allowedContentTypes = [.movie]`, `allowsMultipleSelection = true` and `canChooseDirectories = false`;
  - `application(_:open:)` calls `model.dropped(` for `isFileURL` URLs and still runs the URL-scheme loop;
  - `screenChanged` and the checkout's `if learn {` block each call `flushDrops()`, and `dropped(` asks `dropReady(` before it looks;
  - `LibraryViews.swift` holds `.onDrop(of:` and `NSFilePromiseReceiver.readableDraggedTypes`;
  - `studio-check library` with an empty list shows "Drop videos here" in the box and the new All line;
  - `library.test.js` finds All's empty line in `engine`, and :66 reads the new line.
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-library.test.js tests/studio-app-model.test.js tests/library.test.js tests/studio-app-fake-library.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command → PASS, typecheck clean.
- [ ] **Step 5: Commit** tests first, then `The window, the box, the Dock icon and ⌘O take videos`.

### Task 15: The sheet (lane E)

**Files:**
- Create `Sources/AddViews.swift` (`struct AddSheetView: View`, given `model: AppModel`).
- Modify:
  - `LibraryViews.swift`: `LibraryPage` presents it with `.sheet(isPresented:)`, bound to `model.addSheet != nil` through a `Binding`.
  - `AppModel.swift`: `setHow(line:_:)`, `setAnyway(line:_:)`, `showIt(_ key: String)`, `cancelSheet()`, `startAdding()`.
  - `tests/studio-app-brand.test.js`: `"AddViews.swift"` joins `VIEWS` (:28) and the font and shortcut lists (:179, :197).

**Interfaces:**
- One row per `AddLine`: `words`, `detail`, then a control by kind, as `add-look` reports it:
  - `choice`: two square toggles, Move and Copy;
  - `fixed`: a selected Copy that cannot be changed, and `note` when it is not "";
  - `anyway`: `note`, with "Show it" (only when `showable` is not nil) and an "Add it anyway" box; once the box is on, the line's choice as above;
  - `none`: `note`.
- Then `notes()`. The foot holds [Cancel] and [`button`], primary, disabled when `count == 0`.
- The title uses `LibraryFont.name`; everything else uses Josefin roles.
- `showIt` closes the sheet, adds nothing, and sets `chosenView = "all"` and `chosenKey = key`.
- `startAdding` closes the sheet and starts `AddClient` (`.add`) with `request()` (Task 16 adds the rows and the queue).

- [ ] **Step 1: Write the failing tests**:
  - the brand bans now cover `AddViews.swift`: no radius, no `.roundedBorder`, no `.red`, no `Color.white`, every `.font(` a `LibraryFont`, no `.keyboardShortcut(.defaultAction)` or `(.return`;
  - `AddViews.swift` draws no `paths` (a text test that it never reads `sheet.paths`);
  - `AddViews.swift` asks `showable(` before it draws "Show it";
  - `LibraryFont.heading` appears nowhere in it.
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-brand.test.js tests/studio-app-adding.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/studio-app-brand.test.js tests/studio-app-adding.test.js` → PASS, typecheck clean.
- [ ] **Step 5: Commit** tests first, then `The Add sheet: one line per place, no names`.

### Task 16: Rows, Stop and quitting during a copy (lane E)

**Files:**
- Modify:
  - `AppModel.swift`: `@Published var adding: [AddingRow]`, `queuedAdds: [String]`, the `AddClient` events, `stopAdding()`, `var isAdding`.
  - `LibraryViews.swift`: `LibraryListPane` (:239-284) draws `addingShown(...)` first in In progress and All, each with a plain tile, its name, its words and "Stop adding" while running.
  - `AppDelegate.swift`: `applicationShouldTerminate` (:251-284) and `windowShouldClose` (:239-242), through it.
  - `LibraryWindow.swift`: a `LibraryLog.added(seconds:code:status:)` line.
- Tests: `studio-app-model.test.js` (:421-440, :710-717), `studio-app-library.test.js` (:881-905), `studio-app-adding.test.js`.

**Interfaces:**
- `startAdding` appends `addingRows(sheet)` to `adding` at once. When `isAdding`, its request goes to `queuedAdds` and starts at the running client's `onEnd`, so one `add.js add` runs at a time.
- On `progress`, `stopped` and `failed`, the row's words change. On `added`, the row keeps its words and gets `addedAt` until `addingShown` drops it. On `done`, rows that are neither added nor running stay until the next `startAdding`. An end with no `done` (a non-zero code, such as 3 for `adding.lock`) marks every row still running "Stopped.".
- `applicationShouldTerminate` first asks `if addQuit(adding: model.isAdding) == .ask`. Then it shows an `NSAlert` with the four quit lines:
  - "Stop and quit" calls `model.stopAdding()` (which also empties `queuedAdds`), replies `.terminateLater`, and quits when the client's `onEnd` comes, or after `cancelWaitLimit` (:10) with `stop()`.
  - "Quit when done" replies `.terminateLater` and quits on the last `onEnd`, with `queuedAdds` empty.
  - Otherwise, today's switch runs unchanged.

- [ ] **Step 1: Write the failing tests** (text and `studio-check`):
  - `applicationShouldTerminate`'s slice holds `addQuit(` before `switch model.quit`, and no `switch addQuit`;
  - the existing assertions at :421-440 and :710-717 still hold;
  - `startAdding`'s slice queues when `isAdding`, and `onEnd` starts the next queued request;
  - `LibraryLog`'s new line uses only `seconds|code|status`, `privacy: .public`;
  - `adding-shown` on `events.jsonl` gives "", then "Adding · 1.2 of 4.2 GB", then "Added", then nothing once the list holds the key.
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-model.test.js tests/studio-app-library.test.js tests/studio-app-adding.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/studio-app-*.test.js` → PASS, typecheck clean.
- [ ] **Step 5: Commit** tests first, then `Rows while adding, Stop adding, and a quit that asks`.

### Task 17: Pictures, logs and L2b's PR (lane E)

- [ ] **Step 1: Picture hooks.** Extend `LibraryPictures` (LibraryWindow.swift:275-317), stand-in only (`FAKE-ENGINE.txt`):
  - When `<TMPDIR>/brimm-fake-engine/add/drop` exists, after the first look the app calls `model.dropped` with its lines (made-up paths under that folder).
  - It then draws `window.attachedSheet`'s content to `library-pictures/<scenario>-sheet-<light|dark>.png`.
  - For `progress`, it calls `startAdding()` and draws the window after the first event, to `<scenario>-rows-<light|dark>.png`.
  - The tests are text tests that the hook reads only that folder and writes only `library-pictures`, and the typecheck is clean.
- [ ] **Step 2: Build the stand-in** on the Mac Studio, as L1's Task 21 Step 1 (`build-app.sh … --fake-engine`, into the scratchpad).
- [ ] **Step 3: For `mixed`, `refused`, `progress` and `failed`, in light and dark**: write `nothing` to `needs`, `layout-a` to `library/scenario`, the add scenario to `add/scenario`, and the made-up paths to `add/drop`, with `ZZCLIENTZZ` in their file and folder names (`…/add/ZZCLIENTZZ files/ZZCLIENTZZ talk.mov`). `open -n` the stand-in, wait for the PNGs, and quit it by its full path. This gives 8 sheet pictures and 2 row pictures.
- [ ] **Step 4: Read each PNG** against a list. Record counts, never names.
  - No `ZZCLIENTZZ`, and no path, file name or folder name.
  - Square corners.
  - Bodoni only in the sheet's title.
  - The Dropbox line shows a selected Copy that cannot be changed, and no Move.
  - Add is disabled in `refused`.
  - The rows read "Adding · …" with "Stop adding".
- [ ] **Step 5: Logs**: `log show --last 15m --style compact --predicate 'subsystem == "com.thebrimm.video-studio" AND category == "library"'` shows codes and counts only, and no `ZZCLIENTZZ`. `ran.jsonl` holds only `look` and `add`.
- [ ] **Step 6: Clean up.** Move the stand-in to the Trash (`mv` into `~/.Trash`), and clear `$TMPDIR/brimm-fake-engine/{add,library,library-pictures,library-ran}`.
- [ ] **Step 7: Docs.**
  - `architecture.md`: the Mac app's `Adding.swift`, `AddClient.swift`, `AddViews.swift`, and the document types.
  - `decisions.md`: an "L2b" heading with calls 9-16.
  - `progress.md`.
- [ ] **Step 8: Final checks.** `cd tool && node --test` → `# fail 0`; `lockPathsIn` of the diff → `[]`.
- [ ] **Step 9: Push and open the PR.** Push `claude/library-l2b` and open the PR, with:
  - the pictures' findings;
  - the pending lines, and `VOLUME_USAGE`, for Jason's word;
  - that the Info.plist gains document types (it opens movies at rank Alternate) and no launch agent is changed;
  - **known risks**, each a person's click and not a test:
    - how Finder and Dock drags feel;
    - macOS's Downloads, Desktop or Removable Volumes question at a first drop;
    - whether a Photos or Mail drag offers a file URL as well as a promise;
    - the Dock's "Open With" list now naming Studio for movies.
  - Merge only on Jason's yes.
- [ ] **Step 10: After both PRs merge**, each on Jason's separate yes:
  1. The release by `ship.sh`. Its ask says: document types added, no launch agent changed, no lock pass, and the import's duplicate check included.
  2. The Mac Studio's live checkout pulled while idle.
  3. The Mac Studio's own app copy.

  No real drop is made on any Mac by Claude.

---

## Claude's calls in this plan, for Jason to overturn

1. A copy is found by its size to the byte and its length within 0.1 s. A file whose length can't be read yet (online-only) is matched by size alone at the sheet; the import checks the length later.
2. The import holds a renamed copy with a held status marked `duplicate`, as it holds a Zoom download, so later runs don't read its length again. The hold goes when the file leaves or changes size. The library leaves it out, as it leaves out a same-name copy today.
3. "Add it anyway" is spent when the import files the video. It lapses after a day. It overrides both copy holds, never a failed, stopped or running import.
4. A Move from a drive uses `trashCopy`. The sheet offers it only where `/usr/bin/trash` is there (not macOS 13 and 14); elsewhere the drive's line is Copy only. If the Trash still refuses, the original stays on the drive and the row says so. It is never deleted.
5. Any file that isn't whole here (Dropbox or iCloud) is brought down through Studio's reader first, after the room check. The progress comes from the reader's own byte counts, so `dropbox.js` is unchanged. Only a Dropbox file's row says "Bringing it from Dropbox"; any other reads "Adding".
6. A dropped link is worked on by its real file, and is only ever copied. This narrows 5.9 a second time: 5.9's one exception to her choice is a file in Dropbox.
7. Folders and non-videos are turned away ("Only videos can be added."), and so is a file already in the drop folder, BRIMM Video or BRIMM Video Work.
8. A name taken in the drop folder gets " 2", " 3" and so on, as Finder does. One add runs at a time; a second waits for the first.
9. The sidebar box reads "Drop videos here", and a click opens the Open panel. "Add videos: open your drop folder" is retired. The empty list keeps "Open the drop folder".
10. The Open panel and the Dock take movies (`public.movie`). A drop on the window takes anything the import takes (`isMedia`), audio included.
11. "Show it" closes the sheet, adds nothing and selects the video. It is offered only when the video is listed (an archived one is not, until L4).
12. A quit during a copy offers "Stop and quit" or "Quit when done".
13. Files dropped before the library is up, or while a sheet is open, are held in memory for that run only, and looked at together once it is.
14. The volume questions get their own sentence (`VOLUME_USAGE`), since the app's usage sentence speaks of the drop folder and exports.
15. Claude makes no real drop on any Mac. Real Dropbox, drive and Finder behaviour are known risks.
16. An "Added" row leaves once the library lists its video, or after a minute.

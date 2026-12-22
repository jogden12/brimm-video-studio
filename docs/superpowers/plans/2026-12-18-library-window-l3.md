# The library window, step L3: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every recording a Mac takes in is cloned into its episode's `Original files` in Dropbox within minutes of its import, sessions too and only the recording, under Jason's 90-day word on Dropbox. The Mac keeps its copy until the hand-off. Every answered video the library does not gate gets a small poster in Dropbox, shown on its row, and a poster goes the moment its video becomes a session or is held beside one.

**Architecture:** `originals.js` keeps the `original` pending but splits it into two stages. `upload` is owed at import: it clones and checks, and never touches the Mac's copy. `release` is owed at the hand-off: it deletes the Mac's copy once Dropbox says it is uploaded, as today. The session gate leaves `originals.js` entirely, and every line it writes names a video by its label. A new module, `tool/dropbox-word.js`, keeps Jason's word in one file in Dropbox that every Mac reads, failing closed. Jason gives the word himself from the Mac Studio's Terminal. A new module, `tool/posters.js`, makes one JPEG per non-gated video from the keeping Mac's own whole copy, under the same word. It deletes posters when a session mark is made, and every Mac's run sweeps for any it missed. The library sends a poster's path only for a non-gated row, and the window draws it in the tile. There are two PRs: L3a (originals at import and the word) and L3b (posters and the tile). Then one release.

**Tech Stack:** Node 22+ with `node:test` (no npm packages); Swift 5 with SwiftUI and AppKit, macOS 13 floor, Command Line Tools only; ffmpeg as the import already finds it.

**Spec:** `docs/superpowers/specs/2026-12-16-library-window-design.md`. This plan covers: 5.10 (L3, :651-689); section 1's answers 4, 5 and 7 (:28-31) and the 16 Dec answers 2(b), 2(e), 9 and 11 (:42-44); the anti-goals (:79-91); section 6's every-step and L3 checks (:765-769, :835-843); section 7 (:866-889); section 10 (:931). The spec cites main `987decd0`. This plan cites main `afced842` (L2 merged). The one-app plan v2.1 that the spec cites as "plan §x" is not in the repo. Its §3.8, §3.14, §5.1(a)/(b), §7 L3 and §8.1 are summarised in Appendix B, so this plan can be read without it.

**Two places where the spec is wrong, put right here** (each gets a dated note in the spec, Task 10):
- **The lock (spec §7, :883, "No lock pass").** L3 must change her skill's line on originals, `tool/studio/SKILL.md:250` and `SKILL-open.md:246`, which sit under `LOCK_FOLDER`. It must also change `tool/where.js:18` (`poster/`), which is in `LOCK_FILES` (`studio-app/ship.js:60-87`). So the release needs Jason's lock pass or his `--lock-checked` (studio-app.md:51), and her folder is re-written at the Mac Studio's pull.
- **brimm-operations (spec §7, :888, "L1 to L3 need no change there").** Its guide quotes `ORIGINALS_SESSION` word for word and says "A session's recording is not moved" (`BRIMM operations/docs/guide/brimm-ops-guide.html:547`). It also describes Original files as "after the hand-off" (:555), and its `app/tests/guide-card.test.js:59` pins the `ORIGINALS_SESSION` sentence. The guide rule (CLAUDE.md:41) says shared words change together, so L3a goes with a brimm-operations PR, merged in step (Task 10). L3b's "and a poster" is a second, small brimm-operations PR, merged with L3b (Task 16).

## Global Constraints

- **Branches and work.**
  - Work in worktrees, never in `~/Claude Code/brimm-video-studio`.
  - One branch per PR: `claude/library-l3a` from `main`, and `claude/library-l3b` cut from `claude/library-l3a`. Once L3a merges, L3b is rebased onto `main` before Task 16, and its `pending` and `status` in `library-words.json` are redone on top of Jason's approved L3a lines.
  - Lanes run on their own branches (see Lanes). They are joined into their PR's branch one at a time, and the whole suite runs after each join.
  - Never read a `.env` file. Never push from a lane; only the PR tasks push.
- **Tests and commits.**
  - A failing test comes first, committed as "Tests first: …", then the code.
  - Every commit is `git commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.
  - No npm packages.
  - No test calls the real `claude`, HyperFrames, HeyGen, `uploaded.swift`, `online-only.swift`, the Dropbox reader, `launchctl` or ffmpeg. Each is a stand-in passed through `deps`. The poster test that checks the JPEG's metadata (Task 11) runs the real ffmpeg on a made-up clip, with `{ skip: !ffmpeg }`.
- **No real Dropbox, no real drop folder.**
  - Worlds are made-up homes: `tests/episodes.js` `setup()`, `tests/originals.test.js` `world()` (:43), the `local()` world of `tests/unedited.test.js:3050`, and `tests/local-world.js` `makeLocal`. Their `root` is `<tmp>/BRIMM Video`, a made-up Dropbox.
  - From Task 8 these worlds take a `word` option, `"given"` (the default) or `"none"`, written by a helper `giveWord(root, at)` in `tests/episodes.js`. A test of the fail-closed path says `word: "none"`.
  - A test that spawns `node dropbox-word.js` gives it `HOME` and `BRIMM_VIDEO_HOME` set to the world's home, with `CLAUDECODE` deleted. It first asserts that the settings' `root` is under the world's folder. Because `BRIMM_VIDEO_HOME` is set, the command never runs `launchctl` (as busy.js:531 and upkeep.js:919 skip their kick).
  - Claude never runs `dropbox-word.js give` on any Mac (Task 6 refuses it under Claude). Real Dropbox behaviour is a known risk, never a step (spec :843, :860).
- **Contract files do not change**: `tool/handoff.js`, `tool/handoff-v2.js`, the `tests/fixtures/handoff-*` fixtures, `tests/contract.test.js`, `tool/shared/`, `tool/lib.js`, `tool/run.js`, `tool/guide.js`, `tool/guide-note.js`. `madeBy` stays `brimm-video <commit>`.
- **Lock files.**
  - L3a's diff has `lockPathsIn` = `["tool/studio/SKILL-open.md", "tool/studio/SKILL.md"]`, and nothing else.
  - L3b's diff has `lockPathsIn` = `["tool/where.js"]`, and nothing else.
  - `settings.js`, `dropbox.js`, `episode.js`, `gate.js`, `chain.js` and `places.js` are only imported, never edited. Jason's word is kept out of `settings.js` for this reason.
  - Each PR's description says the release needs the lock pass or `--lock-checked`, and that her folder is re-written when the Mac Studio pulls.
  - `where.js`'s comments (:1-5, :14-17, "copied in after the hand-off") are knowingly stale from L3a's merge until L3b's, since `where.js` is a lock file that L3b changes anyway. L3a's PR says so.
- **One place answers each question** (design §3, gotchas.md:236, :242).
  - `tool/library-gate.js` is a new leaf. It holds `isSessionRecord` and `isLibraryGated`, moved from library.js:278 and :283, and library.js re-exports them. It imports only `episode.js` and `gate.js`. `posters.js` imports it, never `library.js`, so no import cycle can run `library.js`'s top level early (library.js → app.js → unedited.js → filing.js → posters.js).
  - `tool/under-claude.js` is a new leaf. It holds `underClaude(env, deps)`, moved from add.js:1095, and is imported by `add.js` and `dropbox-word.js`.
  - `posters.js` and `originals.js` sit in the filing/finish import cycle. They use imported names only inside functions, and `checkPoster` is a function declaration, as `checkOriginal` is (originals.js:6-7).
- **Dropbox.**
  - Every write into Dropbox goes through `dropbox.js` (`cloneIn`, `replaceIn`, `textWriter`).
  - Nothing L3 adds makes BRIMM Video's folder (gotchas.md:78).
    - `rootGone(root)` (settings.js:62) is asked at the top of every check (`checkOriginal`, `checkPoster`) and again just before each write into Dropbox (the clone, `putBack`, the record write of M step 10).
    - `mkdirSync` is never recursive above an episode's own folder: `Original files/`, `poster/` and `.studio-checks/` are each made alone, under a folder that exists.
    - One narrow gap is left: `writeEpisode` makes `record/` recursively (episode.js:702), and episode.js is not edited. If Dropbox signs out between the last `rootGone` and that write, it can make `BRIMM Video/Episodes/<folder>/record`. Today this window exists only at the hand-off; L3a opens it at every import. It is a known risk (Task 10).
  - **Removals from Dropbox.** The anti-goal at spec :88 allows only her Delete from Dropbox…. The removals Studio already makes stay as they are: `cloneIn`'s removal of its own failed clone (dropbox.js:75-76), the move's rollback of the clone it just made when the record cannot be written (originals.js:290-296), and the hand-off's and the import's rollbacks (finish.js:1609, :1617, :1822, :1832, :1841, :1857; filing.js:236, :279, :378, :426-430). L3 adds three kinds, each pinned by Task 6's, Task 9's or Task 13's test:
    1. `replaceIn`'s delete before it clones in a new copy (dropbox.js:86-89): a short original put back, a short poster put back, and the word file written again by `give` or `take-back`;
    2. a poster, at `<episode>/poster/<id>.jpg`, when its video is gated (question 11);
    3. a Dropbox conflicted copy of a poster, under `<episode>/poster/` (Claude's call 16).
  - `clearUnlisted` (originals.js:201-217) is deleted. Nothing else in Dropbox is removed.
- **What of a session goes.** Only `record.video.file` is cloned, to `Original files/<file>`. Its transcript, `.words.json`, Zoom's `.vtt` and closed-caption files, teachings files, `agreements.txt` and the who-was-who map stay on the Mac (where.js:31-35; teachings.js:75-94; edit.js:3913). Task 9 pins this by walking the made-up Dropbox.
- **No names on screen.**
  - Every notice and log line from `originals.js`, `posters.js` and `dropbox-word.js` names a video by `withShortId(heldName(record), record)` (gate.js:114, :122), its label, and never by `shownName`. A session's own chosen name may be a client's (episode.js:329).
  - The sentinel `ZZCLIENTZZ` goes in a session's folder name, file name, chosen name and meeting-transcript file names (`.vtt`). It must never appear in a notice, in a log line from these modules, or in `library`'s line except on a non-gated row.
- **Words.**
  - Every line a person reads is in `tool/tests/fixtures/library-words.json`:
    - a new `dropbox` section holds the notices, `dropbox-word.js`'s lines and fleet's notes (Task 0);
    - `engine` gains "Poster" (Task 14).
  - Constants are held to the fixture by tests: `tests/originals.test.js` for originals.js, `tests/dropbox-word.test.js` for dropbox-word.js, and `tests/library.test.js` for ROLES.
  - Each new or changed line is also listed in a new `pending` array. `status` reads "approved by Jason word for word, 17 Dec 2026; L2's lines 18 Dec 2026; the lines in pending await his word", and `tests/library.test.js:151` is updated.
  - Her skill's line, the CLAUDE.md line and the brimm-operations guide's lines are listed for his word in L3a's PR, beside `pending`.
  - Before each PR merges, Jason approves its pending lines word for word. Then `pending` is emptied, and `status` gets the date.
- **Swift.**
  - No `@State`. No XCTest. macOS 14 calls go behind `#available`. The typecheck shows no warnings.
  - Testable logic is Foundation-only in `Library.swift`, driven through `studio-check`.
  - Brand 2.0: square corners. No `cornerRadius`, `RoundedRectangle`, `.red` or `Color.white` (studio-app-brand.test.js).
  - A poster is loaded off the main thread, never through a link, and never when the file is dataless.
- **Launch agents and releases.**
  - No launch agent is added or changed. L3 changes only code `com.thebrimm.unedited` already runs (spec :868-873).
  - Merge only on Jason's yes. There is no release, install, Mac Studio pull or app copy without his separate yes in chat.
  - Jason's Dropbox word is the one person step. It is given once, after the release, as a command he runs himself (Task 17). It is never a test, and it goes on Jason's By-Hand List artifact, which the PR and the release ask link to.

## Review Focus

1. **A video answered as a session minutes after its import, while its upload is still owed.** Expect the upload to go on: sessions go too. Expect every notice and log line about it to carry its label alone, even though `kind … session` gave it a chosen name holding `ZZCLIENTZZ`. Tests in Task 1 (the check on a session record) and Task 9 (`kind … session` answered between the owe and the clone).
2. **The hand-off comes before Dropbox has said the copy is uploaded.** Example: a short clip handed off 5 minutes after import. Expect the `upload` pending to see the hand-off at its next look and carry on as `release`. Expect the Mac's copy to be deleted only once the flag says uploaded, and never twice-owed. Test in Task 2.
3. **Dropbox is signed out or has moved when a check runs, or signs out between the check's look at Episodes and its clone.** Expect no `BRIMM Video`, `Episodes` or `Original files` folder to be made, the pending kept owed, and one notice posted (none when the import's own folder-gone notice was posted within its hour). Expect no second notice at the next look, and the notice's mark cleared once Dropbox is back. Tests in Task 8.
4. **The word file on a laptop is online-only, a conflicted copy sits beside it, or its time is in the future.** Expect a placeholder to be brought down once at the run's start. Expect a conflicted or future-dated word to read as not given, and uploads and posters to wait with one notice, without holding the run awake. Expect the import and the records to go on as today. Tests in Tasks 6 and 8.
5. **A video is marked a session on its own Mac while a poster check that already passed `posterAllowed` is making or cloning its poster.** (Another Mac cannot mark it: every command on another Mac's episode is refused, where.js:6.) Expect the check to ask the gate again after the clone and delete the poster, and the pending and its work JPEG to go too. Test in Task 13.

---

## Lanes

| Lane | Tasks | Branch | Files | Starts after |
|---|---|---|---|---|
| 0 | 0 | `claude/library-l3a` | `library-gate.js`, `under-claude.js`, `library.js` (import and re-export), `add.js` (import), `library-words.json` (`dropbox`, `pending`, `status`), `library.test.js:151`, `duplicates.test.js:411-415`, `studio-app-library.test.js:511-512`, their tests | none |
| A, originals | 1-5 | `claude/library-l3-originals` | `originals.js`, `unedited.js` (`afterFiling`), `filing.js` (run start), `finish.js` (:1161, :1669, `finishSession` :1722-1815), `edit.js` (:92, :1200, :7232), `originals.test.js`, `local-episode.test.js`, `unedited.test.js` and the other tests the whole-suite runs name | Task 0 |
| B, the word | 6, 7 | `claude/library-l3-word` | `dropbox-word.js`, `studio-app/fleet.js`, `tests/dropbox-word*.test.js`, `tests/fleet.test.js`, `tests/fleet-command.test.js` | Task 0 |
| Join | 8-10 | `claude/library-l3a` | `access.js`, `originals.js`, `filing.js`, the test worlds' `word`, docs, rule lines | A and B |
| 0′ | 11 | `claude/library-l3b` | `where.js`, `posters.js` (pure part), `where.test.js`, `posters.test.js` | Task 10 (L3a's PR open) |
| C, posters | 12, 13 | `claude/library-l3-posters` | `posters.js`, `filing.js` (`PENDING_KINDS`, `CHECKS`, run start), `originals.js` (release makes the poster first), `finish.js` (`linksOf` gains `matchedBy`), `edit.js` (`answerKind`'s two branches) | Task 11 |
| D, the tile | 14, 15 | `claude/library-l3-tile` | `library.js` (ROLES), `edit.js` (`libraryRow`, `ownRow`, `libraryDetails`), `Library.swift`, `LibraryViews.swift`, `PosterImages.swift`, `Check/main.swift`, `dev/fake-library.mjs`, `library-words.json` (`engine`, `pending`), their tests | Task 11 |
| Join | 16 | `claude/library-l3b` | rebase onto `main`, pictures, docs, L3b's rule lines | C and D, and L3a merged |

- Lanes A and B touch disjoint files, so two builders can run at once. So can C and D. Both touch `edit.js`, but in regions far apart (C at :5681-5752, D at :7323-7620); join C first.
- Within lane A, Tasks 3, 4 and 5 each end with the whole suite (`cd tool && node --test` → `# fail 0`), because the import and the hand-off reach tests far from `originals.test.js`.
- Task 0 writes every L3a word with its `pending` entry, so the words tests in Tasks 1, 6 and 7 hold their modules to a list that is already there.
- Task 8 joins A and B. It is the first task that sees both the stages and the word.
- Task 11 fixes `POSTER_FOLDER` and the poster's path before C and D start, so both lanes use one name.

---

## Words for Jason's approval (draft)

Each of these is written into `library-words.json` (Task 0, and Task 14 for "Poster") and listed in `pending`. Markers: `<date>` is a day as `localStamp(…).slice(0, 10)` gives it (episode.js:379, the same as settings.js's private `localTime`, :979, used at :1093); `<n>` is a count.

**`dropbox`: notices she reads** (macOS banners; posted once per state, Task 8)
- `wordWaiting`: "New recordings are staying on this Mac for now: Jason's check of Dropbox is due. Ask Jason."
- `rootGone`: "New recordings are staying on this Mac for now: BRIMM Video's folder in Dropbox can't be found. Check that Dropbox is open and signed in on this Mac."

**`dropbox`: lines Jason reads** (`node tool/dropbox-word.js`, Task 6)
- `help`: "Use: node tool/dropbox-word.js give --ai-off --only-sallie-and-jason, or show, or take-back."
- `given(<date>)`: "Recorded: Dropbox's AI features are off, and only you and Sallie can open the episode folders. Good until <date>."
- `givenAfter`: "Recordings waiting on this Mac go up now. On another Mac they go up the next time it takes a video in, or at its next login."
- `current(<date>)`: "Jason's Dropbox check is current, until <date>."
- `lapsed(<date>)`: "Jason's Dropbox check lapsed on <date>. Recordings stay on each Mac until he gives it again."
- `none`: "Jason's Dropbox check has not been given. Recordings stay on each Mac until he gives it."
- `unread`: "Jason's Dropbox check can't be read on this Mac, so it counts as not given. Recordings stay on each Mac."
- `takenBack`: "Taken back. Recordings stay on each Mac until you give it again."
- `notClaude`: "Only Jason gives this, in his own Terminal. Nothing was written."
- `noRoot`: "BRIMM Video's folder in Dropbox can't be found on this Mac. Nothing was written."
- `notWritten(<code>)`: "It could not be written (<code>). Nothing changed."

**`dropbox`: fleet's notes** (Mac Studio, Task 7)
- `noteSoon(<n>)`: "Note: Jason's Dropbox check lapses in <n> days." ("in 1 day" for 1)
- `noteLapsed`: "Note: Jason's Dropbox check has lapsed; recordings stay on each Mac."
- `noteNone`: "Note: Jason's Dropbox check has not been given; recordings stay on each Mac."

**`engine` (L3b)**
- FILES row: "Poster", between "Record" and "Final video and hand-off" (spec :247).

**Retired.** `ORIGINALS_SESSION` (originals.js:31: "…before it became a session. … Jason removes it by hand if he wants.") is deleted, and so are its two prints (edit.js:1200, :7232). `ORIGINALS_RUNNING` and `ORIGINALS_PROBLEM` keep their words. `originals.js` now gives `ORIGINALS_PROBLEM` the label, not `shownName`, in its notice and log. The guide's own `ORIGINALS_PROBLEM(facts.name)` at edit.js:7232 stays: the guide names each video by its own rule, a gated one by its label already, so `local-episode.test.js:1333` does not change.

**Her skill** (`tool/studio/SKILL.md:250`, `SKILL-open.md:246`). The second sentence becomes:
- "A video kept on this Mac needs neither: its files are in its folder on this Mac, Studio copies its recording into Dropbox, in Original files, by itself as soon as it is taken in, a session's too, and takes the Mac's copy away after its hand-off once Dropbox says it is uploaded."

The sentences around it stay.

**CLAUDE.md, Sessions** (one added line, after :46):
- "A session's recording goes into its episode's `Original files` in Dropbox at import, like every video's, under Jason's 90-day Dropbox check; its transcript, who was who and who agreed stay on the Mac."

CLAUDE.md:20's session-start sentence also gains "or Jason's Dropbox check is due" after "a build is ready to promote".

**brimm-operations' guide** (its own PR, merged in step with L3a):
- :547 becomes: "**Your recording.** Studio copies every recording into Original files, in the episode's folder in Dropbox, as soon as it is taken in, a session's too, and deletes the Mac's copy after the hand-off, once Dropbox has kept it whole. Claude says Its recording is being copied into Dropbox. to a command of yours that meets the copy."
- :555's "and, after the hand-off, Original files, with the recording" becomes "and Original files, with the recording".
- `app/tests/guide-card.test.js:59`, which pins the retired `ORIGINALS_SESSION` sentence, is changed in the same PR to pin the new :547 sentence.

**brimm-operations' guide, L3b** (a second PR, merged in step with L3b): :555's "its final folder and Original files, with the recording" becomes "its final folder, Original files, with the recording, and a poster".

---

## File Structure

**L3a**
- Create:
  - `tool/library-gate.js`: `isSessionRecord` and `isLibraryGated`, moved from library.js.
  - `tool/under-claude.js`: `underClaude`, moved from add.js.
  - `tool/dropbox-word.js`: Jason's word (its file, its reading, its state, `give`/`show`/`take-back`), with `isMain`.
- Modify:
  - `tool/originals.js`:
    - its header (:1-7);
    - the two stages;
    - `oweAtImport`;
    - `releaseOriginals` (in place of `oweOriginals`);
    - `oweMissing` (in place of `oweForgotten`);
    - `keepOthersOnline`;
    - the per-Mac note `originals.json`;
    - the word and root gates;
    - no `asSession`, no `clearUnlisted`, no `ORIGINALS_SESSION`;
    - label-only names.
  - `tool/unedited.js`: `afterFiling`'s local branch (:678-692) owes the upload.
  - `tool/filing.js`: run start (:1986-1993) calls `oweMissing` and `keepOthersOnline`, and reads the word once (`bringWordDown`).
  - `tool/finish.js`: :1161 and :1669 call `releaseOriginals`, and `finishSession` (:1722-1815) calls it too, after its record write.
  - `tool/access.js`: `ORIGINALS_WAIT` notices and `postOriginalsWaitIfDue`.
  - `tool/edit.js`: :92 imports, and the deleted prints at :1200 and :7232.
  - `tool/studio-app/fleet.js`: the word's note.
  - `tool/library.js`, `tool/add.js`: import the moved leaves.
  - `tool/studio/SKILL.md`, `tool/studio/SKILL-open.md`.
- Docs:
  - `CLAUDE.md`;
  - `docs/memory/decisions.md` (:16, :19, a new "L3a" section);
  - `docs/memory/progress.md`;
  - `README.md` (:18, :188, :193, :209, :211);
  - `docs/wiki/data-model.md` (:37 pending stages, :72, :102, `.studio-checks/`, `originals.json`);
  - `docs/wiki/macs.md:10`, `docs/wiki/architecture.md:46`;
  - `docs/requirements.md` (:88 and a dated Changes line);
  - a dated note in the spec (5.10 and §7);
  - dated notes in the plans that §5.2 of the one-app plan names (Appendix B).
- Tests:
  - create `tests/library-gate.test.js`, `tests/dropbox-word.test.js`, `tests/dropbox-word-cli.test.js`, `tests/originals-import.test.js`;
  - modify `tests/originals.test.js`, `tests/local-episode.test.js` (:27, :1058, :1113, :1300, :1339-1340), `tests/unedited.test.js` (:3060-3067, the root-gone test at :3073-3110, and the other import tests the whole suite names), `tests/episodes.js` (`giveWord`, the `word` option), `tests/local-world.js`, `tests/studio.test.js:2106-2113`, `tests/fleet.test.js`, `tests/fleet-command.test.js`, `tests/access.test.js`, `tests/library.test.js:151`, `tests/duplicates.test.js:411-415`, `tests/studio-app-library.test.js:511-512`, `tests/add.test.js` (the moved `underClaude`).

**L3b**
- Create:
  - `tool/posters.js`;
  - `tool/studio-app/Sources/PosterImages.swift` (AppKit: the loader and its cache).
- Modify:
  - `tool/where.js` (`POSTER_FOLDER`, `DROPBOX_FOLDERS`, the header and :14-17);
  - `tool/filing.js` (`PENDING_KINDS`, `CHECKS.poster`, run start);
  - `tool/originals.js` (release makes an owed poster first);
  - `tool/finish.js` (`linksOf` gains `matchedBy`);
  - `tool/edit.js` (answerKind's two branches, `libraryRow`, `ownRow`, `libraryDetails`);
  - `tool/library.js` (ROLES);
  - `Sources/Library.swift` (`LibraryRow.poster`, `allowedPoster`);
  - `Sources/LibraryViews.swift` (`Tile`);
  - `Check/main.swift`;
  - `dev/fake-library.mjs`.
- Docs: `docs/wiki/data-model.md` (`poster/`), `architecture.md`, `decisions.md` ("L3b", and :16's "and a poster"), `progress.md`.
- Tests:
  - create `tests/posters.test.js`, `tests/posters-sessions.test.js`;
  - modify `tests/where.test.js:38-51`, `tests/edit-library.test.js`, `tests/library.test.js`, `tests/duplicates.test.js:411-415`, `tests/studio-app-library.test.js` (and :511-512), `tests/studio-app-fake-library.test.js`, `tests/studio-app-brand.test.js` (`VIEWS` gains `PosterImages.swift`).

---

# L3a: originals at import, and Jason's word

### Task 0: The leaves and the words (lane 0, first, alone)

**Files:**
- Create `tool/library-gate.js`, `tool/under-claude.js`, and `tests/library-gate.test.js`.
- Modify:
  - `tool/library.js` (:278, :283): `import { isSessionRecord, isLibraryGated } from "./library-gate.js"` for its own uses (`nameOf`, :303, :305), and `export { isSessionRecord, isLibraryGated }`. A bare `export … from` makes no local binding, and `nameOf` would throw;
  - `tool/add.js` (:1095: import `underClaude`);
  - `tests/fixtures/library-words.json` (`dropbox`, `pending`, `status`);
  - `tests/library.test.js:151`, `tests/duplicates.test.js:411-415` and `tests/studio-app-library.test.js:511-512`, which pin the fixture's `status`, its keys and the absence of `pending`.

**Interfaces (Produces):**
- `library-gate.js`: `isSessionRecord(record) -> boolean` and `isLibraryGated(record, { held, part }) -> boolean`, moved as they are.
- `under-claude.js`: `underClaude(env, { ps, pid } = {}) -> boolean`, moved as it is.
- `library-words.json` `dropbox`: an object keyed as in "Words for Jason's approval". A line with a marker is kept as its text with the marker in place (`"Good until <date>."`).

- [ ] **Step 1: Write the failing tests.**
  - `library-gate.test.js`: `it("imports only episode.js and gate.js")`, which reads the file's `from "./…"` names.
  - `library-gate.test.js`: `it("answers as library.js did")`: for a session, a cleared session, an unanswered video, a left-alone video, a part and a plan, `library.isLibraryGated === libraryGate.isLibraryGated`, and their results are equal.
  - `library.test.js:151`: the new `status`, and every `pending` entry is a string found in some section.
  - `duplicates.test.js:411-415`: the new `status`; the keys are `["add", "dropbox", "engine", "pending", "replies", "status", "window"]`; `add` still has its 31 lines; every `pending` entry is in `dropbox` (no L2 line is pending again).
  - `studio-app-library.test.js:511-512`: no `pending` entry is a `window` or `add` line, in place of "`pending` is absent".
  - `add.test.js`: the existing under-Claude test passes against `under-claude.js`.
- [ ] **Step 2: Run** `cd tool && node --test tests/library-gate.test.js tests/library.test.js tests/duplicates.test.js tests/studio-app-library.test.js tests/add.test.js` → FAIL ("Cannot find module '../library-gate.js'").
- [ ] **Step 3: Implement** the moves, and write the `dropbox` section and `pending` from the draft.
- [ ] **Step 4: Run** `cd tool && node --test tests/library-gate.test.js tests/library.test.js tests/duplicates.test.js tests/studio-app-library.test.js tests/add*.test.js tests/edit-library*.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `The library's gate and the Claude check as leaves; L3a's words, pending`.

### Task 1: originals.js no longer holds sessions back, and names by label (lane A)

**Files:**
- Modify `tool/originals.js`:
  - delete `asSession` (:41-45) and its uses (:53, :104, :107, :192, :219-229, :267-271, :372-375);
  - delete `clearUnlisted` (:201-217) and `ORIGINALS_SESSION` (:31);
  - rewrite the header (:1-7).
- Modify `tool/edit.js` (:92, :1200, :7232).
- Tests:
  - rewrite `tests/originals.test.js` M5 (:204), N1-N4 (:445-542), B0-F24 (:473), B1-F11 (:487), F1 (:903) and F2 (:917), the header (:1-4) and its import (:16: no `ORIGINALS_SESSION`, no `asSession`);
  - modify `tests/local-episode.test.js:27` (no `ORIGINALS_SESSION`) and `:1339-1340`. These, with `originals.test.js:521, :537, :913`, are the only `ORIGINALS_SESSION` assertions; `edit-session-mark.test.js` has none and is not touched.

**Interfaces (Produces):**
- `originalsOf(ctx, { folder, record }) -> [{ name, folder, record }]`: a plan's parts, or the video itself, each kept on `ctx.machine` with a `video.file`. There is no gate filter and no `!moved` filter: the caller decides by stage (Task 4).
- `nameIn(record) -> string` = `withShortId(heldName(record), record)`. Every line of `checkOriginal`, `oweAtImport`, `releaseOriginals` and `oweMissing` uses it, and `ORIGINALS_PROBLEM(nameIn(record))` too. `shownName` is no longer imported.

- [ ] **Step 1: Write the failing tests** (rewritten in place, in the world of :43):
  - M5 becomes `it("owes a session's recording too, and only its recording")`: a handed-off session's `oweOriginals`/`releaseOriginals` owes `Original files/<file>` alone.
  - N1-N4 and F1-F2 become `it("moves a video marked a session after it was owed")`, `it("moves a video held beside a session")`, `it("moves a video whose words matched a session")` and `it("deletes the Mac's copy of a session once uploaded")`. In none of them is `Original files/<file>` removed.
  - `it("names every video by its label in its notices and its log")`: a session whose folder, file and chosen name hold `ZZCLIENTZZ`, put through M (with `clone` failing, so ORIGINALS_PROBLEM is posted) and through O. The notify stand-in and `t.fileLog()` never hold `ZZCLIENTZZ`, and do hold its label.
  - `it("removes nothing from Original files when the record is a session")`: a stand-in `rmSync` spy over `p.folder` sees no call.
  - `local-episode.test.js:1339-1340`: the guide's and `episodes`' text never holds "before it became a session". `:1333` (the guide's `ORIGINALS_PROBLEM` by its own name) stays.
- [ ] **Step 2: Run** `cd tool && node --test tests/originals.test.js tests/local-episode.test.js` → FAIL.
- [ ] **Step 3: Implement** the deletions and `nameIn`.
- [ ] **Step 4: Run** the three files, then `UPDATE_TODAY=1 node --test tests/edit-labels.test.js` and `git diff tests/fixtures/today-says.json`. The diff may only remove `ORIGINALS_SESSION` lines; nothing else may change. Then `cd tool && node --test` → `# fail 0`.
- [ ] **Step 5: Commit** tests first, then `Originals: sessions go too, and every line names a video by its label`.

### Task 2: Two stages: upload never deletes, release does (lane A)

**Files:** Modify `tool/originals.js` (`checkOriginal`, :124-407; a new `originals.json` note). Test: `tests/originals.test.js`.

**Interfaces (Produces):**
- **Pending shape:** `{ version: 1, kind: "original", stage, id, name, folder, root, machine, of, file, label, owed, entries, work: null, lastCopy, rev?, macCopy? }`.
  - `stage` is `"upload"` or `"release"`.
  - `stageOf(p) -> "upload" | "release"` is `p.stage === "upload" ? "upload" : "release"`, so a pending written before L3 (no `stage`) is a release, as today.
  - `label` is the record's label, for `whoOf` (:120).
- `releaseDue(root, record) -> boolean`, in `originals.js`. It is named apart from finish.js's `handedOff(folder, record)` (:195), which asks another question (`finished` truthy, or a `.brimm-ops.json` in `final/` or `history/`) and which edit.js:100 imports.
  - For a part (`isPart`): true when its plan's video (`linksOf(root).find(record.partOf.id)`) has an integer `finished.revision`.
  - For any other record: true when it has an integer `finished.revision` (as `oweForgotten`, originals.js:105-111, asks today).
- **`checkOriginal(p, deps)` by stage.**
  - `owed: true`, either stage: algorithm M (:233-307), unchanged apart from Task 1's and Task 8's changes. It ends with `owed: false` and the same `stage`.
  - `owed: false`, `"upload"`: algorithm O's steps 4-7 (:324-359): still listed, the Mac's copy unchanged, the size, the uploaded flag, `judgeEntry` and `putBack`.
    - Once the flag says uploaded and the copy is whole, it calls `noteUploaded`.
    - Then, if `releaseDue(p.root, read.record)`, it writes `stage: "release"` and goes straight on to steps 8-9.
    - Otherwise it puts the pending away. It never calls `rmSync(e.from)` or `makeOnlineOnly`.
  - `owed: false`, `"release"`: algorithm O, as today.
- **The per-Mac note** `originalsNote(home)` = `join(dirname(settingsFile(home)), "originals.json")`.
  - Its shape is `{ version: 1, from: number | null, uploaded: { [id]: { bytes, at } } }`.
  - It is written whole (`.writing`, then renamed, as filing.js `noteSeen` :2092-2135 does). A note that can't be read counts as `{ from: null, uploaded: {} }`.
  - `noteUploaded(home, id, bytes, now)` writes one entry.
  - `originalUploaded(home, record) -> boolean` is true only when the entry's `bytes === record.local.original.bytes`. L4 and the library read it.
  - `originalUploading(home, id) -> boolean` is true while `pending/original/<id>.json` is there with `stageOf === "upload"`.

- [ ] **Step 1: Write the failing tests** (`depsOf` :223 gives `uploaded` and `onlineOnly` stand-ins):
  - `it("upload never deletes the Mac's copy, even once uploaded and whole")`: M, then advance `LATE_CHECK_MS`, then O with `uploaded: () => true`. `video/<file>` is still there, `onlineOnly` was never called, the pending is gone, and `originalUploaded` is true.
  - `it("upload looks again while Dropbox has not uploaded it")`: with `uploaded: () => null`, the pending stays, its `nextLook` is `+UPLOAD_LOOK_MS`, and the Mac's copy is there.
  - `it("an upload that finds the hand-off carries on as the release")` (Review Focus 2): an upload pending waiting on the flag, then the record handed off, then the flag says true. The Mac's copy is deleted in that same check, `onlineOnly` is called once, and no second pending is ever written.
  - `it("reads a pending with no stage as a release")`: today's O1 (:544) passes unchanged with the `stage` key left out.
  - `it("puts a short copy back during upload, and keeps the Mac's copy")`: J2 and J3 for the `upload` stage.
  - `it("a part's upload releases when its plan's video is handed off")`.
- [ ] **Step 2: Run** `cd tool && node --test tests/originals.test.js` → FAIL.
- [ ] **Step 3: Implement** `stageOf`, `releaseDue`, the note and the stage branch in `checkOriginal`.
- [ ] **Step 4: Run** `cd tool && node --test tests/originals.test.js tests/local-episode.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `Originals: the upload keeps the Mac's copy; only the release deletes it`.

### Task 3: The import owes the upload (lane A)

**Files:**
- Modify `tool/originals.js` (`oweAtImport`) and `tool/unedited.js` (`afterFiling`, :678-692).
- Tests: `tests/unedited.test.js` (the describe at :3037, and :3060-3067), and every other test the whole suite then names (below). `tests/put-here.test.js:80-81` is not touched: it tests `putHere` alone, which owes nothing, and "Nothing but the record went into Dropbox" stays true.
- **Expected test edits.** From this task every local import owes an upload, and `uneditedFolder` makes due checks in the same run, so each local import clones into `Original files` and writes record rev 2 with `local.original`. Its upload pending then keeps the run looking (on the test's clock) until the flag stand-in or the hour ends. Tests on the local worlds that pin an import's Dropbox folder, its record's `rev` or `local`, the record count (as `unedited.test.js:3330`, :3610) or the run's `t.waits` change to the new shape. Each is listed in the commit's body. A test whose subject is not the original keeps its subject and only takes the new shape.
- **The worlds' stand-ins.** The local worlds (`episodic` in `unedited.test.js:1429`, `tests/local-world.js`) gain `deps.uploaded = () => null` and `deps.onlineOnly = () => null` unless a test gives its own. Without them the check would ask `helperCommand` (helpers.js:35), which runs a compiled `brimm-uploaded` beside node when one is installed there.

**Interfaces:**
- Consumes `stageOf` and the pending shape (Task 2).
- Produces `oweAtImport(ctx, { folder, name, record }) -> { owed: boolean }`, where `ctx` is `{ home, root, machine, now }`.
  - It writes `{ …, stage: "upload", owed: true, entries: [], lastCopy: ctx.now() }` when `keptOnAMac(record) && record.local.on === ctx.machine && record.video?.file` and no `original/<id>.json` is there.
  - Such a pending is due at once (filing.js `dueAt` :766).
  - A write that throws is logged by label. It never throws.
  - It asks no agent: the import is the agent.
- In `afterFiling`, inside `if (episode.local && !into)`, after the `record` pending is marked copied: `oweAtImport({ home: episode.home, root: episode.root, machine: episode.machine, now: clock }, { folder: filed.path, name: filed.name, record: filed.record })`. It is never called for `into` (the join's video, a HeyGen voice: filing.js:292-317).

- [ ] **Step 1: Write the failing tests** on the `local()` world:
  - `it("owes the recording at import, before anything is answered")`: after `uneditedFolder`, `pending/original/<id>.json` holds `stage: "upload"` and `owed: true`.
  - `it("clones the recording into Original files within the run")`: with the checks run (`finishDue` in the run), the episode's Dropbox folder holds `record/` and `Original files/<file>`. The record in force lists `Original files/<file>` and `local.original`, and `video/<file>` is still on the Mac.
  - `it("owes a silent clip and a footage part too")`.
  - `it("owes nothing for the join's video or a HeyGen voice")`: an `into` filing leaves no `original/` pending.
  - `unedited.test.js:3060-3067`, rewritten: the Dropbox folder holds exactly `record/` and `Original files/<file>`; nothing else of the video.
- [ ] **Step 2: Run** `cd tool && node --test tests/unedited.test.js` → FAIL.
- [ ] **Step 3: Implement** `oweAtImport` and the call.
- [ ] **Step 4: Run** `cd tool && node --test tests/unedited.test.js tests/old-episodes-after-switch.test.js tests/originals.test.js` → PASS. `old-episodes-after-switch.test.js:205-210` (nothing moves for a pre-switch record) must stay green unchanged. Then `cd tool && node --test`, make the expected edits above, and run it again → `# fail 0`.
- [ ] **Step 5: Commit** tests first, then `The import owes its recording to Original files`.

### Task 4: The release at the hand-off, and the run's catch-up (lane A)

**Files:**
- Modify `tool/originals.js` (`releaseOriginals` replaces `oweOriginals`; `oweMissing` replaces `oweForgotten`), `tool/finish.js` (:47's import, :1161, :1669, and `finishSession` :1722-1815) and `tool/filing.js` (:34's import, :1986-1993).
- Tests:
  - `tests/originals.test.js`: X1-X5 (:796-862), M1 (:133), M2 (:148), M3 (:169) and M4 (:189) rewritten for the release rule (M2's "a recording already moved is owed no more" is inverted: a moved recording owes a release); every other call of `oweOriginals` (about 36: M6-M15, O1-O12, A9, P2, F1-F4) and `oweForgotten` (:950, :954) renamed, with its import at :16;
  - `tests/local-episode.test.js:27, :1058, :1113, :1300`, renamed.

**Interfaces:**
- Consumes `originalsOf` (originals.js, Task 1); `stageOf`, `releaseDue` and the note (originals.js, Task 2).
- Produces `releaseOriginals(ctx, { folder, record }, { ask = true } = {}) -> { owed: string[] }`. For each recording of `originalsOf` whose Mac copy (`episodeFilesFolder(home, name)/<file>`) is still there and which has no pending:
  - **Not moved** (`!moved(one.record)`: a video imported before L3): owe `{ stage: "release", owed: true }`, as `oweOriginals` does today.
  - **Moved:** owe `{ stage: "release", owed: false, rev: record.rev, entries: [{ from, to, bytes: local.original.bytes }], macCopy: { size: local.original.bytes, mtimeMs: local.original.mtimeMs }, lastCopy: ctx.now() }`.
  - A recording that already has a pending is left alone: an upload pending releases itself (Task 2).
- Produces `oweMissing({ episode, clock, log }) -> { owed: string[], released: string[] }`. It walks the work folder as `oweForgotten` does (:81-118), skipping archived and newer records.
  - **(a) Uploads** for records not moved, with the Mac's copy there and no pending, and `Date.parse(record.imported.at) >= from`. `from` is the note's `from`, written as `clock()` at the first L3 run when it is null (`startMark(home, now) -> number`). Videos imported before L3 reached the Mac are not uploaded (Claude's call 1).
  - **(b) Releases** for records where `releaseDue` holds, with the Mac's copy there and no pending, by `releaseOriginals`' rules, with one more filter for a record **not moved**: it is owed only when its hand-off is on or after `from` (`Date.parse(finished.at) >= from`; for a part, its plan's video's). A record not moved and handed off before L3 reached this Mac (every session handed off before L3, whose recording never moved) is not owed: that would be the backfill call 1 says no to. A moved record is always owed its release.
- `finishSession` (finish.js:1722) writes `finished` for a session's hand-off but owes nothing today, since sessions never moved. After its record write it calls `releaseOriginals(ctx, { folder, record: next })` and, when anything was owed, `askAgent` (filing.js:808), so a session's Mac copy is deleted at its hand-off "the same way" (spec :665).
- `filing.js:1990` calls `oweMissing` in place of `oweForgotten`.

- [ ] **Step 1: Write the failing tests:**
  - X1 becomes `it("the hand-off owes the release of a recording already in Original files")`: the pending is `stage: "release"`, `owed: false`, and its `macCopy` matches `local.original`.
  - X4 becomes `it("the hand-off of a video imported before L3 moves it, then releases it")`: legacy M then O.
  - X5 becomes `it("the hand-off leaves an upload still under way to release itself")`.
  - `it("the run's start owes a missed upload, but not one from before L3")`: one record imported after `from`, one before. Only the first is owed.
  - `it("the run's start owes a missed release")`: a handed-off, moved record whose Mac copy is there.
  - `it("the run's start owes nothing for a session handed off before L3")`: a session record, not moved, `finished.at` before `from`, its Mac copy there. No pending is written, and nothing is cloned.
  - `it("a session's hand-off owes the release of its recording already in Original files")`: `finishSession` on a moved session leaves a `stage: "release"`, `owed: false` pending, and asks the agent once.
  - `it("writes from once, at the first run")`: two runs leave the same `from`.
- [ ] **Step 2: Run** `cd tool && node --test tests/originals.test.js tests/local-episode.test.js` → FAIL.
- [ ] **Step 3: Implement**, and repoint the callers in finish.js (:1161, :1669, `finishSession`) and the one in filing.js.
- [ ] **Step 4: Run** `cd tool && node --test tests/originals.test.js tests/finish*.test.js tests/local-episode.test.js tests/filing.test.js` → PASS. Then `cd tool && node --test` → `# fail 0`.
- [ ] **Step 5: Commit** tests first, then `The hand-off owes the release; the run catches what was missed`.

### Task 5: A session's original stays online-only on the other Macs (lane A)

**Files:** Modify `tool/originals.js` (`keepOthersOnline`) and `tool/filing.js` (run start, after `oweMissing`). Test: `tests/originals.test.js`.

**Interfaces:** Produces `keepOthersOnline({ episode, isWhole = isWhole, onlineOnly, log, tools }) -> { asked: number }`.
- It walks Episodes once, with `linksOf(root)`.
- It takes each record kept on another Mac (`keptOnAMac`, `local.on !== episode.machine`) that is a session, its mark cleared or not (`isSessionRecord`), or is held beside one (`sessionsBeside` or `matchedSession`), and that lists its original.
- When `isWhole(<folder>/Original files/<file>)`, it asks `makeOnlineOnly` once.
- It logs by label only, and never posts a notice. It writes no record and no pending.
- Asking for a copy that is already online-only costs nothing: `isWhole` is false for it, so it is not asked.

- [ ] **Step 1: Write the failing tests:**
  - `it("asks for a session's original on another Mac to be online-only")`;
  - `it("leaves this Mac's own and non-session originals alone")`;
  - `it("never asks for one that is already online-only")`;
  - `it("logs by label only")`, with the sentinel.
- [ ] **Step 2: Run** `cd tool && node --test tests/originals.test.js` → FAIL.
- [ ] **Step 3: Implement**, called in a `try` beside `oweMissing`, with a log line by count when it throws.
- [ ] **Step 4: Run** `cd tool && node --test tests/originals.test.js tests/filing.test.js` → PASS. Then `cd tool && node --test` → `# fail 0`.
- [ ] **Step 5: Commit** tests first, then `A session's original stays online-only on the Macs that did not take it in`.

### Task 6: `dropbox-word.js`: Jason's word, read by every Mac (lane B)

**Files:** Create `tool/dropbox-word.js`, `tests/dropbox-word.test.js` and `tests/dropbox-word-cli.test.js`.

**Interfaces (Produces):**
- `WORD_DAYS = 90`, `WORD_SOON_DAYS = 14`.
- `wordFile(root)` = `join(root, ".studio-checks", "dropbox-word.json")`. It is a dot folder beside `.studio-status/` and `.reel-kit/` (data-model.md), so Finder and BRIMM Ops' scan pass it over.
- File shape:
  - given: `{ version: 1, given: true, aiOff: true, onlySallieAndJason: true, at: "<local ISO with offset>" }`;
  - taken back: `{ version: 1, given: false, at }`.
  - `at` is written by episode.js `localStamp` (:379), imported; settings.js's private `localTime` (:979) is the same function, and settings.js is not edited.
  - `wordWhole(w) -> boolean` checks the given shape strictly. Its `at` pattern is its own copy of the literal in settings.js `teachingsWhole` (:152), which is private; a test reads settings.js's text and asserts the two literals are equal.
- `readWordSync(root, { whole = isWhole } = {}) -> { word } | { fault: "none" | "unread" | "conflicted" }`.
  - `"none"`: there is no file.
  - `"conflicted"`: any name in `.studio-checks/` holds "conflicted copy".
  - `"unread"`: the file is not whole, or can't be read or parsed.
  - It never reads a file that is not whole.
- `bringWordDown(root, { readThrough, whole }) -> Promise<void>`: when the file is there and not whole, it runs `dropbox.js readThrough` once, with `quietMs` 20 000. A failure is passed over: the word then reads as `"unread"`.
- `wordState(read, now) -> { state: "ok" | "lapsed" | "none" | "unread" | "conflicted" | "future", until: number | null }`.
  - A taken-back word or a fault other than `unread`/`conflicted` gives `"none"`.
  - `"future"` is when `at` is later than `now`.
  - `"lapsed"` is when 90 days or more have passed.
  - `until` is `Date.parse(at) + 90 days` for `ok` and `lapsed`, else null.
- `wordCurrent(read, now) -> boolean` is true only for `"ok"`.
- `WORD_WORDS`: the `dropbox` lines of Jason's (help … notWritten), held to the fixture.
- `wordMain(argv, { home, env, ps, pid, now, say, kick, writer }) -> exit code`.
  - `give --ai-off --only-sallie-and-jason`: both flags are needed (`help`, 2). It refuses under Claude (`underClaude`: `notClaude`, 2). It refuses when the settings can't be read, or `rootGone(root)` (`noRoot`, 1).
    - It makes `.studio-checks/` alone with a non-recursive `mkdirSync`.
    - It writes through `textWriter({ work: join(runsFolder(home), "word-<pid>-<time>") })` (named so filing.js `clearRuns`' pattern, :2060, clears it when a run stops), with `replace` when the file is there: `replaceIn` deletes the old word file first (removal kind 1).
    - It says `given` and `givenAfter`, then `kick()`.
    - `kick` runs `/bin/launchctl kickstart gui/<uid>/com.thebrimm.unedited` (never `-k`), and a failure is passed over. It ends 0. The `isMain` block passes no `kick` when `BRIMM_VIDEO_HOME` is set, as busy.js:531 and upkeep.js:919 do, so no test or by-hand run with a home of its own kicks this Mac's agent.
  - `show`: says `current`, `lapsed`, `none` or `unread`, and ends 0. It prints no email, no path and no name.
  - `take-back`: refused under Claude. It writes the taken-back shape and says `takenBack`.
  - A write that throws says `notWritten(code)` and ends 1.

- [ ] **Step 1: Write the failing tests:**
  - `dropbox-word.test.js`, `wordState` by table:
    - none;
    - given today (ok, with `until` 90 days on);
    - 89 days on (ok);
    - 90 days on (lapsed);
    - `at` tomorrow (future);
    - taken back (none);
    - a missing `onlySallieAndJason` (none);
    - a not-whole file with an `isWhole` stand-in (unread, and the stub fails if the file is read);
    - a conflicted copy beside it (conflicted).
  - `dropbox-word.test.js`: `it("brings a placeholder down once, and reads it after")`, with a `readThrough` stand-in.
  - `dropbox-word.test.js`: `it("uses only words in the approval list")`: every `WORD_WORDS` line equals the fixture's.
  - `dropbox-word.test.js`: `it("checks at as settings.js checks a teachings time")`: the two pattern literals are equal.
  - `dropbox-word.test.js`, in-process through `wordMain` with `ps` and `pid` stand-ins (no `claude` above) and a `kick` stand-in. `underClaude` also refuses when a `claude` is above in the process chain (add.js:1095-1099, chain.js:75-76), which is so whenever Claude runs the suite, so the write paths are tested here and not by spawning:
    - `give` without both flags ends 2 with `help`;
    - `give` writes the shape, says `given` and `givenAfter`, and the `kick` stand-in is called once;
    - `give` again, with the file there, writes it by `replace` and leaves one word file and no conflicted copy;
    - `env: { CLAUDECODE: "1" }` → 2, nothing written, `notClaude`;
    - a `ps` stand-in with a `claude` above → 2, nothing written;
    - with `root` gone → 1, and no `BRIMM Video` folder exists afterwards;
    - `show` after `give` says `current(<date>)`;
    - `take-back` then `show` says `none`.
  - `dropbox-word-cli.test.js` (spawned, made-up home, `CLAUDECODE` deleted, `BRIMM_VIDEO_HOME` set). It branches as add-cancel.test.js:340-345 does:
    - under a `claude` above the test (`claudeAbove(chainUp(processTable(readProcesses()), process.pid))`): `give --ai-off --only-sallie-and-jason` ends 2, says `notClaude`, and writes nothing;
    - elsewhere (CI): it ends 0 and writes the shape;
    - either way: no `launchctl` stand-in on `PATH` is ever called, and `show` (read-only, never refused) on a word written by the test says `current(<date>)`.
- [ ] **Step 2: Run** `cd tool && node --test tests/dropbox-word.test.js tests/dropbox-word-cli.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same → PASS.
- [ ] **Step 5: Commit** tests first, then `Jason's Dropbox word: one file every Mac reads, given only by him`.

### Task 7: fleet.js says when the word is due (lane B)

**Files:** Modify `tool/studio-app/fleet.js` (its report, near `noteWords` :99). Tests: `tests/fleet.test.js` and `tests/fleet-command.test.js`.

**Interfaces:**
- Consumes `readWordSync`, `wordState`, `WORD_SOON_DAYS` and `WORD_WORDS` (Task 6).
- Produces `wordNote(read, now) -> string | null`.
  - It gives `noteSoon(n)` when the state is `ok` and `until` is 14 days or fewer away, with `n` rounded up.
  - It gives `noteLapsed` for `lapsed`, and `noteNone` for `none`, `unread`, `conflicted` or `future`.
  - Otherwise it gives null.
- `fleet.js` prints it as one line after the Macs, from the Mac Studio's own `root`, in the human report only. `canary` (which ship.sh `--promote` reads, fleet-command.test.js:118, :248-254) and `--json` never carry it. No status file changes, and `health-status.js` is untouched.

- [ ] **Step 1: Write the failing tests:**
  - `fleet.test.js`: `wordNote` at 20, 14 and 1 days left, lapsed and none;
  - `fleet-command.test.js`: the human report on a made-up root with no word file holds `noteNone` once; `canary` and `--json` on the same root give exactly what they give today (the existing exact-text tests stay unchanged).
  - `fleet-command.test.js`: the tests that pin the whole human text (:88, :174, :184's `at(-2)`, :190) write a current word into their made-up root first, so their text does not change.
- [ ] **Step 2: Run** `cd tool && node --test tests/fleet.test.js tests/fleet-command.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `fleet.js notes Jason's Dropbox check when it is due`.

### Task 8: The upload waits for the word and for Dropbox, with one notice (join)

**Files:**
- Join lanes A and B into `claude/library-l3a` first, one at a time, with `cd tool && node --test` → `# fail 0` after each.
- Then modify:
  - `tool/access.js` (`ORIGINALS_WAIT`, `postOriginalsWaitIfDue`);
  - `tool/originals.js` (the top of `checkOriginal`, before step 1, :171; `move` before step 9, :272, and before step 10's `writeEpisode`, :288; `putBack`, :310);
  - `tool/filing.js` (run start: `await bringWordDown(episode.root, …)` before `finishDue(true)`, in a `try`; then the mark's clearing, below).
- Tests: `tests/originals.test.js`, `tests/access.test.js`, `tests/unedited.test.js`, and the shared worlds' `word` option (`tests/episodes.js` `giveWord(root, at)`, `episodic`, `tests/local-world.js`), default `"given"`. With the default, the import-time clone Task 3 pinned is unchanged. `unedited.test.js`'s root-gone test (:3073-3110) gives the word again after it makes `t.root` again (the word file went with the folder), so its notices stay `[ROOT_GONE_NOTICE, ROOT_GONE_NOTICE, READY, ROOT_GONE_NOTICE]`.

**Interfaces:**
- Consumes `readWordSync`, `wordCurrent`, `bringWordDown` (dropbox-word.js, Task 6) and `rootGone` (settings.js:62).
- Produces, in `access.js`:
  - `ORIGINALS_WAIT = { word: <wordWaiting>, gone: <rootGone> }`, held to the fixture.
  - `postOriginalsWaitIfDue(state, { notify, clock, home }) -> boolean`, where `state` is `"word"`, `"gone"` or null.
  - It posts `ORIGINALS_WAIT[state]` once per state and never again while that state lasts. This follows `postNewNodeIfDue`'s rule (:309-320), not the hourly rule.
  - For `"gone"`, when the import's own folder-gone notice was posted within its hour (`told.root`, access.js:343-349), the mark is written and nothing is posted: one outage, one notice.
  - The mark is `told.originals = { key: state, at }`. A null state takes it away.
- In `checkOriginal`:
  - **At the top, before step 1, every stage:** `rootGone(p.root)` → `waitFor("gone")`. Step 1's `readdirSync(episodesFolder(p.root))` throws when Dropbox is signed out or has moved, and its `wait` posts nothing (O11, originals.test.js:751, keeps that for Episodes renamed away with the root there).
  - **Before the clone (M step 9) and before `putBack`**, in this order:
    1. `rootGone(p.root)` → `waitFor("gone")`.
    2. `!wordCurrent(readWordSync(p.root, { whole }), clock())` → `waitFor("word")`.
  - **Just before step 10's `writeEpisode`**, under the lock: `rootGone(p.root)`, or `p.folder` no longer a directory → take the clone away as step 10's failure does (:290-296) and `waitFor("gone")`. `writeEpisode` makes `record/` recursively (episode.js:702), and this narrows that window; the rest is a known risk.
  - `waitFor(state)` keeps the pending owed, sets no `problem`, logs once by label, and calls `postOriginalsWaitIfDue(state, …)`. What it writes decides whether the run stays up (filing.js `isOpen`, :790; the loop, :2002-2016):
    - `"gone"`: as `wait` does (originals.js:153): `nextLook: clock() + WAIT_LOOK_MS`, `lookUntil` kept or `clock() + WAIT_LOOK_FOR_MS`. Dropbox may come back within the hour.
    - `"word"`: no `nextLook`, and `lookUntil: clock()`, as filing.js:1430 writes a check that waits on something only a later run can change. The run makes no more looks at it, so a lapsed or missing word never holds the run or keeps the Mac awake. Each run's start looks once (`dueNow`, :1764). Jason's `give` kicks the Mac Studio's agent; another Mac looks at its next import or login (`givenAfter`).
  - A clone that goes through calls `postOriginalsWaitIfDue(null, …)`.
- In `filing.js`, at the run's start after `bringWordDown`: when `!rootGone(root)` and the word is current, `postOriginalsWaitIfDue(null, …)`, so a mark left on `"gone"` or `"word"` while nothing was owed is cleared, and the next outage is told.
- M step 9's `mkdirSync(dirname(to), { recursive: true })` becomes a non-recursive `mkdirSync(join(p.folder, ORIGINALS_FOLDER))`, made only when `p.folder` is a directory. The same goes for `putBack`.
- A release deletes the Mac's copy with no word needed: it uploads nothing. A release's `putBack` is an upload, so it waits like any other. A legacy move owed at a hand-off (a video imported before L3) is an upload, so it waits for the word too.
- Tests may pass `deps.word` (a `readWordSync` result) and `deps.rootGone`. The launch agent passes neither, and checks read both from the disk.

- [ ] **Step 1: Write the failing tests:**
  - `it("waits for Jason's word: no clone, one notice, the pending kept")`, for `none`, `lapsed`, `unread`, `conflicted` and `future`. The notify stand-in is called once over three runs. Then a given word is written, and the next run's start clones and clears `told.originals`.
  - `it("a run with no word ends after one look, and leaves the upload owed")` (on the `local()` world, `word: "none"`): `uneditedFolder` resolves; the word's waiting line is in the log once; the pending is still owed, with no `problem` and no `nextLook`, and `isOpen(p, clock())` is false, so nothing of it held the loop (the import's own late check may still hold the run its 15 minutes, as today). A second run's start looks at it once more.
  - `it("posts one notice when Dropbox is gone before the check, and makes no folder")` (Review Focus 3): `t.root` removed before the check. One `gone` notice, the pending kept owed, no `BRIMM Video`, `Episodes` or `Original files` made, and step 1's `readdirSync` never reached.
  - `it("makes no folder when Dropbox has gone between the look and the clone")` (Review Focus 3): a `rootGone` stand-in turns true after step 1. Nothing is made under `t.root`'s parent, the pending stays owed, and one `gone` notice is posted.
  - `it("takes the clone away when Dropbox goes before the record write")`: `rootGone` turns true after the clone. No record is written, the clone is gone, the pending stays owed.
  - `it("says nothing more when the import has just said Dropbox is gone")`: `told.root` within its hour, so no `gone` notice; the mark is written.
  - `it("clears the mark at a run's start once Dropbox and the word are back")`: a `gone` mark, nothing owed, the root back and the word current: the mark is gone after the run's start, and the next outage posts again.
  - `it("brings the word down once at the run's start")` (Review Focus 4): a placeholder word file (an `isWhole` stand-in false for it) and a `readThrough` stand-in. `readThrough` is called once in the run, and the run goes on when it rejects.
  - `it("a release deletes the Mac's copy while the word has lapsed")`.
  - `it("a put-back waits for the word too")`.
  - `it("the import and its record go on while the word has lapsed")`: a video filed on the `local()` world with a lapsed word has its record in Dropbox and its Ready banner as today; only its `original` pending waits.
  - `access.test.js`: `it("posts once per state, again only after the state changes")`.
- [ ] **Step 2: Run** `cd tool && node --test tests/originals.test.js tests/access.test.js tests/unedited.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test` → `# fail 0`.
- [ ] **Step 5: Commit** tests first, then `Uploads wait for Jason's word and for Dropbox, and say so once`.

### Task 9: "Done when", end to end on a made-up Mac (join)

**Files:** Create `tests/originals-import.test.js`, on the `local()` world of `tests/unedited.test.js:3050`, with a given word.

These tests pin the join, so they are expected to pass at once. A failure is a bug, fixed in this task with its own failing test first.

- [ ] **Step 1: Write the tests:**
  - `it("a session leaves only its recording in Dropbox")` (spec :686-689). The world:
    - A file **not** Zoom-named (a Zoom-named file is held in the drop folder with `ZOOM_HELD`, filing.js:1638-1642, and never imported) whose file name holds `ZZCLIENTZZ` is imported, into a folder whose name holds it too.
    - It is answered `kind … session` with a chosen name holding `ZZCLIENTZZ`. A `ZZCLIENTZZ-meeting.vtt` and a `closed_caption.txt` are staged in its `video/` and listed in its record, as `meetingTranscripts` (teachings.js:92-93) reads them. Its teachings are read with the `claude` stand-in, and an agreement is noted.
    - It is handed off, and the checks run with `uploaded: () => true` and `LATE_CHECK_MS` advanced twice.

    The episode's Dropbox folder then holds exactly `record/`, `final/<label>.brimm-ops.json` and `Original files/<file>`. There is no `.srt`, `.transcript.txt`, `.words.json`, `.principles.*`, `.reel-ideas.txt`, `.vtt`, `closed_caption.txt`, `agreements.txt` and no `poster/`. The Mac's copy is gone, `onlineOnly` was asked once, and no notice or log line holds `ZZCLIENTZZ`.
  - `it("a video answered a session while its upload is owed still goes up, named by its label")` (Review Focus 1): the video is imported with `word: "none"`, so its upload pending is still owed after the run. `kind … session` is answered with a chosen name holding `ZZCLIENTZZ`. The word is then given, and the next run's start clones it into `Original files/<file>`; every notice and log line names its label, and none holds `ZZCLIENTZZ`.
  - `it("every new video's original is in Original files within the run, and noted uploaded")`: a finished video, a raw video, a silent clip and a left-alone video.
  - `it("removes nothing from Dropbox but the documented removals")`: `rmSync`, `unlinkSync` and `rmdirSync` are wrapped by a spy over the whole walk (import, answer, hand-off, checks, a failed record write and a short copy put back). Every call under `t.root` is one of the removals listed in Global Constraints: `cloneIn`'s own failed clone, the move's rollback (:290-296), the hand-off's or the import's existing rollbacks, or `replaceIn`'s delete.
- [ ] **Step 2: Run** `cd tool && node --test tests/originals-import.test.js` → PASS.
- [ ] **Step 3: Commit** `Tests: L3a's done-when on a made-up Mac`.

### Task 10: The rule lines, the docs and L3a's PR

- [ ] **Step 1: Her skill, test first.** `tests/studio.test.js:2106-2113` pins the new sentence (Words draft), in both SKILL.md and SKILL-open.md, and no "after its hand-off Studio copies". Run → FAIL. Edit both lines. Run → PASS.
- [ ] **Step 2: The rule lines** (spec :678-682), in this PR because it makes them true:
  - `decisions.md:16` becomes: "**Records, the hand-off from `final/` and `Original files` go through Dropbox** (Jason, 2026-11-05, …, kept as said; changed by his answer 4 of 2026-12-15: `Original files` from the import)." L3b's PR adds "and a poster per video" and answer 7, when it makes them true.
  - `decisions.md:19` becomes: "**Every recording is copied into the episode's `Original files` in Dropbox at its import, sessions too** (Jason, 2026-12-15 answer 4; 2026-12-16 questions 2(b), 2(e) and 9), while his Dropbox check is current. For a session only the recording goes. The Mac's copy is deleted after the hand-off once Dropbox says it is uploaded, a session's too; on the other Macs a session's original is kept online-only. A footage part's recording goes into its own episode's folder."
  - CLAUDE.md: the Sessions line, and :20's session-start sentence (Words draft).
  - A new `decisions.md` section, "Library L3a (18 Dec 2026)": Claude's calls 1-9 (below), and the two spec corrections.
- [ ] **Step 3: Docs.**
  - `README.md`:
    - :18, `originals.js`'s row: at import, the two stages, and sessions too;
    - :188, "copied in at import";
    - :193 and :209, a session's recording goes;
    - :211, rewritten for the two stages and the word.
  - `data-model.md`:
    - :37, the `original` pending's `stage`;
    - :72 and :102, "at import";
    - `.studio-checks/dropbox-word.json` under Dropbox `BRIMM Video/`;
    - `originals.json` in the support folder.
  - `macs.md:10`, `architecture.md:46` (and `dropbox-word.js`, `library-gate.js` and `under-claude.js` in the module map), `requirements.md:88`, and a dated Changes line.
  - `progress.md`.
  - The spec gets a dated note at the end of 5.10 and in §7 naming the two corrections. The plans §5.2 names (Appendix B) get a dated note.
  - `install.sh:924-928` stays: it speaks of a drop folder in another cloud, which is still true.
- [ ] **Step 4: brimm-operations, in step.** In a worktree of `~/Claude Code/BRIMM operations` on a branch `claude/originals-at-import`, change `docs/guide/brimm-ops-guide.html:547` and `:555` and `app/tests/guide-card.test.js:59` (Words draft; no "poster" yet), run that repo's guide tests, commit, push, and open its PR. It says it merges together with L3a. It is never merged alone.
- [ ] **Step 5: Final checks.**
  - `cd tool && node --test` → `# fail 0`.
  - After the push (Step 6), CI is green (all jobs), and the brimm-operations PR's CI too, before the PR asks for Jason's yes. A flaky job is re-run once and named in the PR.
  - Run `git diff --name-only main... | node -e 'import("./tool/studio-app/ship.js").then(({lockPathsIn})=>{let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(lockPathsIn(s.trim().split("\n"))))})'` → `[ 'tool/studio/SKILL-open.md', 'tool/studio/SKILL.md' ]`.
  - `git diff --name-only main... -- tool/handoff.js tool/handoff-v2.js tool/tests/fixtures/handoff* tool/shared tool/lib.js tool/run.js tool/guide.js tool/guide-note.js` → nothing.
- [ ] **Step 6: Push and open the PR.** The description holds:
  - the pending lines, her skill's sentence, the CLAUDE.md line and the brimm-operations lines, for Jason's word;
  - the lock: her skill changes, so the release needs the lock pass or his `--lock-checked`, and her folder is re-written when the Mac Studio pulls;
  - that no launch agent changes: the code `com.thebrimm.unedited` already runs changes. It reaches the Mac Studio only when the live checkout is pulled, on his yes, while idle;
  - the brimm-operations PR's link, merged in step;
  - that `where.js`'s comments are knowingly stale until L3b (a lock file L3b changes);
  - Jason's open calls (below);
  - known risks (below).
  - Merge only on Jason's yes.

**L3a's known risks** (in the PR, never steps):
- Whether Dropbox's uploaded flag is true promptly for a fresh clone, whether `makeOnlineOnly` frees the disk, and whether another Mac keeps a session's original online-only once asked (question 9).
- Dropbox's AI features and who can open the folders are taken on Jason's word, not checked by code.
- A client's name in a dropped file's name is in Dropbox in the folder's name, and now in `Original files/<file>` too.
- Each import now uploads at once over her connection. It keeps the agent awake (`caffeinate`) for up to about 75 minutes while it waits for the flag (filing.js:794, originals.js:24).
- Her first answer to the card can meet "Its recording is being copied into Dropbox." for the second the clone holds the episode's lock (edit.js:2439). Saying it again works.
- A Dropbox kept on another volume makes `cloneIn` refuse, and the notice says Dropbox didn't keep the copy whole. This is today's behaviour at the hand-off, now at import.
- Until L4c's Delete from Dropbox…, a video dropped by mistake, or a client's request to delete a session's recording, is Jason's to delete by hand in Dropbox.
- A laptop still on the old build during the early release reads a record moved at import as already moved, and owes nothing at its own hand-off. Only the importing Mac hands a video off, and it runs the new build, so this costs nothing in practice.
- On a Mac that did not take a session in, Dropbox may bring its original down whole, and `keepOthersOnline` asks for it to be online-only only at that Mac's next run: its next import or login, perhaps days later. Accepted under question 9's wording ("kept online-only"), which names no time.
- The agent now writes a record revision (M step 10) within minutes of the import, while she may be answering its card. A command of hers that read rev 1 before the move took the lock meets `CHANGED` and says "Nothing was written: this episode changed on the other Mac: open it again." (edit.js:2418), which names the other Mac though the writer was this Mac's agent. Saying it again works.
- From the release until Jason gives the word, nothing goes up on any Mac, and the hand-off move of a video imported before L3, which today goes at once, waits for the word too. The Macs keep those recordings until then.
- If Dropbox signs out in the moment between the last `rootGone` and the record write of M step 10, `writeEpisode`'s recursive `mkdirSync` (episode.js:702) can make `BRIMM Video/Episodes/<folder>/record`. Today this window is at the hand-off only; L3a opens it at every import. episode.js is not edited.

---

# L3b: posters, and the tile

### Task 11: The poster's place and its pure rules (lane 0′)

**Files:**
- Modify `tool/where.js`:
  - `export const POSTER_FOLDER = "poster"`;
  - `DROPBOX_FOLDERS` (:18) gains it;
  - the header (:1-5) and the comments at :14-17 say "at import", and name the poster.
- Create `tool/posters.js` (its pure part).
- Tests: `tests/where.test.js:38-51` and `tests/posters.test.js`.

**Interfaces (Produces):**
- `posterRel(record)` = `` `poster/${record.id}.jpg` ``: named by id, never by a file's name. `posterPath(folder, record)` = `join(folder, posterRel(record))`.
- `posterArgs(video, out, seconds) -> string[]` =
  ```
  ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", String(at), "-i", video,
   "-frames:v", "1", "-an", "-map_metadata", "-1", "-vf", "scale=288:-2", "-q:v", "5", out]
  ```
  `at` is `Math.min(5, seconds / 3)`, rounded to 0.1, and 0 when the length is unknown.
- `posterAllowed({ folder, record, links }) -> boolean`. It asks the library's own hold rule, so the poster and the row cannot disagree. It is true only when:
  - `!isLibraryGated(record, { held: hold.held || hold.unsure, part: isPart(record) })`, where `hold = sessionHoldOf({ records: [record], newer: null, folder, linked: () => links })` (duplicates.js:59, the rule `episodeAt` gives the library row, edit.js:690-692). `unsure` fails closed while a folder is arriving (`links.skipped`);
  - and, wider than the row (Claude's call 15), `!matchedSession(links, record, { folder })` (finish.js:382): a video whose import found a session's words in it gets no poster, though the window shows its title;
  - `record.video?.file`, and `record.answer?.came !== "sound"` (a sound-only recording has no picture; an ffmpeg that fails on one gives no poster either);
  - `keptOnAMac(record)`.
  - A plan's own record (no video) is never allowed.
  - `posters.js` imports `duplicates.js` (a leaf: episode.js, gate.js, dropbox.js, settings.js, drop-key.js) and `library-gate.js`, never `library.js`.
- `arrivingFolders(root, { whole }) -> Set<string>`: the Episodes names any of whose record files (`duplicates.js recordFilesIn`) are not whole. These are passed as `linksOf`'s `skip`.

- [ ] **Step 1: Write the failing tests:**
  - `where.test.js`: `filePlace(local, "poster/e-1.jpg") === "dropbox"`, and `"posters/x.jpg"` stays `"local"` (as `finals/` does at :51).
  - `posters.test.js`: `posterArgs` exactly as above for 42 s (at 5) and 9 s (at 3).
  - `posters.test.js`: `posterAllowed` is false for unanswered, left alone, a part, a session, a cleared session, held beside, matched, a folder arriving, and a plan with no video. It is true for a finished, a raw and a short video.
  - `posters.test.js`: `it("agrees with the library row on every video but a matched one")`: over the same world's videos kept on a Mac, with a picture, `posterAllowed` is true exactly where `isLibraryGated` with `sessionHoldOf`'s `held || unsure` is false, apart from the matched video.
  - `posters.test.js`: `it("carries no metadata")`, `{ skip: !ffmpeg }`: ffmpeg makes a 1-second clip with `-metadata location=ZZCLIENTZZ`, `posterArgs` makes the JPEG, and `ffprobe -show_format -show_streams` of it holds no `ZZCLIENTZZ` and no `location`.
- [ ] **Step 2: Run** `cd tool && node --test tests/where.test.js tests/posters.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `poster/ is in Dropbox; a poster's path, frame and gate`.

### Task 12: Making a poster (lane C)

**Files:**
- Modify:
  - `tool/posters.js` (`owePoster`, `checkPoster`, `makePosterNow`, `owePostersMissing`, `dropPosterFiles`);
  - `tool/filing.js` (`PENDING_KINDS` :673 gains `"poster"`; `CHECKS.poster = checkPoster` beside :1518; run start, after `oweMissing`);
  - `tool/edit.js` (`answerKind`'s non-session path, after the write is confirmed, near :5728-5752);
  - `tool/originals.js` (the release, before step 9's delete).
- Test: `tests/posters.test.js`.

**Interfaces:**
- Consumes Task 11 (posters.js); `wordCurrent` and `readWordSync` (dropbox-word.js, Task 6); `postOriginalsWaitIfDue` (access.js, Task 8).
- Produces:
  - `owePoster(ctx, { folder, name, record }) -> { owed: boolean }`. It writes `{ version: 1, kind: "poster", id, name, folder, root, machine, label, owed: true, entries: [], work: null, lastCopy: ctx.now() }` when `posterAllowed` holds and no poster is there.
  - `makePosterNow({ p, record, deps }) -> { made: string } | "wait" | "no"`.
    - **Where it reads from:** the Mac's own copy only, `join(episodeFilesFolder(home, p.name), record.video.file)`, when `isWhole` holds. It never uses `recordingAt`'s fall-back to Original files (where.js:81-89). Otherwise it gives `"no"`, and ffmpeg is never called.
    - **The gates:** `rootGone` → `"wait"` with notice `"gone"`; the word not current → `"wait"` with notice `"word"`. Each waits as Task 8's `waitFor` does for that state.
    - **The write:** ffmpeg (`deps.tools.ffmpeg`, `spawnSync`, a 60 s timeout) writes into `work = runsFolder(home)/poster-<pid>-<time>/`, as `<id>.jpg` (named so `clearRuns`' pattern, filing.js:2060, matches it). Then `poster/` is made alone, non-recursively, and the JPEG goes in with `cloneIn` to `posterPath`. A file already there is left alone. `made` is the `work` folder.
  - `dropPosterFiles(folder, record, { home, log })`:
    - It `lstat`s `<folder>/poster/<id>.jpg`, and removes it only when it is a plain file (never a link).
    - It removes each `(conflicted copy)` file in that `poster/`, `rmdirSync`s `poster/` when it is empty, and removes this Mac's `poster/<id>.json` pending and its `work` folder.
    - It logs by label. It never throws.
  - `checkPoster(p, deps)` runs under the episode's lock (`takeEpisodeLock`, as originals.js:246-249 takes it).
    - At the top: `rootGone(p.root)` → wait as `"gone"` (as Task 8's `checkOriginal`).
    - Owed: read the record. When `!posterAllowed`, put the pending away. Otherwise `makePosterNow`. On `made`: ask `posterAllowed` again with a fresh `linksOf(p.root)`, since a session mark may have come while ffmpeg ran (Review Focus 5); when false, `dropPosterFiles`; otherwise write `owed: false`, `work: <made>`, `entries: [{ from: <work>/<id>.jpg, to, bytes }]`. The pending's `work` keeps the folder from `clearRuns` while it is needed.
    - Not owed (15 minutes on): ask `posterAllowed` first; when false, `dropPosterFiles`. Otherwise a missing poster is put back with `cloneIn`, and a short one with `replaceIn` (removal kind 1: Studio's own poster at its own path). Then put away, and remove the `work` folder.
  - `owePostersMissing({ episode, clock, log }) -> { owed: string[] }`: at the run's start, on the keeping Mac, it owes a poster for each record where `posterAllowed` holds, the Mac's copy is whole, and there is no poster and no pending.
- Triggers:
  1. `answerKind`, a kind that is not session, after its write: `owePoster` and `askAgent` (filing.js:808).
  2. The run's start: `owePostersMissing`.
  3. A release, just before step 9 deletes the Mac's copy: when `posterAllowed` holds and there is no poster, `makePosterNow` runs once. A `"wait"` or a failure is logged, and the release goes on: a poster is never worth keeping a recording for.
- Never at import: `unedited.js` owes no poster.

- [ ] **Step 1: Write the failing tests:**
  - `it("makes a poster for an answered video from the Mac's own copy")`;
  - `it("never makes one at import")`;
  - `it("never makes one from an online-only file")`: `isWhole` is false, and an ffmpeg stub fails the test if it is called;
  - `it("waits for the word and for Dropbox, with one notice")`;
  - `it("makes the poster before the release deletes the Mac's copy")`;
  - `it("puts back a missing poster, and a short one")`;
  - `it("its work folder is kept while owed, and cleared after")`: `clearRuns` with the run dead keeps `poster-<pid>-<time>` while the pending names it, and clears it once the pending is put away;
  - `it("dropPosterFiles removes only a plain poster file, its conflicted copies and its own pending")`, with a link at `poster/<id>.jpg` left alone;
  - `it("names nothing but the label")`, with the sentinel;
  - `it("lists no poster in the record")`: `record.files` never holds `poster/`, and no record is written by the poster check.
- [ ] **Step 2: Run** `cd tool && node --test tests/posters.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/posters.test.js tests/originals.test.js tests/filing.test.js tests/edit-kind*.test.js` → PASS. Then `cd tool && node --test` → `# fail 0`.
- [ ] **Step 5: Commit** tests first, then `A poster per answered video, from the Mac's own copy, under Jason's word`.

### Task 13: A poster goes when its video becomes a session (lane C)

**Files:**
- Modify:
  - `tool/posters.js` (`dropPosters`, `sweepPosters`);
  - `tool/finish.js` (`linksOf` gains `matchedBy(id)`);
  - `tool/edit.js` (answerKind's session branch, :5681, before `hideNames` at :5694);
  - `tool/filing.js` (run start).
- Test: create `tests/posters-sessions.test.js`.

**Where a session mark is made, and what each needs.**
- `kind … session`, with or without `--version-of`, goes through answerKind's session branch (:5681-5701); a session's link reaches its versions there. That branch calls `dropPosters`.
- A non-session `--version-of` into a set that holds a session is refused (`SESSION_TARGET`, :5318; `heldAnswer`, :5325), so it never needs one.
- `emptyRevisionAgain` (:6132-6153, `kind … session --again`) works on a record that is a session already, whose posters went when it was marked; it needs no call.
- `noteSessionsAfterAll` (:723) is not hooked: it runs on every read (`episodes`, `status`, `guide`, findEpisode), so a delete there would make reads delete files in Dropbox, and it fires only for records with `session.emptyRevision`. The run's `sweepPosters` is the catch-all.
- Only the keeping Mac can mark its video (where.js:6; a version never spans two Macs, edit.js:5315-5317), so the race that matters is on one Mac, which Task 12's second `posterAllowed` closes.

**Interfaces:**
- Consumes `dropPosterFiles`, `posterAllowed` (posters.js, Tasks 11-12).
- `matchedBy(id) -> [{ folder, record }]`: the episodes whose `answer.match` is `id`.
- `dropPosters(ctx, links, { folder, record })`: `dropPosterFiles` for the record, for each of `links.besideOf(record, folder)`, and for each of `links.matchedBy(id)` for those ids.
- `sweepPosters({ episode, log }) -> { dropped: number }`: at the start of every Mac's run. For each Episodes folder with a `poster/`:
  - it drops the poster when `!posterAllowed`;
  - it drops every conflicted copy in `poster/` (so `writeEpisode`'s CONFLICTED, episode.js:694, never holds for longer than one run).
  - It reads records only when whole. A folder still arriving is skipped and looked at next run, since its poster is already hidden by the library's gate.

- [ ] **Step 1: Write the failing tests:**
  - `it("kind session deletes the poster at once")`;
  - `it("deletes the posters of its other versions and of a video whose words matched it")`;
  - `it("a session answered with --version-of a non-session video deletes that video's poster")`;
  - `it("a poster left by a session mark the branch missed is gone after any Mac's next run")`: the mark written straight into the record, then `sweepPosters`;
  - `it("a session mark made while the poster was being made: the poster is deleted, not kept")` (Review Focus 5): the mark is written from the ffmpeg stand-in, after `posterAllowed`'s first look. After `checkPoster`, there is no `poster/<id>.jpg`, no pending and no work folder;
  - `it("the late check never puts back a poster of a video now gated, and deletes it")`;
  - `it("a conflicted copy in poster/ is gone after one run")`;
  - `it("removes nothing in Dropbox but poster files")`: a spy over `rmSync`, `unlinkSync` and `rmdirSync` across every test in this file sees only paths under `<episode>/poster/`.
- [ ] **Step 2: Run** `cd tool && node --test tests/posters-sessions.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/posters*.test.js tests/edit-session-mark.test.js tests/finish*.test.js` → PASS. Then `cd tool && node --test` → `# fail 0`.
- [ ] **Step 5: Commit** tests first, then `A poster is deleted the moment its video becomes a session`.

### Task 14: The library sends a poster only for a non-gated row (lane D)

**Files:**
- Modify:
  - `tool/library.js` (ROLES :370-378: `{ id: "poster", words: "Poster" }` after `record`; the comment at :369);
  - `tool/edit.js` (`libraryRow` :7323-7390, `ownRow` :7591-7619, `libraryDetails` :7440-7490);
  - `library-words.json` (`engine`, `pending`).
- Tests: `tests/edit-library.test.js`, `tests/library.test.js`, and the fixture pins again: `tests/duplicates.test.js:411-415` (the keys, with `pending` holding "Poster") and `tests/studio-app-library.test.js:511-512`.

**Interfaces:**
- Consumes `posterPath` (Task 11).
- Produces a row field, `poster: string | null`.
  - It is the absolute `posterPath` only when the row is not gated (`!gated && !drop && record.video`), and a `statSync` (never a read and never the flags spawn) shows `isFile()`, `blocks * 512 >= size` and `size <= 524288`.
  - Otherwise it is null. `tileOf` does not change, and `library: 1` stays (the field is additive).
- In `libraryDetails`, a FILES row `poster` is added for a non-gated row only when the poster file is there (a `statSync` with `throwIfNoEntry: false`). It is built from that one stat by the blocks-only rule (`cloud` = `blocks * 512 < size`), with `place: "dropbox"` and its size, and not through `row()`/`wholeAt` (edit.js:7461-7484), which would ask `ctx.isWhole` and spawn `/usr/bin/stat` for a placeholder (dropbox.js:130-142). No poster, no row: a video handed off before L3b (call 12) never shows a "Missing" Poster row, and the `files` of existing rows that tests `deepEqual` do not change. An other-Mac video's details (`otherMacDetails`) get the same row by the same rule.

- [ ] **Step 1: Write the failing tests:**
  - `it("sends a poster's path for a non-gated row whose poster is whole")`;
  - `it("never sends one for a gated row")`: the sentinel world with a `poster/<id>.jpg` written beside every gated record. Every gated row's `poster` is null, and `ZZCLIENTZZ` appears nowhere in the line;
  - `it("sends none for a placeholder poster, with no spawn")`: 300 made-up posters with `blocks: 0` through a `stat` stand-in, a `spawn` stub and an `isWhole` stub that each fail the test, across both the line and each row's details, and the CI time bound of L1's speed test;
  - `it("adds a Poster row only when the poster is there")`: a non-gated row with no poster has today's `files` exactly;
  - `library.test.js`: ROLES' order, and "Poster" is in the fixture;
  - the read-only test (spec :779) still passes with posters present.
- [ ] **Step 2: Run** `cd tool && node --test tests/edit-library*.test.js tests/library.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `The library sends a poster only for a row it does not gate`.

### Task 15: The tile shows the poster (lane D)

**Files:**
- Modify:
  - `Sources/Library.swift` (`LibraryRow.poster: String?`, read in the row reader :464-505; `allowedPoster`);
  - `Sources/LibraryViews.swift` (`Tile` :474-485);
  - `Check/main.swift` (`library` prints `poster: yes|no`, never the path);
  - `dev/fake-library.mjs` (a `posters` scenario).
- Create `Sources/PosterImages.swift`.
- Tests: `tests/studio-app-library.test.js`, `tests/studio-app-fake-library.test.js`, `tests/studio-app-brand.test.js` (`VIEWS`, :29, gains `"PosterImages.swift"`: the bans are applied through that list, so this is the first failing test, as spec :794 asks of a new view file).

**Interfaces:**
- `func allowedPoster(_ path: String, id: String, episodes: String) -> Bool`. It is Foundation-only, in `Library.swift`. It is true only when:
  - the path is absolute and has no `..`;
  - it is under `episodes`, the Episodes folder the line's `watch` names;
  - its last two parts are `poster` and `<id>.jpg`;
  - `lstat` says it is a plain file, not a link.
- The row reader sets `poster` only when `gated == false` and `allowedPoster` holds. `LibraryRow.words` (:358-370) never holds it.
- `PosterImages.swift`:
  - an `@MainActor final class PosterImages: ObservableObject`, a cache keyed by path, size and modification time;
  - `func image(for row: LibraryRow) -> NSImage?`;
  - it loads on a background queue, after a `stat` whose `st_flags & SF_DATALESS` (0x40000000) is 0, with `CGImageSourceCreateThumbnailAtIndex` (max 176 px). Any failure gives nil.
- `Tile(tile:poster:chosen:)`:
  - with an image: `Image(nsImage:).resizable().scaledToFill().frame(width: 72, height: 44).clipped().accessibilityHidden(true)`;
  - otherwise today's text tile. There is no radius.

- [ ] **Step 1: Write the failing tests** (`studio-check` fixtures):
  - a non-gated row with an allowed path → `poster: yes`;
  - a gated row with a path → `poster: no`;
  - refusals for a path outside Episodes, a wrong id, `..`, and a link;
  - the path never appears in `studio-check library`'s output;
  - `studio-app-brand.test.js`: `VIEWS` holds `PosterImages.swift`, so its bans fail while the file is missing, and hold once it is written;
  - the fake `posters` scenario has a gated row with a poster file present, and shows the plain tile.
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-library.test.js tests/studio-app-fake-library.test.js tests/studio-app-brand.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd tool && node --test tests/studio-app-*.test.js` → PASS, and the typecheck is clean on the Mac Studio.
- [ ] **Step 5: Commit** tests first, then `The tile shows a poster, never a gated row's`.

### Task 16: Pictures, docs and L3b's PR (join)

- [ ] **Step 1: Join** C, then D, into `claude/library-l3b`, with `cd tool && node --test` → `# fail 0` after each. Once L3a has merged, rebase `claude/library-l3b` onto `main`. In `library-words.json`, `status` takes L3a's approved date and `pending` holds only L3b's "Poster"; `library.test.js:151`, `duplicates.test.js:411-415` and `studio-app-library.test.js:511-512` follow. Run the whole suite again.
- [ ] **Step 2: Pictures.** Build the stand-in on the Mac Studio as L2's Task 17 did (`build-app.sh … --fake-engine`, into the scratchpad). Use the `posters` scenario, in light and dark.
  - Check the pictures: posters show on non-gated rows; gated rows show "?" or "S"; there is no `ZZCLIENTZZ`; corners are square.
  - Check the log: `log show --last 15m --predicate 'subsystem == "com.thebrimm.video-studio" AND category == "library"'` shows no path.
  - Record counts, never names. Move the stand-in to the Trash, and clear `$TMPDIR/brimm-fake-engine/`.
- [ ] **Step 3: Docs.**
  - `data-model.md`: `poster/<id>.jpg` in the episode folder (not listed in `files`), and the `poster/` pending.
  - `architecture.md`: `posters.js` and `PosterImages.swift`.
  - `decisions.md`: an "L3b" heading with calls 10-17; and :16 gains "and a poster per video" and answer 7, which L3b makes true.
  - `progress.md`.
  - brimm-operations, in step: a second small PR, on a branch `claude/posters`, changes `brimm-ops-guide.html:555` to name the poster (Words draft, L3b), runs that repo's guide tests, and says it merges together with L3b.
- [ ] **Step 4: Final checks.**
  - `cd tool && node --test` → `# fail 0`.
  - `lockPathsIn` of `git diff --name-only main...` (after the rebase) → `[ 'tool/where.js' ]`.
  - The contract files are unchanged, as in Task 10.
  - After the push (Step 5), CI is green (all jobs), and the second brimm-operations PR's too, before the PR asks for Jason's yes.
- [ ] **Step 5: Push and open the PR**, with:
  - "Poster", the decisions.md:16 line and the brimm-operations :555 line, for Jason's word;
  - the second brimm-operations PR's link, merged in step;
  - the lock (`where.js`);
  - no launch agent changed;
  - the pictures' findings;
  - known risks:
    - posters may rarely show on a laptop where Dropbox keeps `poster/` online-only;
    - a poster lives in Dropbox's deleted files for Dropbox's own period after it is deleted;
    - a video marked a session on another Mac keeps its poster in Dropbox until some Mac's next run, though the library hides it at once;
    - a video handed off before L3b, or whose Mac copy is gone, never gets a poster;
    - whether reading a Dropbox file from the app's own process brings a macOS privacy question.
  - Merge only on Jason's yes.

### Task 17: The release, and Jason's word (after both PRs merge, each step on his separate yes)

- [ ] **Step 1: The release** by `ship.sh`, as CLAUDE.md:20 says. Its ask says:
  - originals at import and posters;
  - no launch agent added or changed;
  - the lock changes (her skill, `where.js`), so it needs the lock pass or his `--lock-checked`;
  - both brimm-operations guide PRs merged in step;
  - uploads wait on every Mac until Jason's word is given.
- [ ] **Step 2: The Mac Studio**, while idle:
  - pull the live checkout to `origin/main`;
  - re-write her folder (her skill changed);
  - run `fleet.js` and `node tool/kit-check.js`, and say the Dropbox note's one line.
- [ ] **Step 3: Jason's word, the one person step.** It is added to Jason's By-Hand List artifact, with a place for his result. After he has turned Dropbox's AI features off and checked who can open BRIMM Video, he runs this himself in Terminal on the Mac Studio. Claude never runs it.
  ```
  cd ~/"Claude Code/brimm-video-studio" && node tool/dropbox-word.js give --ai-off --only-sallie-and-jason
  ```
  He renews it by the same command every 90 days. `fleet.js` says when it is 14 days from lapsing. Claude reads his result with `node tool/dropbox-word.js show`, and records only the state and the date.

---

## Claude's calls in this plan, for Jason to overturn

1. **No backfill.** Only videos imported after L3 reaches a Mac go up at import. Each Mac notes when that was (`originals.json` `from`). Recordings already on a Mac stay there until their hand-off, as today, and then go, by the hand-off rule: an old session handed off after L3 goes up at its hand-off too, a session's copy being handled "the same way" (spec :665). A session handed off before L3, whose recording never moved, is never owed by the run's catch-up. (Open call A.)
2. **The word lives once, in Dropbox,** at `BRIMM Video/.studio-checks/dropbox-word.json`, read by every Mac. One renewal covers all three Macs, and Sallie's laptop needs nothing. A placeholder is brought down once a run, and anything unclear reads as not given. (Open call B.)
3. **Jason gives the word himself.** `dropbox-word.js` refuses under Claude, so the record is his own act, never a chat's. It is outside `edit.js`, so her chat can't run it.
4. **One notice per state**, never repeated while the state lasts, and no guide line. The import's own "folder gone" notice keeps its hourly rule, and the originals' "gone" notice is not posted while that one is within its hour. A check waiting on the word never holds the run or keeps the Mac awake: it is looked at once at each run's start, and `give` kicks the Mac Studio's agent.
5. **Label-only names** for every originals and poster line, the notices included, even for videos that are not gated. An answered video's notice now names its label, not its title.
6. **The upload never deletes.** The release is the only stage that deletes. A pending written before L3 is a release, so an old build's pending keeps today's meaning.
7. **An uploaded note** (`originals.json`) is kept for L4's Trash and Delete from Dropbox… and the library. Nothing is added to the record, so the record stays layout 6.
8. **Question 9's online-only** is asked only for sessions and videos held beside one. Other videos' originals on other Macs are left as Dropbox keeps them. (Open call C.)
9. **`install.sh`'s cloud warning stays as it is.** It is about a drop folder in another cloud, and stays true.
10. **Posters are not listed in the record,** so no record write, claim or `fileProblems` entry ever comes from a poster. Whether one is there is a `stat`.
11. **A poster is named by the video's id** (`poster/<id>.jpg`), never by a file's name. It is 288 px wide, taken at the third of the first 15 seconds, with no metadata.
12. **The first poster is owed at the answer,** caught up at each run's start, and made just before a release deletes the Mac's copy. A video handed off before L3b keeps a plain tile.
13. **Every Mac may delete a gated video's poster.** Only the keeping Mac makes one.
14. **A poster's path is sent only when the file is whole on this Mac,** judged by blocks alone with no spawn. A placeholder shows the plain tile. The Poster FILES row appears only when the poster is there.
15. **No poster for a video whose words matched a session** (`matchedSession`), though the library row, by 5.1's rule, shows it ungated with its title. The poster otherwise follows the row's own hold rule (`sessionHoldOf`). Its effect: such a video keeps a plain tile. The one-app plan's §3.8 names matched videos; spec 5.10's "by 5.1's rule" does not. (L3b.)
16. **Studio deletes a Dropbox conflicted copy of a poster** under `<episode>/poster/`, at once and at every run's sweep, so a conflict never lingers. Neither spec 5.10 nor question 11 names this removal. (L3b.)
17. **A short poster is replaced** with `replaceIn` (delete, then clone), as a short original is; a missing one is cloned back. (L3b.)

## Jason's open calls (asked in L3a's PR)

**Answered 18 Dec 2026 (Jason, in chat):** A, at their hand-off (the default); B, one file in Dropbox (the default); C, sessions only (the default); build agent per task, in lanes. D and E stand as written and are said again in each PR and at the release.

- **A. Backfill.** Should recordings imported before L3, sessions among them, go up now? The default is no: they go at their hand-off, as today's videos do, and from L3 an old session goes at its hand-off too (call 1). Say if an old session should instead stay on the Mac after its hand-off.
- **B. Where the word lives.** One file in Dropbox (the default), or a per-Mac setting like the training gate, which means a write on each Mac every 90 days?
- **C. Online-only on the other Macs.** Only sessions (the default), or every video's original?
- **D. brimm-operations' guide.** Its two lines and one test change in step with L3a, and :555 names the poster in step with L3b (Words draft). The spec said none would.
- **E. The lock.** The release needs his lock pass on the MacBook, or `--lock-checked`.

---

## Appendix B: the one-app plan's L3 sections, summarised

The spec cites these from the one-app plan v2.1 of 15 Dec, which lives only in a session's scratchpad and the artifact "One app for Sallie". They are summarised here so the plan can be read on its own.

- **§3.14, originals at import, sessions too (answer 4).**
  - **When:** as soon as the import has its own whole copy and the record is written, the agent clones the recording into `Original files` through `dropbox.js`, and checks it 15 minutes later. It never makes BRIMM Video's folder. When Dropbox is signed out or has moved, the recording stays and one notice says so.
  - **The Mac's copy** stays for editing, and is deleted at the hand-off once uploaded.
  - **For a session only the recording goes.**
  - **What changes:** `originals.js` stops passing over everything `asSession` holds (:39-54) and stops waiting for the hand-off (finish.js:1151, :1658 in its numbering). Its session words go (:4, :27-31, :199, :221, :227, :269, :373). Her skill's line changes.
  - **The "who can open" check:** it proposed a code check, which Jason replaced on 16 Dec with his recorded word (spec :42).
  - **The cloud warning** still holds for other clouds.
- **§3.8, posters.**
  - One small JPEG per video, in its Dropbox folder, made by the keeping Mac from its own copy with the import's ffmpeg, through `dropbox.js`.
  - Only for a video the gate does not hold: never for unanswered, left-alone, part, held-beside, matched or session videos, and never at import or from an online-only file.
  - It is deleted at once if the video becomes a session or held. Dropbox keeps deleted files 30, 180 or 365 days, by plan.
- **§5.1(a)/(b), the rule lines.**
  - (a) decisions.md:16, requirements.md:88, data-model.md, macs.md:10, architecture.md:46, README.md:18 and :211, where.js, finish.js's owes, filing.js's run start, and brimm-ops-guide.html:548 and :556.
  - (b) decisions.md:19, requirements.md:32 (stays: never to an outside tool), :88, :108, originals.js's session words, edit.js's `episodes` line, SKILL.md and SKILL-open.md, README.md:209 and :211, install.sh:924-928, and brimm-ops-guide.html:548.
  - Add one CLAUDE.md Sessions line.
- **§5.2, records kept as written, each with a dated note:**
  - `docs/superpowers/plans/2026-11-06-local-working-folder-plan.md` (:55, :138, :1705, :1886);
  - `docs/superpowers/specs/2026-11-06-move-app-folder-pickers-design.md:39`;
  - `docs/superpowers/specs/2026-10-26-claude-video-editing-architecture.md:456`.
- **§7, L3's done-when:** every new video's original is in `Original files` within minutes and uploaded, a session's too; no poster for any video the gate names by its label; nothing else of a session in Dropbox.
- **§8.1, risks:**
  - who can reach the Dropbox (a team account of two);
  - a shared folder above BRIMM Video;
  - Dropbox's AI and transcripts;
  - deleting is not at once;
  - a mistaken drop stays in Dropbox until L4;
  - copies left behind by Copy;
  - every Mac holding every session unless kept online-only;
  - client consent for cloud storage (Sallie's clients know sessions are recorded);
  - names in Dropbox;
  - upload size on her connection.

# The library window, step L4b (Free up space, Copy to…, Download, Keep in the cloud only, Move to Trash…): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From the library window, Sallie can give this Mac its room back, save a copy of a video where she likes, bring an original down from Dropbox or send it back to the cloud, and put a finished video's working files in the Trash. None of it can lose a recording's only copy.

**Architecture:** Free up space is a plain row button over `edit.js free`. The other four are three new scripts, `tool/cloud.js`, `tool/copyout.js` and `tool/trash.js`, which only the app starts, over `AddClient` as it starts `add.js`: one JSON line in, JSON lines out, refused under Claude. They share one small module, `tool/app-only.js`. The engine offers a button that names a dialog or job (`do: "files"`), never a command line. What went to the Trash is noted on this Mac beside `originals.json`, not in the record.

**Tech Stack:** Node 22+ with `node:test`, no npm packages; Swift 5, macOS 13 floor.

**Spec:** `docs/superpowers/specs/2026-12-16-library-window-design.md`: 5.11, 5.1 (:254-255), 5.4 (:418), section 6 "L4", section 7, section 10 (calls 10 and 13), Appendix A. Not here: Delete from Dropbox… (L4c). Code is cited at main `41b9c081`; run `git grep` for the names if lines have moved.

## Two pull requests

| | Holds | Tasks |
|---|---|---|
| **L4b-1**, first | Free up space, Copy to…, Download, Keep in the cloud only | 1-8 |
| **L4b-2** | Move to Trash… | 9-13 |

The seam: `trash.js`, `trash-note.js`, the "In the Trash" place and the sheet are only in L4b-2. L4b-1 goes first because it adds no new way to remove a file, it builds what the Trash stands on (`app-only.js`, the `files` action, the child in the window), and Download must be there before the Trash can leave a recording in Dropbox alone. L4a, L4b-1 and L4b-2 can share one release.

## Where the spec is wrong, put right here

Each gets a dated note in the spec (Tasks 8 and 13).

- **"No lock pass" (section 7).** Both pull requests change `tool/studio/SKILL.md` and `SKILL-open.md`, which are lock files. The promotion needs Jason's lock pass or `--lock-checked`; L4a's need covers both if they ship together. No other lock file changes: `gate.js`, `dropbox.js`, `where.js`, `settings.js` and `episode.js` are only imported.
- **Download and Keep in the cloud only cannot be row commands.** `AppModel.runAllowed` ends a command at 600 s, reads only its last line, and blocks every other row button. They run in `cloud.js` through `AddClient`. So :418's "started by the window's own dialogs, never from a row" becomes "never with a command line a row gives".
- **Copy to… sits on a file's row, not at the foot (:254).** There are two files it can copy, so on the file's own row there is nothing more to ask.
- **"A free name in ~/.Trash" cannot be looked for.** macOS shields the Trash (`take-over-copies.js:147`), and a rename replaces a file already there without a word. So the files go in one folder, renamed whole: a folder's rename fails on a folder that holds anything (`ENOTEMPTY`), and the next name is tried.
- **The Trash's list includes files a new hand-off needs.** `finish.js` (about :1498-1516) needs `<stem>.srt` and, for a finished video, `reels.json`. See `words` below.
- **`free` could lose the only copy of a render.** It deletes each project's `renders/` for good, and once a video has been handed off it never looks inside (free.js `handedOffForSure`). A video she edits again after a hand-off can have a new render there and nowhere else. A typed command her skill never runs becomes one click, so Task 1 adds a refusal.
- **Keep in the cloud only waits for the Mac's own copy to be gone** (5.11 gives no condition). See `cloudwhen` below.

## Decisions for Jason

Each has a default, which the plan is written to.

| Key | Question | Default |
|---|---|---|
| `words` | Take the captions, transcripts, cut plan, notes and Reel list too? | Only from an **archived** video. A handed-off video that is not archived keeps them, so she can still hand off a new version. |
| `archivedtrash` | L4a says an archived video takes no command, and its Mac copy stays. May Move to Trash… take it? | Yes. L4a's rule stops her chat and Studio's **automatic** release. `trash.js` is not a chat command, changes no record, and acts only on her click in a dialog that lists what goes. |
| `only` | When the recording's only copy is on this Mac, refuse everything or only the recording? | Everything, as the spec says. A video made from a plan has its joined recording only here, so it is always refused. |
| `gated` | Which buttons do sessions and other private videos get? | Move to Trash… only, named by the label. Not Free up space, Copy to…, Download or Keep in the cloud only, as they have no Show in Finder. Another Mac's session is kept online only anyway (L3a). |
| `archivedfiles` | Which work on an archived video? | Copy to…, Download, Keep in the cloud only and Move to Trash…: none changes the video. Free up space does not, since the gate refuses `free` until she unarchives. |
| `othermac` | Any of them for a video another Mac took in? | No. |
| `unarchive` | May a video whose files are in the Trash be unarchived? | Yes. Its rows still read "In the Trash". The dialog warns her first. |
| `cloudwhen` | Offer Keep in the cloud only while this Mac still has its own copy of the recording? | No. Studio may still compare the two, and little room would come back. So before the hand-off, or on an archived video, an original she downloaded may stay here a while. |
| `overwrite` | May Copy to… put its finished copy in place with a hard link, as he allowed Add on 18 Dec 2026? | Yes. A rename would write over a file of hers that took the name in that instant; a link refuses. A disk with no hard links (many USB drives) still gets the rename. If he says no, every copy is renamed in and the small risk is written down. |
| `mark` | Where is "In the Trash" remembered? | In a note on this Mac. It means "was put there"; Studio does not look whether she emptied the Trash. |
| `freeask` | Should Free up space ask first? | No. Studio makes the video for HyperFrames again. What HyperFrames rendered is deleted for good, and Studio can't make it again, so `free` now refuses when a render may be the only copy (Task 1). Older drafts go without a question. |
| `chat` | What does Claude say to "free up space" and "put it in the Trash"? | It points to the window. "Delete a video" stays "That isn't ready yet. Ask Jason." until L4c. |
| `reels` | Which file does Copy to… take from a hand-off? | The main video alone. |
| words | The lines under "Words for Jason's approval" | As drafted |

## Global Constraints

- Work in a worktree on `claude/library-l4b` (L4b-2 on `claude/library-l4b-trash`, cut from it). Never in `~/Claude Code/brimm-video-studio`. Never read a `.env` file.
- A failing test first, then the code. Whole suite before each pull request: `cd tool && node --test` (about 4 minutes).
- Nothing is pushed, merged, installed or released without Jason's yes for that step.
- **Only what is here is removed, and only so:** Move to Trash… renames, never unlinks. Keep in the cloud only calls `makeOnlineOnly` and nothing else. `cloud.js` contains no `rm`, `unlink` or `rename`. `copyout.js` removes only its own half-made folder and the copy in it. Free up space is today's `free` with one refusal more (Task 1).
- **A check that cannot tell refuses.** `null` from `uploadedOf`, `hyperFramesRunning` or the process table, a record that is unreadable or not the newest, an unreadable pending or note, or a path that will not resolve, is a no.
- No reply, event, log line, error or dialog holds a path, a file's name, an error's message, or the reader's or helper's own text. A video is named by `library.js` `nameOf`; in logs by `originals.js` `nameIn`.
- Tests use the made-up homes of `tests/episodes.js`, `library-world.js`, `local-world.js` and `add-world.js`. They name no client (the marker is `ZZCLIENTZZ`), run no real `claude`, HyperFrames, HeyGen, `pgrep`, Dropbox helper or signal handler, and never touch the real `~/.Trash`, a drop folder or Dropbox.
- The record, `final/`, `history/`, `record/`, `madeBy`, the hand-off files, their fixtures and `tests/contract.test.js` do not change. No launch agent changes.
- Every word she reads is in `tests/fixtures/library-words.json`. New lines are also in `pending` until Jason approves them.

## Words for Jason's approval

All drafts. `<name>` is the library's name for the video: a private one's label, never its file. `<n>` is a size.

**L4b-1**

| Where | Line |
|---|---|
| Buttons | "Free up space", "Copy to…", "Download", "Keep in the cloud only", "Stop" |
| Folder picker's button | "Copy here" |
| Download, as it goes | "Bringing it from Dropbox · <done> of <total> GB" (the size as `partWords` gives it) |
| Downloaded | "<name> is on this Mac now." |
| Download, no room | "There isn't room on this Mac to bring <name> down." |
| Download failed; stopped | "Couldn't bring <name> from Dropbox. Try again in a moment."; "Stopped. <name> is still in Dropbox." |
| Here already; in the cloud already | "<name> is on this Mac already."; "<name> is in the cloud only already." |
| Kept in the cloud | "<name> is kept in the cloud only now." |
| Not uploaded, or can't tell | "Dropbox hasn't said <name> is uploaded yet, so it stays on this Mac." |
| Not all in place | "Studio hasn't finished with the original of <name>, so it stays on this Mac." |
| Cloud only failed | "Couldn't make <name> cloud only. It is still on this Mac." |
| Copying; copied | "Copying <name> · <done> of <total> GB"; "Copied <name>." |
| The copy's file name | "<name>, original.<ending>" or, for the final video, "<name>.<ending>"; then "… 2", "… 3" |
| Copy, Dropbox | "Choose a folder outside Dropbox. Nothing was copied." |
| Copy, can't tell | "Studio can't tell whether that folder is in Dropbox, so nothing was copied. Choose another." |
| Copy, Studio's folder | "That folder is one of Studio's own. Choose another. Nothing was copied." |
| Copy, no room | "There isn't room there for <name>. Nothing was copied." |
| Copy, not writable | "Couldn't write to that folder. Nothing was copied." |
| Copy failed; stopped | "Couldn't copy <name>. Nothing was left behind."; "Stopped. Nothing was left behind." |
| Work running (and her chat, of a video Keep in the cloud only is working on) | "Studio is still at work on <name>. Try again when that is done." |
| File missing | "That file of <name> isn't where Studio left it. Ask Jason." |
| Not offered any more | "That can't be done with <name> now. Look again at the list." ("this video" for `<name>` when its record can't be found or read) |
| The script ended early | "That didn't finish. Ask Jason." |
| Drives, macOS's own question | "BRIMM Video Studio reads the videos you add from here, to copy them into your drop folder, and saves the copies you send here." |
| Chat, "free up space" | "Do it in the library window: choose the video, then Free up space." |

`free`'s own replies were never approved for the window, and some speak to a chat. They change in `free.js` for both, since her skill never runs it:

| Today | New |
|---|---|
| "Quit HyperFrames first, then ask again. Nothing was taken away." | "Quit HyperFrames first, then try again. Nothing was taken away." |
| "I can't tell whether HyperFrames is open. Quit it if it is, then ask again. …" | "Studio can't tell whether HyperFrames is open. Quit it if it is, then try again. Nothing was taken away." |
| "The video for HyperFrames is being made for <name>. Say "how far is it?", …" | "The video for HyperFrames is being made for <name>. Try again when it is done. Nothing was taken away." |
| "Something is still at work on <name>. Say "how far is it?", …" | "Studio is still at work on <name>. Try again when that is done. Nothing was taken away." |
| "…Hand it off first, or keep that video somewhere else, then ask again." | "HyperFrames made a video for <name> that may be kept nowhere else, and the episode is not handed off yet. Nothing was taken away. Hand it off first, or move that video out of its project, then try again." |
| (new: handed off, with a render that may be the only copy) | "HyperFrames made a video for <name> that may not be the one handed off, and may be kept nowhere else. Nothing was taken away. Export it from HyperFrames and hand it off again, or move that video out of its project, then try again." |
| (new: a render in a project no hand-off takes from any more, one kept for an earlier kind or a dropped Reel's, handed off or not) | "HyperFrames made a video for <name> that may be kept nowhere else, in a project that is no longer in use. Nothing was taken away. Move that video out of that project, then try again." |
| (the three above, when the render is a Reel's) | the same, with "Reel <n> of <name>" for "<name>" |
| "Say "open <name> in HyperFrames" when you want it again: the video is made again then." | "Open it in HyperFrames when you want it again: the video is made again then." |

The three lines of a render were put right on 23 Dec 2026 (Task 1's review), before Jason approved any of them. The new one said "Hand it off again, or keep that video somewhere else", and neither cleared the refusal: a hand-off takes an export, and a render only when she names its file, so the same export handed off again changed nothing but the revision; and a copy kept somewhere else, which the older line said too, left the video in its project. `edit-free.test.js` does each thing a line says, to the letter, in each state, and asks again.

The rest of `free.js`'s lines (`notAsMade`, `notThere`, `changed`, `nothing`, `stuck`, `STAYS`, "Took away …", "Its HyperFrames project(s) …") are put to him unchanged.

**L4b-2**

| Where | Line |
|---|---|
| Button | "Move to Trash…"; in the dialog "Move to Trash" and "Cancel" |
| Dialog's title | "Move <name> to the Trash?" |
| Dialog's list | "These go to the Trash:" then, each only when there: "The copy for HyperFrames, <n>", "The recording, <n>. Its original stays in Dropbox.", "The rough cut, <n>", "Claude's working files, <n>" |
| Dialog, what stays: one of | Not handed off: "The record and the original in Dropbox stay." Handed off with a main video: "The record, the final video and the original in Dropbox stay." Handed off without one (a session, or Reels alone): "The record, the hand-off and the original in Dropbox stay." |
| then, each only when true | "Its HyperFrames projects stay too."; "Its Reel Kit edits stay too."; "Its captions and Claude's notes stay on this Mac." |
| Dialog, archived | "To edit it again, you would need these files back from the Trash." |
| A FILES row | "In the Trash" |
| Moved | "<name>: <n> moved to the Trash. Empty the Trash to get the room back." |
| Nothing to move | "There is nothing of <name> to move to the Trash on this Mac." |
| Only copy | "The only copy of the recording of <name> may be on this Mac, so nothing was moved." |
| HyperFrames open | "Quit HyperFrames first, then try again. Nothing was moved." |
| HyperFrames, can't tell | "Studio can't tell whether HyperFrames is open. Quit it if it is, then try again. Nothing was moved." |
| Changed since the dialog | "The files of <name> changed while you were looking. Nothing was moved. Try again." |
| macOS refused; put back only in part | "The Trash wouldn't take the files of <name>. They are where they were."; "Something went wrong with the files of <name>. Ask Jason." |
| Folder in the Trash | "<name>, from BRIMM Video Studio" (then "… 2", "… 3") |
| Chat | "Do it in the library window: choose the video, then Move to Trash…." |

## Review Focus

1. **Keep in the cloud only while a release is pending.** `filing.js` `judgeEntry` passes a copy that is not whole without comparing its bytes, and `checkOriginal` then deletes the Mac's. Any `original/<id>.json` pending, of either stage, readable or not, must refuse. `readPendingAt` gives `null` for a garbled one too, so it is not used (Tasks 2, 4, 10).
2. **`uploadedOf` gives `null`**, or the uploaded note is there and Dropbox now says otherwise: both refuse, in `cloud.js` and `trash.js` (Tasks 4, 10).
3. **`recordingAt` falls back to Dropbox.** The Trash must build the recording's path as `episodeFilesFolder(home, folder)/<video.file>` and never from `recordingAt` (Task 10).
4. **Copy to… a folder that is a link into Dropbox.** On the Mac Studio, `~/Movies` and `~/Downloads` are (Task 5).
5. **The Trash refuses half-way.** Everything goes back, or she is told to ask Jason; the note never says "In the Trash" of a file that is not. The only-copy rule is asked again of the recording where it is staged, and a crash there leaves a button that puts everything back (Tasks 11, 12).
6. **Her chat.** `node <checkout>/tool/trash.js …` must be refused by the guard and, if it ran at all, by the script (Tasks 2, 10).
7. **A render kept nowhere else.** Free up space on a video handed off, then rendered again (Task 1).

## Files

| File | Change |
|---|---|
| `tool/app-only.js` (new) | what the three scripts share: under-Claude, home, settings, the update, one video by id, the lines in and out, the stop |
| `tool/copy-file.js` (new) | `streamCopy`, `freeName`, `giveName`, the half-made folder and their helpers, moved out of `add.js` |
| `tool/cloud.js`, `tool/copyout.js`, `tool/trash.js`, `tool/trash-note.js` (new) | the jobs; the note |
| `tool/edit.js` | exports `atWorkOn`, `takeAnswerLock`, `episodeAt`, `unsureNow`; the rows' buttons; "In the Trash" |
| `tool/library.js` | `RUNNABLE` gains `free`; `freeAction`, `filesAction`; `WORDS`; `placeOf` "trash" |
| `tool/free.js` | words; the refusal of a render that may be the only copy |
| `tool/prompts.js`, `tool/studio/SKILL.md`, `SKILL-open.md` | words |
| `studio-app/Sources/Files.swift` (new, Foundation only), `FilesViews.swift` (new, the sheet), `Library.swift`, `AppModel.swift`, `LibraryViews.swift`, `LibraryWindow.swift`, `AppDelegate.swift` | the window |
| `studio-app/dev/fake-cloud.mjs`, `fake-copyout.mjs`, `fake-trash.mjs` (new), `fake-library.mjs`, `build-app.sh`, `build-info.js` | the stand-ins; the drives sentence |
| `BRIMM operations/docs/guide/brimm-ops-guide.html` | "Not ready yet" |

# L4b-1

### Task 1: The words, and Free up space

**Files:** Modify `tool/library.js`, `tool/edit.js`, `tool/free.js`, `tool/tests/fixtures/library-words.json`, `studio-app/Sources/Library.swift`, `studio-app/dev/fake-library.mjs`. Test: `library.test.js`, `edit-library.test.js`, `library-replies.test.js`, `duplicates.test.js`, `free.test.js`, `edit-free.test.js`, `app-freed.test.js`, `studio-app-library.test.js`, `studio-app-fake-library.test.js`.

**Interfaces:**
- Consumes: `archiveAction` (library.js:505) as the model; the actions line of `libraryRow` (edit.js:7481).
- Produces: `RUNNABLE` and Swift `allowedForms` each gain `["free", "<id>", "--json"]`. `export const freeAction = (id, name)` gives `{ do: "run", label: "Free up space", run: ["free", id, "--json"], say }`, `say` as `archiveAction`'s. `library-words.json` gains the section `files` (this plan's lines said by the three scripts); `free`'s lines go in `replies`, which is what `library-replies.test.js` reads, and the window's in `window`. `pending` repeats every new line.
- Offered when all hold: the row would get Archive (not a drop, an older version, another Mac's or a conflicted one); it is not gated, archived, left alone, a plan or a part; and its record has a video kept on this Mac (`keptOnAMac(record)`). No new stat: `library-timing.js` holds 300 videos to a second.
- **The new refusal in `free.js`.** When the video is handed off for sure, each target `renders` is still looked in, at any depth, links passed over. Its project's part is `finished.parts[<the project's key>]` when that part's `project` is this project's name, and none otherwise: a project kept for an earlier kind has none, since another project took its key (put right 23 Dec 2026, Task 1's review: the key alone let a render kept nowhere else go once a second project was handed off). Any video in it whose modified time is later than that part's `source.mtimeMs` refuses with the new line, and so does any video when there is no such part, no such time, or something there cannot be looked at. Exit 1, nothing taken. The line names the first project that holds one, by the video or the Reel it is of, and which line it is goes by whether a hand-off can still take that project's export (`exports.js` `exportsFound`: the main project in use, or a Reel's neither kept nor dropped). It is not measured by `finished.at`: a spelling corrected in the hand-off moves that on (edit.js:4783), past a render made since. Not handed off: as today.
- **The app's notes stay** (added 23 Dec 2026, Task 1's review). `renders/*.meta.json` is how Studio finds an export she saved under a name of her own, or in a folder of her own (`exports.js` `recordsIn`): with it gone the row falls back from Exported to In HyperFrames, and `finish` says there is no export. So a `renders/` with such a note in it (`exports.js` `isExportRecord`, a regular file) is taken by each other thing in it, looked at again before it goes as today's paths are, and the notes and the folder stay. A `renders/` with none goes whole, as today.

- [ ] **Step 1: Write the failing tests.**

```js
// edit-library.test.js: the foot, in order
assert.deepEqual(byId[idOf(1)].actions, [PLAY(byId[idOf(1)]), ARCHIVE(byId[idOf(1)])]);   // manyVideos' records have no `local`
assert.deepEqual(byId[kept].actions, [PLAY(byId[kept]), FREE(byId[kept]), ARCHIVE(byId[kept])]);
for (const id of [ids.session, ids.cleared, ids.waiting, ids.held, ids.plan, archived, left, away]) assert.ok(!byId[id].actions.some((a) => a.label === "Free up space"), id);
// library.test.js
assert.equal(mayRun(["free", "e-20261014-3fa9c1", "--json"]), true);
assert.equal(mayRun(["free", "x"]), false);
```

  `kept` is made as the "Kept here" video of `edit-library.test.js:819` is (`version: 6, local: { on: MAC }`, its recording in `episodeFilesFolder`). Every case in the loop has a `local` too (`away`'s names the other Mac), so only the condition under test differs.

  `free.test.js`, handed off, `running: () => false`: a render newer than its part's source, one in a project with no part, any one, however old, in a project its key's part was not taken from (the kept one), one whose stat throws, and a newer one with `finished.at` later still: exit 1, the new line, every file there. An older render: taken. `world()`'s `FINISHED` gains parts for `main` and `reel 2` with a source newer than its drafts, so today's tests stand. An export under a typed name, and one on the Desktop: still "exported" in the library and still found by `finish` after free.

  Also: `library-replies.test.js` adds a kept video and runs `free` on it with `running: () => false`, `() => true` and `() => null` given in `deps`, and every line said is on the list. In `library.test.js` (:155) and `duplicates.test.js` (:416), replace `pending` deep-equals `[]` with: every pending line is in some section (a few lines are in two today); `duplicates.test.js:414` pins the list's keys and gains `files`. In `studio-app-library.test.js` (:465-515), drop "no pending line may be a window line" for the same rule. All three go back to `[]` when Jason has approved (Tasks 8, 13). `["free","x"]` and `["trash","y","--json"]` in `not-allowed.json` stay refused.
- [ ] **Step 2: Run** `node --test tests/library.test.js tests/edit-library.test.js tests/library-replies.test.js tests/duplicates.test.js tests/free.test.js tests/edit-free.test.js tests/app-freed.test.js tests/studio-app-library.test.js tests/studio-app-fake-library.test.js`. Expected: the new assertions fail.
- [ ] **Step 3: Implement.** Change `free.js`'s six lines to the table's, and add the refusal and its lines. The stand-in library gets the form, the button and its label's branch.
- [ ] **Step 4: Run** the same files. Expected: pass. Commit.

### Task 2: What the app-only scripts share

**Files:** Create `tool/app-only.js`, `tool/tests/app-only.test.js`. Modify `tool/edit.js` (exports only). Test also: `tool/tests/guard.test.js`, `tool/tests/studio.test.js`.

**Interfaces:**
- Consumes: `underClaude(env, deps)`, `homeRefusal`, `studioHome`, `readSettings`, `updatingWhy({ home, now })` (busy.js:108), `linksOf(root)`, `contextFor`, `nameOf`, `isLibraryGated(record, { held, part })`, `recordReadable(folder, read)` (originals.js:55), `pendingFolder(home)` (settings.js:99), `onOtherMac(ctx, record)`, `rootGone`; from edit.js, now exported as they are: `unsureNow`, `atWorkOn`, `takeAnswerLock`, and `episodeAt`, exported today as `episodeAtForTest` (that name stays).
- Produces:
  - `appMain(argv, { verbs, home, env, stdin, stdout, deps })` → the exit code. `verbs` is `{ <name>: async ({ ctx, request, tell, stop, deps }) => ({ ok, code, words }) }`; a verb marked `one: true` answers with its own object instead.
  - `videoOf(ctx, id)` → `{ found: { name, folder, held }, read, record, name, gated }` or `{ code: "gone" }`, by the exact id alone. It asks `episodeAt(ctx, name, null, { note: false, whole: true })`: the defaults would write a held note, and read a record Dropbox has not brought down. One still `arriving` is not read, so its id is "gone". Each call reads afresh, with fresh links.
  - `mayUse(ctx, video, { gated = false } = {})` → `null` or `{ code: "not-now" }`: refused first when `recordReadable` says no (unreadable, conflicted, newer than this build, or an older record read because the newest is half written: `readEpisode` gives that one without a word); then when on another Mac, not kept on this Mac, a plan or a part; when gated, unless `gated: true`; and when `unsureNow`. Left alone and unanswered are gated (gate.js `gated`), not refusals of their own, so `gated: true` lets them through: they are the likeliest to be archived.
  - `pendingState(home, kind, id)` → `"none"`, `"there"` or `"cant-tell"`. It lists `pendingFolder(home)/<kind>` and opens nothing: "there" for any name that begins `<id>.` or `<id>-`, garbled or half written included; "none" for no such name, or a folder that is not there (`ENOENT`); any other failure "cant-tell". Only "none" lets a script go on. `readPendingAt` and `readPendingsOf` cannot tell unreadable from absent, so the scripts never use them.
  - `FILES_WORDS`, frozen, holding every line of this plan the scripts say.
- **The protocol, the same for all three.** One JSON line in. Out: any number of `{"files":1,"event":"progress","done":n,"total":n,"words":"…"}`, then one `{"files":1,"event":"done","ok":true|false,"code":"…","words":"…"}`. A `one` verb prints one line, `{"files":1,…}`. Exit 0 once a last line is said, 1 on a fault with none, 2 under Claude (nothing printed), for a verb it does not have, or for a home that is not a whole path. `{"cancel":true}`, the end of stdin, SIGTERM and SIGINT all set `stop`. While an update is under way the answer is `updatingWhy`'s line.

**How only the app runs them,** as with `add.js`, twice over: her chat's allow list and its guard let through `edit.js` alone (`studio.js:91,148`, `guard.mjs`), and each script asks `underClaude` first, before it reads stdin or the settings. `underClaude` lets a command through when `ps` can't be read, so `appMain` reads the table once itself: `null` ends 2 with nothing printed, and else that table is given to `underClaude`. `under-claude.js` and `add.js` stay as they are.

- [ ] **Step 1: Write the failing tests.** With a verb that records it was called:

```js
for (const env of [{ CLAUDECODE: "1" }]) assert.deepEqual(await run(["go"], { env }), { code: 2, out: "", called: 0, readStdin: false });
assert.deepEqual(await run(["go"], { deps: { ps: claudeAboveTable } }), { code: 2, out: "", called: 0, readStdin: false });
assert.deepEqual(await run(["go"], { deps: { ps: () => null } }), { code: 2, out: "", called: 0, readStdin: false });
assert.equal((await run(["nope"])).code, 2);
assert.equal((await run(["go"], { updating: true })).last.words, UPDATING);   // busy.js's own line
```

  Also: a verb that throws an error whose message holds `ZZCLIENTZZ` gives exit 1 and neither stream holds the marker. `videoOf` finds by id, never by words, label or folder. `videoOf` leaves this Mac's tree byte for byte the same (`snapshotOf`), a session read after another kind included. `mayUse` refuses each case above, one assertion each, and among them record 0007 archived and whole beside a 0008.json cut in half; with `gated: true` it allows an archived session, a left-alone and an unanswered video. `pendingState`: none, no folder, one there, one garbled, a `.writing` half, another id's, and a folder at mode 000. In `guard.test.js`, for `trash.js`, `copyout.js` and `cloud.js`: `"<node>" "<checkout>/tool/<script>" take` is refused on both locks (no case names `add.js` today: add it beside them); in `studio.test.js`, no allow rule or `never.json` entry names them.
- [ ] **Step 2: Run** `node --test tests/app-only.test.js tests/guard.test.js tests/studio.test.js`. Expected: `app-only.test.js` fails, the module is not there. (The guard's cases may pass at once: they pin today's rule.)
- [ ] **Step 3: Implement.** Check that importing `edit.js` starts nothing (`isMain`) and that `edit.js` never imports `app-only.js` or the three scripts.
- [ ] **Step 4: Run** the same command, then `node --test tests/edit-archive.test.js tests/chain.test.js tests/studio-app-ship-js.test.js`. Expected: pass, and the lock files' chain unchanged. Commit.

### Task 3: Download

**Files:** Create `tool/cloud.js`, `tool/tests/cloud.test.js`.

**Interfaces:**
- Consumes: Task 2; `isWhole`, `readThrough(path, { spawn, quietMs, bin, xcodeTools })` (dropbox.js:130, :194); `listsOriginal(record)`; `partWords`, `ROOM_SPARE`, `PROGRESS_BYTES` (add.js).
- Produces:
  - `originalOf(ctx, video)` → `{ path, bytes, dev, ino }` or `{ code: "missing" }`. The one file either verb touches: `<episode folder>/Original files/<record.video.file>`, for a record that `listsOriginal`, whose `video.file` is a plain name. A regular file, not a link, its real parent the episode's own `Original files`, its size `record.local.original.bytes`. Never a path from the window.
  - Verb `down`, request `{"id":"…"}`. It calls `mayUse(ctx, video)`, allowing archived videos.
- Order: `mayUse`; `originalOf`; whole already → ok, "here"; room (`statfs` of the file's disk, the size and `ROOM_SPARE`); `readThrough` with its own 2-minute quiet limit, its stdout tapped through a wrapped `spawn` as `add.js` `addOne` (:716-745) does, since `readThrough` has no progress of its own and `dropbox.js` is a lock file; `isWhole` again. A stop sends the reader SIGTERM. It writes and deletes nothing, so a failed or stopped Download leaves the file in the cloud as it was.

- [ ] **Step 1: Write the failing tests.** With a stand-in reader child that prints 64 MiB steps: progress lines come at most every `PROGRESS_BYTES`, in the approved words, then `ok`. Each of these gives its code and never spawns the reader: gated (session, cleared session, held, unanswered), another Mac's, no original listed, the file missing, a link there, another size, no room. Reader fails, goes quiet, or ends with the file still not whole: "failed". Stopped after the first line: the child got SIGTERM, "stopped". After every case, a snapshot of the root and the home (`snapshotOf`) is unchanged, and no output holds `ZZCLIENTZZ`, which is in the file's name.
- [ ] **Step 2: Run** `node --test tests/cloud.test.js`. Expected: fail, no module.
- [ ] **Step 3: Implement** `cloud.js` with `isMain` at its foot, as `add.js` ends.
- [ ] **Step 4: Run** it again. Expected: pass. Commit.

### Task 4: Keep in the cloud only

**Files:** Modify `tool/cloud.js`. Test: `tool/tests/cloud.test.js`.

**Interfaces:**
- Consumes: `uploadedOf(path, { swift, bin })` and `makeOnlineOnly(path, { swift, bin, said })` (dropbox.js:297, :317), each `true`, `false` or `null`; `pendingState(home, "original", id)` (Task 2); `atWorkOn`; `takeEpisodeLock`/`releaseEpisodeLock`/`lockOf`.
- Produces: verb `online`, request `{"id":"…"}`.
- Order, each a refusal: `mayUse`; `atWorkOn` → "at-work"; then holding the episode's lock (`mkdirSync(episodeWork(home, name), { recursive: true })` first, as `originals.js` does, since the lock never makes its folder; `{ running }` or `{ taking }` → "at-work"), the record read again and `mayUse` asked again: `originalOf`; not whole → ok, "cloud"; `pendingState` not "none" → "not-done"; the Mac's own copy still in `video/` → "not-done" (Studio may yet compare the two, and little room would come back, since one is a clone of the other); `uploadedOf(path) !== true` → "not-uploaded"; the file's device, inode and size once more; `makeOnlineOnly`. `true` → ok. `false` or `null` → "failed".
- **Why no only copy can be lost:** the file stays in Dropbox, uploaded by Dropbox's own word in that moment; the only call that frees it is macOS's own eviction, which is not a delete; and nothing is evicted while Studio still means to compare or remove the Mac's copy.

- [ ] **Step 1: Write the failing tests.** The call counts are the assertions:

```js
for (const uploaded of [false, null]) {
  const r = await online(t, { uploaded: () => uploaded });
  assert.deepEqual([r.last.ok, r.last.code, r.evicted], [false, "not-uploaded", []]);
}
for (const stage of ["upload", "release"]) assert.deepEqual((await online(withPending(t, stage))).evicted, []);
assert.deepEqual((await online(t)).evicted, [join(episode, "Original files", "Talk 1.mp4")]);
```

  Also: a garbled pending, a pending folder at mode 000, a newest record cut in half, the lock held, the Mac's copy there, a running reading, a working copy being made, a Reel Kit edit queued, a file swapped between the look and the call, a link: nothing evicted. The uploaded note saying yes while Dropbox says no: not evicted. A video with no work folder on this Mac: evicted. `said`'s text never reaches either stream. The source of `cloud.js` holds none of `rmSync`, `unlink`, `rename`, `writeFile`.
- [ ] **Step 2: Run** `node --test tests/cloud.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Give both helpers through `deps`, with the real ones as the default, so no test can reach Dropbox.
- [ ] **Step 4: Run** it, then `node --test tests/originals.test.js`. Expected: pass. Commit.

### Task 5: Copy to…

**Files:** Create `tool/copy-file.js`, `tool/copyout.js`, `tool/tests/copyout.test.js`. Modify `tool/add.js`. Test also: `add*.test.js`, `no-hard-link.test.js`.

**Interfaces:**
- Consumes: Task 2; `pinned(dir, fn, { root, into })` (reel-kit-state.js:83); `dropboxTop` (add.js:94); `cloudFolder(path, home)` (settings.js:498); `dropFolderOf`, `workFolder`; `recordingAt` (where.js:87); `readThrough`; `fileSafe` (names.js:11).
- Produces:
  - `copy-file.js` exports `streamCopy`, `makeHalf(next, prefix)`, `checkHalf`, `checkMade`, `removeHalf`, `freeName`, `giveName`, `coded` and what they need, moved together from `add.js` and unchanged but for the prefix: `add.js` passes `.brimm-adding-`, `copyout.js` `.brimm-copying-`. (`streamCopy` writes only into a half-made folder: it calls `checkHalf`.) `giveName`'s one `linkSync` line moves with it, by `overwrite`.
  - `destinationOf(dir, ctx, deps)` → `{ dir, id }`, the real folder with its device and inode, or `{ code: "dropbox" | "cant-tell" | "studio" | "drop" }` (`drop`: not a folder that can be written).
  - Verb `copy`, request `{"id":"…","what":"original"|"final","to":"/chosen/folder"}`.
- **What is copied.** `original`: the recording, from `recordingAt`. `final`: `record.finished.parts.main.file`, a path directly inside the episode's `final/`; only with an integer `finished.revision`. Any other is "missing". A source not whole is brought down first, exactly as `down` does, with its progress. Never a gated video: `mayUse` refuses in the script, whatever the window sent.
- **How a folder in Dropbox is recognised.** `to` is a whole path; `realpathSync.native` follows every link. Then refuse as "dropbox" when any of these holds for the real path: `cloudFolder` says "Dropbox"; it is `dropboxTop` or inside it; or, going up to `/`, a folder's name, composed and in lower case, holds `dropbox` as a whole word ("BRIMM Dropbox", a team's usual name; "Dropbox (Old)"), it holds a file `.dropbox` or a folder `.dropbox.cache` (a Dropbox's own marks; the folder `~/.dropbox` is only its settings and does not count), or it has the same device and inode as `~/Dropbox`, `dropboxTop` or a `Dropbox*` folder of `~/Library/CloudStorage`. Any failure to resolve, look at or list one of these (but `ENOENT` for a Dropbox folder that isn't there), or settings with no root, is "cant-tell" and refuses. It is asked again inside the pin, just before the copy gets its name. The drop folder, BRIMM Video Work, BRIMM Video and folders inside them are "studio".
- **How it is written.** Room first. As `add.js` does: a hidden folder `.brimm-copying-<pid>-<n>` in the chosen folder (`makeHalf`, inside the pin), the copy written to `video<ext>` in it by `streamCopy`, opened again and `checkMade` to be `fsync`ed, its size checked against the source's; then `giveName` in one pin, and `removeHalf`. The name is `fileSafe(<name>)` with the source's extension, ", original" before it for the original, then " 2" up to " 99". A stop or failure removes the hidden folder with `removeHalf`, whose rules leave alone a link, or a folder holding anything but `video<ext>`. One left by a process that is gone is removed so at the next copy into that folder. The record does not change.
- **Private is asked again.** A copy can take many minutes. After the source is brought down, before the first byte, and once more when the copy is whole, just before `giveName`, `videoOf` and `mayUse` are asked afresh. A refusal removes the hidden folder and answers "not-now", with the name from the new record, so a video answered as a session meanwhile is said by its label and never leaves Studio.

- [ ] **Step 1: Write the failing tests.** The bytes and name of the copy for both kinds; a taken name gives " 2" and leaves the first alone; the file is named for the video though its source is `ZZCLIENTZZ.mov`; every gated kind and another Mac's refused; `final` before the hand-off, and with only Reels, refused; `parts.main.file` of `final/../x` refused. Destinations refused with nothing written: the made-up Dropbox, a folder in it, a link to it, a link in a chain to it, folders named `Dropbox (Old)`, `BRIMM Dropbox` and `DROPBOX`, one with a `.dropbox` file in it, a link to each (and a home with a `~/.dropbox` folder: allowed), the drop folder, a link to the drop folder, BRIMM Video Work. `realpath` or `stat` throwing `EPERM`: "cant-tell". The chosen folder swapped for a link into Dropbox during the copy: refused, hidden folder gone. The record made a session from inside the progress callback, a sibling version made one, and a newest record cut in half: "not-now", nothing in the folder, no old title in the last line. A file made under the free name just before `giveName`: its bytes stay and the copy is " 2"; on a disk with no hard links (`EPERM`), renamed in. A `.brimm-copying-999-1` of hers holding another file, and a link of that name: left alone; a real leftover: removed. Stop, a full disk, a source changed mid-copy: nothing left. The record's bytes are unchanged after each.
- [ ] **Step 2: Run** `node --test tests/copyout.test.js`. Expected: fail, no module.
- [ ] **Step 3: Implement.** Move the helpers first and run `node --test tests/add*.test.js tests/no-hard-link.test.js`: they pass with no change to a test but the allowed link's file, `add.js` to `copy-file.js`, in both lists of `no-hard-link.test.js`, with its comment dated by Jason's yes.
- [ ] **Step 4: Run** all of these. Expected: pass. Commit.

### Task 6: The rows' buttons

**Files:** Modify `tool/library.js`, `tool/edit.js`, `studio-app/dev/fake-library.mjs`. Test: `library.test.js`, `edit-library.test.js`, `studio-app-fake-library.test.js`, `library-timing.js`.

**Interfaces:**
- Produces: `export const filesAction = (job, id, name)` → `{ do: "files", label, job, id, name }`, `job` one of `FILES_JOBS = ["download", "online", "copy-original", "copy-final"]`; it throws on another. It holds no path and no command.
- In `libraryDetails`, never for a gated row, another Mac's, an older version, a conflicted record, or one not kept on this Mac; for an archived row too:
  - **Original** row, in Dropbox and not missing: "Download" when `cloud`; "Keep in the cloud only" when not `cloud` and the Mac's own copy is gone. Then "Copy to…".
  - **Recording** row: "Copy to…" only when there is no Original row. Never Download, though both rows may then be one file.
  - **Final** row: "Copy to…" when `finished.parts.main.file` is there.

- [ ] **Step 1: Write the failing tests.** Exact `file.actions` for: original whole with the Mac's copy (Show in Finder, Copy to…); original online only (Show in Finder, Download, Copy to…); whole with the Mac's copy gone (Show in Finder, Keep in the cloud only, Copy to…); the same archived; a hand-off with a main video, and with Reels only; every gated id: none. Every `files` action has exactly the five keys. Change the walk that allows only `run` and `say`, and "Show in Finder is every file's only button", to say so.
- [ ] **Step 2: Run** `node --test tests/library.test.js tests/edit-library.test.js tests/studio-app-fake-library.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement,** with no stat beyond those `row()` makes already. An older app drops an unknown `do`, so it shows no button.
- [ ] **Step 4: Run** the same, then `node tests/library-timing.js`. Expected: pass, and under a second at 300 videos. Commit.

### Task 7: The window

**Files:** Create `studio-app/Sources/Files.swift`, `studio-app/dev/fake-cloud.mjs`, `studio-app/dev/fake-copyout.mjs`, `tool/tests/studio-app-files.test.js`, `tool/tests/studio-app-fake-files.test.js`, `tool/tests/fixtures/files/`. Modify `Library.swift`, `AppModel.swift`, `LibraryViews.swift`, `LibraryWindow.swift`, `AppDelegate.swift`, `Check/main.swift`, `tests/studio-app-check.js` (`SOURCE_NAMES`), `build-app.sh`, `build-info.js`. Test also: `studio-app-library.test.js`, `studio-app-build.test.js`, `studio-app-build-info.test.js`, `studio-app-brand.test.js`.

**Interfaces:**
- Consumes: `AddClient` (`start(request:)`, `cancel()`, `stop()`, `onLine`, `onEnd`) as it is; `studioScript(app:dev:checkout:script:arguments:)` (Library.swift:162).
- Produces, in `Files.swift` (Foundation only):
  - `enum FilesJob: String { case download, online, copyOriginal = "copy-original", copyFinal = "copy-final" }` with `script` and `verb` for each, the only place they are named.
  - `func filesCommand(app:dev:checkout:job:) -> Command?`, `nil` before the checkout is known, as `addCommand`.
  - `func filesRequest(job:id:to:) -> String?`; `nil` for an id that is not an id, or a copy with no folder.
  - `func readFilesLine(_ line: String) -> FilesLine?` (`.progress(words)`, `.done(ok, words)`).
  - `LibraryAction.Kind` gains `.files(FilesJob, id: String)`. `RowReader` takes it only when `job` is known and `id` is the row's own, and never on a gated row.
- `AppModel`: `startFiles(_:on:)` runs one job at a time, apart from `rowRunning`; while it runs, the `files` buttons are off, and the foot shows the progress words with Stop. For a copy it first opens an `NSOpenPanel` for one folder (`SetupViews.swift:428` is the model; it can make folders) whose prompt is "Copy here". Its end says the words in the foot and looks at the library again. An end with no last line says "That didn't finish. Ask Jason."
- The foot's notice may take two lines. A row's file buttons, and the details' foot buttons, wrap in the 360-wide pane. **Quitting:** the app stops the job and goes; nothing is asked, as nothing can be lost. An update's restart does the same.
- `LibraryLog` logs the job's name, seconds, code and exit status, and nothing else.

- [ ] **Step 1: Write the failing tests.** studio-check cases `files-command`, `files-request`, `files-line`, `files-row`, each over fixtures: the exact argv for each job on the Mac Studio and in the installed app; the exact request; garbled, empty and unknown lines read as nil; an action with an unknown `job`, another row's id, a `run` or `path` key beside it, or on a gated row, dropped. The stand-ins: each answers its verbs with a scenario's lines and logs to `library-ran/ran.jsonl` with no path. The `--fake-engine` tree gains `cloud.js` and `copyout.js`, and the `--print` line 9 names them. `VOLUME_USAGE` is the new sentence. The window's words hold "Stop", "Copy here" and "That didn't finish. Ask Jason."
- [ ] **Step 2: Run** `node --test tests/studio-app-files.test.js tests/studio-app-fake-files.test.js tests/studio-app-library.test.js tests/studio-app-build.test.js tests/studio-app-build-info.test.js tests/studio-app-brand.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Hold the stand-ins to the real scripts' lines, as `studio-app-fake-add.test.js` does `fake-add.mjs`.
- [ ] **Step 4: Run** the same files. Expected: pass. Build with `--fake-engine` into the scratchpad and draw the library, light and dark, with an Original row in each state. Read the pictures: buttons wrap, nothing is cut, no path or file name. Commit.

### Task 8: Chat, the guide and the documents, for L4b-1

**Files:** Modify `tool/prompts.js`, `tool/studio/SKILL.md` (:246), `tool/studio/SKILL-open.md` (:242), `README.md`, `docs/wiki/architecture.md`, `docs/wiki/data-model.md`, `docs/memory/decisions.md`, `docs/memory/progress.md`, the spec. In a worktree of `BRIMM operations`, branch `claude/library-l4b`: `docs/guide/brimm-ops-guide.html`. Test: `prompts.test.js`, `prompts-page.test.js`, `edit-free.test.js`, `studio.test.js`, `studio-ready.test.js`.

**Interfaces:**
- `NOT_HERE` gains, after `archive`, `{ key: "free", asks: ["free up space"], line: "Do it in the library window: choose the video, then Free up space." }`.
- The skill's one line, changed in place, so `SKILL.md` stays at 270 lines (limit under 271) and `SKILL-open.md` at 266 (under 270): `- Checking the setup: "That isn't ready yet; ask Jason." Archiving a video: "Archive it in the library window: choose the video, then Archive." Freeing space: "Do it in the library window: choose the video, then Free up space."` The skill still never names `free` as a command.

- [ ] **Step 1: Write the failing tests:** the new entry, the key order, the skill's line in both files, both line counts.
- [ ] **Step 2: Run** the five files. Expected: fail.
- [ ] **Step 3: Implement.** The guide's "Not ready yet" loses freeing space: "<strong>Checking the setup</strong> from your chat." Fetch first: #81's merged text is what changes. The README gets a row's change for `free` and a paragraph on the two scripts; the wiki their place in the module map; decisions Jason's answers; the spec its dated notes ("*Note, 22 Dec 2026 …*").
- [ ] **Step 4: Run** the five, then the whole suite. Expected: pass. Commit.
- [ ] **Step 5: Ask Jason for the words and the decisions,** on one page. Then empty `pending`, date `status` with "L4b-1's lines", put the three `pending` tests back to `[]`, and change in the same commit the two tests that pin `status` word for word (`duplicates.test.js:412`, `library.test.js:152`).
- [ ] **Step 6: On his yes,** push both branches and open two pull requests that name each other, to merge together. The Studio one names the lock files. After the merge, pull the Mac Studio on his yes and re-write her folder.

# L4b-2

### Task 9: The note, and "In the Trash"

**Files:** Create `tool/trash-note.js`, `tool/tests/trash-note.test.js`. Modify `tool/library.js`, `tool/edit.js`, `studio-app/dev/fake-library.mjs`. Test: `library.test.js`, `edit-library.test.js`, `studio-app-fake-library.test.js`, `studio-app-library.test.js`.

**Interfaces:**
- Produces: `trashed.json` beside `originals.json`: `{ version: 1, videos: { "<id>": { recording?: <ISO time>, copy?: …, words?: … } } }`. `readTrashNote(home)` never throws and gives an empty note for one that is missing or garbled; `noteTrashed(home, id, roles, at)` writes it whole and renames it into place. It holds no name.
- `placeOf("trash")` gives "In the Trash". In `libraryDetails`, a role reads it only when the note names it **and** its own file is not on this Mac: Recording (`video/<video.file>` gone, though `recordingAt` now finds the original), Copy (the row shows, with no size), Words. A file that is back shows its real place. The note is read once for the whole list.

- [ ] **Step 1: Write the failing tests:** each role with and without the mark, and with the file back; a garbled note changes nothing; a gated row shows it too; another Mac's row does not; the row's second line does not break; Swift reads `place: "trash"`.
- [ ] **Step 2: Run** `node --test tests/trash-note.test.js tests/library.test.js tests/edit-library.test.js tests/studio-app-fake-library.test.js tests/studio-app-library.test.js`. Expected: fail.
- [ ] **Step 3: Implement.** **Step 4: Run** the same and `node tests/library-timing.js`. Expected: pass. Commit.

### Task 10: `trash.js look`

**Files:** Create `tool/trash.js`, `tool/tests/trash.test.js`.

**Interfaces:**
- Consumes: Task 2; `hyperFramesRunning(spawn)` (free.js:265); `episodeWork`, `episodeFilesFolder`, `workCopyDir`; `filePlace`; `originalUploaded`; `pendingState` (Task 2); `uploadedOf`; `dropKey({ dev, ino })` (drop-key.js); `whenReadyLockOf`, `lateCheckLockOf`, `runningRun`; `sizeText`.
- Produces: verb `look` (`one: true`), request `{"id":"…"}` → `{"files":1,"title","list":[…],"stays","warning"|null,"button":"Move to Trash","keys":[…]}` or `{"files":1,"error":{"code","words"}}`. The keys are 12 hex characters and name nothing. `itemsOf(ctx, video)` → `[{ role, rel, dev, ino, bytes, key }]` or a refusal's code, used again by `take`. `onlyCopy(ctx, video, { recording })` → `null` or "only-copy", `recording` the path of the file being taken, or `null` when none is on the list.
- **Offered and allowed for** a video kept on this Mac that is archived, or handed off for certain: `finished.revision` an integer and `pendingState(home, "final", id)` "none". Gated ones too, left alone and unanswered among them. `mayUse(ctx, video, { gated: true })` refuses the rest; `unsureNow` still does.
- **What it takes, by name, each a regular file, not a link, whose real folder is the video's own work folder, and never one that resolves into Dropbox:**

| Role | Files |
|---|---|
| copy | in `working copy/`: `<key>.mp4`, `.json` and `.m4a`, their `-4k` forms, `reel-<n>-<key>` with `.mp4`, `.json`, `.faces.json`, `.cues.json`, and `footage-<shot>-<key>` with `.mp4`, `.json` (workcopy.js:455-516, `<key>` as `workCopyKey` writes it) |
| recording | `video/<record.video.file>` |
| words, archived only | in `video/`: top-level keys of `record.files` that `filePlace` calls "local" and that end `.srt`, `.words.json`, `.transcript.txt`, `.cut-plan.json`, `.cut-plan.txt`, `.edit-notes.txt`, `.reel-suggestions.txt`, or are `reels.json` |
| rough | directly in the video's own `renders/`: every file whose name ends ` – version 0.mp4`, whatever comes before it, since it was named when the video was read (`reading.js:372`, `:867`) and she may have renamed the video since |

  Never: a project's folder or anything in it (`free` is for those), `shown/`, `put back/`, `agreements.txt`, `*.result.json`, locks, `.principles.*`, `.reel-ideas.txt`, a file it does not know, `record/`, `final/`, `history/`, `Original files/`, a poster. `working copy`, `video` or `renders` being a link, or the same folder (device and inode) as a project's, refuses.
- **What stays is said from facts:** "the final video" only when `finished.parts.main.file` is there; the projects and Reel Kit edits only when the record lists them, and never for a gated video; the captions line when the video is not archived and has such files here.
- **A leftover `.brimm-trash`** (Task 11) is put back first, under the answer lock and the episode's lock (either held elsewhere → "at-work"). It is look's one write; with none there, look takes no lock and changes nothing.
- **Refusals, in order:** `mayUse`; not archived or handed off → "not-now"; HyperFrames open → "open", `null` → "cant-tell"; `atWorkOn`, or a live when-ready or late-check lock → "at-work"; the only-copy rule → "only-copy"; nothing found → "nothing".
- **The only-copy rule,** asked whenever the recording is listed: `listsOriginal`; `originalUploaded(home, record)`; `pendingState(home, "original", id)` "none"; the original in Dropbox is a regular file, not a link, of `local.original.bytes`; `uploadedOf` of it is `true` now; the file at `recording` still has `local.original`'s size and modified time. With no recording on this Mac, the original must still be there at its size, or the copy may be the last of it. A video made from a plan fails the first and is always refused.

- [ ] **Step 1: Write the failing tests.** The look of an archived raw video, a handed-off one (no words role), one handed off with Reels alone, one with a Reel Kit edit, an archived session, a handed-off session, and an archived left-alone and an archived unanswered video: the exact title, list, stays and warning, with `ZZCLIENTZZ` in every file's and folder's name and in none of the output. One test for each refusal, and one for each clause of the only-copy rule, each asserting `error.code` and the words; among them a garbled `original/<id>.json`, a garbled `final/<id>-1.json`, a pending folder at mode 000, and a newest record cut in half. A video renamed since its reading, and one with two rough cuts under two names: each is listed, and no other file of `renders/`. Every working-copy name in the table is listed. A folder holding every "never" file above lists none of them. A link in the place of each listed file or folder: refused or left out, never listed. Look changes nothing (`snapshotOf`). Under Claude: exit 2, nothing printed.
- [ ] **Step 2: Run** `node --test tests/trash.test.js`. Expected: fail, no module.
- [ ] **Step 3: Implement.** Take `running`, `uploaded`, `ps`, `now` and `trashDir` through `deps`; with a made-up `home` and no `trashDir`, use `<home>/.Trash`.
- [ ] **Step 4: Run** it. Expected: pass. Commit.

### Task 11: `trash.js take`

**Files:** Modify `tool/trash.js`. Test: `tool/tests/trash.test.js`.

**Interfaces:**
- Produces: verb `take`, request `{"id":"…","keys":[…]}`, the keys as look gave them.
- **The order.**
  1. The answer lock (`takeAnswerLock`), so Archive and Unarchive cannot come between; then every refusal of look, on the record read again; then the episode's lock (either lock held elsewhere → "at-work"), held to the end, so no reading, upload, release or hand-off starts and an update waits (`busy.js`).
  2. `itemsOf` again. The set of keys must equal the request's; else "changed", nothing moved.
  3. A new folder `.brimm-trash` in the video's own folder, `episodeWork(home, name)`, exclusive. Each item is renamed into it under its own relative path (`video/…`, `working copy/…`), inside a pin, after one more look: a regular file, not a link, its device and inode, its real folder inside the work folder. One that fails puts every one back: "changed".
  4. The only-copy rule once more, `onlyCopy` given the **staged** path whenever the recording was on the list, so that every clause is asked again and never the weaker one for a video with no recording here; and `mayUse` again. A refusal puts every file back and says its line. Then the folder is renamed to `<Trash>/<fileSafe of "Folder in the Trash">`; `ENOTEMPTY`, `EEXIST` or `ENOTDIR` tries the next number, to 99. Any other error (`EPERM`, `EXDEV`) puts every file back and says "refused". It never copies and deletes, never asks Finder, and never unlinks.
  5. `noteTrashed` for the roles moved (`rough` has no FILES row and is not noted). A note that cannot be written is logged by code; the rows then read "Missing", and nothing is lost.
- **A crash between steps 3 and 4** leaves `.brimm-trash`. Its name has no pid, which a restart can give to another process: whoever holds the episode's lock owns the folder, so one found under that lock is a leftover. The next look or take puts it back before any other refusal, for any video kept on this Mac, archived or not, each file only where nothing is now, then goes on. One that cannot be put back is "partial", and stays. Task 12 keeps the button there for it.
- A stop is heeded until step 3 and not after. The files keep their names inside the folder in the Trash, so she or Jason can put them back by hand. The folder carries the label only. The record is not written.

- [ ] **Step 1: Write the failing tests.**

```js
const r = await take(t, look.keys);
assert.equal(r.last.ok, true);
assert.deepEqual(listAll(join(t.home, ".Trash", `${label}, from BRIMM Video Studio`)).sort(), expected);
assert.deepEqual(everythingElse(t), before);           // projects, final/, history/, record/, Original files/, poster/
assert.equal(readFileSync(recordFile, "utf8"), recordBefore);
```

  Also: keys missing one, holding one more, or another video's: "changed". Between look and take: a file replaced under the same name, a file swapped for a link to the original in Dropbox, `video/` swapped for a link, a new pending, Dropbox's word gone back to `null`, HyperFrames opened, the video unarchived: refused, everything as it was. The Trash holding a folder of that name: " 2", the first untouched; holding an empty one: used. A rename into the Trash refused with `EPERM` and with `EXDEV`: all put back, no note. A put-back that fails: "partial". `uploaded` answering `true` until the files are staged and `null` after, the original deleted then, or an `original` pending written then: "only-copy", every file back, the Trash empty, no note. `take` killed after step 3 with every role staged: `libraryDetails` still gives the button, look puts every file back, and then lists them; the same once the video is unarchived, where look puts them back and says "not-now". An archived left-alone video: taken. A session: no output or log holds the marker. After a take, `oweMissing` and `checkOriginal` owe and delete nothing (`originals.test.js`), and `libraryDetails` gives "In the Trash".
- [ ] **Step 2: Run** `node --test tests/trash.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The source may hold `rmdirSync`, for its own empty folder, and no other remover; a test reads the source for that.
- [ ] **Step 4: Run** it with `tests/originals.test.js` and `tests/edit-archive.test.js`. Expected: pass. Commit.

### Task 12: The dialog

**Files:** Create `studio-app/Sources/FilesViews.swift`, `studio-app/dev/fake-trash.mjs`. Modify `tool/library.js`, `tool/edit.js`, `Files.swift`, `AppModel.swift`, `LibraryViews.swift`, `LibraryWindow.swift`, `AppDelegate.swift`, `Check/main.swift`, `build-app.sh`, `dev/fake-library.mjs`. Test: `edit-library.test.js`, `studio-app-files.test.js`, `studio-app-fake-files.test.js`, `studio-app-brand.test.js`, `studio-app-build.test.js`, `studio-app-library.test.js`.

**Interfaces:**
- `FILES_JOBS` and `FilesJob` gain `trash`: a foot button, last, offered from the record alone: kept on this Mac, archived or `finished.revision` an integer, with a file on this Mac it could take (the Recording or Copy row, or, when archived, Words, as `row()` found them). It is offered too, whether archived or not, when a file kept on this Mac is not there and `.brimm-trash` is in the video's folder: one more stat, made only then. It is the one `files` job a gated row may have, and `RowReader` allows it there.
- `Files.swift`: `func readTrashLook(_ line: String) -> TrashLook?`; `func trashRequest(id:keys:) -> String?`. The keys go from the look to the take unshown.
- The button runs `look`. A refusal goes to the foot. Else the sheet: the title, the list, what stays, the warning when there is one, Cancel (`.cancelAction`) and "Move to Trash". Return is on neither. Its type, colours and square corners are the Add sheet's.
- Quitting while a take runs waits for it to end: it is a handful of renames. Before the click, the sheet closes with the app.

- [ ] **Step 1: Write the failing tests:** the button on an archived, a handed-off, an archived session and an archived left-alone row, on one whose files are all in `.brimm-trash`, and on no other; studio-check `trash-look`, `trash-request` and `files-quit`; an old or garbled look gives no sheet; a look with no keys gives none. The brand test names `FilesViews.swift` in every list that names `AddViews.swift`. The stand-in's scenarios `trash` (all four items) and `trash-session` (label only); the `--fake-engine` tree and print line gain `trash.js`.
- [ ] **Step 2: Run** those six files. Expected: the new tests fail.
- [ ] **Step 3: Implement.** `LibraryPictures` reads `<TMPDIR>/brimm-fake-engine/files/scenario`, starts the look as the button does, and draws the sheet alone to `library-pictures/<scenario>-sheet-<light|dark>.png`; add the names to the test that pins them.
- [ ] **Step 4: Run** the six. Expected: pass, with `node tests/library-timing.js` under a second. Build with `--fake-engine` into the scratchpad and draw both scenarios, light and dark: four pictures. Read them: Bodoni only in the title, square corners, nothing cut, the session by its label, no path. Send them to Jason with the words. Commit.

### Task 13: Chat, the documents, and the pull request, for L4b-2

**Files:** as Task 8, but not the brimm-operations guide: "Not ready yet" names nothing of the Trash.

- [ ] **Step 1: Write the failing tests:** `NOT_HERE` gains, after `free`, `{ key: "trash", asks: ["put a video in the Trash"], line: "Do it in the library window: choose the video, then Move to Trash…." }`; `delete` is unchanged. The skill's same line gains `The Trash: "Do it in the library window: choose the video, then Move to Trash…."`; it stays one line, under 600 characters, both counts unchanged.
- [ ] **Step 2: Run** `node --test tests/prompts.test.js tests/prompts-page.test.js tests/edit-free.test.js tests/studio.test.js tests/studio-ready.test.js`. Expected: fail.
- [ ] **Step 3: Implement,** and bring the documents up to date: README (what goes to the Trash, what never does, how to put it back by hand), architecture, data-model (`trashed.json`, `.brimm-trash`), decisions (Jason's answers; how L4a's archived rule stands), gotchas (the Trash cannot be looked in, and a folder's rename refuses a full one), progress, and the spec's dated notes.
- [ ] **Step 4: Run** the five, then the whole suite. Expected: pass. Commit.
- [ ] **Step 5: Ask Jason** for the words, the decisions and the pictures. Then empty `pending`, date `status` with "L4b-2's lines", put the `pending` tests back to `[]`, and change the two tests that pin `status`, as in Task 8.
- [ ] **Step 6: On his yes,** push and open the pull request, naming the lock files. After the merge, pull the Mac Studio on his yes and re-write her folder.

**Tests that list every command by hand** (`edit-gate`, `edit-refs`, `installed-words`, `local-episode`, `edit-labels`, `edit-plan`, `part-f-fixes`, `today-says.json`) need no change: this step adds no `edit.js` command. If one fails, a command was added by mistake.

## Done when

- On a made-up Mac: Free up space, Copy to…, Download, Keep in the cloud only and Move to Trash… each do their one thing, and each refusal leaves every file as it was.
- With `uploadedOf` answering `null` throughout, no recording is moved or made cloud only by any of the five.
- Her chat cannot run the three scripts, by the guard and by the scripts.
- Whole suite green on each branch; Jason has approved the words; `pending` is empty.
- **Not proved by any test:** that macOS lets the installed app's Node rename a folder into the real `~/.Trash`, and evict a Dropbox file. A refusal of either is said in words and changes nothing. The new buttons are in the app, not the checkout, so the try has an order, each step on Jason's own yes: the release to early Macs; the Mac Studio's copy of the app replaced (section 7); both tried there on one video made for it, and what macOS did written down; then the promotion, with the lock pass or `--lock-checked`.

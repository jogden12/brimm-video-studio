# The library window, step L4a (Archive): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sallie can archive any video this Mac keeps from the library window. It leaves every view but a new one, Archived, and Unarchive brings it back as it was.

**Architecture:** Two new `edit.js` commands write or clear the record's `archived` mark, which the record, `episodes`, the guide, footage and versions already read. The library starts listing archived videos, in the Archived view alone, with Unarchive as the row's button. The gate gains one rule: an archived video takes no command that would change it until it is unarchived.

**Tech Stack:** Node 22+ with `node:test`, no npm packages; Swift 5, macOS 13 floor.

**Spec:** `docs/superpowers/specs/2026-12-16-library-window-design.md`: 5.11 "Archive and Unarchive" and "Words", 5.1 (views, buttons), 5.4 (:418), section 6, and Appendix A (:977-978). Not here: the Trash, Free up space, Copy to…, Download and cloud-only (L4b), and Delete from Dropbox… (L4c). Code is cited at main `92191bb2`; run `git grep` for the names if lines have moved.

## Where the spec is wrong, put right here

Each gets a dated note in the spec (Task 6).

- **"No lock pass" (:885).** `tool/gate.js` is in `LOCK_FILES` (`ship.js` `lockPathsIn` names it), and so is the skill, `tool/studio/`. L4a changes both. So its promotion needs Jason's lock pass or his `--lock-checked`, and her folder is re-written at the Mac Studio's pull.
- **An older version can come back.** `guidePass` (edit.js) skips an archived video before it picks the newest version of a hand-off. Archiving the newest would then show the older one as waiting in BRIMM Ops. Task 3 fixes this.

## Decisions for Jason

Each has a default, which the plan is written to.

| Key | Question | Default |
|---|---|---|
| `block` | Should an archived video refuse other commands until it is unarchived? The spec is silent. Without this, her chat could edit or hand off a video she can't see in any list. | Yes. Only Play (`which`), `show`, `reveal`, `resolve` and `unarchive` work. |
| `backup` | Should an archived video's recording still go to Dropbox if it hasn't yet? Today `originals.js` `oweMissing` skips archived ones, so its only copy could stay on one Mac. | Yes, it still goes. No new poster is made. |
| `chat` | What does Claude say to "archive a video"? | It points her to the window. Her skill never runs `archive` itself. |
| words | The lines under "Words" | As drafted |

## Global Constraints

- Work in a worktree on `claude/library-l4a`, cut from `main`. Never in `~/Claude Code/brimm-video-studio`. Never read a `.env` file.
- A failing test first, then the code. Whole suite before the pull request: `cd tool && node --test` (about 4 minutes).
- Nothing is pushed, merged or released without Jason's yes for that step.
- Nothing is deleted or moved by any command here. `archive` and `unarchive` write the record and nothing else.
- A gated video is named by its label only (`shownName`, `namedAs`), in every reply and sentence.
- Every word she reads is in `tests/fixtures/library-words.json`. New lines sit in `pending` until Jason approves them.
- The hand-off files, their fixtures and `tests/contract.test.js` do not change. No launch agent changes.
- No layout change to the record: `archived` is already `null` or `{ at }` (episode.js:492), so older builds read these records as they do now.

## Words

All drafts, for Jason. `<name>` is the library's name for the video.

| Where | Line |
|---|---|
| View | "Archived"; when empty, "Nothing archived." |
| Row's stage | "Archived" |
| Buttons | "Archive", "Unarchive" |
| Archived | "<name> is archived. Unarchive brings it back." |
| Archived already | "<name> is archived already." |
| Unarchived | "<name> is back in your videos." |
| Not archived | "<name> isn't archived." |
| Work running | "Studio is still at work on <name>. Archive it when that is done." |
| A footage part | "<name> is footage for a planned video, so it isn't archived on its own." |
| Any other command | "This video is archived. Unarchive it first, in the library's Archived view." (names nothing, as the gate's other lines do) |
| A plan's title is taken | "Another plan is called <name> now, so this one can't come back under that name." |
| Chat, "archive a video" | "Archive it in the library window: choose the video, then Archive." |

The chat's "delete a video" keeps today's "That isn't ready yet. Ask Jason." until L4c.

## Review Focus

1. The newest version of a handed-off video is archived: the older version must not appear as waiting in BRIMM Ops (Task 3).
2. An archived session, or one held beside a session, keeps its label name and "S" or "?" tile, in Archived and nowhere else, Sessions included (Task 3).
3. Archive is pressed while a reading, copy or hand-off runs, or while Reel Kit is queued, working or rendering: refused, record unchanged (Task 2).
4. A dropped plan now shows in Archived. Unarchiving it when a live plan has its title: refused, record unchanged (Task 2).
5. An archived record that Dropbox left in two copies: its row still shows, and Unarchive says why it can't write rather than losing a change (Task 2, Task 3).

## Files

| File | Change |
|---|---|
| `tool/gate.js` | `archive`, `unarchive` in the lists; the archived rule |
| `tool/edit.js` | the two commands, `HELP`, `COMMANDS`; `guidePass`; `passedOverRows`; `libraryDetails` |
| `tool/plan.js` | export `dropPlan` for `archive` and `plannedWith` for `unarchive` |
| `tool/originals.js` | `oweMissing` no longer skips an archived video |
| `tool/library.js` | view, stage, words, `RUNNABLE`, `archiveAction` |
| `tool/prompts.js`, `tool/studio/SKILL.md`, `tool/studio/SKILL-open.md` | what Claude says |
| `tool/studio-app/Sources/Library.swift`, `tool/studio-app/dev/fake-library.mjs` | the two run forms; the stand-in |
| `BRIMM operations/docs/guide/brimm-ops-guide.html` | "Not ready yet" |

---

### Task 1: The gate

**Files:** Modify `tool/gate.js`. Test: `tool/tests/gate.test.js`, `tool/tests/planned-gate.test.js`.

**Interfaces:**
- Produces: `UNANSWERED` gains `"archive"`, `"unarchive"` (so `SESSION` and `SESSION_TAUGHT` do too); `PLANNED` gains both. `export const ARCHIVED = ["archive", "unarchive", "which", "show", "reveal", "resolve"]` (`resolve`, or an archived record in two copies could never be put right). `export const ARCHIVED_WHY` holds the "Any other command" line. `gateFor(command, record, …)` returns `ARCHIVED_WHY` for a record whose `archived` is set when `command` is not in `ARCHIVED`, before its other rules; for a planned record `plan` passes too, since `planFor` says a dropped plan is dropped.

- [ ] **Step 1: Write the failing tests.** For an unanswered, a left-alone, a not-cleared session and a planned record: `gateFor("archive", r)` and `gateFor("unarchive", r)` allow. For an answered raw record with `archived: { at }`: every name in `COMMAND_NAMES` that is neither in `ARCHIVED` nor `UNSCOPED` gives `ARCHIVED_WHY`. For an archived, not-cleared session, `reveal` is still refused as it is today. A dropped plan still gets `planFor`'s "The plan for … was dropped." for `plan`, so `plan` on an archived planned record passes the gate.
- [ ] **Step 2: Run** `node --test tests/gate.test.js tests/planned-gate.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Check that no detached run (`read`, `workcopy`, `bring`, `finish`, `join`) can start on an archived record: Task 2 refuses to archive while one runs, so the rule may cover them.
- [ ] **Step 4: Run** the same command. Expected: pass. The walk over `COMMAND_NAMES` fails until Task 2 adds the commands; if so, commit Tasks 1 and 2 together.

### Task 2: `archive` and `unarchive`

**Files:** Modify `tool/edit.js`, `tool/plan.js`. Test: create `tool/tests/edit-archive.test.js`, using the helpers of `tests/episodes.js`.

**Interfaces:**
- Consumes: `episodeFor`, `takeAnswerLock`/`releaseEpisodeLock`, `readEpisode`, `save`, `namedAs`, `isPart`, `runningCommand` (as `leaveCommand` uses them); Task 1's lists.
- Produces: `node edit.js archive "<video>"` and `unarchive "<video>"`, `--json` included as for every command. `plan.js` exports `plannedWith(ctx, title)` (it already passes over archived plans, so the one coming back never matches itself) and `dropPlan(ctx, { found, record }, done)`, where `done` is the line said once written, today's "The plan for … is dropped." by default; `archive` gives its own.

- [ ] **Step 1: Write the failing tests.** Each asserts the exit code, the exact line from "Words", and the record.
  - `archive` on a raw, a finished, a left-alone, an unanswered and a session record: 0; the new record equals the old one but for `archived: { at }`, `rev` and the writer; every other file in the episode's folder is unchanged.
  - `unarchive` after it: 0; the record equals the first one but for `rev` and the writer, with `archived: null`.
  - `archive` twice, and `unarchive` on one not archived: 0, "already" and "isn't archived", `rev` unchanged.
  - A part: 1. A planned video with footage: 1, with `dropPlan`'s own line. A planned video without: 0, archived.
  - `runningCommand` answering `read`, then `finish`: 1, record unchanged. The same with a Reel Kit run queued, working and rendering, the states the guide's `facts.reelKit` gives.
  - `unarchive` on a plan when a live plan answers `plannedWith` for its title or its `shownName`: 1, record unchanged.
  - `resolve` on an archived record with a conflicted copy runs as it does today.
  - A record kept on another Mac: refused in `gateOf`'s words. One with a conflicted copy: 1, nothing written.
  - A session's lines hold its label and never its file name.
- [ ] **Step 2: Run** `node --test tests/edit-archive.test.js`. Expected: fail, the command is unknown.
- [ ] **Step 3: Implement** `archiveCommand(ctx, rest)` and `unarchiveCommand(ctx, rest)` on `leaveCommand`'s pattern: take the lock, read again under it, check, `save`. Add both to `COMMANDS` and `HELP`.
- [ ] **Step 4: Run** the file, then `node --test tests/gate.test.js tests/edit-plan.test.js tests/edit.test.js`. Expected: pass. Commit.

### Task 3: The list

**Files:** Modify `tool/library.js`, `tool/edit.js`. Test: `tool/tests/library.test.js`, `tool/tests/edit-library.test.js`, `tool/tests/edit-guide.test.js`, `tool/tests/library-timing.js`, `tool/tests/fixtures/library-words.json`.

**Interfaces:**
- Produces, in `library.js`: `VIEWS` gains `{ id: "archived", words: "Archived", empty: "Nothing archived." }` between `left` and `all`. `STAGES.archived = stage("Archived", "archived", { label: "Unarchive", run: ["unarchive"] }, "Imported")`. `RUNNABLE` gains `["archive", "<id>", "--json"]` and `["unarchive", "<id>", "--json"]`. `archiveAction(id, name)` gives `{ do: "run", label: "Archive", run: ["archive", id, "--json"], say: WORDS.talk(name) }`.
- `LIFECYCLE` does not change. `viewsOf` returns `["archived"]` alone for the archived stage: not All, Sessions or a Mac's view. `buttonOf` puts the id in for `unarchive`, gated or not, and gives null for another Mac's video.

- [ ] **Step 1: Write the failing tests.**
  - The world of `library-world.js` lists its archived videos: each has `views` `["archived"]`, stage "Archived", the Unarchive button; `counts` for every other view are what they were. The two assertions that leave archived videos out (edit-library.test.js:50 and :1341) change, as do `library-timing.js`'s totals.
  - A gated archived row: label name, its `?` or `S` tile, no poster, Play when the recording is whole here, Unarchive.
  - The sentinel test (`ZZCLIENTZZ`) covers an archived session.
  - Archive is an action on every row that has an id, is kept here, and is not archived, an older version, conflicted, unreadable, newer or still arriving; gated rows get it beside Play.
  - Another Mac's archived video: in Archived, naming its Mac, with no button.
  - Two versions of one hand-off with the newest archived: the older is not in `guidePass`'s items and has no lifecycle view, in the library and in `guide`.
  - An archived record with a conflicted copy still gives one row, in Archived.
- [ ] **Step 2: Run** `node --test tests/library.test.js tests/edit-library.test.js tests/edit-guide.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** `passedOverRows` gains `s.why === "archived"`, built as its `left` branch builds one (held, unsure, `keptOn`). In `guidePass`, `newest` also counts the hand-offs of archived records, so an older version is passed over as `older`; the archived one stays skipped as `archived`. Words go to `pending`.
- [ ] **Step 4: Run** the same command, and `node tests/library-timing.js`. Expected: pass, within its bounds. Commit.

### Task 4: The recording still reaches Dropbox

**Files:** Modify `tool/originals.js:261` and its comment at :231. Test: `tool/tests/originals-import.test.js`.

- [ ] **Step 1: Write the failing test.** An archived raw video with its recording on this Mac, no pending, imported after `originals.json` `from`, under a current Dropbox word: `oweMissing` owes its `upload`. Its Mac copy is not deleted. `posters.js` owes it nothing, as today.
- [ ] **Step 2: Run** `node --test tests/originals-import.test.js`. Expected: fail.
- [ ] **Step 3: Implement:** drop `record.archived` from that one condition. A dropped plan has no `video`, so it is still passed over.
- [ ] **Step 4: Run** it with `tests/originals.test.js` and `tests/posters.test.js`. Expected: pass. Commit.

### Task 5: The window

**Files:** Modify `tool/studio-app/Sources/Library.swift` (`allowedForms`, :121), `tool/studio-app/dev/fake-library.mjs`. Test: `tool/tests/studio-app-library.test.js`, `tool/tests/fixtures/library/shape-2.json`.

- [ ] **Step 1: Write the failing tests.** The test that deep-equals `allowedForms` and `RUNNABLE` covers the two forms. Add: a gated row keeps an `archive` action (only `reveal` is dropped); an unknown fourth word after `archive <id> --json` is refused.
- [ ] **Step 2: Run** `node --test tests/studio-app-library.test.js`. Expected: fail.
- [ ] **Step 3: Implement** the two forms. Views, buttons and actions are drawn from Node's line, so no view code should change. If one does, stop and say so.
- [ ] **Step 4:** Run the tests. Then, with the stand-in, take pictures in light and dark of: All with Archive in the details, a gated row's details, Archived with a row, and Archived empty. Look at each. Commit.

### Task 6: What Claude says, and the documents

**Files:** Modify `tool/prompts.js:152`, `tool/studio/SKILL.md:246`, `tool/studio/SKILL-open.md:242`, `tests/prompts.test.js:359`, `tests/edit-free.test.js:340`, `tests/fixtures/today-says.json` (`UPDATE_TODAY=1`), the spec, `docs/memory/decisions.md`, `progress.md`, `docs/wiki/architecture.md`, `docs/wiki/data-model.md`. In brimm-operations, a branch `claude/archive`: the guide's "Freeing space, archiving and checking the setup" line and its tests.

- [ ] **Step 1: Write the failing tests:** `notHereLine("delete")` is unchanged and its `asks` are `["delete a video"]`; `notHereLine("archive")` is the chat line; both skills' line reads `- Checking the setup, freeing space: "That isn't ready yet; ask Jason."` and a new line says `- Archiving a video: "Archive it in the library window: choose the video, then Archive."`
- [ ] **Step 2: Run** `node --test tests/prompts.test.js tests/studio.test.js tests/edit-free.test.js`. Expected: fail.
- [ ] **Step 3: Implement**, with the documents and the spec's dated notes. In brimm-operations, archiving leaves "Not ready yet"; search that guide for any other line it changes.
- [ ] **Step 4:** Run the whole Studio suite and the guide's tests there. Commit both, unpushed.

### Task 7: Jason's yes, and the pull requests

- [ ] Put the words and the three decisions on one page for Jason. Carry his answers into `library-words.json`, with `pending` empty.
- [ ] On his yes, push and open both pull requests, saying they merge together. Merge only on his next yes.
- [ ] The Mac Studio's pull and re-writing her folder, the release, and its promotion with `--lock-checked` or the lock pass are each asked for apart. L4a can wait for L4b to share one release.

## Done when

- An archived video is in Archived and in no other view, count, guide step or `episodes` line, and Unarchive puts it back where it was.
- Archiving changes the record and no other file.
- No archived session's name or file name leaves Node.

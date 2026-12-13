# Reading progress in her chat, and the guide in the side panel: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While Claude reads a video the guide gives the time left, her chat says one line about every 5 minutes until the video is ready, and "Show me the guide" shows the guide in her side panel.

**Architecture:** Two pull requests. PR A (`claude/reading-progress`, Tasks 1-3): the reading's start is when its Claude call began (its `read.asking.json` marker) and its speed is `rates.json`, which the reading now keeps (Task 1's rulings A-C, 13 Dec, in the ledger); `guide "<video>" tell` ends every 5 minutes with a progress line and a `For Claude:` line that has her chat run it again. PR B (`claude/guide-side-panel`, from main after A merges, Tasks 4-6): `prompts page` stages the guide as a page of kind `guide` with `storyboard-opening.js` `stagePage`, and prints the exact Artifact publish, as `reelkit storyboard` does.

**Tech Stack:** Plain Node 22 JavaScript in `tool/`, `node:test`, no packages.

**Spec:** `docs/superpowers/specs/2026-12-13-reading-progress-and-guide-panel-design.md`

## Global Constraints

- Node 22 or later, no npm packages. `cd tool && node --test` passes whole at the end of each task.
- Write a failing test first, then the code (CLAUDE.md).
- No guessed time: with no measured speed, no lock time, or a session's reading, no time is said (today's words stay).
- Lines for her chat start `For Claude: ` (`reel-kit-commands.js` `FOR_CLAUDE`) and are never said to her.
- Her skill: background waits run with the Bash tool's run_in_background, never Monitor. Both skills stay under 270 lines and 600 characters a line (`tests/studio.test.js`).
- Every new line she reads is listed in the PR for Jason's approval word for word; the words below are proposals until he approves them.
- The guide page holds nothing of a video or a session, and is never shared.

## Review Focus

1. A Mac with no measured "Asking Claude" speed in `rates.json`: the reading says today's words, no time (Task 1 test).
2. A reading past its estimate: "taking longer than usual", never "less than a minute left" for long or a negative time (Task 1 test).
3. A video that is ready within the first 5 minutes of `tell`: its done line at once, and no `For Claude:` line (Task 2 test).
4. The twelfth round of `tell`: today's "still on its way after 60 minutes" line and no `For Claude:` line, so updates end (Task 2 test).
5. A guide publish her chat could not make: `prompts page local` opens it in her browser as today (Task 5 and 6 tests).

---

## PR A: reading progress (branch `claude/reading-progress`)

### Task 1: The time left of a reading

**Files:**
- Modify: `tool/detached.js` (`runningRun`), `tool/guide.js` (new `readingIn`, the `reading` stage's text), `tool/edit.js` (`guideReading`)
- Test: `tool/tests/guide.test.js`, `tool/tests/edit-guide.test.js`

- Superseded in part (rulings A, C and G, 13 Dec): the time counts from the reading's first Claude call (`read.asking.json`), not the lock's mtime; `runningRun` gives no `since`; over is the estimate plus max(2 minutes, a quarter of it); a reading keeps its speeds only from a video of 5 minutes or more. The steps below are as first written.
**Interfaces:**
- Produces: `runningRun(...)` gives `{ pid, command, nonce, since }`, `since` the lock file's mtime in ms or null when it can't be read. `readingIn(rates, seconds, kind) -> number|null` in guide.js: a raw video's is `roughIn(rates, seconds)`; a finished video's or a short video's is `Math.round(rates["Asking Claude"] * seconds)`; null for a session, an unknown kind, an unknown speed or length. VideoFacts gain `readingLeft` (seconds, or null) and `readingOver` (boolean) while `reading` is "running".

- [ ] **Step 1: Write the failing tests**
  - `readingIn`: `readingIn({ "Asking Claude": 0.3, "Making the rough cut": 0.12 }, 600, "raw") === 252`; same rates, `"short video"` → `180`; `"session"` → `null`; `{}` → `null`; length `0` → `null`.
  - The `reading` stage's text with `readingLeft: 180, readingOver: false`: `Claude is reading it, about 3 minutes left. A notice comes when it is done; then say "what did Claude find?".`
  - With `readingOver: true`: `Claude is reading it, and it is taking longer than usual. A notice comes when it is done; then say "what did Claude find?".`
  - With `readingLeft: null, readingOver: false`: today's text, unchanged.
  - In `edit-guide.test.js`, a video whose reading lock is held and whose lock mtime is 60 s ago, on a Mac whose rates.json gives "Asking Claude" 0.3, the video 600 s long, kind short video: `guide "<video>"` says `about 2 minutes left`; with no rates.json, today's words; with the lock 600 s old (estimate 180 s: more than twice it, and 420 s past it), `taking longer than usual`; a session's reading, today's words.
- [ ] **Step 2: Run them, watch them fail.** `cd tool && node --test tests/guide.test.js tests/edit-guide.test.js` → FAIL: `readingIn` not exported, words differ.
- [ ] **Step 3: Implement.** `runningRun` adds `since` (`statSync(lock).mtimeMs`, null on error). `guideReading` gets the run (not just its command) and, when it is "read" and there is no late check, gives `readingLeft = Math.max(0, Math.round(estimate - elapsed))` and `readingOver = elapsed > 2 * estimate && elapsed - estimate >= 300`, with `elapsed = (ctx.now() - since) / 1000`; both null/false when `readingIn` or `since` is null. When `readingOver`, `readingLeft` is null. The stage text uses `aboutLeft` (progress.js). `session-reading` is untouched.
- [ ] **Step 4: Run them, watch them pass; then `cd tool && node --test`.** Expected: all pass. A pinned guide text in `tests/fixtures/today-says.json` changes only if the fixture holds a running reading; regenerate with `UPDATE_TODAY=1` and check the diff holds only these words.
- [ ] **Step 5: Commit.** `git commit -m "The guide gives a reading's time left, from its lock's time and this Mac's speed"`

### Task 2: `guide "<video>" tell` says a line every 5 minutes

**Files:**
- Modify: `tool/guide.js` (`UPDATE_MS`, `TELL_ROUNDS`, `progressLine`, `AGAIN`), `tool/edit.js` (`tellWhen`, `guideCommand`'s `tell` form, HELP)
- Test: `tool/tests/edit-guide.test.js` (beside the existing `tell` tests), `tool/tests/guide.test.js`

**Interfaces:**
- Consumes: Task 1's facts (the progress line carries the next step's text, which has the time left).
- Produces: `guide "<video>" tell [<n>]`, n an integer 1 to 12, 1 when left out. `UPDATE_MS = 5 * 60 * 1000`; `TELL_ROUNDS = 12`; `progressLine(item) = \`${facts.name}: Still on its way. ${next.text}\``; the again line `For Claude: still on its way. Run this in the background next: guide <x> tell ${n + 1}`, <x> the video's id, else its label, in the quotes her guards accept (Task 2's Ruling D and quoting ruling, 13 Dec)

- [ ] **Step 1: Write the failing tests** (with the existing fake clock and `wait`):
  - A video still reading after 5 minutes, `tell`: said is exactly `[progressLine, "For Claude: still on its way. Run this in the background next: guide "<id>" tell 2"]`, and the command ends at 5 minutes, not 60.
  - The same with `tell 3`: its again line ends `tell 4`.
  - The same with `tell 12`: said is `[stillLine(...)]` with `60 minutes`, and no `For Claude:` line.
  - A video that is read 2 minutes in: said is its one done line, as today, no `For Claude:` line.
  - `tell 0`, `tell 13`, `tell x`: the help, ending 2.
- [ ] **Step 2: Run them, watch them fail.** → FAIL: `tell` waits 60 minutes; `tell 3` refused.
- [ ] **Step 3: Implement.** `tellWhen(ctx, item, round)` waits up to `UPDATE_MS` (polling `TELL_POLL_MS` as now); a line found → said, as today. None found: round < `TELL_ROUNDS` → `progressLine(seen)` then the again line; round = `TELL_ROUNDS` → `stillLine(seen)` (TELL_MS stays 60 minutes for its words). Update the JSDoc and HELP for `tell [<n>]`.
- [ ] **Step 4: Run them, watch them pass; then `cd tool && node --test`.** Expected: all pass; regenerate `today-says.json` for the HELP text only, as in PR #100.
- [ ] **Step 5: Commit.** `git commit -m "guide tell ends every 5 minutes with a progress line, and her chat runs it again"`

### Task 3: Her skill says each update and waits again

**Files:**
- Modify: `tool/studio/SKILL.md`, `tool/studio/SKILL-open.md` (the "Tell me when it's ready" row and the "After a command that starts work in the background" bullets), `README.md` (the `guide` row), `docs/memory/progress.md`, `docs/memory/decisions.md`
- Test: `tool/tests/studio.test.js`

- [ ] **Step 1: Write the failing test** in `studio.test.js`: in both skills, the line that runs `guide "<video>" tell` in the background also says, in these words: `When it ends with a For Claude line, tell her the line before it in plain words, then run the command that line gives after "next:", exactly as written, in the background, without asking; never say the For Claude line.` Both skills under 270 lines.
- [ ] **Step 2: Run it, watch it fail.**
- [ ] **Step 3: Implement** by changing the existing bullets (no new line; the skill is at 268 lines). Note in decisions.md: Jason approved the design 13 Dec; the 5-minute interval; no time for sessions.
- [ ] **Step 4: `cd tool && node --test`.** Expected: all pass.
- [ ] **Step 5: Commit, push, open PR A** listing every new line she reads (Task 1's two, Task 2's progress line) for Jason's approval.

---

## PR B: the guide in the side panel (branch `claude/guide-side-panel`, from main after PR A)

### Task 4: The guide page can put one step first

**Files:**
- Modify: `tool/prompts-page.js` (`pageHtml`)
- Test: `tool/tests/prompts-page.test.js`

**Interfaces:**
- Produces: `pageHtml({ version, list, first })`: with `first` a step's id, that step's section comes before the flowchart, and is not repeated below; with none, the page is byte for byte today's. An unknown `first` throws.

- [ ] **Step 1: Write the failing tests:** `pageHtml({ version: "1.2.1", first: "drop" })` has `id="step-drop"` before `id="flow"`, once; `pageHtml({ version: "1.2.1" })` equals today's output (compare with the function as it stands, held in the test as the no-`first` call); `first: "nope"` throws.
- [ ] **Step 2: Run, watch fail.** **Step 3: Implement.** **Step 4: Run, pass, then `node --test`.**
- [ ] **Step 5: Commit.** `git commit -m "The guide page can put the step she asked about first"`

### Task 5: `prompts page` stages the guide for the side panel

**Files:**
- Modify: `tool/storyboard-opening.js` (`KINDS` gains `"guide"`), `tool/edit.js` (`promptsPage`, `promptsCommand`, HELP), `tool/prompts-page.js` (`stepPageHtml` is removed with its uses once nothing opens it)
- Test: `tool/tests/edit-prompts.test.js`, `tool/tests/storyboard-opening.test.js`

**Interfaces:**
- Consumes: Task 4's `first`; `stagePage(home, studioFolder(home), { from, slug: "guide", kind: "guide", title: "Your Studio guide" })` and `publishInput(page)`; `FOR_CLAUDE`.
- Produces: `prompts page` writes `<support>/guide/index.html` and `<support>/guide/files.json` (`[]`), stages them, and says `The guide is ready for the side panel.` then `For Claude: publish it with the Artifact tool exactly as this gives it, after reading its file_path whole: <publishInput JSON>`. `prompts page local` is today's browser page (`The guide is open in your browser.`). `prompts how "<step>"` stages the page with that step first and says the step's line, `The guide is ready for the side panel.`, the publish line, and its card.

- [ ] **Step 1: Write the failing tests:** the said lines above, exactly; the registry holds one page of kind `guide`, slug `guide`, and a second `prompts page` keeps its recorded URL (same page, new version); `openingDecision` lets the printed publish through and refuses it with one field changed; `prompts page local` opens the browser as today's test did; nothing is opened by `prompts page`.
- [ ] **Step 2: Run, watch fail.** **Step 3: Implement**, the publish line made as `reel-kit-commands.js` makes its own (export a shared `publishLine` from `storyboard-opening.js` and use it in both). **Step 4: Run, pass, then `node --test`.**
- [ ] **Step 5: Commit.** `git commit -m "prompts page stages the guide for the side panel, as a storyboard is"`

### Task 6: Her chat shows the guide in the side panel

**Files:**
- Modify: `tool/studio/prompts.md` (the "Show me the guide" and how-to rules), `tool/studio/CLAUDE.md`, `tool/studio/CLAUDE-open.md` (the side-panel line names the guide too), `README.md`, `docs/wiki/data-model.md` (`guide/files.json`, the registry's `guide` kind), `docs/memory/progress.md`, `docs/memory/decisions.md`
- Test: `tool/tests/studio.test.js` (RULES, FORMS gain `prompts page local`, STRICT_SHA)

- [ ] **Step 1: Write the failing test:** prompts.md's guide rule reads: `"Show me the guide", tapped or said: run \`prompts page\`; say its first line as given, then read the file its For Claude line names, whole, and publish with the Artifact tool exactly the input that line gives, nothing added or changed; never share the page. If the publish fails, run \`prompts page local\` and say its line.` The how-to rule publishes the same way. CLAUDE.md's line 6 says the storyboard and the guide are private pages in the side panel, never shared.
- [ ] **Step 2: Run, watch fail.** **Step 3: Implement.** **Step 4: `cd tool && node --test`**, STRICT_SHA updated to the new hash.
- [ ] **Step 5: Commit, push, open PR B** listing her new line `The guide is ready for the side panel.` for Jason's approval.

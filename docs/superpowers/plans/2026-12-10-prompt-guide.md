# Studio's Prompt Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sallie can ask her Studio chat for help and get a card of the prompts that fit where her newest video is, open a guide page with a flowchart of every prompt, and get a short "why, then where" for what Studio never does, all from one list that tests tie to her skill and the guide.

**Architecture:** A pure data module, `tool/prompts.js` (steps, prompts, the "not here" list, the card builders), and a pure page builder, `tool/prompts-page.js`. `edit.js` gets one command, `prompts`, which reads the guide's facts for a video and prints cards, lines, or writes and opens the page. Her skill gets one row that sends her to a new `prompts.md` beside it, written into her folder by `tool/studio.js` as `script.md` is.

**Tech Stack:** Node 22 plain JavaScript, `node:test`, no packages.

**Spec:** `docs/superpowers/specs/2026-12-10-prompt-guide-design.md` (approved by Jason, 10 Dec 2026).

## Global Constraints

- Plain JavaScript in `tool/`, Node 22 or later, no npm packages. Write a failing test first, then the code.
- Her chat runs only `edit.js` and her skill. Every new command lives in `edit.js` (`COMMANDS`, `COMMAND_NAMES`, `HELP`).
- Cards are `AskUserQuestion` shapes, `{ questions: [{ question, header, multiSelect: false, options: [{ label, description }] }] }`, at most 4 options. Claude never words one: every label comes from the list.
- Printed line names: `Prompt card: ` (the prompt card and the "Did you mean" card). The page's one line: `The guide is open in your browser.`
- The card question: `What would you like to do with <name>?`; with no video under way, `What would you like to do?`. The "Did you mean" card: `Did you mean one of these?`, with `None of these` last. The guide's option: `Show me the guide`, with the description `Every prompt, start to finish, and a flowchart.`
- The "not here" lines are the spec's six, word for word, until Jason changes them on the review page (Task 5).
- Every line she reads (card questions, each prompt's `does`, each step's line, each "not here" line) goes to Jason for approval word for word before merge.
- Her skill stays under 270 lines and 600 characters a line, a table row under 400 (`tests/studio.test.js`). No other row of it is reworded except as Task 4 says.
- The page: one HTML file, no `<script>`, no `http://` or `https://`, written to `~/Library/Application Support/BRIMM Video/guide/index.html`, opened with `/usr/bin/open`. Brand colours from `tool/brand/brand.md`; font-family `"Josefin Sans", -apple-system, sans-serif`, nothing loaded.
- No test calls the real `open`, `claude` or HyperFrames: stand-ins (`ctx.deps.run`).
- The guide words BRIMM Ops quotes from `tool/guide.js` don't change.

## Review Focus

1. A client session's card: never HyperFrames, never Reel Kit, never a Reel's prompt, whatever its stage.
2. A prompt whose placeholder only she can fill ("Call it …", "It's Hormozi, not Hormozy"): never on a card, so no tapped label carries a `<…>` or `…` that Claude would run as typed; it is on the page.
3. No video under way at all (a fresh Mac, or every video handed off): `prompts` still prints a card ("What would you like to do?") and exits 0.
4. A name with a double quote, a colon or an accent in the card question and on the page: the JSON stays valid and the page escapes it.
5. The support folder missing, or `open` failing: `prompts page` says so plainly without a path and exits non-zero; nothing half-written is left.

---

### Task 1: The list, `tool/prompts.js`

**Files:**
- Create: `tool/prompts.js`
- Test: `tool/tests/prompts.test.js`

**Interfaces:**
- Consumes: `tool/guide.js` `REEL_KIT_STATES`; the stage names `tool/guide.js` passes to `toDo("…")` (the test reads them from guide.js's source with `/toDo\("([a-z0-9-]+)"/g`), plus `ops` and `done`.
- Produces:
  - `STEPS`: `[{ id, title, line, lane, stages: string[] }]`, lanes `"main" | "session" | "script" | "reel-kit" | "any"`, in flowchart order.
  - `PROMPTS`: `[{ say, also: string[], does, steps: string[], reelKit: boolean, card: boolean, when: { notSession?, app?, kit?, reel? } }]`, in the order cards take them; `card: false` for a prompt whose placeholder only she can fill.
  - `NOT_HERE`: `[{ key, asks: string[], line }]`, keys `post`, `ai-sallie`, `session-out`, `opusclip`, `change-studio`, `delete`.
  - `stepOf(stage: string) → step | null` (`reel-kit-<state>` maps to the Reel Kit step).
  - `cardFor(facts) → card` (facts as `edit.js` `guideItems` gives them, plus `stage` and `reelNumbers: number[]`; `null` facts for no video under way).
  - `likeCard(says: string[], facts|null) → { card } | { why }`.
  - `notHereLine(key) → string | null`, `notHereList() → string[]` (one line per key: `<key>: <asks joined by ", ">`).
  - `offered(prompt, facts) → boolean`, the `when` check.

- [ ] **Step 1: Write the failing tests** in `tool/tests/prompts.test.js`:
  - `every stage the guide can return belongs to exactly one step` (stages from guide.js's source, `ops`, `done`, and `reel-kit-${s}` for each of `REEL_KIT_STATES`); the shared stages `waiting`, `waits-v2`, `on-other-mac`, `open-elsewhere`, `blocked`, `conflicted` are in the `any` step.
  - `every step has at least one prompt`.
  - `the list and her skill name the same phrases, exactly`: read `tool/studio/SKILL.md`; take each quoted phrase (`"…"`) in the first cell of every row of "What she says, and what to run", "A client or group session" and "A Reel Kit edit", and each quoted phrase in the "Guide her" section's bullets that begin with a quoted phrase; every one is a `say` or `also`, and every `say` and `also` is one of them. Card answers ("Yes", "No", the kinds in "The card: what a video is") are excluded by section.
  - `a session's card offers no HyperFrames, no Reel Kit and no Reel`: for every stage of the session lane and the `any` step, `cardFor({ kind: "session", session: {…}, app: true, kitReady: true, upright: true, reelNumbers: [2], … })` has no label containing "HyperFrames", "Reel Kit" or "Reel ".
  - `a card leaves out what the Mac or the video can't do`: `app: false` → no "HyperFrames"; `kitReady: false` or `upright: false` → no "Reel Kit"; `reelNumbers: []` → no "Reel 2".
  - `a card is at most four options, the last "Show me the guide"`, for every stage, and the question names `facts.name`; with `null` facts the question is `What would you like to do?`.
  - `a card fills a Reel's number from the video, never offers a card: false prompt, and offers no label with < > or …` (Focus 2).
  - `likeCard takes only the list's words`: a `say` or `also` gives a card with `None of these` last; any other wording gives `{ why }`; more than three gives `{ why }`.
  - `notHereLine gives the spec's six lines, word for word`, and `notHereLine("nope")` is `null`.

- [ ] **Step 2: Run** `cd tool && node --test tests/prompts.test.js`. Expected: FAIL, `Cannot find module '../prompts.js'`.

- [ ] **Step 3: Write `tool/prompts.js`.** Every prompt of her skill's tables and "Guide her" bullets, each `say` exactly as the skill quotes it. Each `does` a plain line of at most 80 characters, no path, no command, no client. A prompt with a placeholder only she can fill (`…`, `<name>`, `<label>`, `<title>`, an example name such as Hormozi) is `card: false`: on the page, never on a card. A Reel's prompt (`Make Reel 2`, `Open Reel 2 in HyperFrames`) is filled with the first of `facts.reelNumbers` and needs `when.reel`.

- [ ] **Step 4: Run** `cd tool && node --test tests/prompts.test.js`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tool/prompts.js tool/tests/prompts.test.js
git commit -m "prompts.js: the steps, the prompts and what Studio doesn't do, in one list, with the cards built from it"
```

### Task 2: The page, `tool/prompts-page.js`

**Files:**
- Create: `tool/prompts-page.js`
- Test: `tool/tests/prompts-page.test.js`

**Interfaces:**
- Consumes: `STEPS`, `PROMPTS`, `NOT_HERE` from Task 1.
- Produces: `pageHtml({ version: string }) → string`, one whole HTML document.

- [ ] **Step 1: Write the failing tests**:
  - `holds every step, every prompt and every "not here" line`, each `say` and `also` HTML-escaped.
  - `the flowchart has a box per step, in order, each linking to its section` (`href="#step-<id>"` and `id="step-<id>"`, in `STEPS` order).
  - `marks each Reel Kit prompt` (`class="kit"` on its entry) and has no mark on any other.
  - `has no script and nothing from the internet`: no `<script`, no `http://`, no `https://`, no `@import`, no `url(` outside `#`.
  - `names Studio's version` in the page, escaped.
  - `escapes a step title or prompt holding < > & "` (a list fed through a test seam: `pageHtml({ version, list })`, `list` defaulting to the module's).

- [ ] **Step 2: Run** `cd tool && node --test tests/prompts-page.test.js`. Expected: FAIL, module not found.

- [ ] **Step 3: Write `tool/prompts-page.js`.** Flowchart in HTML and CSS: the main lane as a column of boxes with arrows between them (CSS borders or one small inline SVG per arrow); "Edit" as a row of three boxes (Reel Kit, HyperFrames, As it is); the side lanes as columns beside it. Then one `<section id="step-<id>">` per step: its title, its line, then each prompt in quotes with its other wordings and its `does`. Then "What Studio doesn't do". Brand colours as CSS custom properties; readable from 375 px wide up.

- [ ] **Step 4: Run** `cd tool && node --test tests/prompts-page.test.js`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tool/prompts-page.js tool/tests/prompts-page.test.js
git commit -m "prompts-page.js: the guide page, a flowchart and every prompt at its step, built from the list"
```

### Task 3: The command, `edit.js prompts`

**Files:**
- Modify: `tool/edit.js` (imports; `guideFacts`: add `reelNumbers`; new `promptsCommand`; `COMMANDS`; `HELP`)
- Test: `tool/tests/edit-prompts.test.js`

**Interfaces:**
- Consumes: `cardFor`, `likeCard`, `notHereLine`, `notHereList` (Task 1); `pageHtml` (Task 2); `guideItems`, `ordered`, `findIn`, `buildOf`/`ctx.build`, `writerOf`.
- Produces: `prompts`, `prompts "<video>"`, `prompts like "<say>" …`, `prompts not ["<key>"]`, `prompts page`. Exit 0 on success, 1 on a refusal said plainly, 2 on a wrong form (prints `HELP`).

- [ ] **Step 1: Write the failing tests**, on `guideWorld` (`tests/guide-world.js`) and `on` (`tests/workcopy-world.js`):
  - `prompts prints the card for her newest video under way`: one line, `Prompt card: ` and JSON equal to `cardFor` of that item's facts (with `stage` from `item.next.stage`); the first item of `ordered(items)` that is not done.
  - `prompts "<video>" prints that video's card`; an unknown video is refused with `findIn`'s words, exit 1.
  - `prompts with no video under way prints "What would you like to do?"` and exits 0 (Focus 3).
  - `guideFacts gives reelNumbers`: the record's Reels' numbers, `[]` for none.
  - `prompts like prints a card of the named prompts`, and refuses one not in the list with its `why`, exit 1.
  - `prompts not "post" prints its line as given`; `prompts not` prints `notHereList()`; an unknown key, exit 1.
  - `prompts page writes the page and opens it`: `ctx.deps.run` stand-in records `["/usr/bin/open", [file]]`, the file is `<home>/Library/Application Support/BRIMM Video/guide/index.html` and equals `pageHtml({ version })`; the line said is `The guide is open in your browser.`. The version: installed, `<version> (build <n>)`; a git checkout, `a git checkout at <first 7 of the commit>`.
  - `prompts page says so plainly when open fails`, with no path in what she reads, exit 1; the page is written by a temporary file and a rename, so a failed write leaves no half page (Focus 5).
  - A name holding `"`, `:` and `é` gives valid JSON in the card (Focus 4).
  - Nothing she reads holds a path, a flag or a command's name (`PLAIN` from `tests/workcopy-world.js`).

- [ ] **Step 2: Run** `cd tool && node --test tests/edit-prompts.test.js`. Expected: FAIL, `prompts` is not a command.

- [ ] **Step 3: Write `promptsCommand(ctx, rest)`** in `edit.js`, add `prompts` to `COMMANDS` and a line to `HELP`, and `reelNumbers` to `guideFacts`. Not set up for the guide (`lightImport` false): refuse with `NOT_SET_UP`, as `guide` does, except `prompts page` and `prompts not`, which need no videos.

- [ ] **Step 4: Run** `cd tool && node --test tests/edit-prompts.test.js tests/guide-kit-offer.test.js tests/edit-guide-kit-offer.test.js`. Expected: PASS.

- [ ] **Step 5: Run the whole suite in the background**: `cd tool && node --test`. Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add tool/edit.js tool/tests/edit-prompts.test.js
git commit -m "edit.js: prompts prints the prompt card, a card of the prompts she meant, what Studio doesn't do, and opens the guide page"
```

### Task 4: Her folder: `prompts.md`, one skill row, CLAUDE lines

**Files:**
- Create: `tool/studio/prompts.md`
- Modify: `tool/studio.js` (write `.claude/skills/brimm-edit/prompts.md` as `script.md`, through `filled`)
- Modify: `tool/studio/SKILL.md`, `tool/studio/SKILL-open.md` (one row; "or for help" leaves the "Guide her" opening line)
- Modify: `tool/studio/CLAUDE.md`, `tool/studio/CLAUDE-open.md` (the "ask Jason" line)
- Test: `tool/tests/studio.test.js`

**Interfaces:**
- Consumes: the command forms of Task 3.
- Produces: `prompts.md` with these rules, each a line of its own:
  - Help, "I'm stuck", "What can I say?": run `prompts`, ask the `Prompt card:` word for word; a tapped prompt is her saying it, so do what its row says; "Show me the guide": run `prompts page` and say its line.
  - What matches no row, in order: on the "not here" list (run `prompts not` to see it) → `prompts not "<key>"`, say the line as given, nothing more; close to one to three prompts → `prompts like …`, ask the card, "None of these" goes on; otherwise one plain question about what she wants done, then `prompts "<video>"` cards one step at a time for her video's lane, or `prompts like` with another route's first prompts.
  - Never word a card yourself; never name a command, a path or a client.

- [ ] **Step 1: Write the failing tests** in `tests/studio.test.js`:
  - `writes prompts.md beside the skill in both locks`, filled (no `{{` left), in the file list of `studioFiles` (update the existing file-list assertions at the lines that list `script.md`).
  - `has one row sending help, "I'm stuck", "What can I say?", "Show me the guide" and what matches no row to prompts.md`, in both skills, worded `Read the file prompts.md in this skill's folder and follow it`, under the row cap.
  - `"Guide her" no longer runs guide for help`; "What's next?", "Where was I?" and "Guide me" still do.
  - `both CLAUDE files send what the folder can't do to the skill's rule`, and neither says "suggest she asks Jason" any more.
  - `prompts.md holds each rule once`, names only `prompts` forms of Task 3 among `COMMAND_NAMES`, and has no path.
  - Both skills still under 270 lines and 600 characters a line.

- [ ] **Step 2: Run** `cd tool && node --test tests/studio.test.js`. Expected: FAIL on the new tests.

- [ ] **Step 3: Write `prompts.md`, the row, the "Guide her" change, the CLAUDE lines, and `studio.js`'s new file.** The row goes in "What she says, and what to run", in place of no other row; if a skill is at 269 lines, fold "or for help" out of the "Guide her" line and put the row's pointer on an existing short line rather than adding one.

- [ ] **Step 4: Run** `cd tool && node --test tests/studio.test.js tests/prompts.test.js`. Expected: PASS (the list's phrase test includes the new row's phrases: add "Help", "I'm stuck", "What can I say?" and "Show me the guide" to `PROMPTS` in the `any` step).

- [ ] **Step 5: Run the whole suite in the background.** Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add tool/studio/prompts.md tool/studio.js tool/studio/SKILL.md tool/studio/SKILL-open.md tool/studio/CLAUDE.md tool/studio/CLAUDE-open.md tool/tests/studio.test.js tool/prompts.js
git commit -m "Her folder: prompts.md beside the skill, one row for help and what matches no row, and both CLAUDE files point there"
```

### Task 5: Jason's approval of the words

**Files:**
- Create: `docs/review/2026-12-10-prompt-guide-words.html` (the page published as an artifact)

**Interfaces:**
- Consumes: `STEPS`, `PROMPTS`, `NOT_HERE`, and the card questions of the Global Constraints.

- [ ] **Step 1: Build the review page** from the list (a small script under the scratchpad, not in `tool/`): every step's title and line, every prompt's labels and `does`, the card questions and the guide option, and the six "not here" lines, each with a place for Jason to write a change. Publish it as an artifact (private) and link it in the pull request.
- [ ] **Step 2: Read his answers back** (the artifact's comments or data) and put each change into `tool/prompts.js` word for word. Rerun `cd tool && node --test tests/prompts.test.js tests/prompts-page.test.js tests/edit-prompts.test.js`. Expected: PASS (the "not here" test's expected lines change with his words).
- [ ] **Step 3: Commit**

```bash
git add tool/prompts.js tool/tests/prompts.test.js
git commit -m "prompts.js: the words as Jason approved them"
```

### Task 6: BRIMM Ops' guide points to Studio's

**Files (in brimm-operations, `/Users/jasonogden/Claude Code/BRIMM operations`, in a worktree):**
- Modify: `docs/guide/brimm-ops-guide.html` (the "What to say in your Studio chat" section)

- [ ] **Step 1:** In a worktree of brimm-operations on a new branch, replace the section's table with one paragraph: `In your Studio chat, say "Show me the guide": it opens every prompt, start to finish, with a flowchart.` Keep the section's heading. Run brimm-operations' own tests (its README says how). Expected: PASS.
- [ ] **Step 2:** Open its pull request, saying in the body that it merges only after the Studio release that carries `prompts` (link this repo's PR). Do not merge it.

---

## Done means

Tasks 1 to 5 in one pull request here, Task 6 in one in brimm-operations; the whole suite green; Jason's approval of the words recorded (Task 5); both pull requests open for his yes. After the merge: a release, and her folder's re-write.

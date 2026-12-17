# The library window, step L1: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One window in BRIMM Video Studio lists every video on every Mac, with its stage, its places and its next step, filled by a new read-only engine command `library`.

**Architecture:** Node keeps every rule. A pure `tool/library.js` holds the stage table, the name rule, place words, trail, tiles and buttons, and `edit.js library` builds one JSON line from the guide's own pass, read without writing. The Swift app draws that line in a native three-column window, runs only commands on a fixed list, and refreshes on FSEvents, on coming to the front and every 60 s. Three PRs: L1a the engine, L1b the window, L1c other places, the update note and the Mac Studio's routing. Then one release.

**Tech Stack:** Node 22+ with `node:test` (no npm packages); Swift 5 with SwiftUI and AppKit, macOS 13 floor, Command Line Tools only; zsh build scripts.

**Spec:** `docs/superpowers/specs/2026-12-16-library-window-design.md` (sections 1-4, 5.1-5.8, and L1's parts of 6, 7, 8, 10 and Appendix A). Line citations there are at main `987decd0`; this plan cites the worktree at `bbe4aa63`, where a few lines moved (noted inline).

## Global Constraints

- Work only in the worktree `.claude/worktrees/library-window`, branch `claude/library-window` (one branch per PR: `claude/library-l1a`, `claude/library-l1b`, `claude/library-l1c`, each cut from the one before). Never edit `~/Claude Code/brimm-video-studio`. Never read a `.env` file.
- A failing test first, then the code. Repo precedent: commit the failing tests as "Tests first: …", then the code. Every commit is `git commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.
- No npm packages. No test calls the real `claude`, the HyperFrames app or HeyGen. Tests use made-up homes (`tests/episodes.js`, `tests/guide-world.js`, `tests/local-world.js`), never a real drop folder.
- Contract files unchanged: `tool/handoff.js`, `tool/handoff-v2.js`, `tool/tests/fixtures/handoff-*`, `tool/shared/`, `tool/lib.js`, `tool/run.js`, `tool/guide.js`, `tool/guide-note.js`. `madeBy` stays `brimm-video <commit>`.
- L1 adds and changes no launch agent. Installer only with `--print`. No release, no Mac Studio app copy, no real-run check without Jason's yes in chat.
- **Lock files: none change.** L1 edits no file of `ship.js` `LOCK_FILES` or `LOCK_FOLDER`, so no promotion needs `--lock-checked` (design §7 "No lock pass" holds). In particular `tool/gate.js` is unchanged: `library` is **not** added to `UNSCOPED`. **Claude's call, departing from design 5.2 and §8 ("in `UNSCOPED`"), for Jason to overturn:** being in `UNSCOPED` does nothing for `library` at run time (`namesNoEpisode` is read only by `gateOf` and `hideNames`, edit.js:612 and :782, both reached through `findEpisode`, which `library` never calls), while it would change a lock file and widen open-lock.js:83 `HELD_COMMANDS`, letting a chat that holds a session's words (R29) run `edit.js library`. The tests' own lists exempt it instead (Task 9). If Jason keeps `UNSCOPED`, the L1a PR names the `HELD_COMMANDS` change, adds a guard test for it, and the release ask names the lock pass.
- `library` writes nothing: no record, no note, no cache, no file (design 5.2 Read-only). It never calls `findEpisode`, never reads a video file, and checks each record file with `ctx.isWhole` before reading it.
- No word in `library`'s output holds a file or folder name. The only paths are in `watch`.
- Gated (library's rule, `isLibraryGated`, wider than `gate.js` `gated`): a session (cleared or not), a video not yet answered or left alone, a footage part, a version held beside a session. A gated row shows its label, a plain tile, no picture, no Show in Finder, no HYPERFRAMES or REEL KIT section. Sessions and videos held beside one are named by their label everywhere, `which --copy-only` and `reveal` included.
- Ids, fixed here so every task uses the same: views `waiting`, `progress`, `handed`, `planned`, `sessions`, `left`, `all`, and per Mac `mac:<statusFileName(mac) without ".json">` (this Mac too; its `words` "This Mac", another's `spokenMac` of the first spelling seen in record order; the design's sample `mac:This Mac` is illustrative); places `hyperframes`, `transcripts`, `tests`; tile kinds `unanswered` ("?"), `session` ("S"), `length`; trail states `done`, `now`, `later`; file roles `original`, `recording`, `copy`, `words`, `exports`, `record`, `final`; file places `here`, `dropbox`, `downloads`, `other`, `missing`, `arriving`; `problem` null | `conflicted` | `unreadable` | `newer` | `arriving` (a failed `library fetch` is the window's own state, in the reply's words).
- Row commands the window may run (Node's `RUNNABLE`, Swift's `allowedRun`; `studio-check library-allowed` prints Swift's and a test deep-equals it to `RUNNABLE`): `app`, `which`, `reveal`, `guide ops`, `guide drop`, `library fetch`, `library places hyperframes open`. The window's own runs of `library` and `library places <id>` are not row actions and are not on that list.
- **Words.** Every line the window shows is in `tool/tests/fixtures/library-words.json` (the approval list, drafted from Appendix A and the strings of 5.1), and comes from `library.js` (`STAGES`, `WORDS`, `ROLES`, place, trail, button and section words) or `Library.swift` (`LibraryWords`); tests hold both to the list. Interpolated lines are listed with `<time>`, `<n>`, `<name>`, `<Mac>`, `<day>` markers and checked part by part. Sentences that name a video (Talk to Claude, Open “<name>” in HyperFrames, Make this Reel…) are built in Node only and sent in a row's `say`. Before each PR merges, Jason approves its new lines word for word; then its `status` becomes `"approved by Jason <date>"`.
- Swift: no `@State`; no XCTest; macOS 14 calls behind `#available`; the typecheck has no warnings; testable logic is Foundation-only in `Library.swift`, compiled into `studio-check`. Brand 2.0: Evergreen `#173B32`, Cream `#F4EFE6`, Lavender `#B9A6D8`, Plum `#675A7C`, Pine, Sage, Lilac, White as in `enum Brand`; square corners; Bodoni Moda 600 only at 28px (view heading) and 26px (detail name); Josefin Sans 400/500 elsewhere (16 / 14 / 12 Medium caps 0.20em / buttons 14 Medium caps 0.10em); nothing italic, nothing above Medium; no red, amber, green, shadow, gradient or glass. "HyperFrames" is spelled so.
- Checks are Claude's only. Anything only a person could check is a known risk in the PR description, never a step.
- Each PR ends with `cd tool && node --test` → `# fail 0` (about 4 minutes), CI green, `lockPathsIn` of its diff `[]`, and its docs: `docs/wiki/` as named in its last task, and `docs/memory/progress.md` (plus `decisions.md` for any Claude's call it makes).

## Review Focus

1. **A stray item in Episodes**: a `.DS_Store`, a folder with no `record/`, a Dropbox "(… conflicted copy …)" folder, a hand-made `2026-12-12 Call (ZZCLIENTZZ)`. Expect one unreadable row named by its day, and by its Mac only when the bracket is a Mac Studio knows; never a crash, never the folder's name or bracket. A conflicted folder whose record is whole is listed, with its own key (Task 12). Test in Task 12.
2. **A record with gaps**: `video.seconds`, `video.bytes` or `video.recorded` null or missing. Expect no "NaN", "0:00" or "undefined": the length and size are left out of the tile and the line (`lineOf`), and the tile is "?" if unanswered, "S" if a session, else a plain tile with no words. Test in Task 7.
3. **One Mac spelled two ways**: "Sallie's laptop" and "Sallie’s laptop" in two records. Expect one Mac view, one id and one count, compared by `statusFileName`. Test in Task 10.
4. **A long line**: 300 rows make a line near 1 MB. Expect `runToEnd` to read it whole and `studio-check library` to decode it. Test in Task 17.
5. **A drop file still growing, a non-video file, a dotfile** in the drop folder. Expect one row only for what the guide counts as a video, a key that is the same on the next pass for the same inode, and nothing for the rest. Test in Task 12.

---

## File Structure

**L1a (engine)**
- Create `tool/library.js`: pure. Stage table, views, name rule, tiles, place words, trail, buttons, `lineOf`, `RUNNABLE`, `unreadName` (moved from edit.js), `WORDS`. Imports `guide.js`, `gate.js`, `kinds.js`, `where.js`, `prompts.js`, `episode.js`, `app.js` (`needsName`), `project-names.js` (`NAME_ASK`), `settings.js` (`statusFileName`); never `edit.js`.
- Create `tool/json-reply.js`: pure. The `--json` collector.
- Modify `tool/edit.js`: `editMain` (`--json`, `library` exemptions), `episodeAt` (`{ note }`), a `guidePass` under `guideItems`, `whichCommand` (`--copy-only`), new `reveal`, `guideCommand` (`drop` under `--json`), new `libraryCommand` with `fetch`, HELP. Modify `tool/finish.js` (`linksOf`/`viewOf` skip set) and `tool/footage.js` (`partsReader` skip set); neither is a lock file.
- Modify `README.md` (rows for `reveal` and `library`), `docs/wiki/architecture.md`, `docs/memory/progress.md`, `docs/memory/decisions.md`.
- Tests: create `tests/library-world.js` (300-video world), `tests/library-timing.js` (script), `tests/library.test.js`, `tests/edit-library.test.js`, `tests/edit-library-fetch.test.js`, `tests/edit-reveal.test.js`, `tests/edit-json.test.js`, `tests/edit-which-copy-only.test.js`, `tests/fixtures/library-words.json`; modify `tests/edit-gate.test.js`, `tests/edit-updating.test.js`, `tests/installed-words.test.js`, `tests/local-episode.test.js`, `tests/edit-plan.test.js`, `tests/edit-refs.test.js`, `tests/edit-labels.test.js`, `tests/edit-guide.test.js`. `tests/gate.test.js` and `tests/part-f-fixes.test.js` stay as they are (their README check passes once the rows are in).

**L1b (window)**
- Create `tool/studio-app/Sources/Library.swift` (Foundation-only), `LibraryViews.swift` (SwiftUI), `LibraryWindow.swift` (AppKit toolbar, FSEvents, `os.Logger`), `tool/studio-app/dev/fake-library.mjs`, `dev/fake-settings.mjs`.
- Modify `Flow.swift`, `Core.swift`, `Updates.swift`, `StatusViews.swift`, `AppDelegate.swift`, `AppModel.swift`, `SetupViews.swift`, `Check/main.swift`, `build-app.sh`, `build-info.js`, `dev/fake-engine.mjs`, `README.md`, `docs/wiki/architecture.md`, `docs/memory/decisions.md`, `docs/memory/progress.md`.
- Tests: create `tests/studio-app-library.test.js`, `tests/studio-app-fake-library.test.js`; modify `studio-app-check.js`, `studio-app-core.test.js`, `studio-app-updates.test.js`, `studio-app-brand.test.js`, `studio-app-build-info.test.js`, `studio-app-build.test.js`, `studio-app-fake-engine.test.js`, `studio-app-model.test.js`.

**L1c**
- Modify `tool/edit.js` (`library places`, `update.ready`, `studio.commit`), `tool/library.js` (place words), `tool/update-check.js`, `tool/upkeep-record.js`, `tool/upkeep.js`, `Library.swift`, `LibraryViews.swift`, `AppModel.swift`, `dev/fake-library.mjs`, `docs/wiki/data-model.md`, `docs/wiki/architecture.md`, `docs/memory/progress.md`.
- Tests: create `tests/edit-library-places.test.js`; modify `update-check.test.js`, `upkeep-record.test.js`, `upkeep.test.js`, `studio-app-library.test.js`.

---

# L1a: the engine

### Task 1: Time 300 made-up videos first

**Files:**
- Create: `tool/tests/library-world.js`, `tool/tests/library-timing.js`
- Test: `tool/tests/edit-library.test.js` (first block)

**Interfaces:**
- Produces: `manyVideos(t, n, { mix = true } = {}) -> { ids: string[], archived: number, parts: number }`, on a `setup()` world from `tests/episodes.js` whose settings are `{ ...t.ctx.settings, import: "light", drop: "Drop" }` (as guide-world.js:14 `depsOf`; without `import: "light"` `guide` only refuses, edit.js:7268), writing `n` records through `episodeAs` in a spread of stages (waiting, read, named, in HyperFrames, handed off, session, plan, footage part, left alone, archived), with recordings stood in by small files; `timeGuidePass(t) -> { ms, code, said }` and, from Task 14, `timeLibrary(t)`.

- [ ] **Step 1: Write the failing test**

```js
describe("300 made-up videos", () => {
  it("the guide pass that library is built on reads them within the loose bound", async () => {
    const t = setup(); manyVideos(t, 300);
    const { ms, code, said } = await timeGuidePass(t);
    assert.equal(code, 0);
    assert.ok(said.includes("Under way:"), said.slice(0, 3).join(" | "));   // a real pass, not NOT_SET_UP
    assert.ok(ms < 5000, `${ms} ms`);   // CI bound; the 1 s budget is measured by library-timing.js
    t.done();
  });
});
```

- [ ] **Step 2: Run it to see it fail**: `cd tool && node --test tests/edit-library.test.js` → FAIL, "Cannot find module './library-world.js'".
- [ ] **Step 3: Write `library-world.js`**, and `library-timing.js`, a script (not a test) that builds the same world (light import) in a temp folder with the real `isWhole` and prints `guide pass, 300 videos: <ms> ms (budget 1000 ms)`, best of 5 runs after one warm-up, failing loudly if the run's code is not 0. `timeGuidePass` runs `editMain(["guide"])` with `say` collecting.
- [ ] **Step 4: Run the test** → PASS. Then on the Mac Studio: `node tool/tests/library-timing.js` → one line with the time. Record it in the PR description. If it is over 700 ms, stop and report before Task 8: the pass is made cheaper (design 5.2 Speed), never cached.
- [ ] **Step 5: Commit** `Timing: 300 made-up videos, measured before the library is built`.

### Task 2: `--json` for every command

**Files:**
- Create: `tool/json-reply.js`; Test: `tool/tests/edit-json.test.js`
- Modify: `tool/edit.js` (`editMain`, 7676-7736)

**Interfaces:**
- Produces: `jsonReply(lines: string[], code: number) -> { ok: boolean, code: number, words: string[], ask: object|null }`; `takeJson(argv) -> { argv, json: boolean }`. `ctx.json === true` while a `--json` run is under way. A line equal to `NAME_ASK` (project-names.js:18; `app` prints it as a plain line and ends 0, edit.js:1643-1646) becomes `ask: { question: NAME_ASK }` and is kept out of `words`.

- [ ] **Step 1: Write the failing tests**
  - `it("drops For Claude: lines, keeps the rest in order, ok only for code 0")`: `jsonReply(["Opened X.", "For Claude: do Y"], 0)` deep-equals `{ ok: true, code: 0, words: ["Opened X."], ask: null }`.
  - `it("turns a printed card into ask")` for each of `"Next card: {…}"`, `"Prompt card: {…}"`, `"    Card: {…}"`: `ask` is the parsed object and the line is not in `words`.
  - `it("turns app's name question into ask")`: `editMain(["app", id, "--json"])` on a record still named by its file gives code 0, `ask` non-null, `NAME_ASK` not in `words`, and claims, opens and starts nothing.
  - `it("prints exactly one line through editMain, for a refusal and for no settings")`: `editMain(["which", "nobody", "--json"])` says one line that parses with keys `ok, code, words, ask`; `--json` never reaches `ctx.asked.words` (a `free … --json` run is not refused with HELP); a home with no settings gives one JSON line with `code: 2`.
- [ ] **Step 2: Run** `cd tool && node --test tests/edit-json.test.js` → FAIL, module not found.
- [ ] **Step 3: Implement** `json-reply.js`; in `editMain`, call `takeJson` first, swap `deps.say` for a collector, set `ctx.json`, and print `JSON.stringify(jsonReply(...))` once at the end, the `made.why` path included. Exit codes stay each command's own.
- [ ] **Step 4: Run** the file, then `cd tool && node --test tests/edit-*.test.js` → `# fail 0`.
- [ ] **Step 5: Commit** tests first, then `--json: any command's output as one line`.

### Task 3: `which --copy-only`

**Files:** Modify `tool/edit.js` (`whichCommand` 6258-6292). Create `tool/tests/edit-which-copy-only.test.js`.

**Interfaces:** Produces `which "<id>" --copy-only [--json]`: opens only the shown copy; refuses where today it would fall back to the real file (6282-6284). Under `--copy-only` the clone and the spoken line are named by `library.js` `nameOf` (the label for every session, cleared or not, and every video held beside one), never by `namedAs`/`shownName`, which gives a session's own chosen name (episode.js:328-329).

- [ ] **Step 1: Failing tests**
  - `it("opens the shown copy when the recording is whole")`: `t.opened` holds one path inside the shown folder, never the episode folder.
  - `it("refuses, and opens nothing, when only the real file would open")` (`isWhole: () => false`, strict lock): code 1, `t.opened` is `[]`, the words are `cantOpen(label)`.
  - `it("never says ZZCLIENTZZ")`: a session not cleared and a cleared session, both with `name.text` `"ZZCLIENTZZ coaching"`, and a video held beside a session, each with `ZZCLIENTZZ` in `video.file` and folder: neither the clone's path in `t.clones`/`t.opened` nor any said line holds it. (Fails first: today the clone takes the session's own name.)
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**: read `flags["copy-only"]`; name by `nameOf`; when set and no copy was made, `refuse(ctx, cantOpen(name))`.
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** tests first, then `which --copy-only refuses the real file and names a session by its label`.

### Task 4: `reveal "<id>" [<role>]`

**Files:** Modify `tool/edit.js` (new `reveal`, in `COMMANDS`, HELP), `README.md` (a row for `reveal "<id>" [<role>]`). Create `tool/tests/edit-reveal.test.js`. Modify the COMMAND_NAMES walks: `edit-gate.test.js` `ASKED` (`reveal: [FOLDER]`), `installed-words.test.js`, `local-episode.test.js` `askedOf`, `edit-plan.test.js` `ASKED`, `edit-refs.test.js` `WALK`, `edit-labels.test.js` `TODAY_ASKED` (`reveal: []`) and `walkWords`; `library-words.json` gains "Shown in Finder: <what>.".

**Interfaces:**
- Consumes: `episodeFor(ctx, rest, { newerEnds: 1 })` (1300), `showInFinder(ctx, { record, label, path, clone })` (6079), `recordingAt`, `fileAt` (where.js), `isLibraryGated` (Task 7; written here first if Task 7 has not landed).
- Produces: `reveal "<id>" [recording|original|copy|final]` (default `recording`), in no gate list. After `episodeFor`, before `showInFinder`, it refuses any record `isLibraryGated` holds: a session, cleared or not, in `NOT_FOR_SESSION`'s words (gate.js) named by its label; a video held beside one in `HELD`'s words; the rest the gate already refuses (a cleared session passes the gate, gate.js:180, so this check is the backstop design 5.1 needs). Says `Shown in Finder: <what>.` or `cantOpen(label)`; an unknown role refuses with HELP's line for `reveal`.

- [ ] **Step 1: Failing tests**
  - `it("shows the recording in Finder on the strict lock")`: `t.calls` contains `{ cmd: "/usr/bin/open", args: ["-R", <path in the episode's work folder>] }`.
  - `it("on the open lock shows a copy named by the label in shown/<id>/")` (`settings: { ...t.ctx.settings, lock: "open" }`, `deps.minimum = MINIMUM` from `open-world.js`): the revealed path starts with `~/BRIMM Video Work/shown/<id>/`.
  - `it("is refused for waiting, uncleared session, held-beside and part in the gate's own words")` and `it("refuses a cleared session in NOT_FOR_SESSION's words")`: code 1, nothing opened or run, no said line holds `ZZCLIENTZZ`.
  - `it("refuses a plan in NOT_PLANNED_YET's words")` (edit-plan's walk).
  - `it("reveals original, copy and final, and refuses another role")`.
- [ ] **Step 2: Run** `cd tool && node --test tests/edit-reveal.test.js tests/edit-gate.test.js` → FAIL.
- [ ] **Step 3: Implement** `async function reveal(ctx, rest)` on `free`'s pattern (3716), with the gated check above, reusing `showInFinder`.
- [ ] **Step 4: Run** the files above, every walked file and `tests/part-f-fixes.test.js` (README rows) → PASS. **Step 5: Commit** tests first, then `reveal: Show in Finder without the window holding a path`.

### Task 5: `guide drop --json` refuses while anything but a dotfile waits in the drop folder

**Files:** Modify `tool/edit.js` (`guideCommand` 7267-7270). Create the words in `tool/library.js` (`WORDS.dropWaiting(n)`); Task 6 grows that file. Test: `tool/tests/edit-guide.test.js`, new `describe`.

**Interfaces:** Produces `WORDS.dropWaiting(n) -> "1 video is waiting in your drop folder." | "<n> videos are waiting in your drop folder."`; `WORDS.dropItems(n) -> "1 item is waiting in your drop folder." | "<n> items are waiting in your drop folder."`; `dropWaiting(ctx) -> { videos, entries } | null`: `entries` is every `readdirSync(dropFolderOf(ctx.settings, ctx.home))` name not starting with `.`, `videos` those passing `isMedia`; `{ videos: 0, entries: 0 }` on ENOENT; null otherwise (EPERM among them), which `guide drop --json` refuses with `WORDS.dropUnreadable`. `guide drop --json` opens Finder only while `entries` is 0; otherwise it refuses with `WORDS.dropWaiting(videos)`, or with no video `WORDS.dropItems(entries)`. It counts this Mac's own folder only (the one `guide drop` opens), whatever the file's import state; never `guideDrops`, which walks other Macs' folders (edit.js:988) and skips a file an episode holds. Without `--json`, `guide drop` is today's.

- [ ] **Step 1: Failing tests**
  - `it("--json opens the drop folder when nothing but dotfiles is there")`: `t.opened` is `[["Finder", <drop folder>]]`, reply `ok: true`.
  - `it("--json refuses while a file that is no video, a download still arriving or a folder waits, and opens nothing")`: one such entry → `words: ["1 item is waiting in your drop folder."]`, `t.opened` `[]`; no word holds its name.
  - `it("--json refuses in the box's words while one or more wait, and opens nothing")`: one waiting file named `ZZCLIENTZZ.mov` → `words: ["1 video is waiting in your drop folder."]`, `t.opened` `[]`; two → "2 videos are waiting in your drop folder."; no word holds `ZZCLIENTZZ`.
  - `it("counts a file an episode already holds, and not a file in another Mac's drop folder")`.
  - `it("without --json is unchanged")`: plain `guide drop` with a waiting file still opens Finder and says today's "Opened your drop folder in Finder: …" line (`today-says.json` does not pin `guide`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the check under `ctx.json`. **Step 4: Run** → PASS. **Step 5: Commit** tests first, then the code.

### Task 6: The stage table

**Files:** Modify `tool/library.js`. Create `tool/tests/library.test.js`, `tool/tests/fixtures/library-words.json`.

**Interfaces:**
- Produces: `VIEWS` (sidebar order, `{ id, words, empty }`), `LIFECYCLE = ["waiting", "progress", "handed", "planned", "left"]`, `STAGES: Record<stageId, { words: string | (facts) => string, view: string | null, button: ButtonRule | null, at: TrailStep }>` for every guide stage and the library's own (`done`, `left-alone`, `before-card`, `newer`, `unreadable`, `arriving`), `stageOf(stageId, { otherMac = "", day, revision }) -> { id, words, view }`.

The table is Appendix A. For the guide stages Appendix A leaves out, these are drafts by the same rules, each in the approval list:

| Stage | Row words | View | Button |
|---|---|---|---|
| on-other-mac | On <Mac> | In progress | - |
| session-off | Session: readings are off here | Waiting on you | - (Next: the guide's "ask Jason") |
| waits-v2 | Waiting for version 2 here | Waiting on you | - |
| readings-off | Readings are off here | Waiting on you | - |
| joining | Joining the parts | In progress | - |
| join-failed | The join stopped | Waiting on you | Talk to Claude |
| clip-next | Ready to edit or hand off | Waiting on you | Hand it off… |
| reel-kit-unread | Reel Kit: can't be read | Waiting on you | - |
| reel-kit-refused, -render-failed, -failed | Reel Kit: stopped | Waiting on you | Talk to Claude |
| reel-kit-rendered | Exported | Waiting on you | Hand it off… |

Empty lines (`VIEWS[].empty`): Appendix A's six; All: "No videos yet. Put a video in your drop folder and it shows here.".

- [ ] **Step 1: Failing tests**
  - `it("covers every stage the guide can return, as prompts.test.js finds them")`: build `STAGES_FOUND` exactly as `prompts.test.js:18` does (55 ids); for each, `STAGES[id]` has non-empty `words`, a `view` in `LIFECYCLE`, `button` defined (null allowed), and `at`.
  - `it("puts Appendix A's stages where it says")`: e.g. `stageOf("exported").view === "waiting"`, `stageOf("ops", { day: "15 Dec", revision: 2 }).words === "Handed off 15 Dec · revision 2 · waiting in BRIMM Ops"`, `stageOf("film").view === "planned"`, `stageOf("conflicted").words === "Dropbox kept two copies"`, `stageOf("done").view === "handed"`.
  - `it("never puts another Mac's video in Waiting on you")`: for every id with view `waiting`, `stageOf(id, { otherMac: "Mac Studio" })` has view `progress` and words ending `" · on the Mac Studio"` (as `spokenMac` says it).
  - `it("uses only words in the approval list")`: every `STAGES` word (markers filled) and every `VIEWS` word and `empty` line is in `library-words.json` `engine`.
- [ ] **Step 2: Run** `cd tool && node --test tests/library.test.js` → FAIL.
- [ ] **Step 3: Implement** the table and write `library-words.json` as `{ "status": "draft for Jason's approval", "engine": [...], "window": [...] }` (window lines are added in Task 17).
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** tests first, then `library.js: every guide stage has row words, a view and a button rule`.

### Task 7: Names, tiles, the line, place words, trail and buttons

**Files:** Modify `tool/library.js`, `tool/edit.js` (import `unreadName`, `FOLDER_NAME` from library.js, delete its own at 722-733; its words unchanged). Test: `tool/tests/library.test.js`.

**Interfaces:**
- `nameOf(item: { kind: "plan"|"video"|"drop"|"unread", record?, held?: boolean, folder?: string, video?, bytes?, knownMacs?: Set<string> }) -> string`. The rule (design 5.2): plan → title; session or held beside one → `record.label`; other gated → `gatedName(record, held)`; else `shownName(record)`; unread → the folder's day, and its bracketed Mac only when `statusFileName` of it is in `knownMacs` (this Mac's `machine`, any record's `local.on` or `imported.on`, any status file), else the day alone; drop → `unlabelled(video, bytes)`.
- `isLibraryGated(record, { held, part }) -> boolean` (the wider rule).
- `tileOf({ gated, session, seconds }) -> { kind, words }`.
- `lineOf({ stage, detail, place, kind }) -> string`: the parts joined by " · ", empty parts dropped.
- `placeOf(place, { mac, cloud }) -> string` ("This Mac", "Dropbox", "Downloads", "On <Mac>", "Missing", "Arriving from Dropbox…"); `ROLES` (the seven roles with their words).
- `trailFor(kind: "video"|"session"|"plan", at: TrailStep) -> { words, state }[]` (not `trailOf`: guide.js:904 has that name and edit.js:132 imports it). Video: Imported › Answered › Read › Named › In HyperFrames › Exported › Handed off. Drafts for the approval list: session Imported › Answered › Read › Chosen › Handed off; plan Planned › Filmed › In HyperFrames › Exported › Handed off.
- `buttonOf(stage, { id, name, gated, session, here, otherMac, lead, record }) -> { do: "say", label, say } | { do: "run", label, run } | null`. `lead` is `cardFor`'s first option label (prompts.js:202). `"Open in HyperFrames"` runs `["app", id, "--json"]` only when `!gated && here && !otherMac` and the record does not `needsName` (app.js:515); when it does, `{ do: "say", label: "Open in HyperFrames", say: "Open “<name>” in HyperFrames" }`. Hand it off… never for a session. Talk to Claude's sentence (`What's next for “<name>”?`) is built here and sent in `say`.
- `RUNNABLE` and `mayRun(run: string[]) -> boolean` (prefix match on the list in Global Constraints).
- `lengthWords(seconds) -> string` ("0:48", "14:05", "1:02:10"); `""` for null.

- [ ] **Step 1: Failing tests**
  - `it("names a session by its label even when she gave it a name")`: `{ label: "Session, 2026-12-12", name: { text: "ZZCLIENTZZ coaching" }, kind: "session" }` → `"Session, 2026-12-12"`.
  - `it("names each kind by the rule")`: one case per line of the rule, drop → `"a video of 1.2 GB"`.
  - `it("names an unread folder by its day alone when its bracket is no Mac Studio knows")`: `2026-12-12 Call (ZZCLIENTZZ)` and `… (Mac Studio) (Jason's conflicted copy 2026-12-12)`.
  - `it("gates every session, cleared or not, and parts and held versions")`.
  - `it("gives ? for unanswered, S for a session or held, else the length")`; `it("leaves a missing length or size out of the tile and the line, never NaN, 0:00 or undefined")` (Review Focus 2).
  - `it("marks done, now and later along the trail")`: `trailFor("video", "Exported")` → 5 done, Exported now, Handed off later.
  - `it("copies What's waiting? for Answer…, and names a gated video by its label only")`.
  - `it("never offers Open in HyperFrames for a gated or another Mac's video")`; `it("says Open “<name>” in HyperFrames for a video still named by its file")`.
  - `it("allows only the window's commands")`: `mayRun(["app","x","--json"])` true; `mayRun(["free","x"])`, `mayRun(["guide","x","done"])`, `mayRun(["library"])` false.
  - `it("holds every word it can emit to the approval list")`: `ROLES`, `placeOf`, `trailFor`, `buttonOf` labels and says, `WORDS`, the HYPERFRAMES / REEL KIT / BRIMM Ops section and project words, "recorded", each in `engine`.
  - Existing `edit-labels.test.js` stays green (edit.js's unread words are unchanged).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `cd tool && node --test tests/library.test.js tests/edit-labels.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `library.js: the name rule, tiles, the line, places, trail and buttons`.

### Task 8: A guide pass that writes nothing

**Files:** Modify `tool/edit.js`: `episodeAt(ctx, name, links = null, { note = true, whole = false } = {})` (650), `guidePass(ctx, { note = true, whole = false } = {})` (new, from `guideItems` 7044-7088), `guideItems(ctx)` = `guidePass(ctx)`'s `{ items, old, unreadable: dropUnreadable, access }`; `tool/finish.js` (`linksOf(root, { skip })`, `viewOf(root, { skip })`, 252-345) and `tool/footage.js` (`partsReader(root, { skip })`, 151). Test: `tool/tests/edit-library.test.js`.

**Interfaces:**
- `episodeAt(..., { note: false })` skips `noteSessionsAfterAll`. With `whole: true` it first checks `ctx.isWhole` on every file `recordNumbers(folder)`/`recordFile(folder, rev)` name, and returns `{ name, folder, arriving: true }` without reading when one is not whole.
- With `whole: true`, `guidePass` first lists Episodes and sets aside each folder whose newest record file `ctx.isWhole` says is not whole, and passes that set as `skip` to `linksOf`/`viewOf` and `partsReader`, so nothing in the pass (`e.held`, `guideHandoff`, `gapOf`, the parts) reads it.
- `guidePass(ctx, opts) -> { items, skipped: { e, record, why: "archived"|"left"|"part"|"newer"|"before-card"|"older"|"unreadable" }[] (an unreadable one is `{ e: { name, folder }, record: null }`), arriving: { name, folder }[], drops, old, dropUnreadable, access }`. `guideItems` keeps today's result and behaviour exactly.

- [ ] **Step 1: Failing tests**
  - `it("guidePass with note false leaves held/ untouched for a session after all")`: a record with `session.emptyRevision` set; snapshot of `t.home` and `t.root` (lift `snapshotOf` from `edit-refs.test.js:96` into `library-world.js`) equal before and after.
  - `it("reads no record that is not whole, and names it arriving")`: `isWhole` false for one record file, beside a gated and an answered episode (so `held`, the links and the parts are exercised); the whole `guidePass` runs under a `watched-fs.js` reader that records no read of it.
  - `it("hands back what the guide skips")`: archived, left alone, part, newer, before-card, an older hand-off version and a record that cannot be read each appear once in `skipped` with their `why`.
  - `edit-guide*.test.js` unchanged and green.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `cd tool && node --test tests/edit-library.test.js tests/edit-guide*.test.js tests/finish*.test.js tests/footage*.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `edit.js: a guide pass that writes nothing and reads no record still arriving`.

### Task 9: `library`: the form

**Files:** Modify `tool/edit.js` (`libraryCommand`, `COMMANDS`, HELP, `editMain` 7689 and 7715-7721), `README.md` (a row for `library`). Tests: `tests/edit-library.test.js`; the test lists that exempt it, not `gate.js`: `edit-gate.test.js:70` `NAMES_NO_EPISODE` gains `"library"`, `edit-plan.test.js:753`'s filter and `local-episode.test.js:172` `SCOPED` leave it out, `edit-updating.test.js:40` excepts it; the COMMAND_NAMES walks of Task 4 (`library: []`).

**Interfaces:**
- `libraryCommand(ctx, rest) -> 0`. Prints one line: `{ library: 1, at, mac, dev, studio: { version, build, commit: null }, disk: { free }, update: { ready: false }, drop: { waiting, words }, views, places: [], notes, watch, videos }`. `dev` is `devMarked(ctx.settings)`; from Task 5's `{ videos, entries } = dropWaiting(ctx)` it sets `drop: { waiting: videos || entries, words: videos ? WORDS.dropWaiting(videos) : entries ? WORDS.dropItems(entries) : "" }`, so the box offers "Open the drop folder" exactly when `guide drop --json` would open it; `watch` is `[episodesFolder(root), workFolder(home), support folder, exportsFolderOf(...), ...dropFolders]`; `notes` are `overviewLines`' access and unreadable lines (guide.js:844). L1c fills `places`, `update.ready` and `studio.commit`.
- Errors: `{"library":1,"error":{"code":"settings"|"dropbox"|"episodes"|"internal","words":…}}`, exit 0; an unforeseen error gives only its code, as 7727-7733.
- `library` runs while the update marker is live, on any Mac (not only the light import), and under `CLAUDECODE` writes no chat note and clears no words (it returns before 7713 and 7723 act for it).

- [ ] **Step 1: Failing tests**
  - `it("prints one JSON line and ends with 0")`, `it("with no settings prints the settings error line, still 0")`, `it("runs while an update is under way")`.
  - `it("lists every view in sidebar order with its empty line and a count")`; `it("says how many videos wait in this Mac's drop folder")`.
  - `it("says how many items wait when none is a video, naming none")`: with only `ZZCLIENTZZ notes.txt` in the drop folder, `drop.waiting` is 1 and `drop.words` is "1 item is waiting in your drop folder."; the line holds no `ZZCLIENTZZ`.
  - `it("calls no findEpisode")` for `library`, `library fetch` and (from Task 22) `library places`: a stand-in `findEpisode` hook that fails the test.
  - `it("under CLAUDECODE writes no chat note and clears no words")`: snapshot unchanged with `env: { CLAUDECODE: "1" }`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `cd tool && node --test tests/edit-library.test.js tests/gate.test.js tests/edit-updating.test.js tests/edit-gate.test.js tests/edit-labels.test.js tests/edit-plan.test.js tests/local-episode.test.js tests/part-f-fixes.test.js` → PASS.
- [ ] **Step 5: Commit** tests first, then `library: one JSON line, read while anything runs`.

### Task 10: `library`: this Mac's rows and the views

**Files:** Modify `tool/edit.js` (`libraryRows(ctx, pass)`), `tool/library.js` (`viewsOf`, `countsOf`, `orderRows`, `macViews`). Test: `tests/edit-library.test.js`, `tests/library.test.js`.

**Interfaces:**
- Row shape as design 5.2 Output, built field by field (never spreading `guideFacts`). `stage = next.done ? "done" : next.stage`. `next` is `nextFor({ ...facts, name: <library name> }, notes, now)`'s `{ text, after }`; for a done row `text` is `videoLines`' "<name> is done: nothing is left to do for it." with the library's name, and `after` is "". `line` is `lineOf`.
- `viewsOf(row) -> string[]`, `countsOf(rows) -> Record<viewId, number>`, `orderRows(rows)` (guide's `ordered`, 819, via `{ next: { stage }, facts: { at, name } }`). A Mac view holds the rows whose `local.on`, or `imported.on` for a record with no `local`, is that Mac. All and the Mac views are grouped by lifecycle view in sidebar order. A video held beside a session is in Sessions.

- [ ] **Step 1: Failing tests**
  - **The sentinel test** `it("never says ZZCLIENTZZ")`: a waiting video, a session with her own name, a session cleared, a held version, a left-alone video, a footage part and a drop file, each with `ZZCLIENTZZ` in folder name, file name, `aliases`, `source`, Reel titles and the session's name; `JSON.stringify(output).includes("ZZCLIENTZZ") === false`. It runs under `tests/watched-fs.js` `watched()` over `readFileSync`, `openSync` and `createReadStream`, denying any path ending `.mov`, `.mp4` or `.m4v`, or under `Original files/` or a work folder's `video/`, and asserts no denial (no video is opened).
  - **The read-only test** `it("changes no file, its bytes or its times")`: `snapshotOf(t.home)` and `snapshotOf(t.root)` equal before and after.
  - `it("puts each unarchived row in at most one lifecycle view, and the counts match")`.
  - `it("lists a session, and a video held beside one, in Sessions and in its lifecycle view")`.
  - `it("groups All and each Mac view by lifecycle view in sidebar order")`; `it("puts a row in its Mac's view by local.on, else imported.on")`.
  - `it("says the guide's sentence word for word, with the library's name")`: `next.text` equals `nextFor`'s for the same facts.
  - `it("gives a finished video the done stage in Handed off")`.
  - `it("gives one Mac view, one id and one count for one Mac spelled two ways")` (Review Focus 3).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `library: this Mac's rows and the views, by the guide's own pass`.

### Task 11: `library`: a row's details

**Files:** Modify `tool/edit.js` (`libraryDetails(ctx, e, record, pass)`). Test: `tests/edit-library.test.js`.

**Interfaces:** `files[]` stats each role's path once (`ctx.stat`), only for this Mac's videos. Sources: recording `recordingAt` (where.js:83); original `Original files/<video.file>` (`ORIGINALS_FOLDER`, when `listsOriginal`); words and the copy from `record.files` via `fileAt` and `roleOf` (where.js:59); record `recordFile(folder, rev)`; final `record.finished.handoff`; exports from `exportsFound` as `guideProject` (6711) has them; `projects` from `record.app.projects`; `reelKit` from `guideReelKit` (6907); `ops` from `readGuideNotes`. None of `projects`, `reelKit` or `ops` for a gated row. A made project's action runs `["app", id, "--json"]` or `["app", id, "reel", n, "--json"]`; a suggested Reel not made gets `{ do: "say", label: "Make this Reel…", say: "Make Reel <n> of “<name>”" }`. `actions` holds Play (`["which", id, "--copy-only", "--json"]`) only when the recording is whole here, and Show in Finder (`["reveal", id, role, "--json"]`) only on non-gated rows whose role is `recording`, `original`, `copy` or `final` (the roles `reveal` accepts).

- [ ] **Step 1: Failing tests**
  - `it("leaves the export's place out when Downloads cannot be read")` (`readdir` throws EPERM for Downloads): no error line, `notes` holds the import's Downloads words.
  - `it("marks Missing a file the record expects here")`, nothing written.
  - `it("offers Play only when the recording is whole here, and every action is runnable")`: every `run` in output passes `mayRun`.
  - `it("offers Show in Finder only for a role reveal accepts")`: every `reveal` action's role is one of the four; none on words, exports or record rows.
  - The sentinel and read-only tests of Task 10 cover the details too.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `library: files, projects, Reel Kit and BRIMM Ops for each row`.

### Task 12: `library`: everything else

**Files:** Modify `tool/edit.js` (`libraryRows`), `tool/library.js` (`otherMacStage(facts, notes, now)`, `dropKey`, `rowKey`). Test: `tests/edit-library.test.js` (two-Mac worlds from `local-world.js` / `otherMac(t)`).

**Interfaces:**
- `otherMacStage(facts, notes, now) -> { id, words, view }`: `nextFor` again with `onOtherMac: false` and `waiting`, `elsewhere`, exports, renders, Reel Kit and pending checks left out; "In HyperFrames" for anything only renders show; `stageOf(id, { otherMac })`. Its `next.text` stays the guide's `It is on <Mac>. Carry on there.`.
- `dropKey({ dev, ino }) -> string` (12 hex characters of sha256 of `dev:ino`).
- `rowKey`: the record id; when two folders hold one id (a Dropbox conflicted copy, a hand copy), the first folder by name keeps `id` and each other gets `id + "-" + 8 hex of sha256(folder name)`. `library fetch` looks keys up the same way.
- Rows: `problem` `conflicted` (row words "Dropbox kept two copies", the guide's step), `unreadable` (from `skipped` `why: "unreadable"`: "Record can't be read", Next "Ask Jason."), `newer` ("Made by a newer Studio", only All and its Mac), `arriving` (named by day and Mac, key = `"a-" + dropKey` of the newest record file); left alone (view `left`); before the card (All and its Mac's view); older hand-off versions (All and its Mac's view, own stage); parts listed by label in their plan's row (`parts: [label]`), never rows; archived not listed in L1.

- [ ] **Step 1: Failing tests**
  - `it("gives another Mac's video the stage its record gives, In progress where that is Waiting on you")`, and `it("shows its files as On <Mac> only, with no exports, Reel Kit, note or free space")`.
  - One `it` each for conflicted, unreadable, newer, arriving, left alone, before the card, older version, part; each also asserts the snapshot is unchanged.
  - `it("lists a stray item in Episodes as unreadable or not at all, never by its name")` (Review Focus 1), with `2026-12-12 Call (ZZCLIENTZZ)` and a conflicted-copy folder among them.
  - `it("gives every row its own key when two folders hold one record id")`.
  - `it("keys a growing drop file the same on two passes, and lists no dotfile or non-video")` (Review Focus 5).
  - The sentinel test of Task 10 is extended to the two-Mac world and the stray folders.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `library: other Macs, problems, and what the guide leaves out`.

### Task 13: `library fetch <key>`

**Files:** Modify `tool/edit.js` (`libraryCommand`'s `fetch`). Create `tool/tests/edit-library-fetch.test.js`.

**Interfaces:**
- Consumes: Task 12's arriving key; `(ctx.deps.readAll || readThrough)(file, { quietMs: 20000 })` (dropbox.js:194; `broughtOver`, 6330, passes no options, so the limit is given here).
- Produces: `library fetch <key> --json` → `{ ok: true, code: 0, words: [], ask: null }` when the record files came down, `{ ok: false, code: 1, words: [WORDS.fetchFailed], ask: null }` ("Couldn't bring this from Dropbox yet") when the read failed or timed out, and the same for a key no longer listed. It reads only record files, prints nothing of the record, writes nothing. The window shows those words on the row until its next 60-second look.

- [ ] **Step 1: Failing tests**
  - `it("brings the record down through the reader with a 20-second quiet limit")`: the stand-in `readAll` is called with each record file and `{ quietMs: 20000 }`.
  - `it("says the failed-read line when the reader sends nothing for the quiet limit")`.
  - `it("opens no video file")`: the stand-in reader fails the test for any path outside `record/`.
  - `it("changes no file")` (snapshot), `it("never says ZZCLIENTZZ")`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `library fetch: bring one record down, read-only`.

### Task 14: Time `library` at 300, and L1a's PR

**Files:** Modify `tool/tests/library-world.js` (`timeLibrary`), `tool/tests/library-timing.js`, `tool/tests/edit-library.test.js`, `docs/wiki/architecture.md`, `docs/memory/progress.md`, `docs/memory/decisions.md`.

- [ ] **Step 1: Failing test** `it("library lists 300 made-up videos within the loose bound")`: `timeLibrary(t) < 5000`, and the line's `videos.length` is 300 less `manyVideos`' `archived` and `parts`.
- [ ] **Step 2: Run** → FAIL (`timeLibrary` is not there). **Step 3: Implement** `timeLibrary`; the timing script prints both passes.
- [ ] **Step 4: Run** `cd tool && node --test` → `# fail 0`. On the Mac Studio: `node tool/tests/library-timing.js` → `library, 300 videos: <ms> ms (budget 1000 ms)`. Over 1000 ms: make the pass cheaper (for example stat each video's files only once per pass), never a cache, and measure again before the PR.
- [ ] **Step 5: Check the lock files**: `git diff --name-only main... | node -e 'import("./tool/studio-app/ship.js").then(({lockPathsIn})=>{let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(lockPathsIn(s.trim().split("\n"))))})'` → `[]`.
- [ ] **Step 6: Docs**: `architecture.md`'s edit.js commands (`library`, `library fetch`, `reveal`, `--json`, `which --copy-only`) and module map (`library.js`, `json-reply.js`); `decisions.md`: the `UNSCOPED` call; `progress.md`: L1a's state.
- [ ] **Step 7: Commit** `library: timed at 300 videos`, push `claude/library-l1a`, open the PR. Its description: the timing, "no lock file changed" and the `UNSCOPED` call for Jason's word, the new engine words from `library-words.json` for his approval, and "no window yet: nothing a person sees changes". Merge only on Jason's yes.

---

# L1b: the window

### Task 15: Plum, the fonts, and the brand test first

**Files:** Modify `SetupViews.swift` (`enum Brand`: `plum`, the library roles of 5.1's table, `enum LibraryFont`; reword the comment at :6-10), `build-app.sh` (a fonts step before step 8), `build-info.js` (`str("ATSApplicationFontsPath", "Fonts")`), `Check/main.swift` (`case "fonts"`), `README.md`. Tests: `studio-app-brand.test.js`, `studio-app-build-info.test.js:68-83`, `studio-app-build.test.js`, `studio-app-model.test.js`.

**Interfaces:** Produces `Brand.plum` (0x675A7C), role pairs `Brand.chosenView`, `chosenRow`, `sectionLabel`, `nextGround`, `nextWords`, `tile`, `tileWords`, `chosenTile`, `chosenTileWords`, `line`; `LibraryFont.heading(28)`, `.name(26)`, `.ui`, `.small`, `.label`, `.button`. Bodoni Moda is a variable font (wght 400-900, opsz; `BodoniModa-normal-600.ttf` is byte-identical to the -400 file, PostScript name `BodoniModa-Regular`, and its named instances carry no PostScript names), so `.heading`/`.name` are made from the family "Bodoni Moda" with the `wght` axis at 600 (a font descriptor with a variation attribute), never a guessed instance name. Josefin is static: `JosefinSans-Regular`, `JosefinSans-Medium`. `studio-check fonts <folder>` registers the folder's TTFs with `CTFontManagerRegisterFontsForURL` (as `ATSApplicationFontsPath` would) and prints, for each `LibraryFont`, its resolved family and weight.

- [ ] **Step 1: Failing tests**
  - Brand: `VIEWS` gains `"LibraryViews.swift"`, `"LibraryWindow.swift"`; the hex list gains `0x675A7C`; the bans (radius, `.roundedBorder`, `.red`, `Color.white`) now cover the new files; each role pair of 5.1's table is pinned light/dark.
  - Build-info: the plist holds `ATSApplicationFontsPath` = `Fonts`.
  - Build: a real and a `--fake-engine` build both hold `Contents/Resources/Fonts/` = `BodoniModa-normal-600.ttf`, `JosefinSans-normal-400.ttf`, `JosefinSans-normal-500.ttf`, and `Resources/Licenses/` holds `OFL-bodoni-moda.txt`, `OFL-josefin-sans.txt`; `--print`'s steps name the fonts step.
  - Fonts (Mac only, in the typecheck test's file): `studio-check fonts tool/brand/fonts` gives Bodoni Moda at 600 for heading and name, Josefin Sans 400 for ui and small, Josefin Sans 500 for label and button; none falls back to the system font.
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-brand.test.js tests/studio-app-build-info.test.js tests/studio-app-build.test.js tests/studio-app-model.test.js` → FAIL.
- [ ] **Step 3: Implement**; create empty-shell `LibraryViews.swift` and `LibraryWindow.swift` so the brand test can read them.
- [ ] **Step 4: Run** → PASS (the Swift typecheck too, no warnings).
- [ ] **Step 5: Commit** tests first, then `Plum and the window's fonts`.

### Task 16: `Screen.library` and what leads to it

**Files:** Modify `Flow.swift:10-12` (`case library`), `Core.swift:182-200` (`Next.library`; `"nothing"` → `.library`), `Flow.swift:55-58` (a `dev` failure → `.library`), `Updates.swift:86-97` (`.library` allowed when `failure == nil`), `Check/main.swift` (`screenOf`, `next`, `next-from-status`). Tests: `studio-app-core.test.js`, `studio-app-updates.test.js`.

- [ ] **Step 1: Failing tests** (through `check(...)`):
  - `next` with needs `nothing` → `library`; with chosen `repair` → `repair` (unchanged).
  - `next-from-status` with a failure coded `dev` → `library`; any other failure → `refused`.
  - `may-check` on `library` → true with no failure, false with `dev`, false in a stand-in.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `A status of nothing leads to the library`.

### Task 17: `Library.swift`: the line, the list, the clock

**Files:** Create `Sources/Library.swift`; modify `tests/studio-app-check.js:15` (`SOURCE_NAMES` + `"Library.swift"`), `Check/main.swift` (`case "library"`, `case "library-allowed"`), `tests/fixtures/library-words.json` (`window`). Create `tests/studio-app-library.test.js` with fixtures under `tests/fixtures/library/` (layout-a.json, gated.json, error.json, shape-2.json, not-allowed.json, three-hundred.json).

**Interfaces:**
- `enum LibraryRead { case list(LibraryList), error(code: String, words: String), shape(Int, LibraryList), garbled }` (a newer shape is decoded leniently: the fields it knows); `func readLibrary(_ line: String) -> LibraryRead`, with its own small field reader (State.swift's `Fields` is `private`, State.swift:108).
- `struct LibraryList`, `LibraryRow`, `LibraryAction { kind: .run([String]) | .say(String), label }`; actions whose `run` fails `allowedRun` are dropped.
- `func allowedRun(_ run: [String]) -> Bool` (the list in Global Constraints); `studio-check library-allowed` prints it.
- `struct JsonReply { ok, code, words, ask }`; `func readReply(_ line: String) -> JsonReply?`.
- `struct RefreshClock { mutating func event(now:) ; mutating func front(now:) ; mutating func finished(now:) ; func due(now:) -> Bool }`: at most one run per 2 s, never two at once, one more if events came during a run, a run on coming to the front (same spacing), and due at 60 s.
- `enum LibraryWords` (window chrome only, from the approval list): "Find a video", "+ Add videos", "New idea", "I have an idea for a new video.", "Copied: paste it into your Studio chat.", "Choose a video to see where its files are.", `refreshFailed(time)` = "Couldn't look again: this list is from <time>.", "Studio Status…", "Back to the library", "Add videos: open your drop folder", "Open the drop folder", "Look again", section labels "Videos", "Macs", "Other places", "Files", "Where", "Size", "HyperFrames", "Reel Kit", "BRIMM Ops", "In progress", "Next: ", "Play", "Show in Finder", `footLaptop(gb, version)` = "This Mac: <n> GB free · Studio <v>", `shapeLine` = "This window and Studio's checkout differ: some details may not show.". Sentences naming a video come from the row's `say` (Node).
- `studio-check library` reads a line on stdin and prints `{ screen: "library"|"error"|"shape"|"garbled", views: [...], rows: [{ name, line, button }], foot, drop, refused: [[String]] }`.

- [ ] **Step 1: Failing tests**
  - `it("draws layout A's views, rows and foot")`, `it("keeps the last list on an error line and says its words in the foot")`, `it("says the shape line for a shape it does not know, and shows the fields it knows")`, `it("refuses a command not on the list")` (`refused` holds `["free","x"]`), `it("never shows ZZCLIENTZZ from the gated fixture")`.
  - `it("reads a 300-row line near 1 MB whole and decodes it")` (Review Focus 4): `studio-check run /bin/cat <three-hundred.json>` (Check/main.swift:896, through `runToEnd`) gives `out` equal to the file byte for byte, and that `out` piped to `studio-check library` decodes all 300 rows.
  - `it("allows exactly library.js RUNNABLE")`: `studio-check library-allowed` deep-equals `RUNNABLE`.
  - Clock: `it("runs at most once in 2 s, never twice at once, once more after events, on coming to the front, and at 60 s")`.
  - `it("holds every window line to the approval list")`: each `window` entry of `library-words.json` appears in `Library.swift`, an interpolated one by each of its literal parts.
- [ ] **Step 2: Run** `cd tool && node --test tests/studio-app-library.test.js` → FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** → PASS; the typecheck test → no warnings.
- [ ] **Step 5: Commit** tests first, then `Library.swift: what each line shows, and the commands the window may run`.

### Task 18: The stand-in engine

**Files:** Create `tool/studio-app/dev/fake-library.mjs`, `dev/fake-settings.mjs`, `tests/studio-app-fake-library.test.js`; modify `dev/fake-engine.mjs` (needs word `dev` → status sends `{event:"error", code:"dev", message: DEV_REFUSAL}`), `build-app.sh` step 8 (copy `fake-library.mjs` to `Studio/tool/edit.js` and `fake-settings.mjs` to `Studio/tool/settings.js`), `tests/studio-app-build.test.js:826` (tree gains `edit.js`, `settings.js`), `tests/studio-app-fake-engine.test.js`.

**Interfaces:** Both stand-ins import only `node:` modules. `fake-library.mjs` reads `$TMPDIR/brimm-fake-engine/library/scenario` (one word: `empty`, `layout-a`, `gated`, `three-hundred`, `dropbox-gone`, `arriving`, `error`, `other-mac`, `update-ready`, `dev`), answers `library`, `library fetch`, `library places` (L1c) and every allowed command with the line that scenario gives, and appends each argv as a JSON line to `.../library/ran.jsonl`. `fake-settings.mjs` answers `show` with the pinned `  BRIMM Video Studio, run from:  <path>` line in the `dev` scenario and nothing else. `picture` in the folder (`light` or `dark`) asks for the picture hook (Task 20).

- [ ] **Step 1: Failing tests**: each scenario's `library` line is read by `studio-check library` with no `garbled`; the `gated` scenario never shows `ZZCLIENTZZ`; `which x --copy-only --json` is recorded in `ran.jsonl`; it writes only inside its own folder; `needs` `dev` gives the dev error on a status run; `settings.js show` in `dev` gives the run-from line; the stand-in build's tool tree is `["edit.js", "package.json", "settings.js", "setup", "setup/engine.js", "setup/sample-guide.html"]`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `The stand-in's library, with its ten scenarios`.

### Task 19: The window's shell

**Files:** Create/fill `Sources/LibraryWindow.swift`; modify `AppDelegate.swift:14-51, :75-88, :122-125`, `StatusViews.swift:7-29` (frame onto each non-library page; `case .library: LibraryPage(model:)`; "Back to the library" on `StatusPage` and `RefusedPage` when reached from Studio Status…), `AppModel.swift` (`showStatus()`, `backToLibrary()`, `fromLibrary`), `Check/main.swift` (`window-size`).

**Interfaces:** `windowSize(screen:)` in `Library.swift`: `.library` → 1200×760, minimum 980×620, resizable, autosave name `"Library"`; every other screen 760×560 fixed. `LibraryToolbar: NSObject, NSToolbarDelegate`: unified style, title left, items hosting SwiftUI search field (`brandField`), "+ Add videos" (disabled in L1), "New idea", and a centre item in `centeredItemIdentifiers` left empty for L5. Menu: Studio Status… (app menu), Find (⌘F), New idea (⌘N), Look again (⌘R). The app's `didBecomeActive` calls `RefreshClock.front`.

- [ ] **Step 1: Failing tests**: `studio-check window-size library` → `{ "width":1200,"height":760,"minWidth":980,"minHeight":620,"resizable":true,"autosave":"Library" }`, and `status` → 760×560 not resizable; the brand test still finds `made.backgroundColor = Brand.backgroundColor` and RootView's four modifiers; a text test that `AppDelegate.swift` sets `titlebarAppearsTransparent = true` and neither it nor `LibraryWindow.swift` uses `NSSearchField`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**: the `model.$screen` sink swaps frame, style mask and toolbar per screen. **Step 4: Run** → PASS, typecheck clean.
- [ ] **Step 5: Commit** tests first, then `The library's window: resizable, its toolbar, Studio Status…`.

### Task 20: The three panes, the runs and the refresh

**Files:** Fill `LibraryViews.swift` (sidebar, list, details, foot, empty states, search, keyboard), `LibraryWindow.swift` (FSEvents on `watch`, `os.Logger(subsystem: "com.thebrimm.video-studio", category: "library")`, the stand-in picture hook), `AppModel.swift` (`@Published var library: LibraryList?`, `foot`, runs through `runToEnd` off the main thread with `toolCommand(app:script:"edit.js",…)`, `say(_:)` = pasteboard + `openClaude()` + foot "Copied: …", the `library fetch` driver one at a time outside the main pass).

**Interfaces:** Consumes Task 17's `readLibrary`, `allowedRun`, `readReply`, `RefreshClock`, `LibraryWords`; Task 15's `Brand`/`LibraryFont`. The picture hook runs only when `FAKE-ENGINE.txt` is in Resources and `$TMPDIR/brimm-fake-engine/library/picture` exists: it sets `NSApp.appearance` from that file, waits until the first look ends, whatever it read (the `error` and `dropbox-gone` scenarios give no list), draws `window.contentView!.superview!` with `cacheDisplay(in:to:)` into `<TMPDIR>/brimm-fake-engine/library-pictures/<scenario>-<light|dark>.png`, beside the watched folder and never in it (fake-library.mjs; decisions.md, "The library window, L1").

Rules the views follow (design 5.1): rows 64px, tile 72×44, the chosen row Lilac with the one primary button; own row drawing in a plain `List` with `scrollContentBackground(.hidden)`; Waiting on you then "In progress" rows under the label; search filters only `name`, `line` and stage words; Return never runs a step that writes; Space plays; the sidebar box shows `drop.words` while `drop.waiting > 0`, else "Open the drop folder"; a run whose reply carries `ask` (Node already gives the row a say form for a video that needs a name; `app`'s `ask` is the backstop) copies the row's say sentence and opens the Claude app instead; each control's accessibility label is its own words; a gated row draws no Show in Finder and no HYPERFRAMES or REEL KIT section (Node already sends none: Swift adds nothing). A log line per run: duration, row count, outcome code, `privacy: .public`, never a name or path.

- [ ] **Step 1: Failing tests** (text and studio-check): `studio-app-brand.test.js` finds in `LibraryViews.swift` no `.font(` that is not `.font(LibraryFont.…)`, no `.italic`, `.bold()`, `.fontWeight`, `.weight(.semibold` or `.weight(.bold`, no `.keyboardShortcut(.defaultAction)` or `.keyboardShortcut(.return)`, and only `LibraryFont.heading`/`.name` use Bodoni; a text test that `LibraryWindow.swift`'s logger lines carry no `name`/`path` interpolation; `studio-check library` with the layout-A fixture gives the chosen row's button as primary and the others secondary, and with `ask` in a reply the foot says "Copied: …".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `cd tool && node --test tests/studio-app-*.test.js` → PASS, typecheck clean.
- [ ] **Step 5: Commit** tests first, then `The library's three panes, its runs and its refresh`.

### Task 21: Pictures, logs, and L1b's PR

- [ ] **Step 1: Build the stand-in** on the Mac Studio, after committing:
  `zsh tool/studio-app/build-app.sh --out "<scratchpad>/stand-in" --version 1.5.0-beta.1 --build 99 --vendor /Users/Shared/brimm-studio-vendor/vendor --sparkle ~/Library/Caches/brimm-studio-app/sparkle/Sparkle-2.10.1.tar.xz --any-commit --fake-engine` → ends with the bundle and zip paths.
- [ ] **Step 2: For each scenario of Task 18 except `update-ready` and `dev` (L1c), in light and dark**: write `nothing` to `$TMPDIR/brimm-fake-engine/needs`, the scenario and the appearance to `.../library/`, `open -n` the stand-in, wait for the PNG at `$TMPDIR/brimm-fake-engine/library-pictures/<scenario>-<light|dark>.png` (drawn after the first look ends), quit that process by its full path. → 16 PNGs.
- [ ] **Step 3: Read each PNG** with the Read tool against the list: `ZZCLIENTZZ` nowhere; every corner square; Bodoni only for the heading and detail name; colours by role; the empty and error lines; the foot. Record counts, never names.
- [ ] **Step 4: Read the logs**: `log show --last 15m --style compact --predicate 'subsystem == "com.thebrimm.video-studio" AND category == "library"'` → one line per run, with codes and counts only; `ran.jsonl` holds only allowed commands.
- [ ] **Step 5: Move the stand-in to the Trash** (`mv` into `~/.Trash`), and clear `$TMPDIR/brimm-fake-engine/library` and `$TMPDIR/brimm-fake-engine/library-pictures`.
- [ ] **Step 6: Docs**: `architecture.md`'s Mac app part (`Library.swift`, `LibraryViews.swift`, `LibraryWindow.swift`, the stand-ins); `decisions.md`: the window's fonts (Bodoni Moda and Josefin bundled in the app, by family and weight); `progress.md`.
- [ ] **Step 7:** `cd tool && node --test` → `# fail 0`; `lockPathsIn` of the diff → `[]`. Push `claude/library-l1b`, open the PR: the pictures' findings, the window's words from `library-words.json` for Jason's approval, the known risks (Sallie hasn't tried layout A; her laptop's screen and macOS version; `NavigationSplitView` in an AppKit window on macOS 13, fallback `NSSplitViewController`; screen sharing on Zoom; whether `cacheDisplay` draws the toolbar and list whole). Merge only on Jason's yes.

---

# L1c: other places, the update note, the Mac Studio

### Task 22: `library places`

**Files:** Modify `tool/edit.js` (`library places <id>`, `library places hyperframes open <key>`), `tool/library.js` (`WORDS.zoomCall(day)` "Zoom call, <day>", `WORDS.videoDay(day)` "Video, <day>", `WORDS.testRecording(day)` "Test recording, <day>"), `tests/fixtures/library-words.json`. Create `tests/edit-library-places.test.js`.

**Interfaces:**
- `library places <hyperframes|transcripts|tests>` prints `{ library: 1, place: <id>, items: [{ key, words, when?, count?, bytes?, seconds?, action? }] }`. HyperFrames: the folder `appProjectsFolder(home)` gives (project-names.js:51, its default included), each project by its own name, last change, action `["library","places","hyperframes","open",key,"--json"]`; links into `~/BRIMM Video Work` left out. Transcripts: BRIMM VIDEO Transfer, its Zoom Video Transfer (Mac Studio) and BRIMM VIDEO MacBook, one item per dated folder, a file count, no action. Tests (Mac Studio only): `~/BRIMM Video Work/Saved test recordings`, size and length (ffprobe through `ctx.deps.run`). The top line's `places` (Task 9) gains each place that exists here, with its count.
- `library places hyperframes open <key>`: re-reads `appProjectsFolder(home)`, refuses a key no longer listed and a link, opens as `app` asks the app (app.js:875), no chat handed over.
- Under `CLAUDECODE=1` every `library places` form refuses with one line; plain `library` does not.

- [ ] **Step 1: Failing tests**: `it("refuses under CLAUDECODE")`; `it("never says ZZCLIENTZZ")` with a test recording file and a Transcript-tool file carrying it; `it("lists Studio's own projects under their videos, not here")`; `it("opens a listed project and refuses a key no longer listed, and a link")`; `it("changes no file")` (snapshot); `it("never says publish, cloud, lambda or cloudrun")` in anything it runs; Task 9's `it("calls no findEpisode")` covers it.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `library places: the other places, read-only`.

### Task 23: OTHER PLACES in the window

**Files:** Modify `Library.swift` (`readPlace(_ line:) -> PlaceList?`), `LibraryViews.swift` (the OTHER PLACES section; a place's list runs `library places <id>` only while open), `Check/main.swift` (`library-place`), `dev/fake-library.mjs` (places in `layout-a`), `tests/studio-app-library.test.js`.

- [ ] **Step 1: Failing tests**: `studio-check library-place` draws a HyperFrames listing with Open on each item and a Transcript-tool listing with no action; an item whose action is not allowed is dropped.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** tests first, then `The window's other places`.

### Task 24: The update note

**Files:** Modify `tool/update-check.js:185-189` (`build: best.build` in a newer answer), `tool/upkeep-record.js:103-142` (`ready: { build, at }` read with a `readyOf` validator and written), `tool/upkeep.js:783` (note on `newer`; clear on `newest` and when the installed build is the same or newer), `tool/edit.js` (`update.ready` = the note's build is newer than `ctx.build.build`; always false on a dev build), `Library.swift`/`LibraryViews.swift` (foot "A new version is ready" with "Restart to update", which calls `model.checkForUpdates()`; both in `LibraryWords` and the approval list), `dev/fake-library.mjs` (`update-ready`). Tests: `update-check.test.js`, `upkeep-record.test.js`, `upkeep.test.js`, `edit-library.test.js`, `studio-app-library.test.js`.

- [ ] **Step 1: Failing tests**: a newer answer carries `build`; `readUpkeep` keeps `ready` through any other write; a look answering `newer` writes `ready`, `newest` clears it, an installed build equal or newer clears it; `library`'s `update.ready` is true only while the running build is older, false on a dev Mac; `studio-check library` with `update.ready` true shows the two foot words and never "up to date" or "Sparkle".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS (`upkeep*.test.js`, `health*.test.js` too).
- [ ] **Step 5: Commit** tests first, then `Upkeep notes a waiting build; the window offers Restart to update`.

### Task 25: The Mac Studio's routing, and L1c's PR

**Files:** Modify `tool/edit.js` (`studio.commit` on a dev build: `git -C <checkout> rev-parse --short=8 HEAD` through `ctx.deps.run`, else null), `Library.swift` (`checkoutOf(show: String) -> String?`, parsing the line `  BRIMM Video Studio, run from:  <path>`, already pinned by settings.test.js:886 and :1207; `studioCommand(app:checkout:words:) -> Command?`: the app's node with `<checkout>/tool/edit.js` on a dev Mac whose checkout is known, else `toolCommand(app:script:"edit.js",…)`; `footMacStudio(commit)` = "Mac Studio · checkout <commit>", in the approval list), `AppModel.swift` (learn the checkout once from the app's own `settings.js show`; show `LibraryWords.shapeLine` on a `shape` read), `dev/fake-library.mjs` (`dev`), `docs/wiki/data-model.md`, `docs/wiki/architecture.md`, `docs/memory/progress.md`. Tests: `edit-library.test.js`, `studio-app-library.test.js`.

- [ ] **Step 1: Failing tests**: `studio-check checkout-of` parses the run-from line and rejects a relative path; `studio-check studio-command` with a dev checkout gives `<checkout>/tool/edit.js` and without one the app's own; `library` on a dev build gives `studio.commit` from the stand-in `git`; the foot reads "Mac Studio · checkout 987decd0" on the `dev` scenario.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `cd tool && node --test` → `# fail 0`; `lockPathsIn` of the diff → `[]`.
- [ ] **Step 5: Pictures** for `update-ready`, `dev` and the places in `layout-a`, light and dark, as Task 21 Steps 1-5; then the stand-in to the Trash.
- [ ] **Step 6: Docs**: `data-model.md`'s `upkeep.json` gains `ready` (`{build, at}`); `architecture.md` gains `library places` and the Mac Studio's routing; `progress.md`.
- [ ] **Step 7: Commit**, push `claude/library-l1c`, open the PR: findings, its words for Jason's approval, no launch agent changed, no lock file changed. Known risks, each a person's click and not a test: on a laptop the Downloads question; on the Mac Studio, the app becomes the process that reads and watches Episodes in Dropbox's CloudStorage (until now the launch agent's node), so macOS may ask a File Provider question at the first real run. Merge only on Jason's yes.
- [ ] **Step 8: After all three merge**, on Jason's separate yeses: the release by `ship.sh` (its ask says the Downloads question may come on a laptop, and that no lock file changed); then the Mac Studio's own app copy; then the one read-only real run (hash Episodes' record files and the support folder, open the window, count rows, compare hashes), with a one-line note that a File Provider question may appear. None is run without his word.

---

## Later plans

L2 (dropping videos in), L3 (originals and posters in Dropbox) and L4 (looking after files) each get their own plan, written after L1 ships.

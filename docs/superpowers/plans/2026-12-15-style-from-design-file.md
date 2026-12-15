# The style from one file: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Studio takes the style (colours, type, the design rules) from DESIGN-2026.md in Dropbox, checks it, writes it into each new HyperFrames project, brings an existing project up to it on request, and says by itself when the HyperFrames app's brand kit is out of step.

**Architecture:** A strict front-matter reader and a check (`tool/design-file.js`) feed a per-Mac store with a last good copy (`tool/design-store.js`). `projectFiles` takes the stored design instead of constants. A `restyle` command rewrites only a project's style files. A read-only kit test (`tool/kit-check.js`) feeds a line in `behind` and two advisory checks in the status file. Reel Kit's shipped starting style is held to the file at release time by a ship step.

**Tech Stack:** Node 22+, no npm packages, `node --test`; zsh (`ship.sh`).

**Spec:** `docs/superpowers/specs/2026-12-15-style-from-design-file-design.md` (approved by Jason, 15 Dec 2026).

## Global Constraints

- Write a failing test first, then the code (CLAUDE.md).
- No npm packages; nothing is downloaded while Studio works; fonts only from Google Fonts, carried in `tool/brand/fonts/`.
- Never change: `tool/handoff.js`, `tool/handoff-v2.js`, the hand-off fixtures in `tool/tests/fixtures/`, `tool/shared/`, `tool/lib.js`, `tool/run.js`, `tool/guide.js`, `tool/guide-note.js`. `tool/tests/contract.test.js` must still pass.
- Studio never writes into `~/Library/Application Support/HyperFrames/` (read only) and never into a drop folder.
- Existing projects change only through `restyle`, and only Studio's style files: never `index.html`, compositions or anything the app's agent made.
- The status file and fleet lines carry a Mac and a code at most. The new checks are advisory: they never stop `proves`, the canary or a promotion.
- Studio's words are plain and short, in the voice of `tool/edit.js`'s existing lines; a refusal is one line, never a stack trace.
- The check goes by the colours' jobs (semantic keys), never by palette names.
- The live checkout stays on `main`; work only in this worktree.

## Review Focus

1. **A half-synced or conflicted design file** (Dropbox mid-write, or "DESIGN-2026 (Jason's conflicted copy).md" beside it): Studio uses the last good copy and says one line; it never reads the conflicted copy. Test in Task 3.
2. **A design file saved by another editor** with CRLF line ends or a byte-order mark: read as if LF without the mark; a tab in the front matter is refused with its line number. Test in Task 1.
3. **`restyle` on a project that lives on another Mac** (`projectOnAnotherMac` in app.js) or is not on this Mac's disk: refused in one line, nothing written. Test in Task 5.
4. **A Mac with no HyperFrames caches** (the app never opened, or a by-hand check under `BRIMM_VIDEO_HOME`): the kit test says "unknown" and `behind` says nothing. Test in Task 6.
5. **A status file from a laptop on build 10** (no `design`/`kit` checks) read by the new fleet.js: healthy, unchanged reasons. Test in Task 7.

---

### Task 0: Start from the brand 2.0 branch

**Files:** none new.

- [ ] **Step 1:** When `claude/brand-2026`'s review and fixes are committed and its suite passes, merge it into this branch: `git merge --no-edit claude/brand-2026` (never rebase). Keep both sides of any `docs/memory/progress.md` conflict.
- [ ] **Step 2:** Run `cd tool && /opt/homebrew/bin/node --test 2>&1 | tail -5`. Expected: all pass except the known `guard-open` stray-file test.

### Task 1: The reader and the check

**Files:**
- Create: `tool/design-file.js`
- Create: `tool/tests/fixtures/design/DESIGN-2026.md` (byte copy of the Dropbox file as of 15 Dec 09:49, sha256 starts `d1671748`)
- Test: `tool/tests/design-file.test.js`

**Interfaces:**
- Produces:
  - `class DesignRefused extends Error` with `.line` (one plain sentence) and `.at` (line number or null).
  - `readFrontMatter(text: string) -> { data: object, body: string }`. Strips a leading BOM, reads CRLF as LF. Numbers that are whole numbers or decimals become numbers; everything else a string. Throws `DesignRefused`.
  - `checkDesign(data) -> { faults: string[], notes: string[] }`. `faults` empty means it passes.
  - `REQUIRED_COLORS`: `["background","text","text-muted","accent","text-accent","line","notice","surface-soft","primary","on-primary"]` plus each with `-dark`.
  - `REQUIRED_STYLES`: `["display","headline","section","title","lead","body","ui","label","stat","script"]`.
  - `rgba(hex: string, alpha: number) -> string` (e.g. `rgba("#173B32", 0.45)` is `"rgba(23, 59, 50, 0.45)"`).
  - `readDesign(text) -> { data, body, faults, notes }`: `readFrontMatter` then `checkDesign`; a `DesignRefused` becomes `faults: [e.line]`.

- [ ] **Step 1: Failing tests** in `design-file.test.js`:
  - the fixture reads; `data.colors.primary === "#173B32"`, `data.typography.headline.fontWeight === 500`, `data.typography.headline.fontFamily === "Bodoni Moda"`, `data.name === "The BRIMM"`, the `>-` description folds to one line; `checkDesign` gives `faults: []`.
  - each refused form throws `DesignRefused` naming its line: a tab, `- item`, `&a`/`*a`, `{a: 1}` outside quotes, `'single'`, `!!str x`, a duplicate key, a 6-space indent, no closing `---`.
  - CRLF and a BOM read the same as the fixture.
  - `checkDesign`: removing `colors.accent` gives a fault naming `accent`; `"#17B32"` gives a fault naming the key and value; a missing `typography.stat` or a non-number `fontWeight` gives a fault; renaming `evergreen` to `forest` gives no fault; a family `Playfair Display` gives a note, not a fault.
  - `rgba("#173B32", 0.45) === "rgba(23, 59, 50, 0.45)"`.
- [ ] **Step 2:** `cd tool && node --test tests/design-file.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `tool/design-file.js`: a line reader over the front matter (2-space steps, at most 3 levels, `>-` folds the following deeper-indented lines with single spaces), refusing everything the tests name.
- [ ] **Step 4:** Run the test again. Expected: PASS.
- [ ] **Step 5:** Commit "Read and check DESIGN-2026.md's front matter".

### Task 2: The setting `designFile`

**Files:**
- Modify: `tool/settings.js` (`settingsFault` ~176, accessors ~117, `SETTABLE` ~901-938, `set` ~971/1010, `show` ~1092-1124, `HELP` ~343, header ~21-24)
- Test: `tool/tests/settings.test.js`

**Interfaces:**
- Produces: `designFileOf(settings) -> string`: `settings.designFile` if set, else `join(dirname(settings.root), "BRIMM Marketing Assets", "2026 BRIMM design", "DESIGN-2026.md")`.

- [ ] **Step 1: Failing tests:** default from a root `…/The BRIMM DB/BRIMM Video` is `…/The BRIMM DB/BRIMM Marketing Assets/2026 BRIMM design/DESIGN-2026.md`; `set --design-file /abs/DESIGN-2027.md` stores it and `show` prints a line naming it; a relative path or one not ending `.md` is refused by `settingsFault` in one line; an unset field prints no line in `show`.
- [ ] **Step 2:** Run `node --test tests/settings.test.js`. Expected: FAIL.
- [ ] **Step 3:** Add `designFile` like `exportsFolder` (a `SETTABLE` entry, a fault check, the accessor, `show` and `HELP` lines). The file need not exist when set (Dropbox may not have it yet).
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit "Setting: the design file Studio takes the style from".

### Task 3: The store and the last good copy

**Files:**
- Create: `tool/design-store.js`
- Create: `tool/brand/design-builtin.md` (byte copy of the fixture: the copy built into Studio)
- Test: `tool/tests/design-store.test.js`

**Interfaces:**
- Consumes: `readDesign` (Task 1), `designFileOf` (Task 2).
- Produces:
  - `currentDesign({ settings, home, fs = nodeFs }) -> { text, data, body, sha256, name, source: "file"|"last-good"|"built-in", line: string, notes: string[] }`. `name` is the file's base name (from the setting; `DESIGN-2026.md` for the built-in). `line` is `""` when `source` is `"file"`, else one sentence naming the file and why (cannot be reached; fails the check: first fault).
  - `freshDesign({ settings, home, fs }) -> same shape, or null`: the file itself only if it passes (no fallback). Used by `restyle`.
  - Last good copy at `<home>/Library/Application Support/BRIMM Video/design/DESIGN.md` with `design.json` `{ sha256, name, at }`, written (temp then rename) whenever the file passes and differs from what is held.

- [ ] **Step 1: Failing tests:** a passing file returns `source: "file"` and writes the last good copy; then a file that fails returns `source: "last-good"` with the earlier sha256 and a `line` naming the fault; a missing file returns `"last-good"` with a `line` saying it cannot be reached; no file and no last good returns `"built-in"`; a file whose front matter does not close (half-synced) returns `"last-good"`; a `DESIGN-2026 (Jason's conflicted copy).md` beside a passing file is never read; `freshDesign` returns null whenever `currentDesign` would not return `"file"`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. sha256 over the file's bytes as read.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit "Each Mac keeps its last good design file".

### Task 4: New projects take the style from the file

**Files:**
- Modify: `tool/project.js` (`FONTS` ~60, `BRAND` ~71, `CREAM` ~198, `HEADINGS` ~203, `projectFiles` ~1036, the notes' brand line, `CAPTIONS_RULE`, `FOOTAGE_RULE`, `sharedRules`)
- Modify: `tool/brand/brand.md` (video rules only, by job; no hex values)
- Modify: callers that build the input: `tool/app.js` (~598), `tool/app-reel.js` (~265), `tool/explainer.js` (~117), `tool/reel-kit-project.js` (`sharedRules` use)
- Test: `tool/tests/project.test.js`, new `tool/tests/design-project.test.js`

**Interfaces:**
- Consumes: `currentDesign` (Task 3), `rgba` (Task 1).
- Produces:
  - `HELD_FONTS`: the font files Studio carries, `[{ family, weight, style, file, format }]` (Bodoni Moda 400/500/600 normal; Josefin Sans 300/400/500 normal; Allison 400 normal).
  - `fontsFor(data) -> { fonts: HELD_FONTS entries, notes: string[] }`: the (family, weight, style) pairs the typography names, matched to held files; a missing weight takes the nearest held weight of that family; a missing family or italic adds a note and takes no file.
  - `projectFiles(input)` takes `input.design` (the `currentDesign` result, required) and writes `brimm/design.md` (the design text, byte for byte) and `brimm/brand.md` (Studio's video rules) in place of today's single `brimm/brand.md`.
  - `styleStamp(design) -> string`: `"<name> <first 8 of sha256>"`, written into the notes.

- [ ] **Step 1: Failing tests** (`design-project.test.js`), with a fixture design whose `background` is `#FFFAF0` and `headline` is Josefin Sans 500:
  - `brimm/design.md` equals the fixture's bytes; `brimm/brand.md` holds no `#RRGGBB` and names `design.md`; the page's ground is `#FFFAF0` and h1-h3 use Josefin Sans; `assets/fonts/` holds exactly the files `fontsFor` gives; the notes carry `styleStamp`.
  - the shadow over a picture is `rgba(<text>, 0.45)` from the fixture's `text` colour.
  - a design naming Playfair Display puts one note line in the notes ("Playfair Display is not carried by Studio: the page falls back to …").
  - a `currentDesign` with `source: "last-good"` makes a project all the same.
  - `project.test.js`'s existing tests pass with `design` from the built-in copy (update their input builder once).
- [ ] **Step 2:** Run both files. Expected: FAIL.
- [ ] **Step 3:** Implement. The callers call `currentDesign` once per project and pass it in; when its `line` is not `""` the caller says that line once. `brand.md` keeps the rules the spec lists (spelling, drawn captions, clip captions, end cards, upright layout, offline fonts, logos' source, graphic cues, HeyGen and AI warnings, video type sizes, contrast pairs by job, Bodoni never below 20px, no Bodoni italic) and says brand.md wins for video where the two meet.
- [ ] **Step 4:** Run the two files, then the whole suite. Expected: PASS (bar the known one).
- [ ] **Step 5:** Commit "New projects take their style from the design file".

### Task 5: `restyle`: bring a project up to the new style

**Files:**
- Create: `tool/restyle.js`
- Modify: `tool/edit.js` (`COMMANDS` ~7572, `HELP`)
- Modify: `tool/studio/SKILL.md` (a rule for "bring … up to the new style")
- Test: `tool/tests/restyle.test.js`

**Interfaces:**
- Consumes: `freshDesign` (Task 3), `fontsFor`, `styleStamp`, the brand text builder (Task 4); app.js `projectOnAnotherMac`, the episode lookup edit.js's `open` uses.
- Produces:
  - `OLD_JOBS`: the 1.0 brand's colours by job, `{ primary: "#1F2D42", text: "#1F2D42", background: "#F8F7F5", "surface-soft": "#E8E3DA", accent: "#C1AD97", "text-accent": "#8A7358", "text-muted": "#5C6D7E", line: "#CEBEAC" }` with their 1.0 names (Navy, Mist, Sand, …) for the change list.
  - `restylePlan(projectDir, design, { fs }) -> { state: "current"|"update"|"old", writes: [{ path, bytes }], change: string }`. `"old"` when `brimm/design.md` is missing.
  - `styleChange(before, after) -> string` (the `brimm/style-change.md` text): each job whose colour changed, old name and value to new name and value; fonts added and dropped; for `"old"`, the `@font-face` lines to add.
  - Command: `node edit.js restyle "<episode>" [main|reel <n>|explainer] [--apply]`. Without `--apply` it says what would change (one short paragraph); with it, it writes.

- [ ] **Step 1: Failing tests:**
  - a project made with the fixture and then restyled with a changed fixture (`accent` `#B9A6D8` to `#A08CC8`): `state: "update"`; only `brimm/design.md`, `brimm/brand.md`, `brimm/style-change.md` and font files are written; `index.html` and `compositions/` bytes unchanged; `style-change.md` names `accent` old and new.
  - the same project restyled with the same design: `state: "current"`, nothing written, one line.
  - a navy-era project (fixture tree: an old combined `brimm/brand.md` naming Navy, no `design.md`): `state: "old"`, `brimm/brand-before.md` keeps the old text, `style-change.md` maps Navy to the new `primary` by job and lists the `@font-face` lines.
  - `freshDesign` null: refused in one line, nothing written.
  - a project on another Mac, or not on disk: refused in one line, nothing written.
  - without `--apply`, nothing is written.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement; writes go to temp names then rename. SKILL.md: when Jason or Sallie asks to bring a video up to the new style, run `restyle` without `--apply`, tell her what it says, and on her yes run it with `--apply` and tell her its line as said; for a Reel Kit edit, offer "Carry my style over" instead.
- [ ] **Step 4:** Run, then the suite. Expected: PASS.
- [ ] **Step 5:** Commit "restyle: bring a project up to the new style, on request".

### Task 6: Noticing a stale HyperFrames brand kit

**Files:**
- Create: `tool/kit-check.js`
- Create: fixture cache trees under `tool/tests/fixtures/kit/` (`in-step`, `behind`, `context-stale-media-current`, `none`)
- Modify: `tool/edit.js` (`behind`'s `folderLine`, ~3109-3132: after the toolchain line, before the access finding)
- Modify: `tool/studio/SKILL.md` (pass the kit line and the design-file line on as said)
- Test: `tool/tests/kit-check.test.js`

**Interfaces:**
- Consumes: `currentDesign` (Task 3).
- Produces:
  - `kitState({ home, name, sha256, fs }) -> "in-step"|"behind"|"unknown"`. Reads `<home>/Library/Application Support/HyperFrames/brand-kit-context/doc-rules-v1/<id>/<highest revision>/<name>` for every kit id, and every `.md` in `brand-kits/<id>/`. `"behind"` only when some kit's newest context holds `<name>` with other bytes and no `.md` in that kit's `brand-kits/<id>/` has the current bytes. No such file anywhere: `"unknown"`.
  - `kitLine(ctx) -> string`: `""` unless `kitState` is `"behind"` and this sha256 was not told on this Mac in the last 7 days; records `{ sha256, at }` in `<home>/Library/Application Support/BRIMM Video/design/kit-told.json` when it returns a line. The line: "HyperFrames' brand kit "The BRIMM" has an older DESIGN-2026.md than Dropbox's. In HyperFrames, open the brand kit, remove the old DESIGN-2026.md, then add the one from Dropbox." (the file name from the setting).
  - `designLine(ctx) -> string`: `currentDesign`'s `line`, told once per (sha256 of last good, reason) like `kitLine`.

- [ ] **Step 1: Failing tests:** each fixture tree gives its state; `behind` says the line once, not on the next run, and again after 7 days (injected clock); a new design sha256 is told at once; a tree with no `HyperFrames` folder gives `"unknown"` and no line; nothing under the fixture's `HyperFrames` folder changes (compare a listing with sizes and mtimes before and after).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement and wire both lines into `folderLine`; they need no network and are said on every Mac, Sallie's included.
- [ ] **Step 4:** Run, then the suite. Expected: PASS.
- [ ] **Step 5:** Commit "Say when HyperFrames' brand kit is out of step with the design file".

### Task 7: Advisory checks in the status file

**Files:**
- Modify: `tool/health-status.js` (`CHECKS` 10, `CODES` 11-25, `SKIPS` 26, `statusFault` 59)
- Modify: `tool/health.js` (`runHealth` ~334)
- Modify: `tool/studio-app/fleet.js` (`proves` 62, `standing` 95, `lineOf` 146, `readStatuses` 183)
- Test: `tool/tests/health-status.test.js`, `tool/tests/fleet.test.js`

**Interfaces:**
- Consumes: `currentDesign`, `kitState`.
- Produces: `ADVISORY = ["design", "kit"]` exported from health-status.js; `CODES.design = ["unread", "bad"]`, `CODES.kit = ["behind"]`; `"unknown"` added to `SKIPS`. `statusFault` accepts a status with or without the advisory checks, never a partial unknown check.

- [ ] **Step 1: Failing tests:** a status with `design: "fail:unread"` passes `statusFault`; the same status without either advisory check passes; `proves` is true with `kit: "fail:behind"` and every other check `ok`; `standing` gives reason `kit:behind` and `lineOf` prints it; a build-10 status fixture (no advisory checks) reads healthy with the same reasons as before; `runHealth` writes `design: "ok"` and `kit: "skipped:unknown"` on a fixture home with a good design file and no HyperFrames caches.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run, then the suite. Expected: PASS.
- [ ] **Step 5:** Commit "Status: the design file and the kit, as advisory checks".

### Task 8: Reel Kit's starting style held to the file at release

**Files:**
- Modify: `tool/reel-kit-style.js` (`BRAND_KEYS` 63, `brandColours` 93, `packFault`)
- Create: `tool/design-sync.js`
- Modify: `tool/studio-app/ship.sh` (step 1, after the ship.js check ~445) and `docs/setup/studio-app.md`
- Test: `tool/tests/design-sync.test.js`, `tool/tests/edit-reelkit-style.test.js`

**Interfaces:**
- Consumes: `currentDesign`, `readDesign`.
- Produces:
  - `BRAND_KEYS` by job: `{ light: "background", dark: "primary", ink: "text", accent: "accent", accent_on_light: "text-accent" }`; `brandColours(data)` returns `{ key: hex }` from a design's `colors`, not from brand.md's table.
  - `startingStyleFaults(data, styleJson) -> string[]`: each `BRAND_KEYS` key whose `style.json` colour differs, and each family in `style.json`'s fonts not in the design's typography.
  - `node tool/design-sync.js check`: reads this Mac's `designFileOf` with `freshDesign`, compares with `tool/brand/reel-kit/style.json`; exit 0 and nothing printed when in step; exit 1 and one line per fault, ending with what to run, when not; exit 2 and one line when the design file fails or cannot be reached.
  - `node tool/design-sync.js patch`: writes the job colours into `tool/brand/reel-kit/style.json` and the hex values in `STYLE.md`'s colour lines; it prints that `brand.css` and the board must then be remade with the Reel Kit worker's `style` job (`reel-kit-worker-tools.js`, `styleWrapperOf`) on a working copy, as `docs/setup/studio-app.md` describes.
  - `ship.sh` step 1 runs `design-sync.js check` against the commit being released and stops (`stop_at 1`) on exit 1 or 2 with its lines.

- [ ] **Step 1: Failing tests:** `startingStyleFaults` is empty for the brand-2026 `style.json` and the fixture design; changing the fixture's `accent` gives one fault naming `accent`; `check` exits 1 then, 0 after `patch`; `patch` changes no key outside `BRAND_KEYS` and leaves the file valid JSON; `packFault` judges Sallie's pack by the design's jobs (a pack she changed on purpose stays hers, as today); `ship.sh --print` names the new check.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run, then the suite. Expected: PASS.
- [ ] **Step 5:** Commit "Releases hold Reel Kit's starting style to the design file".

### Task 9: Documents, memory and the hand-over

**Files:**
- Modify: `CLAUDE.md` (the brand line: the style comes from DESIGN-2026.md, named by the `designFile` setting; keep the rest byte for byte), `README.md` if it states the brand, `docs/wiki/architecture.md`, `docs/wiki/data-model.md` (the new files: `brimm/design.md`, `brimm/style-change.md`, `brimm/brand-before.md`, the design store, `kit-told.json`, the advisory checks), `docs/wiki/hyperframes-and-heygen.md` (the kit's caches, read only), `docs/memory/decisions.md` (Jason's eight decisions of 15 Dec), `docs/memory/progress.md`, `docs/memory/gotchas.md` (the kit's context cache lags its media cache; Finder's delete follows a link).

- [ ] **Step 1:** Write the documents.
- [ ] **Step 2:** `cd tool && node --test 2>&1 | tail -5` and `zsh tool/studio-app/ship.sh --version 0.0.0 --print`. Expected: suite passes bar the known one; the print names the design check.
- [ ] **Step 3:** Commit "Documents: the style comes from one file".
- [ ] **Step 4:** After merge and release, Claude reads Sallie's laptop's status file: `design: "ok"` shows her Dropbox sees the design folder; `fail:unread` means the folder must be shared with her (a row on Jason's By-Hand List, not a code change).

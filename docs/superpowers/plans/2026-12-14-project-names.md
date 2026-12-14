# Project names Sallie gives — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HyperFrames projects Studio makes carry the name Sallie gives (main) or "<name> Reel <n>" (Reels), never a file's name, "main" or a short id.

**Architecture:** A small module, `tool/project-names.js`, holds the four lines, the suggestion, and the taken check (the only disk read: folder listings). `project.js` `projectName` drops "main" and the id; app.js, app-reel.js, explainer.js and edit.js use them. Her skill gets the rows.

**Tech Stack:** Node 22, `node:test`, no packages.

**Spec:** `docs/superpowers/specs/2026-12-14-project-names-design.md`

## Global Constraints

- Line 1: `What do you want to call this video? HyperFrames shows that name.`
- Line 2 (card question): `Call Reel <n> “<suggestion>” in HyperFrames?`, header `Reel name`, options `Yes`, `Another name`, printed after `Next card: ` (guide.js `NEXT_CARD`).
- Line 3: `There is a HyperFrames project called “<name>” already. Say another name.`
- Line 4: `HyperFrames can't show “<c1>” or “<c2>”, so it is called “<safe>”.`
- Never touch handoff*.js, fixtures, `madeBy`, guide.js, guide-note.js, or the caption placement rules.
- Session clips keep `Session clip <n> <id>`.

## Review Focus

- A name differing only in case or accent form from another project is taken (the app compares NFC, case-blind).
- The app's projects folder missing, unreadable, or its setting file absent or not JSON: not taken, no throw.
- A link in the app's folder pointing to the project's own folder (a remake at the same path) is not a clash.
- A main project in the record whose folder is gone is remade under its recorded name, old-style names included.
- `app reel <n> --name` with a name `fileSafe` changes: the folder has the safe name, and line 4 is said.

---

### Task 1: project-names.js

**Files:** Create `tool/project-names.js`; Test `tool/tests/project-names.test.js`

**Produces:** `NAME_ASK` (line 1); `reelSuggestion(name, n)` → `${fileSafe(name)} Reel ${n}`; `reelNameCard(n, suggestion)` → `{ questions: [{ question, header: "Reel name", multiSelect: false, options: [{label:"Yes",description:""},{label:"Another name",description:""}] }] }`; `takenWords(name)` (line 3); `changedWords(text)` → line 4 or `""`; `appProjectsFolder(home)`; `nameTaken({ home, name, dir })` → boolean.

- [ ] Tests: each line's exact text; `changedWords("Pricing: what to charge?")` names “:” or “?”; `changedWords("A  B")` is `""`; nameTaken true for a folder in another episode's work folder, for a case-different name, for an entry in the app folder (setting's `current`, and `~/.hyperframes-studio` with no setting); false for the project's own `dir`, for a link to `dir`, with no folders at all, with a non-JSON setting.
- [ ] Run, see them fail; write the module; run, see them pass; commit.

### Task 2: projectName without "main" and the id

**Files:** Modify `tool/project.js` (`partWords`, `projectName`, `projectFiles` to take `input.project`), `tool/reel-kit-project.js` (base name); Test `tool/tests/project.test.js`, `reel-kit-project.test.js`

- [ ] Tests: `projectName({name:"Pricing: what to charge?", part:"main", id})` → `Pricing- what to charge-`; number 2 → `… 2`; reel → `Pricing talk Reel 2`; clip unchanged; `projectFiles` with `project: "My name"` writes meta/package names "My name"; Reel Kit folder `Pricing talk Reel Kit v1`, `Pricing talk Reel 2 Reel Kit v1`.
- [ ] Fail, implement, pass, update the tests that pin old names, commit.

### Task 3: main video asks and checks

**Files:** Modify `tool/episode.js` (export `filesName` as `namedByFile`), `tool/app.js` (`needsName`, `nextMain` reuses the in-use entry's name, taken check and line 4 in `openInApp`), `tool/edit.js` (`app`: line 1 before the claim), `tool/explainer.js` (taken check); Tests `edit-app.test.js`, `app.test.js`, `explainer.test.js`

- [ ] Tests: a record named after its file with no main project: `app` says line 1, exits 0, writes no record, makes no folder; with a main project in the record it opens as before; named "Pricing talk": folder `Pricing talk`; taken name: line 3, nothing made; "Pricing: …": line 4 said; remade-under-own-name.
- [ ] Fail, implement, pass, commit.

### Task 4: Reels suggest and take `--name`

**Files:** Modify `tool/edit.js` (`app` accepts `--name` with `reel`), `tool/app-reel.js` (name given, taken check, line 4, reuse recorded name); Tests `edit-app-reel.test.js`, `app-reel.test.js`

- [ ] Tests: no project, no `--name`: prints `Next card: ` + card JSON with "Pricing talk Reel 2", exit 0, nothing claimed or made; file-named episode: line 1; `--name "X"` makes folder `X`; taken: line 3; `--name` on main: help (2).
- [ ] Fail, implement, pass, commit.

### Task 5: Her skill, docs, memory

**Files:** `tool/studio/SKILL.md`, `SKILL-open.md`, `prompts.md` if it names the rows, `docs/wiki/data-model.md`, `docs/memory/{decisions,progress,gotchas}.md`, README rows.

- [ ] Skill rows: line 1 → ask it, then `name` then `app` again; the Reel card → Yes / Another name (ask line 1) → `app … reel <n> --name "<name>"`; line 3 → wait for her name, then as above.
- [ ] Whole suite green, commit, merge origin/main, open the PR listing Claude's calls.

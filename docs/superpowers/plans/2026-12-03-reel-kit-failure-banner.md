# A failed Reel Kit edit reaches Sallie: implementation plan

> **For agentic workers:** built natively in one session (Jason, 3 December: "Approve, build it"). Steps use checkbox (`- [ ]`) syntax.

**Goal:** a Reel Kit job that ends badly shows one Mac banner that names the part and the video.

**Architecture:** `reel-kit-commands.js` only. The detached half's three runners (`startNow`, `editNow`, `renderNow`) call one helper,
`tellEnded`, after the end line each already logs. The helper finds the episode again through the gate and posts through
`ctx.deps.notify`, else `unedited.js` `banner`.

**Tech Stack:** Node 22 or later, `node:test`, no packages.

**Spec:** `docs/superpowers/specs/2026-12-03-reel-kit-failure-banner-design.md`

## Global Constraints

- Words are in her words, with no path, code or command (the tests' `PLAIN`).
- No guide words change (`guide.js`; brimm-operations quotes them).
- Nothing leaves the Mac. No test shows a real banner or calls the real `claude`.
- Failing test first.

## Review Focus

- A test elsewhere that runs a detached half with no `notify` would show a real banner: checked once by a probe over the whole suite.
- A run that finds another at work (`running`) must stay quiet, or a second ask would show a false failure: pinned.
- A video corrected to a session by the end must not be named: pinned (`endedSomewhere`).
- A render refused only because another render of it runs (`RENDER_SAY.busy`) must stay quiet: pinned.
- A job stopped by a signal never reaches the banner (`endBy` ends the process first): by reading, not by a test.

---

### Task 1: The banner

**Files:**
- Modify: `tool/reel-kit-commands.js` (`EDIT_SAY`, `startNow`, `editNow`, `renderNow`; new `tellEnded`, `editEndedBadly`, `renderEndedBadly`)
- Test: `tool/tests/edit-reelkit.test.js` (describe "a Reel Kit job that ends badly says so in a banner")

**Interfaces:**
- Produces: `EDIT_SAY.endedEdit(key, title)`, `EDIT_SAY.endedRender(key, title)` and `EDIT_SAY.endedSomewhere`, with the words in the spec.

- [x] **Step 1:** Write the eight tests (the words; a start failing at its first step; a start with no project; a start at its storyboard;
  a revise stopped on a usage limit, then a resume to the storyboard; another run at work; the gate refusing by the end; a render
  ok, busy and failed). Each checks `w.t.notices`.
- [x] **Step 2:** Run `node --test --test-name-pattern="ends badly" tests/edit-reelkit.test.js` and see it fail: `EDIT_SAY.endedEdit is not a function`, and no notices.
- [x] **Step 3:** Build it as the spec says.
- [x] **Step 4:** Run the same command: 8 pass.
- [x] **Step 5:** Run the whole suite, with a temporary probe that records any call to the real banner; take the probe out.
- [x] **Step 6:** Write the progress note, then commit.

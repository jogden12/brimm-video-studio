# Reel Kit offered after intake: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Once intake is done, an iPhone clip or a raw episode on a Mac with Reel Kit set up gets a "What next for <label>?" card, with Reel Kit offered first, and "what's next?" names Reel Kit too.

**Architecture:** `guide.js` decides (pure): `kitOffer(facts)` says whether the offer applies, `nextFor` gives the new stage `kit-offer` with its words, and `kitOfferCard(facts)` builds the card. `edit.js` gives the guide one new fact, `kitReady` (`reel-kit-install.js reelKitReady`, read once per pass), and prints `Next card: {…}` under the video in `guide` and after `spell … offers` answers. Her skill asks a printed `Next card:` word for word.

**Tech Stack:** Node 22, `node:test`, no packages.

**Spec:** `docs/superpowers/specs/2026-12-10-reel-kit-offer-after-intake-design.md`

## Global Constraints

- Card question: `What next for <label>?`, the label being the video's name as the guide names it (`facts.name`).
- Answers, in order: `Make a Reel Kit edit` (description `Lo-fi suits an iPhone clip.` for a clip, `Hi-fi suits a sit-down take.` for a raw episode); `Open it in HyperFrames` (only where `facts.app`); `Hand it off as it is` (a clip only); `Not now`. Every other answer's description is "".
- Step words with the app on: clip `Say "make a Reel Kit edit" for Reel Kit (lo-fi suits an iPhone clip). Or open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Or say "hand it off" to hand it off as it is.`; raw `Say "make a Reel Kit edit" for Reel Kit (hi-fi suits a sit-down take), or "open it in HyperFrames" to edit it there.`
- Step words with the app off (builder's call): clip `Say "make a Reel Kit edit" for Reel Kit (lo-fi suits an iPhone clip), or "hand it off" to hand it off as it is.`; raw `Say "make a Reel Kit edit" for Reel Kit (hi-fi suits a sit-down take).`
- The offer applies only when all hold: `facts.kitReady === true`; `facts.v2` (builder's call: a rendered edit's hand-off waits for version 2); kind `raw` (not an explainer) or `short video`; `offersAnswered`; no `handoff`; not `placeholder` (the name comes first); no Reel Kit edit at all (`reelKit` empty); no main project opened or exported; no video for HyperFrames being made (`copy` null); not `gated`, `elsewhere` or `onOtherMac`; no `finishRunning`, `checking` or `lateProblem`.
- A fact that is absent reads as false: every existing fixture keeps today's step.

## Review Focus

1. Five clips answered one after another: each answer prints its own card, naming that clip, never another's.
2. A clip she already asked to open in HyperFrames (its video being made, or about to open by itself after spellings): no card.
3. Reel Kit not set up, or its install half way: today's words and no card.
4. A raw episode still without its name: the name step first, no card.
5. "Not now", then "what's next?": the step names Reel Kit, and the card is printed again.

---

### Task 1: the guide decides the offer, its words and its card

**Files:** Modify `tool/guide.js` (beside `clipStep`, and `nextFor`'s raw-or-clip branch; `videoLines`, `overviewLines`). Test: `tool/tests/guide-kit-offer.test.js` (new).

**Interfaces — Produces:** `kitOffer(facts) -> "clip" | "raw" | null`; `kitOfferCard(facts) -> { questions: [{ question, header: "Next", multiSelect: false, options: [{ label, description }] }] } | null`; `NEXT_CARD = "Next card: "`; `nextFor` returns `{ done: false, stage: "kit-offer", text, step: "", after: "" }`; `videoLines` and `overviewLines` add `Next card: <JSON>` under a video at `kit-offer` (in the overview indented four spaces, as `also` is).

- [ ] Step 1: write the tests: each row of Global Constraints' "applies only when" turns the offer off one at a time (stage falls back to `clip-next` / `open-app` with today's words); the four step texts; the card for a clip with the app on (4 answers), a clip with the app off (3), a raw with the app on (3), a raw with the app off (2); `videoLines` and `overviewLines` print the card line once, under the right video, for two clips at `kit-offer`.
- [ ] Step 2: `cd tool && node --test tests/guide-kit-offer.test.js` fails (no export).
- [ ] Step 3: implement; the offer goes after `kitBeforeHandOff` returns null and before `mainStep`.
- [ ] Step 4: the new tests and `node --test` all pass.
- [ ] Step 5: commit.

### Task 2: edit.js reads `kitReady` and prints the card after the spellings

**Files:** Modify `tool/edit.js` (`guideItems`/`guideFacts`: the fact; `answerOffers`: the card). Test: `tool/tests/edit-guide-kit-offer.test.js` (new), with the stand-ins of `edit-guide-reel-kit.test.js`.

**Interfaces — Consumes:** Task 1's `kitOffer`, `kitOfferCard`, `NEXT_CARD`. `reelKitReady(home)` from `reel-kit-install.js`, with a stand-in `ctx.deps.reelKitReady` for tests.

- [ ] Step 1: tests: `guide` on a Mac with the stand-in ready prints the step and `Next card:` for an answered clip and an answered raw; not ready, neither. `spell "<clip>" offers none` prints, after its own lines, exactly one `Next card:` line for that clip; for a raw episode too; none when not ready, and none when the clip is about to open by itself (`opensNow`).
- [ ] Step 2: run them; they fail.
- [ ] Step 3: `kitReady` read once per `guideItems` pass; after `saveSpellings` returns 0, find this record's item in a fresh guide pass and, at `kit-offer`, say `NEXT_CARD + JSON.stringify(kitOfferCard(item.facts))`.
- [ ] Step 4: `cd tool && node --test` passes.
- [ ] Step 5: commit.

### Task 3: her skill asks the card

**Files:** Modify `tool/studio/SKILL.md` and `tool/studio/SKILL-open.md` ("Guide her", and the spellings card's clip line). Test: the skill tests that hold its rows (`tool/tests/skill-rows.js` users), plus a new assertion that both skills hold the rule.

Rule text: When `guide` or a command prints `Next card: {…}` under a video, ask it on one `AskUserQuestion` exactly as given, word for word, never two videos in one card; with several, one after another. Make a Reel Kit edit: do what "Make a Reel Kit edit" does, for that video's main video. Open it in HyperFrames: what "Open it in HyperFrames" does. Hand it off as it is: what "Hand it off" does. Not now: say "Nothing was started. Say \"what's next?\" whenever you're ready." The spellings card's clip line: when it prints a `Next card:`, ask that card in place of naming the ways.

- [ ] Step 1: failing assertion that both skills hold the rule's first sentence.
- [ ] Step 2: run it; it fails.
- [ ] Step 3: edit both skills.
- [ ] Step 4: `cd tool && node --test` passes.
- [ ] Step 5: commit; then progress.md, the PR.

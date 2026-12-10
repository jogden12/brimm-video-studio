# Studio's prompt guide: prompt cards, a guide page with a flowchart, and replies to what Studio doesn't do

Date: 2026-12-10. Asked by Jason in the coordinator session (local_55fc0dbe), designed in its side session. Status: draft for Jason's approval.

## Why

Jason asked: "can a session in brimm video studio offer prompt cards or options? if a user is stuck or doesn't remember the commands, they
could ask for prompt options. the card or reply would offer the prompts for that specific point in the process with a link to a full guide
of prompts from start to finish. if the user enters a prompt that is not allowed, then the session would reply with all available prompts or
ask them questions to determine what they want to do and that walks them through steps to complete it".

Then: "we need a guide inside of brimm video studio. also, a flowchart of prompts and workflow would be helpful, and it needs to have the
Reel Kit prompts included also".

Today Sallie has to remember about 65 phrases (her skill's tables, `tool/studio/SKILL.md`). "What's next?" gives one step only. The only
list of phrases is the BRIMM Ops guide's "What to say in your Studio chat" table, in brimm-operations: grouped by topic, not start to
finish, and without Reel Kit. Something her chat doesn't take gets one line today: say so, and ask Jason (`tool/studio/CLAUDE.md`).

## Goals

- When she asks for help, a card of the prompts that fit where her newest video is, at most three, and "Show me the guide". A tap is taken
  as if she had said it.
- A guide page inside Studio: a flowchart of the workflow, with every prompt at its step, start to finish, Reel Kit included. Her chat
  opens it in her browser. It matches the Studio on her Mac, works offline and changes with each release.
- For something Studio never does: one short line on why, then where it is done (Jason, "say why, briefly, then send her to the right
  place").
- For words close to a prompt: a card of the prompts she likely meant.
- For an ask that is unclear: one question about what she wants done, then one step at a time, each on a card.
- One list behind all of it, so the cards, the page and the flowchart can't disagree with each other or with her skill.

## Non-goals

- Prompts shown when she didn't ask. The guide's own step lines and the Reel Kit offer's card stay as they are.
- A published web copy of the guide (Jason chose the page inside Studio, option 1).
- New things Studio can do. Every prompt in the list is one her skill already acts on.
- Typing a prompt for her. A tap is her answer; Claude then does what that phrase's row says.

## Anti-goals

- A card worded by Claude. Her skill's rule stands: Claude asks only cards Studio printed, word for word.
- A list that drifts from what her chat really does, so a tapped prompt does nothing or something else.
- A "not here" reply that lectures her, or one that names a client, a path or a command.
- A page that loads anything from the internet or runs a script.

## Constraints

- Plain JavaScript in `tool/`, Node 22, no npm packages. A failing test first, then the code.
- Her chat runs only `edit.js` and her skill (the lock, `tool/studio.js`). New commands live in `edit.js`.
- Every line she reads is approved by Jason word for word: the card questions, each prompt's one-line meaning, and each "not here" line.
- Her skill stays under 270 lines and 600 characters a line (`tests/studio.test.js`).
- Fonts only from Google or Adobe; the page loads none, so it names Josefin Sans and falls back to the Mac's own sans-serif. The brand's
  colours (navy, sand, mist, `tool/brand/brand.md`).
- The page is written outside Dropbox and outside any watched folder: in Studio's support folder,
  `~/Library/Application Support/BRIMM Video/guide/`.
- The BRIMM Ops guide's table moves out only together with a change in brimm-operations, in step.

## Approaches

1. **One list file inside Studio (chosen by Jason).** `tool/prompts.js` holds every prompt, the steps it fits, whether it is Reel Kit's, and
   the "not here" list. Studio prints the cards from it; the page and its flowchart are built from it each time she opens them; tests tie
   it to her skill and to the guide's stages. Most work up front; nothing can drift.
2. Prompts written into her skill step by step, and a guide page written by hand. Quicker, but three copies kept in step by hand.
3. Cards and page built from her skill's own phrase table. That table is what her chat acts on, but it is grouped by topic, and reading
   prose that way is fragile.

## The design

### The list: `tool/prompts.js`

A plain module, data and small pure functions, no reads of disk:

- `STEPS`: the flowchart's steps, in order, each with its title, one plain line on what happens there, and which lane it is in (see the
  flowchart below). Each of the guide's stages (`tool/guide.js` `toDo` names, `ops`, the `reel-kit-<state>` stages, and done) belongs to
  exactly one step. A stage any route can reach (`waiting`, `waits-v2`, `on-other-mac`, `open-elsewhere`, `blocked`, `conflicted`) belongs
  to the "any time" step. *(Builder check; my call.)*
- `PROMPTS`: each prompt as her skill words it (`say`), its other wordings (`also`), one plain line on what it does (`does`), the steps it
  fits (`steps`), `reelKit: true` for Reel Kit's, and `when`: the facts it needs, so a card never offers what this video or this Mac can't
  do (a session never gets HyperFrames or Reel Kit; HyperFrames only where the app is on; Reel Kit only where it is set up and the video was
  seen upright; a Reel's prompt only for a Reel the video has). About 75: every quoted phrase in her skill's tables ("What she says, and
  what to run", "A client or group session", "A Reel Kit edit") and its "Guide her" phrases ("What's next?", "I've dropped it", "I posted
  it", and the rest). A card's own answers ("Yes", "No", a kind) are not prompts. *(Builder check; my call.)*
- Placeholders stay as her skill writes them (`<label>`, `<title>`, `…`), so the list and the skill match exactly. A card fills them from
  the video (its name, a Reel number it has); a prompt whose placeholder only she can fill ("Call it …", "It's Hormozi, not Hormozy") goes
  on a card as its `does` line asks, and Claude asks her for the words when she taps it. The page shows them with an example.
  *(Builder check; my call.)*
- `NOT_HERE`: what Studio never does, each with a key, the asks it covers, and one approved line of the form *why, then where*. The first
  draft, for Jason to approve or change:
  - post, schedule or send a video or a post: "Studio never posts. Only what you approve in BRIMM Ops goes out, through your scheduler."
  - an AI Sallie (an avatar, lip-sync, her face or voice made by AI): "The BRIMM doesn't use an AI Sallie for now. Ask Jason if that changes."
  - a client session sent to HeyGen or Higgsfield: "A session stays off HeyGen and Higgsfield to keep clients private."
  - OpusClip: "OpusClip isn't used anymore. Reels are made here: say \"Show me the Reels\"."
  - change Studio itself, its settings or the Mac's set-up: "That's Jason's to change. Tell him what you'd like."
  - delete or archive a video: "That isn't ready yet. Ask Jason."
- `cardFor(facts)` (the guide's facts for one video, as `tool/guide.js` gets them, stage included), `likeCard(says, facts)`,
  `notHereLine(key)`, and `pageHtml(version)`: pure, so the tests read them directly.

### Commands (`edit.js prompts`)

- `prompts` and `prompts "<video>"`: the card for her newest video under way, or the one named. It prints
  `Prompt card: {…}`, an `AskUserQuestion` shape like the other cards: the question "What would you like to do with <name>?" (with no
  video under way, "What would you like to do?"), the three prompts that fit its stage first in the list, each with its `does` line, and
  "Show me the guide". With no prompts for its stage, the card has "What's next?" and "Show me the guide".
- `prompts like "<say>" ["<say>" "<say>"]`: a card of those prompts, worded as the list words them, with the question "Did you mean one of
  these?" and "None of these". A wording not in the list is refused, so Claude can never put words of its own on a card.
- `prompts not "<key>"`: prints that "not here" line, which Claude says as given. `prompts not` alone lists the keys and the asks each covers,
  for Claude to choose from.
- `prompts page`: builds the page from the list, writes `index.html` in the support folder's `guide/`, and opens it in her browser
  (`/usr/bin/open`, as "Update Studio" opens its page). It prints one line: "The guide is open in your browser."

### Her skill

New rules, in both locks, kept short:

- When she asks for help, what she can say, or says she's stuck ("Help", "I'm stuck", "What can I say?"), run `prompts` and ask the card
  word for word. A tapped prompt is her saying it: do what its row says. "Show me the guide": run `prompts page`.
- What she says that matches no row, in this order:
  1. It is on the "not here" list: run `prompts not "<key>"` and say the line as given, nothing more.
  2. It is close to one to three prompts: run `prompts like …` with them and ask that card. "None of these" goes on to 3.
  3. Otherwise: ask in one plain sentence what she's trying to get done. If it is the video's next step or one after it on its lane, lead
     her there one step at a time with `prompts "<video>"` cards. If it is on another route (a Reel, a plan from a script, a correction),
     run `prompts like` with that route's first prompts. *(Builder check; my call: no command that plans a route, since each video's lane is
     one way and the other routes start from a phrase.)*
- Where the rules go: her skill is at its 269-line cap, so they go in `prompts.md` beside her `SKILL.md`, as `script.md` already does,
  and the skill gets one row that sends "Help", "I'm stuck", "What can I say?", "Show me the guide" and what matches no row there ("Read
  the file prompts.md in this skill's folder and follow it"). No other row is reworded. *(Builder check; my call.)*
- `tool/studio/CLAUDE.md` and `CLAUDE-open.md`'s "say so plainly and suggest she asks Jason" becomes: follow the skill's rule for what
  matches no row.
- "Help" leaves the guide's set of phrases ("What's next?", "Where was I?", "Guide me") and moves to the prompt card; "What's next?" stays
  the guide's.

### The page and its flowchart

One HTML file, no script, nothing from the internet, readable at any width:

- At the top, the flowchart: boxes for each step, in order, joined by arrows, drawn with HTML and CSS (inline SVG for the arrows only, if
  needed). The main lane: Drop it in → Say what it is → Claude reads it → Spellings (and, for a raw episode, its name) → Edit, which splits
  three ways (Reel Kit, HyperFrames, or as it is for a clip) → Export → Hand it off → BRIMM Ops. Side lanes beside it: a client or group
  session, a video from a script (its plan, footage and HeyGen voice), Reel Kit's own steps (storyboard, notes, render, style), and
  "any time" (what's waiting, how far, corrections, Update Studio).
- Each box is a link to its section below.
- Below, one section per step, start to finish: what happens, then each prompt in quotes with its other wordings and its one-line meaning.
  Reel Kit's prompts carry a "Reel Kit" mark.
- At the end, "What Studio doesn't do": each "not here" line.
- The page names Studio's version, so a printout says which one it describes.

### BRIMM Ops

brimm-operations' guide (`docs/guide/brimm-ops-guide.html`) drops its "What to say in your Studio chat" table for one line: in your Studio
chat, say "Show me the guide". It is a pull request in brimm-operations, made with this one and merged after Studio's release that
carries the guide, so the line never points at a Studio that doesn't know the phrase. *(Builder check; my call.)* The guide words BRIMM
Ops quotes from `tool/guide.js` don't change.

### Tests that keep it in step

- Every stage `tool/guide.js` can return belongs to exactly one step, and every step has at least one prompt.
- Every quoted phrase in her skill's tables and "Guide her" is a `say` or an `also` in the list, exactly as written, and every `say` and
  `also` is a phrase in her skill: no prompt the skill doesn't act on, no phrase the guide leaves out.
- No card for a session offers HyperFrames or Reel Kit, and no card offers what its video's facts rule out.
- Every card has at most four options and is worded only from the list.
- The page holds every prompt and every "not here" line, no `<script>`, and no `http://` or `https://`.
- Her skill's new rules are there once in each lock, within its line and length caps.

## What reaches Sallie

Her skill changes, so a release and her folder's re-write come before she sees it. The BRIMM Ops guide changes with the brimm-operations
release that carries its line.

## Left to the builder

- The list's exact shape and names, the CSS, and the flowchart's layout, within what's written here.
- Which three prompts lead each step's card, as long as the list's order decides it and Jason approves the list.
- How `prompts` finds her newest video under way: the guide's own order (`ordered` in `tool/guide.js`).
- Drafting each prompt's `does` line and each step's line, for Jason's approval word for word before merge, on a review page.

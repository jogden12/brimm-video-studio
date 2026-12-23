# The library window (L1 to L4): design

Written 16 Dec 2026. Approved by Jason on 17 Dec 2026. This is the library design that step L0 of the one-app plan asks for.

How things are cited:
- Code is cited as file:line at main `987decd0`.
- "Plan §x" means the one-app plan v2.1 of 15 Dec, which is not in the repo.
- "Layout A" is the mockup Jason picked on 16 Dec. It is `Main.dc.html` on his design canvas, also not in the repo. Section 5.1 describes it.

## 1. Intent, and what Jason decided

Sallie opens one app, BRIMM Video Studio. It shows every video on every Mac: what stage it is at, where its files are, and what she does next.

Today she finds this out by asking her Studio chat ("What's waiting?"). She opens Finder, HyperFrames and BRIMM Ops herself. The library shows the state without a conversation. The work stays where it is done today: in her chat until L5, in HyperFrames, and in BRIMM Ops.

The library is four steps:
- L1: the window.
- L2: dropping videos in.
- L3: originals and posters in Dropbox.
- L4: looking after files.

These are Jason's decisions that the design rests on.

**15 Dec: his twelve answers** (plan §1). L0 records them in `decisions.md`.
1. Her chat moves into the app. That is L5, not here.
2. Copy or Move goes by where the file came from. Move from this Mac's Downloads or Desktop. Copy from Dropbox, a drive and anywhere else.
3. Lightroom's "Add" (list a file where it is) waits.
4. Every original goes to Dropbox › Original files at import, sessions too.
5. On screen, a label only. No picture for sessions or unanswered videos, and no file names on the drop sheet. Answered videos keep their shown name.
6. BRIMM Ops' progress file is built now. That is L6.
7. A small poster per video goes into Dropbox. Never for a session or an unanswered video.
8. Archive, and the Trash for local working files only. Never `record/` or `final/`. No merging.
9. Zoom's route is built now. That is L7.
10. Other places are shown read-only.
11. The Mac Studio gets the window from the start.
12. The order: the library; then the chat, the progress file and Zoom, each its own step; then the join.

**15 Dec, evening** (plan §9). Question 2(a): a team account with only Sallie and Jason in it. Question 2(c): "Sallie's clients know that sessions are recorded." Questions 2(b), (d) and (e) were answered on 16 Dec (below).

**16 Dec, after the builder check.**
- **Downloads:** macOS may ask once whether Studio may read Downloads, when she first opens the window, never during a silent update (5.2).
- **Questions 2(b) and 2(e):** Studio goes on Jason's recorded word that Dropbox's AI features are off and that only he and Sallie can open the episode folders, renewed every 90 days (5.10).
- **Question 2(d):** Sallie deletes a recording from Dropbox herself, from the window (5.11, Delete from Dropbox…).
- **Questions 9 and 11:** yes to both. A session's copy on its Mac is deleted after the hand-off like any other, and its original stays online only on the other Macs. A poster is deleted the moment its video becomes a session (5.10).

**16 Dec.**
- Design the library now (L1 to L4). The chat (L5) comes later, with its own design.
- The window leaves room for a later Library | Chat switch, so nothing moves when it comes. Until then, "Talk to Claude" opens the Claude app with the sentence ready.
- Layout A: three panes. Views are on the left, the list in the middle and the chosen video's details on the right. A status line sits at the foot, and "Drop videos here" in the sidebar.
- Approach 1: a native three-column window, macOS 13's standard layout.
  - A new engine command, `library`, fills it. It reads every video's record and gives each one's stage, places and next step.
  - The next step's words come from `guide.js`, so they live in one place.
  - The window refreshes when a record changes.
- No more by-hand testing. Claude runs every check itself. Anything only a person could check is written down as a known risk, never as a step for Jason.
- The window uses Brand 2.0:
  - Evergreen `#173B32` words on Cream `#F4EFE6`.
  - Lavender `#B9A6D8` is the one accent, and Plum `#675A7C` is the accent word on light grounds.
  - Every corner is square.
  - Bodoni Moda for headlines, names and figures, at 20px or more. Josefin Sans for everything else, never italic.
  - Navy is discontinued (Jason, 15 Dec).
- The Mac Studio may open the window from the start. Setup, repair and updates stay refused there.

## 2. Goals, non-goals, anti-goals

**Goals**
- One window lists every video on every Mac, with its stage, its places and its next step. For this Mac's videos it also shows what only this Mac knows (L1).
- She can drop videos onto the app, choosing Copy or Move, with no file or folder name on screen (L2).
- Every original is safe in Dropbox from the moment it is imported. Every answered video that is not a session has a poster (L3).
- She can archive a video, free up space, send Studio's local working files to the Trash, and delete a video's recording or poster from Dropbox herself, after her yes (L4).
- Every word in the window is true when she reads it. A video's next step reads the same here as in her chat and in BRIMM Ops' guide.

**Non-goals, and where each is covered instead**
- Chat in the window: L5, with its own design, threat model and security review. Until then, a button that needs her answer opens the Claude app with the sentence ready.
- BRIMM Ops' own progress (taken, posted, live): L6. Until then the BRIMM OPS section says "waiting in BRIMM Ops".
- Zoom sets taken in through the window: L7. Until then a Zoom download is turned away, in the import's words.
- The join of HyperFrames and BRIMM Ops into the window: L8.
- Lightroom's "Add", and videos kept on a drive: later (answer 3). So "Find it…" for a missing file is later too, and so is a `brimm-video-studio://` link to one video (plan §2.7).
- Restyling the setup and status pages. They keep their look and the system font.

**Anti-goals.** Each of these would make the library a failure, even if everything else works.
- A client's name or picture on screen while she shares her screen. That covers:
  - a gated video showing a file name, a folder name or a picture;
  - Finder opened on a gated video;
  - a drop sheet that names a file or a folder.
- A listing that changes something. `library` writes no record, no note and no file.
- Anything posted, sent or published.
- A session leaving the Mac before L3's rules allow it. After L3, nothing of a session may leave but its recording.
- A file removed from Dropbox by anything but her own Delete from Dropbox… (5.11):
  - no Move out of Dropbox;
  - no Trash of anything in Dropbox;
  - no link removed from HyperFrames' projects folder, which is in Dropbox.
- The rules about stage, place or privacy copied into Swift. They live in Node, once.

## 3. Constraints

**The contract with BRIMM Ops** (CLAUDE.md:34-43)
- These stay unchanged: `tool/handoff-v2.js`, `tool/handoff.js`, their fixtures, and `madeBy`.
- `guide.js` and `guide-note.js` are not changed by L1. The window quotes the guide; it never rewords it.
- A word shared with BRIMM Ops' guide changes only together with that guide (plan §8.5).

**Privacy and the gate**
- `gate.js` decides which videos are named only by their label (gate.js:107, :114, :118).
- An episode folder's name comes from the dropped file's name, so it never appears for a gated video (plan §7 L1).
- Her chat's lock lets Claude run any `edit.js` command (studio.js:91, :148, :162). So a step that needs her own click is never an `edit.js` command or a flag on its own (plan §3.3).

**Dropbox**
- The records are the library. There is no database in Dropbox (plan §3.2).
- Every Studio write into Dropbox goes through `dropbox.js` (data-model.md:70).
- Never open a video to draw a row. Check that a record is whole first (`isWhole`, dropbox.js:130).
- Caches stay out of Dropbox.
- A conflicted copy is never fixed by the library (plan §8.5).

**Installs and releases**
- Nothing is installed and no launch agent is changed without Jason's yes in chat (CLAUDE.md:28).
- The laptops change only through a release, run by Claude with `ship.sh` on his yes (CLAUDE.md:20).
- His yes to a release is his yes to it installing itself on each laptop.
- The installer is only ever run with `--print`.

**Tests and builds**
- A failing test comes first (CLAUDE.md:29).
- No test calls the real `claude`, HyperFrames or HeyGen.
- Tests use a made-up home and never a real drop folder (CLAUDE.md:31).
- CI runs on Ubuntu and skips the Swift checks (architecture.md:118-124).
- The app is built with the Command Line Tools alone, so it has no `@State` (gotchas.md:62).
- Its floor is macOS 13 (build-info.js:15). Any macOS 14 call needs `#available`.
- The Swift typecheck allows no warnings.
- There is no XCTest. Logic that needs testing lives in Foundation-only files compiled into `studio-check` (tests/studio-app-check.js:15).

**The Mac Studio**
- Its live checkout stays on `main`. Work happens in worktrees, and pulls happen only when it is idle.
- The development mark ends every setup, repair and update run (setup/engine.js:737-742).

**Code**
- No module imports `edit.js` (gotchas.md:242).
- One place answers each question (gotchas.md:236).

**Her words**
- Every line is true when she reads it.
- She never sees a path, or a command to type.
- "Ask Jason" appears only where nothing is hers to try.
- Each question is asked once (gotchas.md:301-308).
- Every new line she reads is Jason's to approve word for word (prompts.js:9-10). Appendix A is the draft.

## 4. Approaches

1. **A native three-column window, filled by a new `library` command.** This is the one Jason picked (16 Dec). Node keeps every rule: stage, next step, place words, privacy, buttons. Swift draws.
2. **The window reads the records itself, in Swift.** This lost. The stage and next-step words would live in two places and drift from `guide.js`, which BRIMM Ops' guide quotes. The privacy rules would also live in two places.
3. **A web page inside the window.** This lost. Drops, Finder and the privacy rules are harder in a web view, and it feels less like a Mac app.

## 5. The design

### 5.1 The window (L1)

**Layout A, in words.**
- The title bar shows "BRIMM Video Studio" on the left and a search field, "+ Add videos" and "New idea" on the right. Its centre is kept empty for L5's Library | Chat switch.
- Below it are three panes:
  - a light sidebar of views with counts;
  - the list of the chosen view, under a Bodoni heading;
  - the chosen video's details.
- A one-line foot runs along the bottom.

```
+------------------------------------------------------------------------------------------------+
| o o o  BRIMM Video Studio          [ Library | Chat: from L5 ]   [Find a video] [+ Add] [New idea] |
+-------------------+--------------------------------------+-------------------------------------+
| VIDEOS            | Waiting on you                       | Holiday hours                       |
|  Waiting on you 3 | [ ? ] Video of 14 Dec, 10:42 (…)     | Short video · recorded 12 Dec · 0:48|
|  In progress    4 |       Needs your answer · 12 min     | +---------------------------------+ |
|  Handed off    38 |                          [ANSWER…]   | | Next: You have exported it. … | |
|  Planned        2 | [9:02] Spring offer                  | +---------------------------------+ |
|  Sessions       5 |       Check spellings · raw video    | Imported › Answered › Read › Named  |
|  Left alone     6 |                   [CHECK SPELLINGS]  |  › In HyperFrames › Exported (now) ›|
|  All           58 | [0:48] Holiday hours        (chosen) | FILES            WHERE        SIZE  |
| MACS              |       Exported · in Downloads        | Original         Dropbox    310 MB  |
|  This Mac       9 |                     [HAND IT OFF…]   | Copy for HF      This Mac   180 MB  |
|  Mac Studio     4 | IN PROGRESS                          | Export           Downloads   96 MB  |
| OTHER PLACES      | [14:05] Pricing your first offer     | Record           Dropbox     40 KB  |
|  HyperFrames    7 |       In HyperFrames · main + 2 Reels| HYPERFRAMES                         |
|  Transcript tool  | [ S ] Session, 2026-12-12            | Main video, exported 15 Dec  [OPEN] |
| +- - - - - - - -+ |       Claude is reading · 52 min     |                                     |
| | Drop videos   | |                                      | [PLAY]  [SHOW IN FINDER]            |
| +- - - - - - - -+ |                                      |                                     |
+-------------------+--------------------------------------+-------------------------------------+
| This Mac: 212 GB free · Studio 1.5.0     (one notice line)                       Studio Status… |
+------------------------------------------------------------------------------------------------+
```

**Shell.**
- A `NavigationSplitView` with three columns, inside the existing AppKit window and `NSHostingView`. `main.swift`, the window's quit rules and the other screens stay as they are.
- On macOS 13, SwiftUI's `.toolbar` cannot reach an AppKit window's title bar (scene bridging needs macOS 14). So the title bar is an AppKit `NSToolbar`:
  - unified style, with the title on the left;
  - items that host small SwiftUI views in brand styles;
  - a centre slot (`centeredItemIdentifiers`, macOS 13) kept for the Library | Chat switch.
- `titlebarAppearsTransparent`, so the Cream ground shows. `made.backgroundColor = Brand.backgroundColor` stays, as the brand test requires.
- Search is a square `brandField` text field. `NSSearchField` is not used, because it is rounded.

**Screens and sizes.**
- A new `Screen.library` (Flow.swift:10-12) is what a status of "nothing" leads to (Core.swift:197, today `.status`).
- The library is resizable:
  - default size 1200 × 760, minimum 980 × 620;
  - its frame is saved between launches;
  - columns are about 210 (sidebar), flexible with a minimum of 380 (list), and 360 (details).
- Every other screen keeps today's fixed 760 × 560: setup, repair, update, move, refused, two copies, removed, checking, updates and status. RootView's fixed frame (StatusViews.swift:23) moves onto those screens.
- Closing the window still quits, by today's rules (AppDelegate.swift:146-149, :151-191).
- "Studio Status…" (app menu and foot) shows today's status screen, with a new "Back to the library" button.
- On a Mac marked for development, the status run's `dev` refusal leads to the library, not to the refused screen. Studio Status… there shows today's refused screen, with its development sentence and "Back to the library". That screen already refuses Check for Updates (Updates.swift:86-97).
- The library screen joins `mayCheckForUpdates`: allowed only when there is no failure. So a laptop can start a check from it (5.6), and a development Mac never can. Its test comes first.

**Sidebar.**
- VIDEOS: Waiting on you, In progress, Handed off, Planned, Sessions, Left alone, All. Archived is added in L4.
- MACS: This Mac, then one entry per other Mac the records name. Each is named as Studio speaks it, and Macs are compared by `statusFileName` (gotchas.md:102).
- OTHER PLACES: HyperFrames, Transcript tool and Test recordings. Each shows only where it exists on this Mac (5.7).
- The count sits at the right of each entry.
- The box at the foot:
  - In L1 there is no drop target yet, so it reads "Add videos: open your drop folder" and runs `guide drop`.
  - That is offered only while nothing but dotfiles is in the drop folder: a held Zoom download, one the import couldn't take, a download still arriving, a notes file or a folder may be named for a client. While a video waits, the box says how many videos wait there instead, or with none, how many items (Appendix A), and `guide drop --json` refuses in the same words, with a test. Opening Finder herself stays hers to do. (Claude's call, after the builder check.)
  - From L2 it reads "Drop videos here" and takes drops.
  - It has a dashed 1px Plum line (Lavender in dark).

**Which view a video is in.** One rule, worked out in Node each time:
- **Lifecycle views.** Every unarchived video is in at most one of Waiting on you, In progress, Handed off, Planned and Left alone. Its stage decides which (Appendix A).
- **Another Mac's video is never in Waiting on you.** Nothing about it is hers to do on this Mac. A stage whose view would be Waiting on you puts it in In progress instead (5.2). (Claude's call, after the builder check.)
- **Sessions** lists every session and every video held beside one, whatever its stage. These are in their lifecycle view too.
- **All** lists every unarchived video.
- **Each Mac view** lists the videos that Mac keeps: `local.on`, or `imported.on` for a video without `local`.
- **No lifecycle view.** A video made by a newer Studio, or from before the card existed, is only in All and in its Mac's view.
- **Grouping.**
  - Waiting on you lists its own rows, then the In progress rows under an IN PROGRESS label, as layout A shows.
  - All and the Mac views are grouped by lifecycle view, in sidebar order.
  - Within a group, rows follow the guide's order: waiting first, then newest, then by name (guide.js:819-820).

**Rows.**
- A 72 × 44 tile:
  - In L1 every tile is plain. It shows "?" for a video not yet answered or left alone, "S" for a session or a video held beside one, and the video's length for any other.
  - From L3, a non-gated video shows its poster.
- The name, in Josefin Medium 16px.
- A second line in Josefin 14px Pine: the stage's words, one detail, and the place. For example: "Exported · found in Downloads · short video".
- One button: the next step (5.4). It has the secondary style, and the primary style on the chosen row, so each view has one primary button.
- The chosen row has a Lilac ground. Rows are 64px high.
- The window draws its own rows, in a plain list with `scrollContentBackground(.hidden)`. The system's selection highlight is rounded, and every corner must be square.

**Details.**
- The name in Bodoni Moda, 26px, followed by "kind · recorded <day> · <length>".
- A Next box: an Evergreen ground with Cream words reading "Next: " and the guide's sentence, word for word. Until L5 the guide speaks in chat terms (Say “hand it off”). That is true and is the guide's own wording; it is a known rough edge.
- The trail, which Node builds for the video's kind. For a video: Imported › Answered › Read › Named › In HyperFrames › Exported › Handed off. L6 adds Taken and Posted. Steps done are in Plum. The current step is in Evergreen, Medium weight, and is read as "now" by VoiceOver.
- **FILES**: one row per role, with columns WHERE and SIZE.
  - The roles are: Original; Recording, for editing; Copy for HyperFrames; Words and captions; Exports; Record (and, from L3, Poster); Final video and hand-off.
  - The place words are: This Mac; Dropbox, with a cloud mark when the file is online only; Downloads; On <Mac>; Missing; Arriving from Dropbox…; Deleted (after Delete from Dropbox…, 5.11).
  - Place words come from `where.js` (where.js:31-56).
- **HYPERFRAMES**: the record's projects and their states, with Reels under their video. For example: "Main video, exported 15 Dec [Open]", or "Reel 4 suggested by Claude, not made [Make this Reel…]".
  - Whether a project is exported is known only on the Mac that keeps it (plan §2.3).
- **REEL KIT**: the record's projects whose maker is `reel-kit`. Their progress is read from their `studio.json`, on their own Mac only.
- **BRIMM OPS** (until L6): "Handed off 15 Dec · revision 2 · waiting in BRIMM Ops". If she left a note in the guide (`guide.json`), it shows too. An [Open BRIMM Ops] button follows.
- The buttons at the foot of the pane: Play and Show in Finder. L4 adds Free up space, Archive, Move to Trash… and Copy to….
  - Play plays the recording, through `which --copy-only`, for every video. It shows only when FILES says the recording is whole on this Mac. A handed-off video's final video is reached by Show in Finder on its FILES row, and by Copy to… from L4. (Claude's call, after the builder check.)

**What a gated video shows.** Gated means a session, a video not yet answered or left alone, a footage part, or a version held beside a session. Node applies this rule; Swift only draws what it is given.
- Every session counts, its mark cleared or not. So the library's rule is wider than gate.js's `gated` (gate.js:107), which passes a cleared session. A cleared session still shows its label, never its own name (5.2), and never gets a poster (answer 7).
- What does show:
  - its label, such as "Video of 14 Dec, 10:42 (Mac Studio)" or "Session, 2026-12-12";
  - a plain tile;
  - its kind words, day and length;
  - the Next box and the trail;
  - place words and sizes;
  - in the details, Play (when the recording is whole on this Mac), and from L4 Archive beside it. The row keeps its next-step button, and that button's sentence names the video by its label.
- What never shows:
  - a picture, or a file or folder name;
  - Show in Finder;
  - a HYPERFRAMES or REEL KIT section.
- Play never falls back to the real file, whose name QuickTime would show (5.4).
- A footage part is not a row of its own. It is listed by its label in its plan's details, as `episodes` lists it (edit.js:1198-1203).

**Type.**
- Fonts:
  - The window uses the bundled Google Fonts TTFs: Bodoni Moda 600 and Josefin Sans 400 and 500.
  - They are copied from `tool/brand/fonts` into `Contents/Resources/Fonts` at build and registered through the Info.plist's `ATSApplicationFontsPath`.
  - A stand-in build keeps them too, because it strips `tool/`.
- Bodoni Moda appears only twice:
  - the view heading, at 28px;
  - the detail name, at 26px.
  - Both are sentence case and Semibold. The scale's rule is "the weight goes up as the size comes down" (design-builtin.md, Typography).
- Everything else is Josefin, following the scale:
  - UI text at 16px;
  - Small at 14px;
  - Label at 12px, Medium, in capitals with 0.20em tracking, for section labels and table heads;
  - Button at 14px, Medium, in capitals with 0.10em tracking.
- Nothing is italic, and nothing is bolder than Medium.
- Source text is written in sentence case, and the style sets the capitals.
- Layout A's 13px buttons, 11px labels and weights of 600 and 700 follow these rules instead.
- This reverses the 15 Dec "the Mac app keeps the system font" (2026-12-15-brand-2026-mapping.md:41), for the library window only.

**Colour.** Colours are given by role, from `enum Brand` (SetupViews.swift:11-57), as light / dark:

| Role | Light | Dark |
|---|---|---|
| Ground | Cream | Evergreen |
| Words | Evergreen | Cream |
| Muted words | Pine | Sage (on Evergreen only) |
| Lines between panes and around the FILES table | 1px Lavender | 1px Lavender |
| Chosen view | Lavender ground, Evergreen words | Pine ground, Cream words |
| Chosen row | Lilac ground | Pine ground, Cream words |
| Section labels and the trail's done steps | Plum | Lavender |
| Next box | Evergreen ground, Cream words | Cream ground, Evergreen words |
| Plain tiles | Lilac, Evergreen words | Pine, Cream words |
| Chosen tile | Plum, White words | Lavender, Evergreen words |

- Plum joins `enum Brand`, with its test written first.
- Layout A's off-palette greys (#EAE2D4, #EDE6DA, #E7DEF2, #4A5D55) map to the roles above.
- No shadows, gradients or glass.
- A failure shows in words with `exclamationmark.circle` (SetupViews.swift:171). There is no red, amber or green.

**Empty states.** Each view has its own line (Appendix A).
- With no videos at all, the L1 line is: "No videos yet. Put a video in your drop folder and it shows here." It has an [Open the drop folder] button, on the same terms as the sidebar box.
- When nothing is chosen, the details say: "Choose a video to see where its files are."

**Keyboard and access.**
- ↑ and ↓ move in the sidebar and the list. Typing a name selects it.
- Tab moves between panes.
- ⌘F searches, ⌘N is New idea, ⌘O is Add videos (from L2), Space plays, and ⌘R looks again.
- Return never runs a step that writes.
- Each control's accessibility label is its own words, so the label-only rule holds for VoiceOver too.
- Colour never carries meaning alone.

**Search.**
- The search field reads "Find a video" and filters the current view.
- It matches only words that rows already show: names, non-gated Reel titles, kind words and stage words.
- It never matches transcript words or file names. Layout A's placeholder, "Videos, Reels, words", is not used because it promises more.

**Foot.**
- On the left:
  - on a laptop: "This Mac: 212 GB free · Studio 1.5.0";
  - on the Mac Studio: "Mac Studio · checkout 987decd0".
- In the middle: one notice at a time. For example, the import's access finding, "Copied: paste it into your Studio chat.", or "Couldn't look again: this list is from 10:42.".
- On the right: "Studio Status…", and "Restart to update" when that applies (5.6).
- The foot never says "up to date". That cannot be known to be true when she reads it.

### 5.2 The `library` command (L1)

**Form.**
- `node tool/edit.js library` prints one JSON line and ends with code 0, even when it reports an error.
- It goes in `COMMANDS` (edit.js:7670). It is **not** added to `gate.js` `UNSCOPED` (Claude's call while planning, 17 Dec): `gate.js` is a lock file (ship.js `LOCK_FILES`), and `UNSCOPED` also feeds the guard's held commands (open-lock.js:83). `library` never calls `findEpisode`, so being there would do nothing at run time. The tests' own lists exempt it instead, and a test pins that it calls no `findEpisode`.
- It still runs while the update marker is live, unlike other commands (edit.js:7715-7721), because it starts no work.
- The app starts it without `CLAUDECODE`, so it writes no chat note and clears no words files (edit.js:7713, :7723).
- `library places <id>` lists one other place (5.7). It runs only while that view is open.
  - It refuses with one line when `CLAUDECODE` is set, the sign of a chat's run (edit.js:7713). So her chat, whose lock runs any `edit.js` command, can never print a place's project names into a conversation. A test covers it. `library` itself stays in `UNSCOPED`. (Claude's call, after the builder check.)
- `library fetch <key>` brings one online-only record down ("Online-only" below). Like `library`, it stays out of `UNSCOPED`; it prints nothing of the record.

**Where the code lives.**
- The reading stays in `edit.js`, built on the guide's own pass, `guideItems` (edit.js:7044-7086).
  - So a video's stage and next step come from `nextFor` (guide.js:778), as for `guide`.
  - The pass also adds the records the guide skips: archived, left alone, parts, newer, and those from before the card (edit.js:7065-7074).
- The pure parts go in a new `tool/library.js`, which imports `guide.js`, `gate.js`, `kinds.js`, `where.js` and `prompts.js`, and never `edit.js`. They are:
  - the stage words and views;
  - the place words;
  - the trail;
  - the name rule;
  - the buttons.

**The name rule.** One function, which L5's conversation titles will reuse:
- A plan: its title.
- A session, or a video held beside one: its label, always.
- Another gated video: `gatedName` (gate.js:118).
- Any other video: `shownName` (episode.js:322).
- A record that cannot be read: `unreadName`'s day and Mac only (edit.js:722).
- A drop file: `unlabelled` (kinds.js:87), for example "a video of 1.2 GB".

`shownName` returns a session's own name when she gave it one (episode.js:322-331). That name may hold a client's name, so the library uses the label for sessions.

**How a row is built.**
- `nextFor` is called with the guide's facts, but with `name` set to the library's name. That way no guide sentence can carry a session's own name.
- Rows are built field by field, never by spreading `guideFacts`. Its `aliases` and `source` hold the file's name (edit.js:6801).
- No word anywhere in the output holds a folder or file name.
- The only paths are:
  - `watch`, the top folders to watch;
  - from L3, a non-gated row's poster.

**Output.** The shape is versioned in `library`.

```json
{
  "library": 1,
  "at": "2026-12-16T10:42:00-05:00",
  "mac": "Mac Studio", "dev": false,
  "studio": { "version": "1.5.0", "build": 11, "commit": null },
  "disk": { "free": 212000000000 },
  "update": { "ready": false },
  "views": [ { "id": "waiting", "words": "Waiting on you", "count": 3 } ],
  "places": [ { "id": "hyperframes", "words": "HyperFrames", "count": 7 } ],
  "notes": [ "the import's finding, as the guide's overview gives it" ],
  "watch": [ "Episodes", "work folder", "support folder", "exports folder", "drop folders" ],
  "videos": [ {
    "id": "<record id, or null for a drop file>",
    "key": "<record id, or an opaque key for a drop file>",
    "name": "Holiday hours", "gated": false, "session": false,
    "tile": { "kind": "length", "words": "0:48" },
    "kind": "Short video", "seconds": 48, "bytes": 310000000, "recorded": "2026-12-12",
    "mac": "This Mac", "here": true,
    "stage": { "id": "exported", "words": "Exported", "view": "waiting" },
    "line": "Exported · found in Downloads · short video",
    "next": { "text": "<guide.js's sentence>", "after": "<guide.js's after, or empty>" },
    "trail": [ { "words": "Exported", "state": "now" } ],
    "button": { "do": "say", "label": "Hand it off…", "say": "Hand off “Holiday hours”" },
    "actions": [ { "do": "run", "label": "Play", "run": ["which", "<id>", "--copy-only", "--json"] } ],
    "views": [ "waiting", "all", "mac:This Mac" ],
    "files": [ { "role": "original", "words": "Original", "place": "dropbox", "where": "Dropbox", "cloud": false, "bytes": 310000000, "actions": [] } ],
    "projects": [ { "words": "Main video, exported 15 Dec", "action": { "do": "run", "label": "Open", "run": ["app", "<id>", "--json"] } } ],
    "reelKit": [ { "words": "Reel Kit edit: storyboard ready" } ],
    "ops": { "words": "Handed off 15 Dec · revision 2 · waiting in BRIMM Ops", "note": null },
    "problem": null
  } ]
}
```

- A drop file's key is a hash of its device and inode. It names nothing.
- `do` is either `run` or `say`:
  - `run` lists an `edit.js` command for the window to run.
  - `say` is a sentence to copy.
- The window runs only commands on a fixed list, and refuses anything else Node might send. The list is: `app`, `which`, `reveal`, `guide ops`, `guide drop`, `library fetch`, `library places hyperframes open` (5.7), and from L4 `free`, `archive` and `unarchive`. The app-only scripts in L2 and L4 are started by the window's own dialogs, never from a row.
- `problem` is null, `conflicted`, `unreadable`, `newer` or `arriving`.

**What every Mac knows, and what only one Mac knows.**

| Fact | Where it comes from | On another Mac's video |
|---|---|---|
| Name or label, kind, length, size, recorded day, the Mac that keeps it | its record (episode.js:404-440) | shown |
| Answer, reading, spellings, name, projects and Reels with their states, hand-off revision, archived, plan, parts | its record | shown |
| Working files and their sizes | this Mac's work folder (where.js) | "On <Mac>" only |
| An import under way, a drop file's state | the drop folder and the import's status | not shown |
| Late checks waiting | the support folder's pending checks | not shown |
| Exported | the project's `renders/*.meta.json` | "In HyperFrames" only |
| Reel Kit progress | the project's `studio.json` | not shown |
| Her BRIMM Ops note | `guide.json` | not shown |
| Free space | this Mac's disk | not shown |

Another Mac's video gets a stage worked out from its record alone, such as "In HyperFrames · on the Mac Studio". (Claude's call, after the builder check.)
- Until its hand-off the guide gives it only `on-other-mac` (guide.js:636-637). So `library.js` calls `nextFor` (guide.js:778) a second time, with the record's own facts: `onOtherMac` false, and the facts only the keeping Mac has (`waiting`, `elsewhere`, exports, renders, Reel Kit, pending checks) left out.
- It maps the stage it gets by Appendix A. Anything only that Mac's renders could show stays "In HyperFrames", as the table above says.
- A stage whose view would be Waiting on you goes to In progress.
- Its Next box keeps the guide's own first answer, "It is on the Mac Studio. Carry on there." (guide.js:637).

**Read-only.**
- It never calls `findEpisode`, which writes a local record back (edit.js:897).
- It reads episodes through a path that skips the held/ note `episodeAt` writes today (edit.js:658, held.js:78).
- It never opens a video.
- It writes no cache in L1.
- A test hashes every file of the made-up home and Dropbox before and after, including bytes and times, and expects no change. The same test covers `library fetch`, with a stand-in reader.

**Online-only, missing, conflicted.**
- Each record is checked with `isWhole` before it is read. This check is new for records (plan §3.6).
- A record that is not whole yet makes one row, named by day and Mac, the way `unreadName` reads them. Its `problem` is `arriving`, and it carries an opaque key.
- The window brings such a record down itself. (Claude's call, after the builder check: on a laptop nothing else brings a record down, and keeping Episodes offline on every Mac would be a by-hand step, which Jason ended on 16 Dec.)
  - For each such row the window runs `library fetch <key> --json`, one at a time, outside the main pass, so the list never waits on it.
  - That command reads the record file through with `readThrough` (dropbox.js:194) in its own short-lived child, with a quiet limit of 20 seconds instead of the usual 2 minutes (dropbox.js:146). Dropbox then brings it down. Nothing is written, and no video file is read.
  - "Arriving from Dropbox…" shows only while that read runs. The next look reads the record as any other.
  - A read that fails gets its own line, "Couldn't bring this from Dropbox yet" (Appendix A). The window tries again at its next 60-second look.
- Sizes come from `stat`, which costs nothing even on a placeholder.
- A file the record expects here but that is not here is marked Missing. The row stays and nothing is written (plan §3.7).
- A conflicted episode:
  - takes the guide's own step, with the row words "Dropbox kept two copies";
  - is never fixed by the library.
- A newer record layout shows "Made by a newer Studio".

**Speed.**
- Today `guide` takes about 224 ms on the Mac Studio, with 9 episodes.
- The budget is 1 s for 300 made-up videos on the Mac Studio. On CI a test holds a looser bound.
- Downloads is listed once per pass, as the guide already does (exports.js:526, edit.js:7050-7054).
- **Downloads access** (Jason, 16 Dec). On a laptop macOS may ask once whether Studio may read Downloads; that is accepted, when she first opens the window and never during a silent update. A refused or unreadable Downloads is not an error: the row leaves out where the export is, and the foot gives the import's existing words for a refused Downloads (access.js). The release's line to Jason says the question may come. On the Mac Studio, Downloads is in Dropbox, which node is already allowed.
- Sizes are walked only for this Mac's videos.
- 300 made-up videos are timed first, in L1a, before the window is built. (Claude's call, after the builder check.)
- If the budget fails, the pass is made cheaper, for example by reading again only the episodes FSEvents says changed. L1 stays without a cache.
- The plan's cache (§3.2) waits for a step of its own and Jason's word. It would be plain JSON in `~/Library/Application Support/BRIMM Video/`, written whole and then renamed, with nothing existing only in it.

**Errors.**
- An error is still one line: `{"library":1,"error":{"code":"settings|dropbox|episodes|internal","words":"…"}}`.
- The window keeps its last list and puts the error's words in the foot.
- An error nobody foresaw says only its code, as `edit.js` does (edit.js:7727-7733).

### 5.3 Refresh (L1)

- The window watches, with FSEvents, the folders named in `watch`:
  - Episodes, recursively;
  - this Mac's work folder;
  - Studio's support folder;
  - the exports folder;
  - the drop folders.
- An event is only a sign that something changed. The window never shows or logs an event's path.
- It runs `library` at most once every 2 seconds, never twice at once, and once more if events came in during a run.
- It also runs `library` when the app comes to the front, and every 60 seconds while the window is visible. That catches what FSEvents misses: Dropbox's online-only state, and time passing.
- The last list stays on screen while a run is under way. A failed run keeps it, and the foot says so.
- On a laptop, while an update waits, `library` still runs (5.2). Buttons that start work are refused in the existing words.
- The window writes one line to the Mac's unified log for each `library` run and each button run. It uses the app's subsystem and a `library` category, and records the time taken, the row count and the outcome code. It never logs a name or a path. This lets Claude check the window without a person.

### 5.4 Buttons (L1)

A step that needs her answer copies a sentence and opens the Claude app. It uses `openClaude`, AppModel.swift:393-400. The foot then says "Copied: paste it into your Studio chat." The sentence names a gated video by its label only. The sentences are drafts for Jason's approval (Appendix A).

| Button | Where | What it does | Never |
|---|---|---|---|
| Answer… | row | copies "What's waiting?" (prompts.js:61) | - |
| Check spellings, Name…, Hand it off…, Talk to Claude | row, details | copies the stage's sentence (Appendix A), based on the lead prompt `cardFor` gives (prompts.js) | Hand it off… for a session (it has its own prompts) |
| Open in HyperFrames | row, HYPERFRAMES, the HyperFrames place | runs `app "<id>" --json`, or `app "<id>" reel <n> --json`. If `app` needs her answer (a project name), it copies "Open “<name>” in HyperFrames" instead. In the HyperFrames place it runs `library places hyperframes open <key>` (5.7) | a session, any gated video, another Mac's video (`app`'s own refusal stays as the backstop, plan §8.5) |
| Open BRIMM Ops | BRIMM OPS | runs `guide ops --json` (edit.js:7103) | - |
| New idea | title bar | copies "I have an idea for a new video." and opens the Claude app | - |
| Show in Finder | details, FILES | runs a new `reveal "<id>" [<role>] --json`, which shows the file in Finder itself, so the window never holds a path. It follows reveal.js's rule (R12, reveal.js:1-8): on an open-lock Mac it shows a copy named by the video's label in `~/BRIMM Video Work/shown/<id>/`, never a path in an episode folder; a strict-lock Mac reveals the file itself. Every Mac runs the strict lock today (`OPEN_LOCK_CLAUDE` is null, studio.js:47) | `reveal` is in no gate list, so the gate refuses every gated video, as it does `free` (edit.js:3712) |
| Play | details, only when the recording is whole on this Mac (5.1) | runs `which "<id>" --copy-only --json`, which makes the shown copy `which` makes today (edit.js:6258) | the real file. Under the strict lock `which` falls back to it (edit.js:6246); `--copy-only` can only refuse more, never do more |
| Open the drop folder | sidebar box, empty list | runs `guide drop --json`, only while nothing but dotfiles is in the drop folder (5.1) | Finder on a drop folder where anything but a dotfile waits |
| Studio Status… | foot, app menu | shows the status screen | - |

- **`--json`** is handled once, in `edit.js`'s main. It turns any command's output into one line: `{"ok":…,"code":…,"words":[…],"ask":…}`.
  - Lines starting "For Claude:" are dropped.
  - A printed card or question becomes `ask`.
  - The window shows `words` in the foot.
- **`--json` and `--copy-only` give Claude no new power**, because both only narrow what a command does.
- **Commands get the record's full id**, never a name.

### 5.5 The Mac Studio (L1)

- The window opens from the start (answer 11). Setup, repair and updates stay refused (setup/engine.js:737-742).
- On a Mac marked for development, every command the window runs comes from the checkout named in that Mac's settings (`checkout`, settings.js:188), using the app's own node. The app learns that path from its own copy's `settings.js show`.
  - So the window and the import read and write with one code.
  - The foot shows the checkout's commit.
- `library` reports its shape version. If the checkout's shape is newer or older than the window knows, the foot says so in one line, and the window shows the fields it knows.
- Pulling the live checkout follows the existing rule: only when idle. The window's quick commands end in seconds. Its long ones (making the copy) already count as at work in `busy.js`.
- A copy of the app is put on the Mac Studio once, on Jason's yes. It comes from a release build and gets no upkeep agent. Replacing it after a later release needs its own yes. Until then the foot shows which build it is.
- The window runs the checkout's code, not the app's own copy, as plan §3.4 suggests. The app's copy would mean two versions of Studio writing records on one Mac. (Claude's call, after the builder check.)

### 5.6 A window left open, and updates (L1)

- Upkeep never replaces the app under an open window. Its Swift half ends before the updater whenever another copy of the app is running (UpkeepMain.swift:69-73, :104-110).
- Its Node half still runs Studio Check and the finish, and still asks the feed when the Mac is quiet (upkeep.js:776-784).
- With the window open all day, no update would land. So:
  - **After she quits**, upkeep's next quiet run, within 15 minutes, takes the update, as it does today. Nothing changes here.
  - **While the window is open**, `upkeep.js` notes the build it found when its look answers `newer` (`ready: { build, at }` in upkeep's record). The note is cleared once that build is installed or a later look finds nothing.
- `library` reports `update.ready` only while the running build is older than the noted one. The foot then shows "A new version is ready" with "Restart to update".
- "Restart to update" starts the existing in-window Check for Updates. That path waits until nothing is at work, then installs and relaunches (AppDelegate.swift:151-191; SparkleUpdater.swift).
- The window still never checks in the background (SparkleUpdater.swift:89).
- There is no badge or pop-up, and nothing flashes. Her chat still never mentions a newer version (decisions.md:71), and the window never says "Sparkle" (decisions.md:95).
- On the Mac Studio there is no note and no button.

### 5.7 Other places, read-only (L1)

These follow plan §3.13 and answer 10.
- **HyperFrames.** The projects folder named in this Mac's `~/Library/Application Support/HyperFrames/projects-folder.json`.
  - Each project shows its name, when it last changed, and [Open in HyperFrames]. The names stay: she gives them in the app. (Claude's call, after the builder check.)
  - [Open in HyperFrames] runs `library places hyperframes open <key>`, with the opaque key from the listing. It reads `projects-folder.json` again, checks the project is still there and is not a link, and opens it the way `app` asks the app (app.js:875), with no chat handed over. It never uses a cloud or publish word. (Claude's call, after the builder check.)
  - Studio's own projects sit in that folder only as links into `~/BRIMM Video Work`. They are listed under their videos instead, not twice.
- **Transcript tool.** BRIMM VIDEO Transfer and its Zoom Video Transfer (on the Mac Studio), and BRIMM VIDEO MacBook.
  - Each dated folder shows a file count, labelled "Zoom call, 13 Oct" or "Video, 13 Oct".
  - Never a file's name, a picture, Show in Finder, or an opened transcript.
- **Test recordings.** `~/BRIMM Video Work/Saved test recordings`, on the Mac Studio only. Each shows as "Test recording, <day>", with its size and its length read with ffprobe while the view is open. Never a file name: a real session may have been kept as a test. (Claude's call, after the builder check.)
- **Read-only means:** no Move, Copy, Archive, Trash or Add.
  - To bring a file in, she drags it onto the window (L2).
  - Nothing from these places enters a conversation: `library places` refuses a chat's run (5.2).

### 5.8 L1 is done when

The plan's L1 conditions (plan §7):
- Every video on every Mac shows, with the stage its record gives and its places.
- This Mac's videos also show what only this Mac knows.
- No video the gate names by its label shows a file's name or a picture.
- The other places list and change nothing.
- On the Mac Studio, the window opens while setup, repair and updates are still refused.
- Opening the window changes no record and no video file.

These are added here:
- The checks in section 6 pass.
- Jason has approved Appendix A's L1 words.

A suggested split into PRs:
1. **L1a, the engine:** `library`, `library.js`, `--json`, `reveal`, `--copy-only`.
2. **L1b, the window:** the window, its stand-in, Plum and the fonts.
3. **L1c:** other places, the update note, and routing on the Mac Studio.

Then one release.

### 5.9 L2: Drop videos into the app

**Ways in**
- **The window.** The whole window and the sidebar box take drops.
- **The Dock icon.**
  - The app declares that it opens movies: `CFBundleDocumentTypes` with `LSHandlerRank` set to `Alternate`, so it is never the Mac's default player. Its build-info test comes first.
  - Files dropped before the library is up are kept until it is.
- **"+ Add videos" and ⌘O.** These open an Open panel: movies only, several at once.
- **Files only.** A drag that only promises a file, as Photos or Mail make, is turned away with one line.

**The sheet**

```
+---------------------------------------------------------------------------+
| Add 3 videos                                                              |
|  From Downloads     1 video · 0:48 · 310 MB             (o) Move  ( ) Copy |
|  From Dropbox       1 video · 4.2 GB · length when it's here     (o) Copy |
|  From Dropbox       1 video: Already in your library as Spring offer      |
|                                           [Show it]  [ ] Add it anyway    |
|  Move: Studio takes it out of Downloads once its own copy is whole.       |
|  Copy: the original stays where it is.                                    |
|                                               [CANCEL]  [ADD 2 VIDEOS]     |
+---------------------------------------------------------------------------+
```

- **One line per kind of place:** From Downloads, From the Desktop, From Dropbox, From a drive, From another folder.
  - The sheet never shows a file's name or a folder's own name (answer 5).
  - The plan's sketch showed "From Dropbox › Editor". The folder is dropped here, because a folder can be named for a client.
- **Each line gives the count, the total length and the total size.**
  - Length comes from ffprobe, which the app carries, only for files that are whole on this Mac.
  - A file Dropbox keeps online only shows its size alone. Reading it would download it.
- **Copy or Move defaults by where the file really is, links followed** (answer 2; plan §2.6).
  - Move: this Mac's own Downloads and Desktop.
  - Copy: Dropbox, a drive and anything else.
  - On the Mac Studio, Downloads and Movies are links into Dropbox, so they count as Dropbox.
  - She can change the default each time, with one exception: a file in Dropbox is only ever copied, and its line says so. This narrows the plan's "her change each time" to keep the anti-goal: Studio never removes a file from Dropbox. A folder shared with her editor would also lose the file.

**Duplicates**
- Before any copy, `add.js look` compares each file's size and length with every record's `video.bytes` and `video.seconds`, on every Mac.
- On a match, the line reads "Already in your library as <name>", using the library's name, so a gated video shows its label. It offers "Show it" and "Add it anyway", which is off by default.
- The import gets the same check (plan §2.5), so a renamed copy dropped in Finder is held as a same-name copy is today (filing.js:536-614), in the same words.
- "Add it anyway" leaves a mark in this Mac's support folder, keyed by the file's device and inode. The import honours it once, and it lapses after a day.

**Zoom.** A Zoom download is turned away on its line before anything is copied.
- The test is the import's own (filing.js:1607-1613), exported, so the rule lives in one place.
- The words are the import's: "Zoom downloads are taken from a later version. Put this one in BRIMM VIDEO Transfer."

**The copy**
- The copy is done by `tool/add.js`, a new script that only the app runs. Her chat's lock runs only `edit.js`.
- The file is written whole under a name the import passes over (lib.js:10-21), then renamed in:
  - a clone on the same disk;
  - a real copy from a drive, with progress.
- A Dropbox file kept online only is first brought down through Studio's own reader, with progress.
- A drop folder inside Dropbox is written through `dropbox.js`.
- **Move:**
  - on the same disk, a rename;
  - from a drive, a whole copy, then a size check, then the original goes to that drive's Trash. It is never unlinked.
- **Every step re-checks the path, device and inode, and never writes through a link** (gotchas.md:188, :191, :197, :328).
- A row appears at once: "Adding · 1.2 of 4.2 GB". It becomes "Importing…" from the import's status, then "Needs your answer" under its label.
- Cancel stops a copy and removes the half-made file. A quit during a copy asks whether to stop it or wait.

**Access.** macOS may ask once whether Studio may read Downloads, the Desktop or a drive. Answering that is a person's click (section 6).

**Done when** (plan §7):
- Drops from Downloads (Move), and from Dropbox and from a drive (Copy), each end as today's import does.
- No file name appears on the sheet.
- A duplicate never becomes a second video without her say.

Added here:
- No folder name appears on the sheet.
- Nothing is removed from Dropbox.
- A Zoom download is turned away before any copy.

A suggested split: L2a is `add.js` and the import's duplicate check; L2b is the window's drop, the sheet and the Info.plist.

### 5.10 L3: Originals and posters in Dropbox

This adopts plan §3.14 and §3.8 as they stand.

Jason answered questions 2(b), (d), (e), 9 and 11 on 16 Dec (section 1), so nothing blocks it.

**Originals at import**
- Once the import has its own whole copy and the record is written, the launch agent clones the recording into the episode's `Original files` through `dropbox.js`.
- It checks again 15 minutes later, as `originals.js` does at the hand-off today (README.md:211).
- This covers every video, answered or not, sessions too.
- For a session only the recording goes. Its transcript, who-was-who and agreements stay on the Mac.
- Before each upload, Studio checks that Jason's recorded word is current: Dropbox's AI features are off, and only he and Sallie can open the episode folders (questions 2(b) and 2(e)). He gives it once and renews it every 90 days, like the training gate. While it has lapsed, uploads wait and one notice says so.
- If Dropbox is signed out or has moved, the recording stays on the Mac and one notice says so.
- `originals.js` stops passing over gated videos and stops waiting for the hand-off (plan §3.14).
- The Mac keeps its own copy for editing. At the hand-off that copy is deleted once Dropbox says its copy is uploaded, as today. A session's copy is deleted the same way, and on the Macs that did not take it in, its original stays online only (question 9).

**Posters**
- One small JPEG per video the library does not gate, by 5.1's rule, not gate.js's. So never for a session, its mark cleared or not.
- It is made by the Mac that keeps the video, from its own whole copy, with the import's ffmpeg.
- It is never made from an online-only file, and never at import, when nothing is answered yet.
- It is written through `dropbox.js` into a new `poster/` folder in the episode's folder.
  - `poster/` joins `where.js`'s Dropbox folders (where.js:18). Otherwise `filePlace` would place the poster on the Mac (where.js:31-34).
  - `data-model.md` documents it.
- When a video becomes a session or is held beside one, its poster is deleted from Dropbox at once (question 11). It goes to Dropbox's deleted files, which keep it for Dropbox's own period.
- In the library, a non-gated row shows its poster when the file is whole on this Mac, and a plain tile otherwise.
- Node sends a poster's path only for a non-gated row.

**Rule lines.** The lines plan §5.1 (a) and (b) names change in the PR that makes them true:
- decisions.md:16, the 5 Nov rule that only records, the hand-off and `Original files` go through Dropbox;
- decisions.md:19, which keeps a session's recording out of Dropbox;
- her skill's line on originals;
- CLAUDE.md's Sessions lines where they speak of Dropbox.

The contract files do not change.

**Done when** (plan §7):
- Every new video's original is in `Original files` within minutes of its import, and Dropbox says it is uploaded. That includes a session's.
- No poster exists for any video the gate names by its label.
- Nothing else of a session is in Dropbox: not its transcript, not Zoom's own files, not who was who.

*Note, 22 Dec 2026 (plan `docs/superpowers/plans/2026-12-22-library-window-l4a.md`, L4a).* §7's "No lock pass" is wrong for L4a too: it changes `tool/gate.js` (in `LOCK_FILES`) and her skill (under `LOCK_FOLDER`), so its promotion needs Jason's lock pass or his `--lock-checked`, and her folder is re-written when the Mac Studio pulls. Three things 5.11 leaves unsaid, by Jason's answers of 22 Dec: an archived video takes no command but Unarchive, Play, `show`, `reveal` and `resolve`; its recording still goes to Dropbox; and her chat points her to the window. An older version of a hand-off stays out of the lists when the newest is archived.

*Note, 18 Dec 2026 (plan `docs/superpowers/plans/2026-12-18-library-window-l3.md`, L3a).* Two places in §7 below were wrong for L3, and the plan put them right. (1) **The lock:** L3 changes her skill's line on originals (`tool/studio/SKILL.md`, `SKILL-open.md`, under `LOCK_FOLDER`) and `tool/where.js` (in `LOCK_FILES`), so L3's release needs Jason's lock pass or his `--lock-checked`, and her folder is re-written when the Mac Studio pulls. (2) **brimm-operations:** its guide quoted the retired `ORIGINALS_SESSION` sentence and said Original files came after the hand-off (`docs/guide/brimm-ops-guide.html:547`, `:555`; `app/tests/guide-card.test.js:59`), so L3a and L3b each go with a brimm-operations PR, merged in step. Jason's word on Dropbox (5.10's "like the training gate") is one file in Dropbox, read by every Mac (his answer B, 18 Dec 2026).

### 5.11 L4: Looking after files

**Archive and Unarchive**
- They are the `edit.js` commands `archive "<id>"` and `unarchive "<id>"`. Each writes a new record with `archived` set or cleared (episode.js:419, :492).
- They are reversible, so neither is a her-click step.
- They are refused while work runs on the video.
- Archiving a plan does what `plan … drop` does (edit.js:410).
- Every video can be archived and unarchived, gated ones too: left-alone videos are the likeliest. Both commands join `UNANSWERED` (and so `SESSION`) and `PLANNED` (gate.js:33-46), with tests first. A gated video's details show Archive beside Play. Footage parts are not rows, so `archive` refuses a part on its own. (Claude's call, after the builder check.)
- An archived video leaves every view but Archived, a new view under VIDEOS. Unarchive brings it back.

**Move to Trash…** This is her click.
- It is done by `tool/trash.js`, which only the app runs.
- **Offered** only for a video that is archived or handed off, kept on this Mac, sessions included once their hand-off is done (question 9). (Claude's call, after the builder check: a video still being edited would be left with a record that says its steps are done and files that are gone.)
- **Afterwards** the video keeps its stage: an archived one stays archived. Its FILES rows for what went read "In the Trash".
- **What it takes:** only Studio's local working files in the video's own work folder (settings.js:92):
  - the recording, once its copy in `Original files` is uploaded;
  - the copy for HyperFrames, and the renders in that folder (the rough cut, reading.js:867). A project's own renders are left to Free up space, which already guards them (free.js:106);
  - the words, transcript, captions, cut plan, notes and Reel suggestions.
- **What it never takes:**
  - her HyperFrames or Reel Kit projects. She deletes a project in HyperFrames herself. If the Trash took one, the app's link to it in the projects folder, in Dropbox, would point at nothing, and removing that link would remove a file from Dropbox. (Claude's call, after the builder check.)
  - `record/`, `final/`, `history/` or `Original files`;
  - a poster, or anything else in Dropbox. That is Delete from Dropbox… below.
- **Refused:**
  - while work runs on the video;
  - while HyperFrames runs, as `free` checks (free.js:262-270);
  - when the recording's only copy is on this Mac (gotchas.md:191);
  - on another Mac's video.
- **How it runs:**
  1. `trash.js look "<id>"` lists what would go, by role and size, with opaque keys.
  2. The window's dialog names what goes and what stays. For example: "These go to the Trash: the copy for HyperFrames (180 MB), the recording (310 MB; its original stays in Dropbox) and Claude's working files (12 MB). The record, the final video and the original in Dropbox stay." It offers [Cancel] and [Move to Trash].
  3. Her click runs `trash.js take "<id>" <keys>`.
  4. `take` checks each item again: its path, device and inode; that it is not a link; that it is inside the video's own work folder; that no work is running; that HyperFrames is not running.
  5. It renames each item into `~/.Trash` under a free name. It never goes through Finder, which follows links (gotchas.md:49).
- Emptying the Trash stays hers.

**Free up space**
- This is `free "<id>"`, already built (free.js), now a button.
- It shows for videos on this Mac that are not gated. The gate already refuses gated videos (edit.js:3712).

**Copy to…**
- A plain copy of the original recording, and of the final video once it is handed off, into a folder she picks. It is done by `tool/copyout.js`, which only the app runs.
- It is never offered for a gated video.
- It never copies into Dropbox. Studio cannot tell who else can open a folder there (plan §3.14), and a check that cannot tell takes the safe side (gotchas.md:251). A copy into Dropbox stays her own drag in Finder.
- The copy is written whole, then renamed. It takes the video's name, never its file's.
- The record does not change.

**Delete from Dropbox…** (Jason, 16 Dec, question 2(d)). This is her click, for when a client asks, or a video was dropped by mistake or left alone.
- It is done by `tool/dropdelete.js`, which only the app runs. It is offered for every video, gated ones too; a gated video's dialog names it by its label only.
- **What it takes:** the video's recording in `Original files` and its poster. Nothing else.
- **What it never takes:** `record/`, `final/`, `history/` or the hand-off. BRIMM Ops' contract is untouched, and the record says the recording was deleted on that day, so the library's FILES row reads "Deleted".
- **The dialog** names what goes and says plainly whether any other copy is left. For example: "This deletes the recording (310 MB) from Dropbox. No other copy is left. Dropbox keeps deleted files for a while; after that it is gone." It offers [Cancel] and [Delete].
- **Refused** while work runs on the video, and while its upload is still under way.
- **How the file leaves Dropbox** is left to the builder, with two limits: it never downloads an online-only file just to delete it, and it never goes through Finder. The Mac's own working copy is the Trash's job, not this one.
- A session's other files never reach Dropbox, so this covers a session in full.

*Note, 23 Dec 2026 (plan `docs/superpowers/plans/2026-12-23-library-window-l4c.md`, L4c; Jason accepted every default of its decisions that day, the words still to be approved).* Where the above is wrong, as built:
- §7's "No lock pass" is wrong for L4c too: it changes her skill (`SKILL.md`, `SKILL-open.md`, under `LOCK_FOLDER`), so the promotion needs his lock pass or `--lock-checked`.
- The record's word alone stops nothing (:744), and its list of files must change too: the mark is kept a second time on this Mac, every path that copies a recording reads it, and the same write takes the copy off `files`.
- The button is not offered for every video (:742): not for a plan, a footage part, a video joined from a plan, another Mac's, or one from before recordings went to `Original files`; and it takes the recording and the poster, never "the poster alone".
- "No other copy is left" (:745) cannot always be known: a third sentence says Studio can't tell, and the only place it names is this Mac.
- "While its upload is still under way" (:746) is any `original` pending on this Mac, and Dropbox not saying the file is uploaded.
- The foot's list (:254) leaves the button out; it is last on the foot.
- Undoing a bad release (§7): from L4c on, no commit with no `tool/deleted-note.js` is released again, and `main` never goes back past it.
- "Real Dropbox behaviour is a known risk, not a step" (:847, :54): for the one job that deletes, one real try is made before the promotion.
- "This covers a session in full" (:748) is wrong: the records and the folder's own name keep the file's name, and a session answered again after a hand-off has its earlier `final/` files in `history/`, which stay.
- The Trash may take the last copy once she has deleted the one in Dropbox, with a line that says so (:720), and a copy that stays on the Mac is never taken or uploaded by Studio (:44, :665).
- A poster left by a delete that stopped half way is taken at a later run (:88, :759), with no second click: it finishes her Delete.

**Download** brings an original that is online only back down from Dropbox, with progress, through Studio's own reader.

**Keep in the cloud only** makes it online only again, through the existing helper.

**Words.** The `prompts.js` line `NOT_HERE` gives for "delete a video" and "archive a video" ("That isn't ready yet. Ask Jason.") changes on Jason's word. It changes together with the prompt guide in brimm-operations' guide (CLAUDE.md:41).

**Done when** (plan §7):
- An archived video leaves every view but its own, and comes back on Unarchive.
- The Trash takes only local working files, after her yes.
- Nothing in Dropbox is removed except by Delete from Dropbox…, after her yes.

Added here: nothing is taken from outside the video's own work folder, and nothing is taken through a link.

A suggested split: L4a is Archive, its view and the words; L4b is the Trash, Free up space, Copy to…, Download and cloud-only; L4c is Delete from Dropbox….

*Note, 23 Dec 2026 (plan `docs/superpowers/plans/2026-12-22-library-window-l4b.md`, L4b-1: Free up space, Copy to…, Download, Keep in the cloud only; the Trash's notes come with L4b-2).* Five things here were wrong or unsaid, and the plan put them right. (1) **The lock:** §7's "No lock pass" is wrong for L4b too: it changes `tool/studio/SKILL.md` and `SKILL-open.md`, which are lock files, so its promotion needs Jason's lock pass or his `--lock-checked`, and her folder is re-written when the Mac Studio pulls. (2) **Download and Keep in the cloud only are not row commands** (5.4 has the app-only scripts "started by the window's own dialogs, never from a row"): a row's command is stopped after ten minutes and blocks every other row button, so they are jobs of `tool/cloud.js`, run as `add.js` is, and their buttons sit on a file's row. What holds is that no row gives the window a command line for them. (3) **Copy to… sits on a file's row**, not at the foot of the pane (5.1): there are two files it can copy, so on the file's own row there is nothing more to ask. (4) **Free up space refuses one thing more.** `free` deletes a project's `renders/` for good and, once a video was handed off, never looked inside: it now refuses while a video there may be the only copy of what she edited after the hand-off. (5) **Keep in the cloud only waits until this Mac's own copy of the recording is gone**, since Studio may still compare the two.

*Note, 23 Dec 2026 (the same plan, L4b-2: Move to Trash…, and its notes).* (1) **The button is at the foot of the pane**, and sessions have it, named by their label; it is the one file job a private row has. (2) **The Trash takes an archived video's Mac copy** on her click; archiving itself still removes nothing. (3) **Captions, transcripts and Claude's notes go only once the video is archived.** (4) **Nothing moves while the recording may be the only copy**: its original must be in `Original files/`, at its size, and uploaded by Dropbox's own word. (5) **The files go as one folder**, renamed into the Trash, since a free name there cannot be looked for; nothing is copied, unlinked or asked of Finder.

## 6. How Claude checks each step

No step is for Jason or Sallie to test. Claude runs every check below, records what it found, and reports counts, never names.

**Every step**
- Tests come first, in `node:test`, on made-up worlds built with the existing helpers (`tests/episodes.js` and the guide and local-world helpers).
- `cd tool && node --test` passes. It takes about 4 minutes (gotchas.md:114).
- CI is green.
- Where the guide's or the edit commands' sentences change, `today-says.json` is renewed (`UPDATE_TODAY=1`).

**L1 (Node)**
- A row fixture for each guide stage. The stages are found as prompts.test.js:18 finds them: 55 stage ids, including `ops`, `done` and each Reel Kit state. Each stage must have row words, a view and a button rule. The test fails until all of them do.
- Views: each unarchived row is in at most one lifecycle view; the counts match the rows; another Mac's video is never in Waiting on you.
- **The sentinel test.**
  - Gated records, and a drop file, carry the word `ZZCLIENTZZ` in their folder name, file name, `aliases`, `source`, Reel titles, and a session's own chosen name.
  - The whole `library` output must not contain the word anywhere, `next.text` included.
  - `reveal` and `which --copy-only` are checked the same way.
  - So are `library places`, with a test recording's file name and a file in the Transcript tool's folders carrying the word, and `guide drop --json`'s refusal.
- **The read-only test:** every file of the made-up home and Dropbox, its bytes and times, is the same after `library` and after `library fetch`.
- Online-only: a record that is not whole gives a row with `problem` `arriving`. `library fetch` with a stand-in reader brings it down; a reader that sends nothing for the quiet limit gives the failed-read line. A stub fails the test if any video file is opened.
- Conflicted, unreadable, newer, missing and another Mac's video each give their own row, and none of them writes anything. Another Mac's video takes the stage its record gives, and In progress where that stage's view is Waiting on you.
- Gate: `library` and `library fetch` stay out of `UNSCOPED` (5.2), so L1 changes no lock file; `reveal` is in no gate list, `archive` and `unarchive` join `UNANSWERED` and `PLANNED` (L4), and `COMMAND_NAMES` is updated, all under gate.test.js's existing checks.
- `library places` refuses when `CLAUDECODE` is set. `library places hyperframes open` refuses a key no longer listed, and a link.
- `guide drop --json` refuses while anything but a dotfile waits in the drop folder: a video, a download still arriving, a notes file or a folder.
- `--json`: one line, no "For Claude:" line, a card becomes `ask`.
- `--copy-only` refuses when only the real file would open.
- Speed: 300 made-up videos within the CI bound. Claude also times it on the Mac Studio against the 1-second budget, first, in L1a, before the window is built.
- The update note: written when a look answers `newer`, cleared when that build is installed, and `update.ready` false when the running build is the same or newer.

**L1 (Swift)**
- A Foundation-only `Library.swift` goes into `SOURCE_NAMES`. It holds the decoding, which view-model state each line gives, the list of allowed commands and the refresh timing.
- `studio-check` gains a `library` word. It reads a line on stdin and prints what the window would show. Node tests drive it with fixtures, including a wrong shape version, an error line, and a command not on the allowed list.
- **Brand test:**
  - The new view files join `VIEWS` (studio-app-brand.test.js:27) first, as a failing test.
  - Plum joins `enum Brand`.
  - There is no radius, `.roundedBorder`, `.red` or `Color.white`.
  - The fonts key is in the Info.plist (the build-info test).
- The Swift typecheck passes on the Mac Studio, with no warnings.

**L1 (pictures)**
- Claude builds the stand-in app (`build-app.sh --fake-engine`) on the Mac Studio.
- The stand-in gains a fake `tool/edit.js`, `dev/fake-library.mjs`:
  - It reads its scenario from `$TMPDIR/brimm-fake-engine/library`, beside the setup stand-in's file.
  - It records each command the window runs to a file there.
- The scenarios are: empty, layout A, gated with the sentinel, 300 videos, Dropbox gone, arriving, an error, another Mac, update ready, and the development Mac.
- Claude opens the app and takes a picture of each scenario in light and dark, then checks it against a list:
  - the sentinel shows nowhere;
  - every corner is square;
  - Bodoni appears only at 20px or more;
  - colours match their roles, with contrast as the design file gives it;
  - the empty and error lines are right;
  - the foot is right.
- Claude reads the command record and the window's log lines with `log show`.
- Then one read-only real run on the Mac Studio, once Jason has said yes to its copy of the app:
  1. Episodes' record files and the support folder are hashed.
  2. The window is opened.
  3. Claude counts the rows.
  4. The hashes are compared.
- The stand-in build goes to the Trash afterwards.

**L2**
- Tests on made-up homes and temporary folders, never a real drop folder:
  - the defaults by place, with links followed;
  - Copy only from Dropbox;
  - no file or folder name in the sheet's data (the sentinel again);
  - duplicates by size and length, including the import's own hold and the one-day mark;
  - Zoom turned away before any copy;
  - written whole, then renamed;
  - Move only once the copy is whole;
  - nothing ever removed from Dropbox;
  - cancel cleans up.
- The Info.plist keys are checked by the build-info test.
- Pictures of the sheet in the stand-in.

**L3**
- Tests:
  - originals at import for every kind, sessions too;
  - only the recording of a session goes;
  - posters only for non-gated videos, never from an online-only file;
  - a poster deleted when its video turns into a session;
  - `poster/` placed in Dropbox by `where.js`;
  - the who-can-open hold.
- Real Dropbox behaviour is a known risk, not a step.

**L4**
- Tests:
  - Archive and Unarchive, with the views;
  - the Trash's refusals, a video not archived or handed off among them;
  - nothing outside the video's own work folder, and no links followed;
  - nothing in Dropbox removed;
  - Copy to… refusing Dropbox and gated videos.
- Pictures of the confirmation dialog in the stand-in.

**What only a person could check, written down as known risks**
- Sallie has not tried layout A. The plan's L0 asked her to try a mockup, and the 16 Dec rule ends that.
- How the window feels on her laptop's screen and macOS version. The status files don't say which version she has.
- Whether `NavigationSplitView` inside an AppKit window behaves on macOS 13. If it does not, the fallback is `NSSplitViewController` with three hosting controllers.
- How Finder and Dock drags feel (L2).
- How the window looks while she shares her screen on Zoom. The label-only rule is tested; the rest is a risk.
- How real Dropbox behaves: records going online-only, uploads, and conflicted copies (plan §8.5, §8.6).
- One real video taken end to end. The hand-off path has had little real use (plan §8.5).
- Whether a file dragged in gives the background job the same access (plan §8.6).

**The one person step.** If macOS asks whether Studio may read Downloads, the Desktop or a drive, or asks Screen Recording permission for Claude's pictures on the Mac Studio, it is a person's click. It is named in one line at that moment, and is never a test. Whether L1's own read of Downloads may bring that question is open question 6.

## 7. Releases and launch agents

**No step adds or changes a launch agent.**
- The plists of `com.thebrimm.unedited` and `com.thebrimm.upkeep` stay as they are.
- What changes is code those agents already run:
  - L1: upkeep's note of a waiting build;
  - L2: the import's duplicate check;
  - L3: originals at import, and posters.
- L2 adds document types to the app's Info.plist. That is not a launch agent.
- The Mac Studio gets no upkeep agent.

**Releases**
- L1, L2 and L4 each need one release to the laptops. L3 needs one too, after question 2 is answered.
- Each release goes to early Macs first and is promoted later (studio-app.md:50).
- Jason's yes to a release is his yes to it installing itself on each laptop.
- The Mac Studio's copy of the app needs its own yes, the first time and after each release.

**No lock pass.** No step changes her folder's lock. The new scripts are deliberately not in the lock, and `edit.js *` already covers `library`, `reveal`, `archive` and `unarchive`. So no release here needs the lock pass (studio-app.md:51).

*Note, 18 Dec 2026:* this is wrong for L3. L3 changes her skill's line on originals and `tool/where.js`, both under the lock, so L3's release needs the lock pass or `--lock-checked` (see the note at the end of 5.10).

**Undoing a bad release.** It is undone by releasing a good commit again as the next build (studio-app.md:52).

**brimm-operations**
- L1 to L3 need no change there. The contract files and `guide.js` are untouched.
- *Note, 18 Dec 2026:* L3 does need a change there. Its guide quotes the retired `ORIGINALS_SESSION` sentence and says Original files come after the hand-off, so L3a and L3b each go with a small brimm-operations PR, merged in step (see the note at the end of 5.10). The contract files and `guide.js` are still untouched.
- L4's `NOT_HERE` line changes together with the prompt guide in brimm-operations' guide.

## 8. Left to the builder

Each item has a default the builder may keep.
1. **`NavigationSplitView`.** Use it inside the existing hosting view. Fall back to `NSSplitViewController` if macOS 13 misbehaves.
2. **Studio Status….** Make it a screen in the same window, at the fixed size, with "Back to the library". A sheet is the alternative.
3. **Sizes, column widths and row height** as given in 5.1. The frame is saved under the name "Library".
4. **Older versions of a handed-off video.** These are the ones the guide hides (edit.js:7079-7086). Show them in All only, each with its own record's stage.
5. **Stage, trail and place words beyond Appendix A.** Complete them by the same rules. The coverage test fails until every stage is covered.
6. **Refresh timing.** 2 s and 60 s. The watch list comes from `library`.
7. **The update note's home.** Upkeep's record, as `ready: { build, at }`.
8. **The checkout on the Mac Studio.** The app learns its path from its own copy's `settings.js show`.
9. **Drop-file keys.** A short hash of the file's device and inode.
10. **The log.** `os.Logger`, using the app's bundle id as subsystem and `library` as category.
11. **The cache.** None in L1, even if the speed budget fails (5.2).
12. **Copy progress.** JSON lines from `add.js`, in the engine protocol's style. Progress is given in words.
13. **The macOS version in each Mac's status file.** Optional, so `fleet.js` can say which version each Mac runs. It is evidence for the risks above.
14. **The stand-in.** `dev/fake-library.mjs`, copied by `build-app.sh --fake-engine` as `tool/edit.js`. It imports only node's own modules.

## 9. Open questions

None. Jason answered the last six on 16 Dec (section 1). The design's earlier questions on the Mac Studio's checkout and on the Trash and her projects are Claude's calls (section 10).

## 10. Claude's calls after the builder check

A builder read this design on 16 Dec and asked 15 questions. Jason answered the Dropbox, session and Downloads questions himself (section 1). Claude settled these, each marked where it lives. Jason may overturn any of them.

1. **Online-only records.** The window brings one down itself with `library fetch`, through `readThrough`, with a 20-second quiet limit, outside the main pass, writing nothing. "Arriving from Dropbox…" shows only while that read runs; a failed read has its own line. (5.2 "Online-only"; section 6; Appendix A.)
2. **Another Mac's video.** Its stage comes from `nextFor` on the record's own facts; a stage that would be Waiting on you goes to In progress. (5.1 views; 5.2; Appendix A.)
3. **Open the drop folder.** Offered only while nothing but dotfiles is in the drop folder; otherwise the box says how many videos wait, or with none how many items, and `guide drop --json` refuses alike. (5.1 sidebar and empty states; 5.4; Appendix A.)
4. **Names in other places.** HyperFrames projects keep their names. Test recordings show "Test recording, <day>", never a file name. (5.7; Appendix A.)
5. **Places stay out of chats.** `library places` refuses when `CLAUDECODE` is set. (5.2 Form; 5.7; section 6.)
6. **Opening a HyperFrames place project.** A new `library places hyperframes open <key>`, on the window's list. (5.2; 5.4; 5.7.)
7. **Archive.** Every video, gated ones too; a gated video shows Archive beside Play. (5.1; 5.11.)
8. **Play.** Always the recording, shown only when it is whole on this Mac. (5.1 details; 5.4.)
9. **Speed.** 300 videos are timed first in L1a; if slow, a cheaper pass, and no cache in L1. (5.2 Speed; section 8, item 11.)
10. **Move to Trash….** Only for an archived or handed-off video; it keeps its stage, and its FILES rows read "In the Trash"; only the renders in the video's own work folder go. (5.11; Appendix A.)
11. **Reel Kit edit opened in HyperFrames.** Row words "Open in HyperFrames", in Waiting on you, with Hand it off…. (Appendix A.)
12. **The Mac Studio runs the checkout's code** (was open question 6). (5.5.)
13. **The Trash leaves her HyperFrames and Reel Kit projects alone;** she deletes a project in HyperFrames herself (was open question 7). (5.11.)

Two answers needed no call, only clearer words: gated includes every session, cleared or not (5.1, 5.10); and `reveal` follows reveal.js's open-lock rule (5.4).

## Appendix A: words for Jason's approval (draft)

Every line here is one Sallie reads, so each changes only on Jason's word. The builder completes the table for every guide stage, by the same rules.

Rows and lines marked * are new or changed after the builder check (Claude's call, after the builder check). They are drafts for Jason's approval like every other line here.

**Stages**

| Guide stage (guide.js) | Row words | View | Button |
|---|---|---|---|
| arriving, importing | Arriving… / Importing… | In progress | - |
| retry | The import stopped | Waiting on you | Try again… (copies "Try it again") |
| blocked | Can't be read yet | Waiting on you | Talk to Claude ("Look again") |
| zoom | Held: Zoom download | Waiting on you | - |
| waiting | Needs your answer | Waiting on you | Answer… ("What's waiting?") |
| answering-elsewhere, open-elsewhere | Being answered on <Mac> / Open on <Mac> | In progress | - |
| held-session | Held beside a session | Waiting on you | Talk to Claude ("It was a session after all") |
| reading, reading-later, session-reading | Claude is reading | In progress | - |
| reading-failed | The reading stopped | Waiting on you | Talk to Claude |
| spellings | Check spellings | Waiting on you | Check spellings ("What did Claude find in “<name>”?") |
| name | Needs a name | Waiting on you | Name… ("Give “<name>” its name") |
| kit-offer | Choose how to edit it | Waiting on you | Talk to Claude |
| open-app | Ready to edit | Waiting on you | Open in HyperFrames |
| making-copy | Making the copy for HyperFrames | In progress | - |
| in-app | In HyperFrames | In progress | Open in HyperFrames |
| app-off | HyperFrames isn't set up here | Waiting on you | - (Next: ask Jason) |
| exported, reel-kit-rendered | Exported | Waiting on you | Hand it off… ("Hand off “<name>”") |
| reel-kit-opened * | Open in HyperFrames | Waiting on you | Hand it off… (the guide's lead prompt, guide.js:568) |
| reels-exported | Reels exported | Waiting on you | Hand off the Reels… |
| handoff-owed | Ready to hand off | Waiting on you | Hand it off… |
| finish-running | Handing off… | In progress | - |
| ops | Handed off <day> · revision <n> · waiting in BRIMM Ops | Handed off | Open BRIMM Ops |
| done | Done | Handed off | - |
| session-done * | Session: your choice | Waiting on you | Talk to Claude (its lead prompt, "Done": her "done" writes its hand-off) |
| session-choice, session-decide, session-mark, session-empty-owed | Session: your choice | Waiting on you | Talk to Claude (the stage's lead prompt) |
| film, footage, heygen-voice, heygen-open | Planned | Planned | Talk to Claude |
| conflicted | Dropbox kept two copies | Waiting on you | Talk to Claude ("Sort out the conflict") |
| reel-kit-queued, -working, -rendering | Reel Kit: working | In progress | - |
| reel-kit-storyboard, -ready, -stopped and the failures | Reel Kit: your turn / Reel Kit: stopped | Waiting on you | Talk to Claude |
| (library) left alone | Left alone | Left alone | - (from L4, Archive in the details) |
| (library) archived, L4 | Archived | Archived | Unarchive |
| (library) answer not a card | From an earlier Studio | All | - |
| (library) newer layout | Made by a newer Studio | All | - |
| (library) record unreadable | Record can't be read | Waiting on you | - (Next: "Ask Jason.") |
| (library) record not whole, while the window's read runs | Arriving from Dropbox… | In progress | - |
| (library) record not whole, the read failed * | Couldn't bring this from Dropbox yet | In progress | - (tried again at the next look) |
| another Mac's video * | the stage `nextFor` gives from its record alone (5.2), then "· on <Mac>" | by that stage; In progress where that would be Waiting on you | - |

**Sentences, empty states and foot**
- Talk to Claude: "What's next for “<name>”?"
- New idea: "I have an idea for a new video."
- Copied: "Copied: paste it into your Studio chat."
- Empty views:
  - "Nothing is waiting on you."
  - "Nothing in progress."
  - "Nothing handed off yet."
  - "No planned videos."
  - "No sessions."
  - "Nothing left alone."
- No videos, in L1: "No videos yet. Put a video in your drop folder and it shows here."
- No videos, from L2: "No videos yet. Drop one here, or choose Add videos."
- Nothing chosen: "Choose a video to see where its files are."
- A refresh failed: "Couldn't look again: this list is from <time>."
- An update is waiting: "A new version is ready" with "Restart to update".
- The sheet's two lines: "Move: Studio takes it out of Downloads once its own copy is whole." and "Copy: the original stays where it is."
- On a Dropbox line: "Files in Dropbox are always copied."
- A duplicate: "Already in your library as <name>".
- A promised file: "Drag the video from Finder, or save it first."
- The Trash dialog's sentences (5.11).
- * After the Trash, on a FILES row: "In the Trash".
- * While a video waits in the drop folder (L1), in the sidebar box and as `guide drop`'s refusal: "1 video is waiting in your drop folder." / "<n> videos are waiting in your drop folder."
- * While no video but some other item (a download still arriving, a notes file, a folder) waits in the drop folder (L1), in the same places: "1 item is waiting in your drop folder." / "<n> items are waiting in your drop folder."
- * A test recording (Mac Studio only): "Test recording, <day>".
- *Delete from Dropbox…'s dialog: "This deletes the recording (<size>) from Dropbox." then either "No other copy is left." or "A copy stays on <place>.", then "Dropbox keeps deleted files for a while; after that it is gone." Buttons [Cancel] [Delete]. A FILES row afterwards reads "Deleted".

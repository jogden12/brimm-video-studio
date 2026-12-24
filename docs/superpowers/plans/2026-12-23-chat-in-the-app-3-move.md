# Chat in the app, part 3: the move. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sallie's chat in the app is switched on and can do everything her Studio chat in the Claude app does. Both work for two weeks on each laptop, then the old one does no Studio work and sends her to Studio.

**Architecture:** One skill, filled in for two places: her folder keeps today's words, the app's chat gets its own. A page Studio has staged opens in a web view beside the chat, with no scripts and nothing loaded from outside the page's own folder. A small file on each Mac holds the day of its first good chat. `edit.js` reads it and refuses the old chat once the two weeks are over, so chats already open stop too.

**Tech Stack:** Node 22+ with `node:test`, no npm packages. Swift 5, macOS 13 floor, AppKit, SwiftUI and WebKit, built with the Command Line Tools (no `@State`: a small `ObservableObject` with `@StateObject`).

**Spec:** `docs/superpowers/specs/2026-12-23-chat-in-the-app-design.md`, sections 4, 5, 7 and 8.3. Code is cited at part 2's head, `3023ec42`. Part 2 may still get small fixes: run `git grep` for a name if a line has moved, and merge part 2's head in before Task 1.

## What happens when

| When | In the app | In the Claude app |
|---|---|---|
| The release lands on a laptop | Library \| Chat shows. "Talk to Claude" opens the new chat | Works as today. Each new chat starts with one line saying she can talk to Claude in Studio |
| The first good reply in the app | The day is written down, once | The line now says until which day it works |
| 14 days later, to the hour | No change | Every Studio command answers one line, "Your videos' chat is in Studio now…", and does nothing. New chats get a short skill that says the same |
| The app's chat fails on that Mac, at any time (M5, M17, M18: a chat shut or faulted, Claude signed out, a second reply in a row unfinished, a chat that couldn't start) | Its words say to use the Claude app until it works | Works again by itself, until the next good reply in the app |
| It fails before the first good reply there | The same | Works as today, and says nothing of Studio's chat until the first good reply |
| One reply can't be finished, or there is no internet, or her plan's limit is reached | The words of that alone | No change |
| Jason runs `settings.js set --claude-app keep` | No change | Works for as long as the setting stays |

## Where the design needed settling

- **"Fourteen days later, `writeStudio` puts a short skill in her folder."** `writeStudio` runs only at a set-up, so nothing would happen on the day. The chat's host does it at its start and each hour. A skill also reaches only chats started after it, so the stop itself is in `edit.js`.
- **`loadFileURL(_:allowingReadAccessTo:)` does not keep a page in its folder.** Tried on this Mac on 23 Dec with a made-up page: it drew a picture from the folder beside its own. A content rule that lets through only the page's own folder stopped that. With scripts off and that rule, a page that asked for eight things from a listener on this Mac made no connection. The same page with neither made eight.
- **Her notes can't be left on the page.** They were the web page's own comments. See J1.

## For Jason

Each has a default, which the plan is written to.

| # | Question | Default |
|---|---|---|
| J1 | How does she give notes on a storyboard? In the Claude app she leaves comments on the page. The page in the app can't take any | She says them in the chat: "Beat 3, make the title bigger". "Open it in my browser" still opens Reel Kit's own page, with its note boxes. Boxes on the page in the app would be a later step |
| J2 | If the new chat stops working after the two weeks, does the old one come back by itself? | Yes, until the next good reply in the app. Otherwise she waits for you to run a command on her laptop |
| J3 | Do the two weeks end on the Mac Studio? | No. It has no installed app of its own, and an old chat there harms nothing |
| J4 | Is she told in her old chat, from the first day? | Yes, one line at the start of each new chat. Without it she may never try the new one, and the two weeks would not start |
| J5 | The words below | As drafted |

## Words for Jason's approval

All pending. `<day>` is like "11 January". `<edit>` is as Studio names an edit today.

| Key | Where she reads it | Line |
|---|---|---|
| `soon` | Old chat, at its start, before the first good chat in the app | "You can talk to Claude in Studio now: open BRIMM Video Studio and choose Chat." |
| `until` | The same, after it | "You can talk to Claude in Studio now: open BRIMM Video Studio and choose Chat. This chat works until `<day>`." |
| `moved` | Old chat, after the two weeks | "Your videos' chat is in Studio now. Open BRIMM Video Studio and choose Chat." |
| `wayBack` | After the words of a chat in the app that failed, "Chat couldn't start. Ask Jason." among them | "Until it works, use your Studio chat in the Claude app." |
| `guideOpen` | App chat, "Show me the guide" and a how-to | "The guide is open beside this chat." |
| `boardOpen` | App chat, "Show me the storyboard" | "The storyboard of `<edit>` is open beside this chat. Tell me the beat and what to change, or say "go" when it's right." |
| `styleNew` | App chat, a changed style | "The new board of your style is open beside this chat. Does this look like you? Say "yes" to keep it, or say what to change." |
| `styleNow` | App chat, "Show my style" | "Your Reel Kit style is open beside this chat." |
| `whichBeat` | App chat, "My notes are in", with no note said | "Which beat, and what should change?" |
| `kitItself` | App chat, a Reel Kit download | "Reel Kit sets itself up. If it hasn't, ask Jason." |
| `pageFault` | The page's pane, when a guide or a storyboard can't be drawn | "This page couldn't be shown. Say "open it in my browser"." |
| `stylePageFault` | The same, for her style board, which has no page of its own in the browser | "This page couldn't be shown. Say "show my style" to try again, or ask Jason." |
| `close` | The page's button | "Close" |
| `boardStep` | Both chats, the guide's next step (`guide.js:566`) | "`<its>` Reel Kit storyboard is ready. Say "show me the storyboard" to see it and give your notes, then "make the changes", or "looks good, render it" if it is right." |
| `boardDoes` | The guide page and cards (`prompts.js:105`) | "The edit's storyboard, for your notes." |
| `notesDoes` | The same (`prompts.js:108`) | "Pass on your notes on the storyboard." |
| `newChat` | The app, after an update (`setup/engine.js:83`, `take-over.js:105`) | "Start a new chat so it reads this version." (today "Start a new chat in Claude so it reads this version.") |

## Rulings

The smallest safe choice where the design left something open.

| # | Ruling | Cost if wrong |
|---|---|---|
| M1 | The date is written at the first `turn-end` with code `done`, once. It is never moved | Two weeks start from a reply that said little |
| M2 | "Over" needs all of: an installed app, a date, 14 × 24 hours past it, no failure standing, and the setting not `keep`. Anything unreadable, missing or in the future is not over | The old way stays too long, which harms nothing |
| M3 | The old chat is known by three things: Claude Code runs the command (`CLAUDECODE=1`), it runs in her folder itself, and the mark `BRIMM_STUDIO_CHAT=1` is not in its environment. HyperFrames' agent, Reel Kit's worker and Jason's own sessions run elsewhere and are not touched | If a later Claude Code drops the variable from commands, the app's chat is refused after 14 days. The release check looks for it |
| M4 | The refusal comes before every command, `library` among them, and ends 1. Only `--help` still answers | None known |
| M5 | A failure is any `shut` but `elsewhere`, `ended`, `changed` and `day-over`, and a `turn-end` of `signed-out`. A plan limit or no internet is not one, since the Claude app would not help | One odd failure keeps the old way open until the next good reply |
| M6 | Only `SKILL.md` changes when the two weeks end. The settings, the guard, `CLAUDE.md`, `script.md` and `prompts.md` stay, so the lock and its checks hold as before | An old chat may read files it can't use |
| M7 | The registry of pages (`storyboards.json`) keeps its shape and kinds. Which page to show is a file of its own, `chat-page.json` | One more small file |
| M8 | In the app's chat no `For Claude:` line is printed, and nothing is uploaded | None: the tool is not offered there |
| M9 | Scripts are off in the page. Reel Kit's storyboard is drawn by a program into plain HTML, and her style board and guide hold no script | A storyboard part that needs a script would not show. "Open it in my browser" does. The release check looks at one real storyboard |
| M10 | "Open the cut on its own" opens that one file in the Mac's own player, on her click only. Every other link does nothing, but one within the page | None known |
| M11 | The page belongs to its chat. It goes when she closes it, deletes the chat or quits | She asks for it again |
| M12 | "Never rate, report or share a chat about a session" is not said in the app's chat: there is nothing there to rate or share it with | If a report button is ever added, the line must come back |
| M13 | The plan is read as the setup reads it today (`subscriptionType`, `setup/checks.js:204`), and told as `ok`, `other` or not known, never by name. It is a note in `fleet.js`, as `design` and `kit` are, and holds nothing back | If Anthropic spells it other than "team", a wrong note shows on each Mac |
| M14 | `say(_:)`, the old "copy and open the Claude app", stays in the code behind `chatOffered` | A few lines no build uses |
| M15 | The strict and the open lock's skills get the same keys, though the app's chat is always strict, so the two files stay alike | A few unused fills |
| M16 | The setup still warns when the Claude app is missing: it is the way back | One warning too many, later |
| M17 | After the review: a fault of the host, and every time the app itself says "Chat couldn't start. Ask Jason." (the host never starts, ends with nothing said, ready or not, or never answers), is a failure too. A failure before the first good reply is kept, with no date. A quit she asked for, or an update under way, is none | One crash keeps the Claude app's chat open until the next good reply |
| M18 | Two replies in a row that could not be finished, with no good reply between, on this Mac, are a failure. No internet, her plan's limit and her Stop neither count nor break the row | Two unrelated hiccups keep the old way open until the next good reply |
| M19 | The app writes the failure itself, then runs `chat-host.js --failed`, which puts her folder's skill back and ends | Where node itself can't run, her folder keeps the short skill: Jason's `--claude-app keep` is the way out |
| M20 | Only the guide gets a 20 point margin in the pane, on its own cream ground, drawn by the app: the guide's file, its print and its look in a browser are as they were | None known |

## Global Constraints

- Work only in `.claude/worktrees/library-l5-move` on `claude/library-l5-move`. Never in the live checkout.
- A failing test first, then the code. Run only the files each step names. The whole suite runs once, after the fix pass: `cd tool && node --test`.
- No test runs the real `claude`, HyperFrames or HeyGen, or reads this Mac's own home, process table or `~/Library`. Never read a `.env` file, a credential or a token.
- The hand-off files, their fixtures, `madeBy` and `tests/contract.test.js` do not change. No launch agent changes.
- `storyboard-opening.js`'s `KINDS` and `ship.js`'s `PAGE_KINDS` do not change.
- A log line holds a code, never a title, a path, a page's name or her words.
- Every line of the words table is in `tests/fixtures/library-words.json`, in a new section `move` and in `pending`. `tests/library.test.js` "pending" stays red until Jason approves, and is the only red test.
- Every new file named `chat-*.js` goes in `ship.js`'s `LOCK_FILES`, sorted, in the same commit.
- New Swift views follow the brand: Cream ground, Evergreen words, square corners, `LibraryFont` and `Brand` only. The test that bans WebKit in the chat's five files (`studio-app-chat.test.js:629`) stays as it is.
- Commits end with the session's own `Co-Authored-By` line. No push, release or install without Jason's yes.

## Review Focus

1. **An old chat opened on day 13 and used on day 15,** with today's skill already read. Expected: its next command says `moved` and does nothing (Task 2).
2. **The app's chat fails its check on day 20.** Expected: the old chat works at once, with today's skill, and stops again after the next good reply (Task 3).
3. **The clock was set back, or `chat-move.json` is garbage or a link.** Expected: the old way stays open, and no error is shown (Task 2).
4. **A page is asked for, and she has moved to another chat or closed that one before it comes.** Expected: it never shows beside the wrong chat (Tasks 4 and 5).
5. **A staged file was changed, or made a link, after staging.** Expected: not shown (Task 4).

## Names, files and limits

| Name | Is |
|---|---|
| `BRIMM_STUDIO_CHAT` | `"1"` in the environment of the app chat's `claude` (`chatEnv`), and so of every command it runs. Set nowhere else |
| `chat-move.json` | Beside `settings.json`: `{"version":1,"began":"<ISO>" or null,"failed":"<ISO>" or null}`, with `"missed":true` while the last reply that counts was unfinished (M17, M18). Mode 600, written whole then renamed, at most 1 KB read, never through a link. The app writes it too (M19) |
| `chat-page.json` | Beside it, as strictly: `{"version":1,"at":<ms>,"chat":"<chat id>","page":"<registry id>"}` |
| `claudeApp` | A setting: absent or `"timed"`, or `"keep"`. Set by `settings.js set --claude-app timed\|keep` |
| `MOVE_MS` | `1209600000`, 14 days |
| `CHAT_LIMITS.page` | `500` ms: how often the host looks at `chat-page.json` while a chat is open |
| `{"chat":1,"event":"page",…}` | Host to window: `id` (the chat), `kind`, `title`, `folder` (the stage, a real path), `file` (`folder` + `/index.html`) |
| Advisory check `seat` | `ok`, `fail:other`, `skipped:unknown` |

**Files made:** `tool/chat-move.js`, `tool/chat-page.js`, `tool/studio/SKILL-moved.md`, `tool/studio/CLAUDE-app.md`, `tool/studio-app/Sources/PageRule.swift` (Foundation only), `tool/studio-app/Sources/PageView.swift`, and the tests `chat-move.test.js`, `chat-page.test.js`, `studio-app-page.test.js`.

---

### Task 1: One skill, two places

**Files:** Modify `tool/studio.js`, `tool/chat-lock.js`, `tool/studio/SKILL.md`, `SKILL-open.md`, `prompts.md`. Create `tool/studio/CLAUDE-app.md`. Test `tests/studio.test.js`, `tests/chat-lock.test.js`, `tests/prompts.test.js`.

**Interfaces:**
- Produces: `studioFiles({ checkout, node, folder, lock, facts, place = "claude" })`, `place` being `"claude"` or `"app"`; `PLACE`, exported from `studio.js`: `{ claude, app }`, each an object of the keys below; `CHAT_MARK = "BRIMM_STUDIO_CHAT"`, exported from `studio.js`.
- `chat-lock.js`: `skillFiles` asks for `place: "app"`; `chatArgs` names `CLAUDE-app.md`; `chatEnv` adds `[CHAT_MARK]: "1"`.

Each key stands in the file as `{{KEY}}`. In `claude` it is exactly the text it replaces today, so her folder's words do not change, but for `MOVE`.

| Key, and where | `app` |
|---|---|
| `MOVE` (`SKILL.md:15`, after "…tell her that line as it is said."). `claude`: ` If a line starts "You can talk to Claude in Studio now", tell her that line as it is said.` | (nothing) |
| `ALLOWED` (`:91`, "the app she talks to Claude in") | `BRIMM Video Studio` |
| `MARKED` (`:188`, from "Once a session" to "Then ask her:") | `Once a session is marked, ask her:` |
| `NOTES` (`:222`, the row's second cell) | `` `reelkit note "<episode>" <edit> <beat> "<note>"` for each note she gives. The rest is in the rules for this row, below. `` |
| `FIRST` (`:223`, `:224`, "First do what "My notes are in" does.") | `First pass on, as "My notes are in" does, any note she gave that isn't passed on yet.` |
| `BOARD` (`:228`, "its board published as a storyboard's is") | `its board opens beside the chat` |
| `DOWNLOAD` (`:232`, the row, up to its last cell's " / ") | `` \| A Reel Kit download / "How is the Reel Kit setup going?" \| Tell her: "Reel Kit sets itself up. If it hasn't, ask Jason." / `` |
| `SHOW` (`:239`) | `` - "Show me the storyboard": Tell her what it says. The page opens beside the chat by itself: read and publish nothing. `` |
| `LOCAL` (`:240`) | `` - "Show me the storyboard": If she says "open it in my browser", run `reelkit storyboard "<episode>" <edit> local`: Reel Kit's own page opens on this Mac, and notes she leaves there are passed on already. Tell her what it says. `` |
| `PASS` (`:241`) | `` - "My notes are in": Her notes come in this chat, not on the page. Pass each to `reelkit note "<episode>" <edit> <beat> "<note>"`, her words as written, its beat p and a number, or all for the whole page. If she hasn't said what they are, ask her: "Which beat, and what should change?" "Looks good" about the whole of it is her go: run `reelkit go "<episode>" <edit>` for it, never a note. Then tell her what it says. `` |
| `GUIDE` (`prompts.md:9`, after "run `prompts page`;") | `` say its line as given. The page opens beside the chat by itself: read and publish nothing. If she says "open it in my browser", run `prompts page local` and say its line. `` |
| `HOW` (`prompts.md:10`, after "(`prompts how` lists them),") | `` say its first two lines as given, and ask the card it prints, word for word. If she says "open it in my browser", run `prompts how "<step>" local` with the same step, and say its line. `` |

`CLAUDE-app.md` is `CLAUDE.md` with two changes: "Its storyboard and the guide are private pages in the side panel, never shared." becomes "Its storyboard and the guide open beside the chat, on this Mac only.", and the line on rating a chat about a session goes.

- [ ] **Step 1: Write the failing tests.**

```js
it("gives her folder today's words but for one sentence", () => {
  // The SHA-256 of each file as filled at 3023ec42 for /c and /n, worked out once with git show and pinned here.
  const at = (place) => studioFiles({ checkout: "/c", node: "/n", folder: "/f", place });
  const skill = at("claude")[".claude/skills/brimm-edit/SKILL.md"];
  assert.equal(sha(skill.replace(PLACE.claude.MOVE, "")), SKILL_BEFORE);
  assert.equal(sha(at("claude")[".claude/skills/brimm-edit/prompts.md"]), PROMPTS_BEFORE);
  assert.deepEqual(studioFiles({ checkout: "/c", node: "/n", folder: "/f" }), at("claude"));
});
it("gives the app's chat no word of the side panel, a publish or a tool it lacks", () => {
  const files = studioFiles({ checkout: "/c", node: "/n", folder: "/f", place: "app" });
  for (const name of ["SKILL.md", "prompts.md", "script.md"]) {
    assert.doesNotMatch(files[`.claude/skills/brimm-edit/${name}`], /Artifact|side panel|publish it|publish exactly|publish the page|publish with|the app she talks|thumbs|\{\{/);
  }
  assert.deepEqual(Object.keys(PLACE.app).sort(), Object.keys(PLACE.claude).sort());
});
it("marks the app's chat, and only there", () => {
  assert.equal(chatEnv({ home: "/h", tmp: "/t", base: {} }).BRIMM_STUDIO_CHAT, "1");
  assert.doesNotMatch(studioFiles({ checkout: "/c", node: "/n", folder: "/f" })[".claude/settings.json"], /BRIMM_STUDIO_CHAT/);
});
```

  Also: the open lock's skill is filled for both places with no `{{` left; `chatArgs` ends its prompt file in `tool/studio/CLAUDE-app.md`; `CLAUDE-app.md` differs from `CLAUDE.md` in those two lines and no other. Tests that pin the whole of `chatEnv` and `chatArgs` change with it.
- [ ] **Step 2: Run** `node --test tests/studio.test.js tests/chat-lock.test.js tests/prompts.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The keys are filled with `filled`'s third argument, as `ELSEWHERE` is.
- [ ] **Step 4: Run** the three with `tests/chat-host.test.js`, `tests/chat-selftest.test.js` and `tests/studio-open.test.js`. Expected: pass. Commit "Her skill in two places (L5, part 3)".

### Task 2: The two weeks, and the old chat's end

**Files:** Create `tool/chat-move.js`, `tool/studio/SKILL-moved.md`, `tests/chat-move.test.js`. Modify `tool/studio.js`, `tool/edit.js`, `tool/settings.js`, `tool/health.js`, `tool/studio-app/ship.js`. Test also `tests/settings.test.js`, `tests/health.test.js`, `tests/studio-app-ship-js.test.js`.

**Interfaces:**
- Consumes: `CHAT_MARK`.
- Produces, in `chat-move.js`, which imports nothing of `settings.js` (that would be a circle) and finds its file as `storyboard-opening.js` `registryFile` does:
  - `MOVE_MS`, `MOVE_WORDS` (keys `soon`, `until`, `moved`, `wayBack`), `moveFile(home)`
  - `noteGoodChat(home, now)`: writes `began` when there is none, and clears `failed`. A file that can't be read is written afresh.
  - `noteChatFailed(home, now)`: sets `failed` when `began` is there and `failed` is not. Neither ever throws.
  - `oldChat(home, { installed, keep, now }) → { over: boolean, line: string }`. `line` is `soon` or `until` on an installed Mac while the old way is timed and nothing has failed, else `""`.
  - `isOldChat({ home, env, cwd }) → boolean`, ruling M3, by real paths.
- In `studio.js`: `studioFiles` and `writeStudio` take `moved = false`, which puts `SKILL-moved.md` in place of `SKILL.md`; `folderNode(folder) → string | null`, moved out of `edit.js` `studioStale`; `writeHerSkill(home, { checkout, lock, moved }) → boolean`, which writes `SKILL.md` alone, whole then renamed, only when it differs. It makes no folder, and does nothing where her folder or its node isn't there.
- `settings.js`: `SETTABLE["--claude-app"]` = `{ field: "claudeApp", takes: "timed or keep", otherwise: "timed", subject: "The Studio chat in the Claude app", be: "is", was: "it was" }`; `keepsClaudeApp(settings) → boolean`; `settingsFault` says `the chat in the Claude app must be "timed" or "keep"`. `studio` passes `moved` from `oldChat(…).over`. `set --claude-app` calls `writeHerSkill` once the setting is written.

`SKILL-moved.md`, whole:

```markdown
---
name: brimm-edit
description: Use for anything about The BRIMM's videos and episodes, and for anything else asked in this folder.
---

Her chat about her videos is in BRIMM Video Studio now. Whatever she asks for, run nothing and read nothing. Tell her exactly this, and nothing more: "Your videos' chat is in Studio now. Open BRIMM Video Studio and choose Chat."
```

- [ ] **Step 1: Write the failing tests** in `chat-move.test.js`, on a made-up home.

```js
const T0 = Date.parse("2026-12-28T15:00:00.000Z");
const at = (days) => oldChat(home, { installed: true, keep: false, now: T0 + days * 86400000 });
it("counts fourteen days from the first good chat, once", () => {
  assert.deepEqual(at(0), { over: false, line: MOVE_WORDS.soon });
  noteGoodChat(home, T0);
  noteGoodChat(home, T0 + 5 * 86400000);
  assert.deepEqual(at(13), { over: false, line: MOVE_WORDS.until.replace("<day>", "11 January") });
  assert.equal(oldChat(home, { installed: true, keep: false, now: T0 + MOVE_MS - 1 }).over, false);
  assert.deepEqual(at(14), { over: true, line: "" });
});
it("stays open where it must", () => {
  noteGoodChat(home, T0);
  assert.equal(oldChat(home, { installed: false, keep: false, now: T0 + 99 * 86400000 }).over, false);
  assert.equal(oldChat(home, { installed: true, keep: true, now: T0 + 99 * 86400000 }).over, false);
  assert.deepEqual(at(-3), { over: false, line: MOVE_WORDS.soon });   // the clock was set back
  noteChatFailed(home, T0 + 20 * 86400000);
  assert.deepEqual(at(20), { over: false, line: "" });
  noteGoodChat(home, T0 + 21 * 86400000);
  assert.equal(at(21).over, true);
});
for (const text of ["", "{", '{"version":2}', '{"version":1,"began":"soon","failed":null}', "x".repeat(2000)]) {
  it(`takes ${text.slice(0, 20)} as no date`, () => { writeFileSync(moveFile(home), text); assert.equal(at(99).over, false); });
}
```

  And a link at `moveFile(home)`: no date, and what it leads to is unchanged after `noteGoodChat`. With `edit.js`'s made-up Mac, installed, day 15:
  - `episodes`, `behind`, `library`, `update` and `guide --json`, each with `CLAUDECODE=1` in her folder: the one line `moved` (inside the JSON reply for `--json`), code 1, and no file of the home changed but `chat-used.json`.
  - The same with `BRIMM_STUDIO_CHAT=1`; from another folder; and without `CLAUDECODE`: they run as today.
  - Day 13: `behind` says `until` before any line about the import, and only in the old chat. A git checkout: no line, no refusal, at day 99.
  - `folderCheck` is `ok` at day 15 for her folder with today's skill and with the short one, and `fail:skill` at day 13 with the short one. `studioStale` calls the same three current, current and out of date.
  - `set --claude-app keep` on day 15: today's skill is back, byte for byte, and `episodes` runs.
- [ ] **Step 2: Run** `node --test tests/chat-move.test.js tests/settings.test.js tests/health.test.js tests/studio-app-ship-js.test.js`. Expected: fail.
- [ ] **Step 3: Implement.** In `runMain` the refusal stands right after `ctx` is made and before `library`. It notes the chat (`noteChat`) first, as a refused command does today. `deps.cwd` is a test's own.
- [ ] **Step 4: Run** the four with `tests/studio.test.js`, `tests/behind-open.test.js` and `tests/edit-prompts.test.js`. Expected: pass. Commit "The two weeks, and the old chat's end (L5, part 3)".

### Task 3: The host keeps the date

**Files:** Modify `tool/chat-host.js`. Test `tests/chat-host.test.js`.

**Interfaces:** Consumes `noteGoodChat`, `noteChatFailed`, `oldChat`, `MOVE_WORDS`, `writeHerSkill`, `keepsClaudeApp`. Produces `syncOld()` on the host, which writes the skill her folder should have now. It does nothing while an update is under way (`updatingWhy`), and a throw in it is only logged, as `old-kept`.

- [ ] **Step 1: Write the failing tests** with the stand-in `claude` and a clock of the test's.
  - A `turn-end` of `done` writes `began`; one of `stopped`, `limit`, `offline` or `failed` does not. A second `done` leaves the bytes of `chat-move.json` as they were.
  - Day 14 passes while the host runs: after the next sweep her folder's `SKILL.md` is `SKILL-moved.md`'s text, and `CLAUDE.md`, `settings.json`, `script.md` and `prompts.md` are byte for byte as before.
  - Day 20, the self-test fails: the `shut` event's `words` are `CHAT_WORDS.newVersion + " " + MOVE_WORDS.wayBack`, `SKILL.md` is today's, and the old chat's `episodes` runs. The next good reply puts the short one back.
  - Each of `no-claude`, `old`, `self-test`, `signed-out`, `build`, `plugin` and `start` has the way back in its words and sets `failed`; `elsewhere`, `ended`, `changed` and `day-over` do not, and none of these four sets `failed`.
  - On a git checkout the skill is never the short one.
  - The app was closed as the two weeks ended: the host's start writes the short skill, and until then the old chat is refused all the same.
- [ ] **Step 2: Run** `node --test tests/chat-host.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement** in `heard`, `shut`, `sweep` and the host's start.
- [ ] **Step 4: Run** it with `tests/chat-move.test.js`. Expected: pass. Commit "The host keeps the day of the first good chat (L5, part 3)".

### Task 4: Which page to show

**Files:** Create `tool/chat-page.js`, `tests/chat-page.test.js`. Modify `tool/storyboard-opening.js`, `tool/edit.js` (`promptsPage`), `tool/reel-kit-commands.js`, `tool/reel-kit-style-chat.js`, `tool/chat-host.js`, `tool/chat-run.js` (`CHAT_LIMITS`), `tool/guide.js`, `tool/prompts.js`, `tool/studio-app/ship.js`. Test also `tests/edit-prompts.test.js`, `tests/edit-reelkit.test.js`, `tests/edit-reelkit-style.test.js`, `tests/guide-reel-kit.test.js`, `tests/chat-host.test.js`.

**Interfaces:**
- `chat-page.js`: `PAGE_WORDS` (keys `guideOpen`, `boardOpen`, `styleNew`, `styleNow`); `chatOf(env) → string | null`, the chat's id when `BRIMM_STUDIO_CHAT` is `"1"` and `CLAUDE_CODE_SESSION_ID` is a chat id (`scan.js` `SESSION_ID`); `showPage(home, { chat, page, now }) → boolean`; `readShow(home) → { at, chat, page } | null`.
- `storyboard-opening.js`: `stagedPage(home, folder, id) → page | null`, the page when it is in the registry, its stage is in her folder's `Storyboards`, and every file is as it was staged (`pagesIn` and `pageStill`, as they are).
- In the app's chat, after staging, each of the four commands calls `stagedPage`, then `showPage`, and says its words from `PAGE_WORDS`. When either gives nothing it refuses with the words it has today for a page that can't be made (`PAGE_NOT_MADE`, `STORYBOARD_SAY.unread`, `STYLE_SAY.notStaged`). In the old chat nothing changes. `noteShown` is called in both.

- [ ] **Step 1: Write the failing tests.**

```js
it("opens the guide beside the app's chat and prints nothing to publish", async () => {
  const { lines, code } = await run(["prompts", "page"], { BRIMM_STUDIO_CHAT: "1", CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: CHAT });
  assert.deepEqual([lines, code], [["The guide is open beside this chat."], 0]);
  assert.deepEqual(readShow(home), { at: NOW, chat: CHAT, page: "guide" });
});
it("does today's in the old chat", async () => {
  const { lines } = await run(["prompts", "page"], { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: CHAT });
  assert.match(lines[1], /^For Claude: publish it/);
  assert.equal(readShow(home), null);
});
```

  - The same pair for `prompts how "<step>"` (step's line, `guideOpen`, the card), `reelkit storyboard`, `reelkit style show` with and without a change.
  - `stagedPage` is null for a file of the stage changed by one byte, one made a link, a stage outside her folder, and an id not there.
  - The host, chat open: a new `chat-page.json` for that chat gives one `page` event with the registry's kind and title, and real `folder` and `file`. No event for: another chat's id, a page changed since, a file already there when the chat was opened, a second look at the same `at`, or garbage. The log gains `page` or `page-refused`, and no title or path.
  - `guide.js` and `prompts.js` say `boardStep`, `boardDoes` and `notesDoes`, and `git grep -n "side panel" tool/guide.js tool/prompts.js tool/prompts-page.js` finds words only in comments.
- [ ] **Step 2: Run** those files. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The host's look is one timer, there only while a chat is open.
- [ ] **Step 4: Run** them with `tests/storyboard-opening.test.js`, `tests/guide.test.js`, `tests/prompts-page.test.js` and `tests/studio-app-ship-js.test.js`. Expected: pass. Commit "Pages for the chat in the app (L5, part 3)".

### Task 5: The page beside the chat

**Files:** Create `Sources/PageRule.swift`, `Sources/PageView.swift`, `tests/studio-app-page.test.js`. Modify `Sources/Chat.swift`, `ChatModel.swift`, `ChatViews.swift`, `Library.swift` (words), `Check/main.swift`, `dev/fake-chat.mjs`, `LibraryWindow.swift` (pictures), `tests/chat-events.js`, `tests/studio-app-check.js`. Test also `tests/studio-app-chat.test.js`, `tests/studio-app-brand.test.js`, `tests/studio-app-fake-chat.test.js`.

**Interfaces:**
- `Chat.swift`: `struct ChatPageShown: Equatable { let kind, title, folder, file: String }`; `ChatEvent.page(id: String, ChatPageShown)`; `ChatState.page: ChatPageShown?`, the page of the chat shown; `mutating func closePage()`. `readChatLine` takes a page only when `folder` is a whole path with no `.` or `..` part and `file` is `folder + "/index.html"`. A page for a chat that is not the open one is dropped. It goes with `closePage()` and `deleted`.
- `PageRule.swift`: `func pageRules(folder: URL) -> String`, the content rules as JSON; `enum PageMove { case show, cut, refuse }`; `func pageMove(to: URL, folder: URL, clicked: Bool, newWindow: Bool) -> PageMove`.
- `PageView.swift`: `func pageWebView(folder: URL, done: @escaping (WKWebView?) -> Void)`, the one place such a view is made, used by the window and by the check; `struct PageView: NSViewRepresentable`; `struct PagePane: View`.

What `pageWebView` sets, all of it needed:

| Setting | Value |
|---|---|
| Rules, in this order | block `.*`; let through `^<the folder's own file URL, each regular-expression sign escaped, ending in />`; let through `^data:`. If they do not compile, `done(nil)`: no page is ever loaded without them |
| Scripts | `defaultWebpagePreferences.allowsContentJavaScript = false` |
| Storage | `websiteDataStore = .nonPersistent()` |
| Reading | `loadFileURL(file, allowingReadAccessTo: folder)`, with real paths |
| Going elsewhere | only as `pageMove` says: `show` for the page itself and its `#` places, in the main frame; `cut` for `cut.mp4` in the folder, on a click, which `NSWorkspace` opens; `refuse` for all else, a timed refresh, a frame and a form among them. A response that is not shown in the view is cancelled, so nothing downloads |
| The view | a subclass whose right-click menu is empty; `unregisterDraggedTypes()`, so a video dropped on it still takes the library's route |

`PagePane` stands at the right of `ChatThread` after a `PaneLine`: the title (`LibraryFont.heading`, one line) and "Close" (`SecondaryButtonStyle`), then the page. The thread is then 380 to 520 wide, and the page takes the rest, at least 380, so all three fit the window's 980. When `done` gives nil, the load fails or the web process ends, the pane says `pageFault`.

- [ ] **Step 1: Write the failing tests.** `studio-check` gains `page-rules`, `page-move`, `page-load <folder> <seconds>`, which builds the view with `pageWebView` in a window never shown and prints `{"loaded":bool,"title":"…","drawn":"<png path>"}`.

```js
it("loads nothing from outside its folder and runs no script", { skip: !mac }, async () => {
  // A listener on 127.0.0.1 counts connections. The page asks it for a stylesheet, an @import, a font, a background, a picture, a frame,
  // a preconnect, a timed refresh, a video and a script's picture, holds ../secret.png, and sets its title by script.
  const seen = await pageLoad(hostile, 4);
  assert.equal(seen.loaded, true);
  assert.equal(seen.title, "");
  assert.equal(connections, 0);
  assert.deepEqual(colourAt(seen.drawn, INSIDE), RED);        // the page's own picture
  assert.notDeepEqual(colourAt(seen.drawn, OUTSIDE), RED);    // the one beside its folder
});
```

  - The same in a folder named `it's (one) + é/v1`: loaded, no connection.
  - `page-move`: the page, `#beat-3` → show; `cut.mp4` clicked → cut; `cut.mp4` not clicked, `cut.mp4` in another folder, `file:///etc/hosts`, `https://claude.ai/x`, `javascript:1`, another `.html` in the folder → refuse.
  - `chat-run`: a page event for the open chat shows; for another it does not; it is gone from view in another chat and there again on coming back; closing, and deleting the chat, take it away.
  - The source of `PageView.swift` holds no `http`, `evaluateJavaScript`, `WKUserScript` or `URLSession`, and `WKWebViewConfiguration()` is in no file but it and `GuidePDF.swift`. The brand test names both new files wherever it names `ChatViews.swift`.
  - `fake-chat.mjs` scenario `page` serves a made-up storyboard of six beats from its own temp folder.
- [ ] **Step 2: Run** the four Swift test files. Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** them, build with `--fake-engine` into the scratchpad, and draw `chat-page-light.png`, `-dark.png` and `-light-small.png` (980 by 620). Read them: three columns, nothing cut, square corners, the page's own look unchanged. Drop a file on the page by hand in that build only if a tool can; else say it was not done. Commit "Storyboards and the guide beside the chat (L5, part 3)".

### Task 6: Switch it on, and tell Jason which plan

**Files:** Modify `Sources/Chat.swift`, `tool/health.js`, `tool/health-status.js`, `tool/setup/engine.js`, `tool/take-over.js`, `tool/studio-app/dev/fake-engine.mjs`. Test `tests/studio-app-chat.test.js`, `tests/health.test.js`, `tests/health-status.test.js`, `tests/fleet.test.js`, and those that pin `newChat`'s old words (`git grep "Start a new chat in Claude"`).

**Interfaces:** `let chatShipped = true`. `ADVISORY = ["design", "kit", "seat"]`, `CODES.seat = ["other"]`; a status may hold `CHECKS` with all three, with the first two, or alone, since older builds write those. `seatCheck(state) → "ok" | "fail:other" | "skipped:unknown"` in `health.js`, from `claudeState`'s `plan`: `"team"` is `ok`, any other name is `fail:other`, none or not signed in is not known.

- [ ] **Step 1: Write the failing tests.** `chat-offered` is true for a real build. A status with the plan `max` holds `seat: "fail:other"` and nowhere the word `max`, the email or the organisation; the three sets of checks pass `statusFault`, and `seat` without `kit` fails it. `fleet.js` lists `Note: seat other.`, and neither the verdict, `proves` nor `promoteOf` changes for it.
- [ ] **Step 2: Run** them. Expected: fail.
- [ ] **Step 3: Implement.** `claude auth status` is asked once for both checks.
- [ ] **Step 4: Run** them with `tests/setup-engine.test.js`, `tests/take-over-begin.test.js`, `tests/studio-app-state.test.js` and `tests/studio-app-fake-engine.test.js`. Expected: pass. Commit "Chat is on, and Studio Check says which plan (L5, part 3)".

### Task 7: The guide in brimm-operations

**Files:** in `/Users/jasonogden/Claude Code/BRIMM operations`, in a worktree of its own on `claude/studio-chat-in-app`: `docs/guide/brimm-ops-guide.html`, `app/tests/guide-card.test.js`. Its phrases stay as they are; only where she says them changes. Nothing in `app/supabase` or the app is touched.

| Line now | Becomes |
|---|---|
| 290, "Open Claude on the folder BRIMM Video Studio…" and its hint | "Open BRIMM Video Studio and choose **Chat** at the top, then **New chat**. **Talk to Claude** beside a video opens that video's chat." Hint: "Your Studio chat in the Claude app still works for two weeks after your first chat here." |
| 303, "Claude checks the setup at the start of each chat…" | "**Studio checks the setup each time a chat opens.** If it says Studio couldn't check this chat, so it is closed. Ask Jason., tell Jason. Until it works, use your Studio chat in the Claude app." |
| 422, 455, 493, "your Claude chat" | "your Studio chat" |
| 868, "Jason has a newer BRIMM Video Studio, or your Claude folder needs an update from Jason" | "Studio was updated since this chat", with "Choose **New chat**. The old one stays there to read." |
| Beside 954's table | One row, "See the guide or a storyboard": "Show me the guide", "Show me the storyboard", "It opens beside the chat." |

These lines are Jason's to approve with the words above.

- [ ] **Step 1: Write the failing test:** the guide holds no "Code tab" and no "your Claude chat", and quotes `CHAT_WORDS.shut` as Studio says it.
- [ ] **Step 2: Run** the test file. Expected: fail.
- [ ] **Step 3: Change the guide,** its version line and its date as earlier versions did, and run that repository's guide tests. Expected: pass. Commit there. No push.

It is merged with Studio's pull request. The guide's page is published again on the day the release is **promoted**, not before, since until then her laptop has no Chat.

### Task 8: The documents, the review's evidence and the pull request

- [ ] **Step 1: Documents.**
  - `docs/setup/studio-app.md`: "What the release with the chat says and checks", from the section below; the way back, with the command; `seat` beside `design` and `kit`.
  - `docs/wiki/architecture.md`: the two places of the skill, `chat-move.js`, `chat-page.js`, the page's view; `chatShipped` is on. `data-model.md`: the two files, `claudeApp`, `seat`, and that nothing is uploaded from the app's chat. `macs.md`: the Mac Studio's old chat does not end.
  - `docs/memory/gotchas.md`: `allowingReadAccessTo` does not hold a page in its folder; the content rule does. A new sign-in turns teachings from sessions off. `decisions.md`: J1 to J4 as Jason answers. `progress.md`.
  - The design: a dated note on the three points of "Where the design needed settling".
  - `README.md` and `tool/studio-app/README.md`: where she talks to Claude. `CLAUDE.md`: under "The front door", one sentence: she talks to Claude in the app's Chat, and in her folder in the Claude app until its two weeks are over.
- [ ] **Step 2: After the one review and the one fix pass,** run the whole suite once: `cd tool && node --test`. Expected: only "pending" is red.
- [ ] **Step 3: Ask Jason** for the words, J1 to J4 and the pictures. Then empty `pending`, date `status`, and run `tests/library.test.js`. Expected: pass.
- [ ] **Step 4: On his yes,** push and open the pull request. It names the lock files, says no launch agent changes, and links the brimm-operations one.

---

## The release

**What Claude tells Jason when it asks for his yes:**

> This release turns on Chat inside Studio. Nothing new runs in the background: no launch agent is added or changed. It changes the lock's files, so promoting it needs your lock pass or your word to skip it. On her laptop her old chat keeps working for two weeks after her first good chat in Studio, then sends her there.

**What is checked, by whom, in order:**

| # | Check | Who |
|---|---|---|
| 1 | The self-test on the real Claude Code, on the Mac Studio: `node tool/chat-selftest.js` says `passed`. It has never been run. It uses a made-up model, so it costs nothing. If it fails, there is no release | Claude, on his yes, since it runs the real `claude` |
| 2 | One real chat, in the app built from the merged commit, on the Mac Studio: "what's waiting?" answers; "show me the guide" opens it beside the chat; one real storyboard shows whole and its cut plays; `chat-move.json` is there | Claude, on the same yes, by operating the app. It uses his plan |
| 3 | Published to early Macs. The MacBook's status is healthy, with no `fail:chat` | Claude, by `fleet.js` |
| 4 | Her laptop is on the Team account (step 2 below) | Jason |
| 5 | Promoted, with `--lock-checked` on his word. Then the guide is published again | Claude, on his yes |
| 6 | Within a day, her laptop's status is healthy with no `seat` note | Claude, by `fleet.js` |

**If the new chat fails for her:** nothing to do at first, since the old chat works again by itself. If Studio can't tell that it failed (its chat never starts at all), Jason runs this on her laptop:

```
"/Applications/BRIMM Video Studio.app/Contents/Resources/node/bin/node" "/Applications/BRIMM Video Studio.app/Contents/Resources/Studio/tool/settings.js" set --claude-app keep
```

`--claude-app timed` ends it. The whole release is undone as any other: the last good commit is released again as the next build, and its set-up writes today's folder back.

**The Mac Studio:** once merged, the live checkout is pulled on Jason's yes and her folder there is written again, as after any change to the skill. Its app's copy is replaced only for check 2.

## Jason's steps by hand

They go on the by-hand page. Everything else is Claude's.

1. **Answer J1 to J5,** with the pictures.
2. **Once, at Sallie's laptop, before the promotion.** In Terminal, paste: `claude auth status --json | plutil -extract subscriptionType raw -o - -`. It prints the plan's name and nothing else. If it says `team`, that is all. If not, run `claude auth login`, and she signs in with the Team account in the browser. A person is needed because of that sign-in. If teachings from sessions are on there, a new account turns them off until the training check is done again on it (`settings.js sessions --teachings on`).
3. **Say yes** to the merge, checks 1 and 2, the release, and the promotion with or without the lock pass.

4. **Look once** at the Team's settings, if it has not been done: usage past the plan's limit stays off (the design's default 6). Only an owner of the Team can see it.

## Done when

- In the app's chat every row of the skill works with no artifact, and nothing is uploaded.
- A page that tries ten ways out makes no connection, runs no script and shows no file from outside its folder.
- On a made-up installed Mac the old chat works on day 13, does nothing on day 14, works again after a failure or with `keep`, and never ends on a checkout.
- Her folder's words before the end are today's, but for one sentence.
- The suite is green, `pending` is empty, and both pull requests are ready to merge together.

## Not verified

- The real `claude` was not run: that it hands `BRIMM_STUDIO_CHAT` and its chat's id to the commands it runs, and that the self-test passes. Checks 1 and 2 look.
- That a Team account's plan reads exactly `team`. No example of one is in the repository; the tests' accounts say `max`.
- What plan her laptop is on, whether teachings are on there, and whether `claude` is on its Terminal's path.
- A real storyboard was not opened, since they are in folders this plan could not look in. That it needs no script rests on ruling M9.
- The page's view was tried in a small program of its own, not in the app: that its rules, the empty menu and the dropped file behave the same inside SwiftUI is for Task 5. The cut's play button showed with scripts off, but playing it was not tried.
- The brimm-operations lines are cited at its commit `5cfeff2`, and may move.

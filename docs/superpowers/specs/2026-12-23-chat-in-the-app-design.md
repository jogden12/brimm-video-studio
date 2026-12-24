# L5: her chat in the app. Design and threat model

23 Dec 2026. Approved by Jason in chat the same evening, with all six defaults of section 7. Its words, and every push, merge and release, still ask him.

Drawn from the one-app plan of 15 Dec, the library design (`2026-12-16-library-window-design.md`), Anthropic's reply (`docs/research/2026-12-23-anthropic-on-the-chat-in-the-app.md`), and a trial on the Mac Studio on 23 Dec: the real `claude` 2.1.354 against a stand-in model, then once on Jason's own account with made-up words. "Proven" below means seen in that trial.

## 1. What this is

Sallie talks to Claude inside BRIMM Video Studio's window, beside her library, and no longer needs the Claude app for her videos. The chat does what her Studio chat does today, under the same lock, on her own seat of the Team plan.

**Why:** "One app means one app" (Jason, 15 Dec).

**Goals**
- Every sentence in "What can I say?" works as it does today.
- Her answer cards are real buttons, and only her click answers them.
- The lock is at least as strong as today's, and is checked at every start.
- A chat never shows a client's name in a title or a list.

**Not in this step:** the progress file and Zoom (L6, L7), the join with BRIMM Ops (L8), the open lock and its sandbox, pictures or files attached to a message, and voice.

**It has failed if** the chat can post, send, delete or edit anything on its own; if a session's words leave the Mac by a new way; or if a video step she can do today can't be done.

## 2. Decided by Jason

| When | What |
|---|---|
| 15 Dec | The chat moves into Studio's window, on her own plan, through the unmodified `claude` program she is signed in to |
| 23 Dec | A native chat, drawn by Studio, not a terminal view |
| 23 Dec | Chats are kept 30 days; one that touched a client session can be reopened only on its own day |
| 23 Dec | Two weeks' overlap with the Claude app, then a Studio chat there sends her to Studio |
| 23 Dec | Go ahead on Anthropic's reply, with a way to change to an API key |

## 3. Approaches

| | For | Against |
|---|---|---|
| **Native chat over `claude -p`** (chosen) | Reads as part of the app; real buttons; the app sees who answered a card and which settings are live | Rests on messages with no published specification; more to build |
| A terminal view of the ordinary program | Much less to build; draws its own cards | Weak accessibility; needs nearly the same start and checks |
| Stay in the Claude app | Nothing to build | Not one app |

## 4. What she sees

The title bar's middle gets **Library | Chat**.

```
 BRIMM Video Studio      [ Library | Chat ]        Find a video
 ───────────────────────────────────────────────────────────────
 New chat              │ Claude  What kind of video is this?
                       │         [ Main video ] [ Reel ] [ Session ]
 Spring offer          │         [ Something else… ]
 Session, 8 Dec        │
 Chat, 14 Dec 10:05    │ You     It's a Reel.
                       │ ┌──────────────────────────────┐
 Hide chats            │ │ Message                      │ Send
                       │ └──────────────────────────────┘ Stop
```

- **The list** holds her chats, newest first. A chat about one video has the library's name for it (`library.js` `nameOf`, so a session has only its label). Any other is "Chat, 14 Dec 10:05". No title or preview is taken from what was said.
- **One chat for each video.** The library's Talk to Claude button opens that video's chat, or starts it, with today's sentence already in the message box. She presses Send. Nothing is ever sent for her.
- **Cards** are drawn as buttons with their descriptions. "Something else…" takes typed words. An open card waits as long as she likes, and has no default and no timer.
- **While Claude works** a line says so, and Stop ends it. After 20 seconds with nothing new it says it is still waiting.
- **Claude's text** is drawn as plain paragraphs, lists, tables and code. Links are shown as text she can click, which opens her browser. No image or preview is ever fetched.
- **A turn she didn't start** (a background job ended) appears with a small line that says why.
- **Hide chats** puts the list away, for when she shares her screen.
- **Closing the window** while Claude is answering asks first. An update waits until the reply ends.

**Pages.** Storyboards, style boards and her guide open in a view in the app, from the pages Studio already makes on disk. The tool that publishes them as private web pages today was not offered to the program in this mode, even when asked for (proven, on Jason's account). Nothing of hers is then uploaded for this.

## 5. How it is built

**`tool/chat-host.js`**, one Node script, started only by the app through `LineChild` as `add.js` and the file scripts are, owns everything about `claude`: the start, the checks, the messages, the cards, the stop, the records and the deletion. The Swift side draws what it is told and sends back clicks and typed words. This keeps the dangerous part in code that `node --test` covers, and when the app goes away the script sees its pipe close and ends `claude` itself. Killing the app alone would leave `claude` running commands (proven).

One `claude` runs at a time. Opening another chat ends the idle one and carries the other on with `--resume`.

### The start

Working folder: exactly `~/BRIMM Video Studio`. The program: the link named `claude`, found by one finder that all of Studio then uses.

    claude --print --input-format stream-json --output-format stream-json
      --verbose --include-partial-messages --include-hook-events
      --permission-prompt-tool stdio
      --setting-sources ""
      --settings '<the whole lock, as JSON>'
      --strict-mcp-config
      --plugin-dir <Studio's own folder with the brimm-edit skill>
      --append-system-prompt-file <Studio's own CLAUDE.md>
      --session-id <new id>    (or --resume <id>)

This line was run whole on Jason's account: the sign-in held, no connector and none of his settings came in, a card came and was answered, `ls` was refused by the guard, and the chat carried on after a restart with what it had been told.

- **The lock** is today's strict `settingsOf`, plus: refuse messages from other chats; no auto memory; no shell lines in skills; no claude.ai connectors; the program's built-in plugins off; a fixed `PATH` and an empty `NODE_OPTIONS`; a `SessionStart` line; and a deny for each tool only the guard stops today (Task, Workflow, the Cron tools, ScheduleWakeup, the plan and worktree tools, ListAgents, ReportFindings).
- **The environment** is built from nothing: HOME, USER, LOGNAME, LANG, SHELL, TMPDIR, a fixed PATH, and the switches for `@` files, memory, updates, feedback and usage events. No `ANTHROPIC_` name is ever passed.
- **The lock, the guard, the skill and the rules come from Studio's own files**, never from her folder. On the laptops those are inside the signed app; on the Mac Studio, in the live checkout.

### The checks, before her first message can be sent

1. The `claude` program is signed by Anthropic and is at least version 2.1.354.
2. This version has passed the self-test on this Mac (below).
3. Studio's guard, skill and rules match the build.
4. `claude auth status` says the sign-in is by claude.ai.
5. No other `claude` has this chat open.
6. The `SessionStart` line came, and `get_settings` shows exactly the lock that was passed and nothing else.

After each message, the program's own report must show her folder, the mode `default`, no connector, and only Studio's plugin beside the built-in ones. If any check fails, `claude` is ended, the message box is shut, and one line says to ask Jason. There is no "carry on anyway".

**The self-test.** Claude Code updates itself often: five times from 18 to 23 Dec. Accepting only versions Jason has tried would stop her chat every few days, and accepting any would trust messages nobody promised to keep. So the first time Studio meets a version, it runs it for some seconds against a stand-in model on her own Mac, as the trial did: one refused command, one card, one stop. A version that passes is remembered. One that fails is not used, and the status file says so to Jason. No account and no words of hers are involved.

### Cards

A card is drawn only from the program's own request on the pipe (`can_use_tool` for `AskUserQuestion`), never from Claude's text. The answer goes back by the request's id, with what she clicked and nothing added. Every other request is refused. The host never sends `updatedPermissions`: in the trial it could rewrite the settings file and turn Auto on. When `claude` ends, open cards are dropped and an old click is never sent again.

Studio's own consent dialogs (`dialog.js`) are unchanged, and consent is still recorded outside the chat.

### Stop, end, delete

- **Stop** interrupts and empties what was waiting. A background job has its own stop.
- **End** (quit, another chat, an update): interrupt, then SIGINT, SIGTERM, SIGKILL. After a crash, the next start first looks for the program it recorded, and ends it.
- **After a Studio update** a chat is not carried on, because a resumed chat keeps its first rules (proven). She can read it, and starts a new one.
- **Deleting** removes the transcript, the folder beside it and the chat's temporary folder. It runs when she deletes a chat, after 30 days, and on the day after for a chat that `held.js` has marked as holding a session's words. Studio's records, consents and approved principles are kept elsewhere and are not touched.

### What changes elsewhere

- **The guard** (a lock file): allows Read of the skill's own files in Studio's folder; allows the skill under its new name `studio:brimm-edit`; and calls `/usr/bin/dirname` by its full path.
- **`busy.js` and the update gates** count a reply under way.
- **The training gate** is not loosened. It asks the same `claude` that the chat uses, so the two can't differ.
- **Her sentences in the window** say to use Chat, not "paste it into your Studio chat".
- **The overlap.** The first good chat on a Mac writes the date. Fourteen days later, `writeStudio` puts a short skill in her folder that says to use Chat in Studio. One setting, for Jason, brings the old way back.
- **BRIMM Ops' guide** quotes about sixty of her phrases. They stay the same; only where she says them changes, in step with that repository.

**Note, 23 Dec 2026, from part 3's build** (`../plans/2026-12-23-chat-in-the-app-3-move.md`, "Where the design needed settling"):

- **The overlap.** `writeStudio` runs only at a set-up, so it cannot act on the day. The chat's host writes her folder's skill again when it starts and each hour. A skill reaches only chats started after it, so the stop is also in `edit.js`, which every Studio command goes through.
- **What counts as the new chat failing.** A chat shut or faulted, a reply that finds Claude signed out, a second reply in a row that could not be finished, and a chat that could not start, which the app notes itself. While one stands the chat in the Claude app is as before, and before the first good reply it says nothing of Studio's chat (part 3 plan, M17 to M19).
- **The page beside the chat.** `loadFileURL(_:allowingReadAccessTo:)` does not keep a page inside its folder: tried with a made-up page, it drew a picture from the folder beside its own. A content rule that lets through only the page's own folder does. Scripts are off.
- **Her notes on a storyboard.** They were the web page's own comments, which a page in the app cannot take. She says them in the chat; "open it in my browser" still opens Reel Kit's own page with its note boxes.

### If Anthropic objects: an API key

Everything about signing in is in one function. A setting, off by default, makes it use a key that Jason puts into the Mac's Keychain himself. Studio never shows, logs or copies it. It is billed by use. Turning it on needs Jason's yes, a change to CLAUDE.md's one-secret rule, and a fresh look at the training gate.

## 6. Threat model

**What is protected:** a session's words and a client's name; her videos and records; her accounts and connectors, the scheduler above all; her consent.

**Not defended against:** somebody with her Mac's password, or a program already running as her. Either can change any file of hers, with or without Studio.

| Threat | What stops it | What is left |
|---|---|---|
| Words in a video, a title or a file name tell Claude to act | It can run only `edit.js`, and read only the skill and its own saved output. The gate still holds back a session's words | It could run an `edit.js` command she didn't ask for. As today, consent needs her click |
| A settings, plugin, hook or memory file changed on her Mac turns the guard off or answers for her | None is read: empty source list, the lock passed whole, strict connectors. Held against every plant at once (proven) | Studio's own files, which the signature and check 3 cover |
| Her connectors or scheduler are reached | Switched off in the lock, denied by name, refused by the guard. None appeared on Jason's account (proven) | Her Team account is seen first on her laptop, by the same check, before her first message |
| The guard doesn't run and nothing says so | Checks 2 and 6, and the program's report after each message | A new version could change what those lines mean. The self-test is there for that |
| Something else answers a card | Drawn and answered by request id. The program's record of who answered must say it was the user, or the chat ends | None known |
| `@` or `/` in her words opens a file or runs a command | Both are sent as plain words (proven) | None known |
| Another chat on the Mac writes into hers | Refused in the lock | None known |
| A session is read on an account that trains | The training gate, with the chat's own program. Team chats are not used for training by default | The setting itself can't be read by a program |
| A client's name is seen on a shared screen | Label-only titles, no previews, Hide chats | The open chat shows what was said in it |
| A page or picture in Claude's text calls out to the web | Nothing is fetched. A link opens only on her click | None known |
| `claude` keeps working after the app is gone | The host ends it; the next start looks for a leftover | If both are killed at once, it can finish a command it had begun |
| An update lands in the middle of a reply | Updates and quits wait or ask | None known |
| Two chats work on one video during the overlap | `edit.js`'s own locks, as today | Mixed-up conversations for two weeks |
| The app's own code loosens the lock by mistake | Tests hold the start line, the environment and "never `updatedPermissions`" word for word. The host's files join the lock files, so a change asks for the lock pass | A mistake in the tests themselves |

**One gap in her folder today.** If her own Claude settings turned hooks off, or changed `PATH`, a command the guard refuses would run in the Claude app. Nobody has done this, and it takes a change made on her Mac by hand. The new chat closes it. It stays open in the old way until the overlap ends.

## 7. Decisions for Jason

| # | Question | Default |
|---|---|---|
| 1 | What happens when Claude Code updates itself? | The self-test above. The other choice, only versions you have tried, would stop her chat every few days. |
| 2 | May the chat be on screen while she shares it? | Yes, with label-only titles, no previews and Hide chats. |
| 3 | Do storyboards and her guide open in the app, and not as private web pages? | Yes. |
| 4 | Pictures or files dropped on the chat? | Not in this step. A video dropped there goes to Add videos. |
| 5 | Rules in the Team's Managed settings? | None for now. They would reach every chat of everyone on the Team, yours too. The lock holds without them. |
| 6 | Paid usage past the plan's limit? | Off, so that the limit is a stop and never a bill. You set it in the Team's settings. |

## 8. Building it

Three pull requests, in order. Each has a failing test first, one build, one review, a fix pass if needed and one run of the whole suite.

1. **The host.** `chat-host.js`, the start, the checks, the self-test, the guard's changes, ending and deleting. Nothing shows in the window.
2. **The window.** Library | Chat, the list, messages, cards, Stop, and the library's buttons.
3. **The move.** Pages in the app, the overlap, her skill's words, her guide, the documents.

Tests use a stand-in for `claude` and never the real one (CLAUDE.md). The self-test runs the real one only on an installed Mac, against its own stand-in model.

**Before it reaches Sallie's laptop:** her `claude` must be signed in to the Team account, which nobody has checked. Every new line she reads comes to Jason for approval before a push. The release changes lock files, so its promotion needs the lock pass or his word to skip it.

## 9. Known risks

- **Anthropic's reply is not a full yes.** It did not settle a chat the app draws, or turning off connectors. Section 5's API key is the way out.
- **The messages on the pipe have no published specification.** The self-test finds a break. It can't mend one: her chat would be shut until a Studio release, and the Claude app would be her way through during the overlap.
- **Not seen:** a real plan limit, an expired sign-in in mid-chat, a Mac that sleeps during a reply, a lost network, and what macOS calls the program when it asks about a folder. Each ends in a plain line and a chat she can carry on, but the real replies will be learned in use.

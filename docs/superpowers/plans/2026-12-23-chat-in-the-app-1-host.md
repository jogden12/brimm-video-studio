# L5, part 1: the host for her chat in the app. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. One builder, one independent review, one fix pass, the whole suite once.

**Goal:** One Node script, `tool/chat-host.js`, that the app can start to run Sallie's chat over the `claude` program: it checks everything before her first message, passes words and cards both ways, stops, ends, resumes and deletes chats, and tests each new Claude Code version by itself. Nothing shows in the window yet.

**Architecture:** The host is a small set of leaf modules: the program (`claude-at.js`), the lock (`chat-lock.js`), one running `claude` (`chat-claude.js`), the self-test (`chat-selftest.js`, `chat-model.js`), the records (`chat-run.js`, `chat-store.js`), and the entry with its line protocol (`chat-host.js`). Her chat and the self-test start `claude` through the same code, so the self-test proves what the chat uses. None of them imports `edit.js`, `library.js` or `app-only.js`.

**Tech Stack:** Node 22 or later, `node:test`, no npm packages. No Swift in this part.

**Spec:** `docs/superpowers/specs/2026-12-23-chat-in-the-app-design.md` (the authority; sections 5, 6 and 8). Wire facts: `.superpowers/l5-trial/report.md` and `run.mjs` (git-ignored, in this worktree). Code is cited at `81dec713`; run `git grep` for a name if lines have moved.

## Global Constraints

- Work only in this worktree, on `claude/library-l5`. Never read a `.env` file, a credential or a token. Nothing is pushed, merged, installed or released, and no launch agent is added or changed.
- A failing test first for each task. Plain JavaScript, no packages.
- **No test calls the real `claude`, the HyperFrames app or HeyGen,** and no test reads this Mac's own process table, home, temp folder or `~/Library`. Each gets a made-up home under the system's temp folder, a stand-in `ps`, and a stand-in `kill` where the pid is not a child it started. **The builder never runs `chat-selftest.js` or `chat-host.js` by hand against this Mac's `claude`.** Beware a backticked command name in a shell commit message: write commit messages from a quoted heredoc.
- Studio never posts. The host makes no network call of its own; the self-test's stand-in model listens on `127.0.0.1` alone.
- No `ANTHROPIC_` name is ever passed to her chat's `claude`. The host never sends `updatedPermissions`.
- A sign-in is read as two facts only, `loggedIn` and `authMethod`. The rest of `claude auth status` (an email and an organisation are in it) is never kept, printed, logged or put in an error.
- No message, title, file name, person's name, path or `claude` output is logged or put in a status file.
- Words she reads are in the table below and nowhere else.
- Each commit ends with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`, or the builder's own model line.

## Rulings

What the design left open, settled with the smallest safe choice.

| # | Ruling | Cost if wrong |
|---|---|---|
| R1 | **The skill folder is a fresh copy.** The skill's files are templates (`{{NODE}}`, `{{CHECKOUT}}`), and the signed app can't be written to. So each start writes the three filled files and a `plugin.json` into a private folder (mode 700) and checks them byte for byte, then again before each message. The rules file needs no filling, so it is passed straight from Studio's folder | Something already running as her could change the copy between two checks. The design does not defend against that. The guard and lock are not in the copy |
| R2 | **One finder, one order:** node's own folder, the `PATH` it is given, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`. It is today's `findPrograms` order. The host passes the chat's fixed `PATH`, so the training gate, run inside the chat, finds the same file | A Mac with two copies uses Homebrew's, even when the other is newer |
| R3 | **"Studio was updated" means** a new build number in the app, and a new commit on a git checkout | On the Mac Studio every pull ends old chats, even a change to a document. They stay readable |
| R4 | **"Match the build"** is `codesign --verify --strict` on the app; on a git checkout, no tracked file under `tool/` changed | A new, untracked file in the live checkout is not seen. A builder's edit there shuts her chat until it is undone, which is right |
| R5 | Checks 1 to 3 are kept for as long as the host runs and the program's file (real path, inode, size, time) is the same. Sign-in, check 5 and check 6 are made at every start | A change to Studio's own files while the app is open shows at the next launch |
| R6 | **A pass is kept for a Claude Code version and a Studio build together** | One more self-test, some seconds, after each Studio update |
| R7 | **A version counts as failed only when its newest two self-tests with that build both failed.** One that ran out of time is not kept. (Changed by part 1's review.) | One unlucky run costs one more self-test; a fault that comes twice in a row keeps the chat shut until Claude Code or Studio updates |
| R8 | The status file gets it as `claude: "fail:chat"`. It is an existing check, so no schema change | A failed version holds a release's promotion back, as any failed check does. `--without-canary` is the way past |
| R9 | **`TMPDIR` stays the Mac's own;** only `CLAUDE_CODE_TMPDIR` is private to the run. `edit.js` starts jobs that outlive the chat, and import locks live in `TMPDIR` | None found |
| R10 | The run's private folder is `/private/tmp/claude-<uid>/c??????`, removed when `claude` ends. Claude Code keeps its own temp folder only up to 44 bytes, so it must be short | A background command's saved output is gone after the chat ends |
| R11 | **Titles are not kept.** The host keeps the video's id; the window (part 2) gets the name from the library each time | A chat whose video is gone reads as "Chat, 14 Dec 10:05" |
| R12 | A chat gets a record at her first message, not when it is opened | None |
| R13 | 30 days are counted from the chat's last message | A chat in steady use never expires |
| R14 | A chat that held a session's words is marked with the local day it was first seen to. If `held.js` can't tell, it counts as held | A chat is deleted a day later when it needn't be |
| R15 | Only `Task`/`Agent`, `Workflow`, the Cron, plan and worktree tools, `ScheduleWakeup`, `ListAgents` and `ReportFindings` are added to the deny list. A tool a later version adds is stopped by the guard, as today | None: the guard refuses what it doesn't know |
| R16 | A 401 is given two tries, then the reply is stopped and she is told. Left alone, the program tries for three minutes | A sign-in that would have mended on the third try needs a second message |
| R17 | Only the host's new files join the lock files, not everything they import (`busy.js`, `detached.js`) | A change to one of those doesn't ask for a lock pass |
| R18 | The host refuses to open another chat while a reply is under way; the window asks her first (part 2) | None |
| R19 | The API key: only the seam. All of signing in is `signInOf`, which today knows one way. No setting, no key code | Turning it on later is a small change of its own, as the design says |
| R20 | A chat always uses the strict lock. A test holds `OPEN_LOCK_CLAUDE` at `null`, so naming one makes somebody look here | None today |

## For Jason

Each has a default, which the plan is written to.

1. **May the finished self-test be run once against the real `claude` on the Mac Studio, before the merge?** It uses a stand-in model, a made-up home and no account, as today's trial did. The tests can't do it, by your rule. Without it, nothing shows that this code and the real program agree. **I recommend yes. Default: it is not run until you say so, and the pull request says it is unproven.**
2. **A session chat is deleted the first time Studio is open after its day, not at midnight by itself.** If she doesn't open Studio for a week, the file stays on her Mac that week, though it can't be opened. **Default: leave it so.** The other choice is a line in the upkeep job, which already runs while the app is closed.
3. **The words below.** All are new. **Default: as drafted, marked pending.**

## Words

These go in `CHAT_WORDS` (`chat-host.js`) and `CHAT_ANSWERING` (`busy.js`), and into `library-words.json` as a new section `chat`, a list, each also in `pending`.

| Key | Line |
|---|---|
| `checking` | "Getting Claude ready…" |
| `testing` | "Claude was updated. Studio is checking the new version, which takes a minute or so." |
| `answering` | "Claude is answering…" |
| `quiet` | "Still waiting for Claude…" |
| `next` | "Claude will read this next." |
| `job` | "A background job ended, so Claude went on." |
| `stopped` | "Stopped." (approved already; not pending) |
| `limitAt` | "You've reached your plan's limit. Try again after <time>." |
| `limit` | "You've reached your plan's limit. Try again later." |
| `offline` | "Claude couldn't be reached. Check the internet, then try again." |
| `failed` | "Claude couldn't finish that. Try again." |
| `noClaude` | "Claude isn't on this Mac. Ask Jason." |
| `old` | "Claude on this Mac is too old for this chat. Ask Jason." |
| `signedOut` | "Claude isn't signed in on this Mac. Ask Jason." |
| `newVersion` | "Claude was updated, and the new version didn't pass Studio's check. Ask Jason." |
| `changed` | "Claude was just updated. Open this chat again." |
| `shut` | "Studio couldn't check this chat, so it is closed. Ask Jason." |
| `elsewhere` | "This chat is open somewhere else on this Mac. Close it there, then try again." |
| `second` | "Chat is already open in another copy of Studio." |
| `ended` | "Claude stopped. Open this chat again to go on." |
| `before` | "Studio was updated since this chat. You can read it here. Start a new chat to go on." |
| `busy` | "Claude is still answering. Stop it first, or wait." |
| `gone` | "That chat isn't here any more." |
| `unread` | "That chat couldn't be read. Ask Jason." |
| `kept` | "That chat couldn't be deleted. Ask Jason." |
| `long` | "That message is too long. Send it in parts." |
| `CHAT_ANSWERING` | "Claude is answering in Studio's chat." |

`<time>` is `3:37 PM` in local time, with the day before it (`24 Dec 3:37 PM`) when it isn't today. An update under way says `busy.js`'s own line (`updatingWhy`).

## The start

`cwd` is `realpathSync.native(studioFolder(home))`, and the program is the link named `claude`, started by that path (`claude.exe`, where Homebrew's link leads, is never found by `chain.js`). `--print` comes first, never `-p`, for the same reason. In this order:

```
claude --print --input-format stream-json --output-format stream-json
  --verbose --include-partial-messages --include-hook-events
  --permission-prompt-tool stdio --setting-sources "" --settings <lock as JSON>
  --strict-mcp-config --plugin-dir <skill folder>
  --append-system-prompt-file <checkout>/tool/studio/CLAUDE.md
  --session-id <new id>        (or --resume <id>)
```

**The lock** is `settingsOf({ checkout, node, folder })` with:

```js
permissions.deny  += ["Task", "Agent", "Workflow", "CronCreate", "CronDelete", "CronList", "ScheduleWakeup", "EnterPlanMode",
                      "ExitPlanMode", "EnterWorktree", "ExitWorktree", "ListAgents", "ReportFindings"]
env               += { NODE_OPTIONS: "", PATH: "/usr/bin:/bin:/usr/sbin:/sbin" }
hooks.PreToolUse[0].hooks[0].args = [<guard.sh>, node, folder, <skill folder>]
hooks.SessionStart = [{ hooks: [{ type: "command", command: "/bin/sh", args: ["-c", "echo LOCK-LIVE"] }] }]
crossSessionInbound: "refuse", autoMemoryEnabled: false, disableSkillShellExecution: true, disableClaudeAiConnectors: true
enabledPlugins: { "cc-plugin-<n>@builtin": false }   // agents-md, privacy, plugin-authoring, flag-gate, flag, verbs
```

**The environment**, whole: `HOME` (the program's home, `programHome`), `USER` and `LOGNAME` (from the host's, else the account's login name: the keychain is keyed on them), `LANG=en_US.UTF-8`, `SHELL=/bin/zsh`, `TMPDIR` (`os.tmpdir()`), `PATH` as above, `CLAUDE_CODE_TMPDIR=<run folder>`, and `"1"` for `CLAUDE_CODE_DISABLE_FILE_MENTIONS`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` and `DISABLE_AUTOUPDATER`. Its stderr is ignored, unread.

`DISABLE_AUTOUPDATER` stops only this process updating the program; her Claude Code still updates itself elsewhere.

## The checks

Made in this order at each `open`. The first that fails ends what was started, says one `shut` line and leaves the host running. There is no way on from it but another `open`.

| Step | Passes when | Code | Words |
|---|---|---|---|
| Update | `updatingWhy({ home, now })` is "" | `updating` | its own |
| 1 | the finder gives a file | `no-claude` | `noClaude` |
| 1 | `codesign --verify --strict -R='anchor apple generic and certificate leaf[subject.OU] = "Q6L2SF6YDW"' <real path>` exits 0 | `unsigned` | `shut` |
| 1 | `claude --version` is 2.1.354 or later | `old` | `old` |
| 3 | R4 | `build` | `shut` |
| 2 | a kept pass, or the self-test passes now (`testing` is said) | `self-test` | `newVersion` |
| 4 | `claude --setting-sources "" auth status --json` says `loggedIn: true` | `signed-out` | `signedOut` |
| 4 | and `authMethod: "claude.ai"` | `sign-in` | `shut` |
| 5 | no process has the chat's id in its arguments, and the process table can be read | `elsewhere`; `untold` | `elsewhere`; `shut` |
| start | her folder is a real folder; the skill folder, run folder and run record are written; the program starts | `folder`, `plugin`, `record`, `start` | `shut` |
| 6 | a `system/hook_response` for `SessionStart` with `outcome: "success"` and `stdout` `LOCK-LIVE\n` | `session-start` | `shut` |
| 6 | `get_settings`: `errors` absent or empty; `sources` holds one entry, `flagSettings`; its `settings` and `effective` each deep-equal the lock | `settings` | `shut` |

Check 3 comes before 2, since the self-test runs Studio's own guard.

**After each message.** `system/init` comes at the start of every turn, before the model answers. It must have: this chat's `session_id`; `cwd` her folder by real path; `permissionMode` `default`; `mcp_servers` `[]`; `apiKeySource` `"none"`; `plugins` one `studio@inline` whose `path` is the skill folder and otherwise only sources ending `@builtin`; no `Edit`, `Write`, `NotebookEdit`, `WebFetch`, `WebSearch` or `mcp__…` in `tools`. Else `report`, `shut`. Another `claude_code_version` than was checked is `changed`, `changed`. The skill folder is looked at again before each message is written (`plugin`, `shut`).

**Later faults,** each ending `claude`: `card-source` (`shut`), `ended` (`ended`: `claude` went by itself).

## Time limits

`CHAT_LIMITS` in `chat-claude.js`, frozen, in ms; tests give shorter ones. All waits are bounded by the clock.

| Name | ms | For |
|---|---|---|
| `version`, `git` | 10000 | `claude --version`; `git status`, `git rev-parse` |
| `sign`, `auth` | 30000 | `codesign` on `claude`; `auth status` |
| `app` | 60000 | `codesign` on the app |
| `ready` | 15000 | check 6, from the start |
| `quiet` | 20000 | nothing new in a turn, with no card open: `quiet` is said once, until something comes |
| `stop` | 10000 | a Stop with no `result`: `claude` is ended |
| `endInterrupt`, `endInt`, `endTerm`, `endKill` | 3000, 5000, 5000, 2000 | each step of an end |
| `selfTest` | 90000 | the whole self-test |
| `other` | 15000 | waiting for an earlier host that is ending |
| `sweep` | 3600000 | between looks for chats to delete |

## The line protocol

As `add.js` has it: JSON, one object a line, over stdin and stdout. Every line, both ways, has `"chat": 1`. `id` is a chat's id. Stdin closing, `SIGTERM` or `SIGINT` means `end`.

**From the app** (`do`):

| Request | |
|---|---|
| `{do:"list"}` | gives `chats` |
| `{do:"open"}` | a new chat about no one video |
| `{do:"open", video:"<library id>"}` | that video's newest chat that can go on, else a new one |
| `{do:"open", id}` | that chat |
| `{do:"say", id, message:"<uuid>", words}` | `words` not blank, at most 100000 characters |
| `{do:"answer", id, card, answers:[…]}` | one entry a question, in order: `{picked:["<label>", …]}` or `{typed:"<words>"}` |
| `{do:"dismiss", id, card}` | the card closed with no answer |
| `{do:"stop", id}` | |
| `{do:"stop-job", id, job}` | |
| `{do:"read", id}` | gives `history`; starts nothing |
| `{do:"delete", id}` | |
| `{do:"end"}` | |
| `{do:"page-shown", id, at, shown}` | the window's word on a `page` it was given: `at` as the event had it, `shown` true or false (part 3) |

**From the host** (`event`):

| Event | |
|---|---|
| `ready` | `chats` as below. The first line, once it holds the lock and has swept |
| `chats` | `chats: [{ id, video, started, last, open, goes, held }]`, newest `last` first. Times are ISO. `goes`: it can be carried on. `held`: it is deleted tomorrow |
| `checking` | `id`, `words`: `checking` or `testing` |
| `opened` | `id`, `video`, `resumed` |
| `shut` | `id`, `code`, `words`. Its `claude` has ended |
| `turn` | `id`, `by: "her" \| "job"`, `words`: `answering`, or `job` |
| `quiet` | `id`, `words` |
| `message` | `id`, `message`, `state: "next" \| "read" \| "dropped"`, `words` (`next` only). `dropped`: Stop threw it out, so the window can give her words back |
| `text` | `id`, `block`, `add`: more of Claude's words |
| `text-whole` | `id`, `block`, `text`: the block as it ended, in place of what was added |
| `text-gone` | `id`, `block`: a half reply the program took back |
| `card` | `id`, `card`, `questions: [{ question, header, options: [{ label, description }], many }]` |
| `card-gone` | `id`, `card` |
| `jobs` | `id`, `jobs: ["<task id>", …]` |
| `turn-end` | `id`, `code: "done" \| "stopped" \| "limit" \| "signed-out" \| "offline" \| "failed"`, `words` ("" for `done`) |
| `page` | `id`, `at`, `kind: "guide" \| "storyboard" \| "style-board"`, `title`, `folder`, `file`: a page a command of the open chat asked to show beside it, once for each asking (part 3) |
| `history` | `id`, `messages: [{ by: "her" \| "claude" \| "card", at, text }]`, `more`: the newest 500 |
| `deleted` | `id` |
| `wrong` | `do`, `id`, `code`, `words`, and for a refused `say` its `message`: a request it did not do. Codes: `request` (`words` ""), `long`, `busy`, `gone`, `before`, `unread`, `kept`, `not-open` (`words` ""), `day-over` (a `say`, an `open` or a `read` of a chat whose day is past: no words of it are given). A sweep says, for each chat it deletes, `shut` `day-over` first if the chat held a session's words, then `deleted`, and `chats` once after them |
| `ended` | `code: "asked" \| "second" \| "fault"`, `words`. The last line |

**Exit codes**, as `app-only.js`: 0 once `ended` is said; 1 on a fault that says nothing; 2, with nothing printed and stdin unread, under Claude, when the process table can't be read, for a home that isn't usable, or with any argument.

## The files it keeps

All beside `settings.json` in Studio's support folder, mode 600, written to a name beside and renamed.

- `chats.json`: `{ version: 1, chats: [{ id, video, started, last, build, heldDay }] }`. `video` and `heldDay` may be `null`; `heldDay` is `YYYY-MM-DD`, local. Unreadable, it is left where it is and the host says `ended`, `fault`.
- `chat-run.json`: `{ version: 1, host: { pid, start }, claude: { pid, start }, chat, folder, answering }`, `folder` the run's private one. There only while a `claude` is.
- `chat-claude.json`: `{ version: 1, tried: [{ claude, build, result: "passed" | "failed", code, at }] }`, the newest ten.
- `chat.lock`: one host at a time (`detached.js` `takeEpisodeLock`).
- `~/Library/Logs/brimm-video-chat.log`: one line a happening, `<ISO time> <code> key=value …`. The keys are a closed list, `chat`, `claude`, `build`, `ms`, `by`, `n`; a value that isn't an id, a version, a build or a whole number is written `?`. Over 512 KB at a start, it is renamed `.1` over the last. Logged: start, each check's code, opened, turn and turn-end codes, a request it refused (`refused-request`), card asked and answered (no words), stop, each step of an end, deletions, the self-test's result.

## Review Focus

1. **A new chat, no transcript yet, on a Mac with any session mark.** `chatHeld` fails closed when it can't read one, so every new chat would count as held. It is asked only once the transcript is there (Task 4).
2. **She types while a card is open or Claude is answering, then presses Stop.** Her words come back as `dropped`, and never run later by themselves (Task 6).
3. **`claude` dies with a card open.** The card goes, and a click that arrives afterwards is refused, never sent on after a resume (Task 6).
4. **A held chat still open past midnight.** It takes no more words. Once no reply is under way the host ends it, says `shut` `day-over`, deletes it, and says `deleted` and `chats`. The sweep itself still leaves the open chat alone (Task 4, Task 8; changed by part 1's review).
5. **The app sends a broken or unknown line.** `wrong`, and the chat goes on (Task 8).

## Files

| File in `tool/` | Holds |
|---|---|
| `claude-at.js` (new) | the finder, the signature, the version, the sign-in |
| `claude-tmp.js` (new) | `freshClaudeTmp` and its two constants, moved from `reel-kit-worker.js` |
| `chat-lock.js` (new) | the lock, the start line, the environment, the skill folder, the build check |
| `chat-run.js`, `chat-store.js` (new) | the run record; the chats, deleting, history |
| `chat-claude.js` (new) | one running `claude`, from start to end |
| `chat-model.js`, `chat-selftest.js` (new) | the stand-in model; the self-test |
| `chat-host.js` (new) | the entry, the order of checks, the protocol, the log, the words |
| `tests/stand-ins/claude-chat.mjs`, `tests/chat-world.js` (new) | the stand-in `claude`; the made-up Mac |
| `studio.js`, `open-lock.js`, `studio/guard.sh`, `guard.mjs`, `published.sh`, `receipt.sh` | the guard |
| `unedited.js`, `setup/checks.js`, `setup/install.js`, `reel-kit-worker.js` | use the new leaves |
| `busy.js`, `health.js`, `health-status.js`, `studio-app/ship.js` | the gates, the status, the lock files |

**Where `claude/library-l4c` meets this.** It merges first. Both change `tests/fixtures/library-words.json` (this adds a section and `pending` lines), `tests/duplicates.test.js` (its pin of the list's keys gains `chat`), `tests/guard-cases.js` (`APP_ONLY`), `tests/studio.test.js` and the wiki. After it lands, merge main and keep both sides. This part leaves `SKILL.md`, `SKILL-open.md`, `app-only.js` and the Swift sources alone.

---

### Task 1: One finder, and what is asked of the program

**Files:** Create `claude-at.js`, `claude-tmp.js`, `tests/claude-at.test.js`. Modify `unedited.js:121`, `setup/checks.js:212`, `setup/install.js:442`, `reel-kit-worker.js:362-395`. Test also: `unedited.test.js`, `setup-checks.test.js`, `setup-install.test.js`, `reel-kit-worker*.test.js`.

**Interfaces:**
- Produces, in `claude-at.js`:
  - `claudeIn({ home, first = [], path = [], brew = home === userInfo().homedir, exists = runnable })` → a path or `null`, in R2's order. `userInfo()`, not `homedir()`, which a test's `HOME` changes: a made-up home must never find this Mac's own Homebrew copy.
  - `runShort(command, args, { env, cwd, limit })` → `Promise<{ code, stdout, outOfTime }>`. Never rejects; stderr is dropped; at `limit` it is killed.
  - `CHAT_CLAUDE = "2.1.354"`, `SIGNED_BY` (the requirement string of check 1).
  - `programOf({ file, env, run = runShort })` → `{ version, key }` or `{ code: "unsigned" | "old" }`. `key` is the real path, inode, size and time as one string. A version that can't be read is `old`.
  - `signInOf({ claude, env, cwd, run = runShort })` → `{ ok: true, env: {} }` or `{ ok: false, code: "signed-out" | "sign-in" }`. All of signing in is here (R19): its `env` is what a way of signing in adds to the start, today nothing.
- `claude-tmp.js` exports `CLAUDE_TMP_MOST`, `claudeTmpOf`, `freshClaudeTmp({ tmp, uid }, most = CLAUDE_TMP_MOST, prefix = "r")`; `reel-kit-worker.js` re-exports all three, and its callers stay as they are.
- `findPrograms` calls `claudeIn` with `brew: true` and its own `exists`; its answers don't change. `claudeAt({ home, tools, system })` becomes `claudeIn({ home, first: [tools], path: system })`. `installerEnv(home, base = process.env, claude = null)` adds `BRIMM_CLAUDE` when `claude` is not null, and `runInstaller` gives it what `claudeAt` finds, so the shell's own finder agrees. `install.sh` already reads that name and is not changed.

- [ ] **Step 1: Write the failing tests.**

```js
const at = (dirs, given) => claudeIn({ home: "/h", first: ["/n"], path: ["/usr/bin", "/bin"], brew: true, exists: (f) => dirs.includes(dirname(f)), ...given });
const order = ["/n", "/usr/bin", "/bin", "/opt/homebrew/bin", "/usr/local/bin", "/h/.local/bin"];
order.forEach((dir, i) => assert.equal(at(order.slice(i)), `${dir}/claude`));
assert.equal(at(["/opt/homebrew/bin"], { brew: undefined }), null);      // a made-up home
// the program the training gate finds inside the chat is the one the host finds
assert.equal(findPrograms({ bin: "/n", env: { HOME: "/h", PATH: CHAT_PATH }, exists, xcodeTools: () => false }).claude, claudeIn({ home: "/h", first: ["/n"], path: CHAT_PATH.split(":"), brew: true, exists }));
const said = (stdout, code = 0) => async () => ({ code, stdout, outOfTime: false });
const status = (more) => JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "ZZCLIENTZZ@example.com", ...more });
assert.deepEqual(await signInOf({ claude, env, cwd, run: said(status()) }), { ok: true, env: {} });
assert.deepEqual(await signInOf({ claude, env, cwd, run: said(status({ authMethod: "api_key" })) }), { ok: false, code: "sign-in" });
for (const run of [said(status({ loggedIn: false })), said("not JSON"), said("", 1), async () => ({ code: null, stdout: "", outOfTime: true })]) assert.deepEqual(await signInOf({ claude, env, cwd, run }), { ok: false, code: "signed-out" });
```

  (`CHAT_PATH` is a literal here until Task 3.) Also `programOf`: `codesign` is asked with exactly the arguments of check 1 and the real path; not 0 → `unsigned`, and `--version` is never asked; `2.1.353` → `old`; `2.1.354 (Claude Code)` → the version. `freshClaudeTmp({ tmp, uid }, Infinity, "c")` makes a 700 folder whose name begins `c`. `installerEnv` holds `BRIMM_CLAUDE` when it is given a `claude`, and no such key when it is not.
- [ ] **Step 2: Run** `cd tool && node --test tests/claude-at.test.js tests/unedited.test.js tests/setup-checks.test.js tests/setup-install.test.js`. Expected: `claude-at.test.js` fails, the module is not there.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same and `node --test tests/reel-kit-worker*.test.js tests/rk21-harness.test.js tests/setup-engine*.test.js`. Expected: pass. Commit.

### Task 2: The guard

**Files:** Modify `studio/guard.sh`, `studio/guard.mjs`, `studio/published.sh`, `studio/receipt.sh`, `studio.js:336-429`, `open-lock.js` (`guardAnswer`). Test: `studio.test.js`, `guard-open.test.js`, `guard-cases.js`, `health-guard.test.js`.

**Interfaces:**
- `guard.sh "<node>" "<folder>" ["<skill folder>"]`. It calls `/usr/bin/dirname`, as do the other two, and passes the third word on, "" when there is none. `guard.mjs` hands it to `guardAnswer(input, { checkout, node, folder, skill })`, which hands it to `guardDecision(input, { …, skill = "" })`.
- With a `skill` that is an absolute path: `Read` passes for exactly `SKILL.md`, `script.md` and `prompts.md` in `<skill>/skills/brimm-edit/`, the asked path resolved first and its real path the same file; and the skill `studio:brimm-edit` is allowed. With none, both are refused, as today. `brimm-edit` is allowed either way. Nothing else changes, and `settingsOf` stays as it is, so her folder is not out of date.

- [ ] **Step 1: Write the failing tests.** `SKILLS` is a real folder made for the test.

```js
const ask = (tool_name, tool_input, skill = SKILLS) => guardDecision({ tool_name, tool_input, cwd: FOLDER }, { checkout: CHECKOUT, node: NODE, folder: FOLDER, skill }).decision;
const file = (name) => ({ file_path: join(SKILLS, "skills", "brimm-edit", name) });
for (const name of ["SKILL.md", "script.md", "prompts.md"]) { assert.equal(ask("Read", file(name)), "pass"); assert.equal(ask("Read", file(name), ""), "deny"); }
for (const name of ["other.md", "../../.claude-plugin/plugin.json", "", "SKILL.md/x"]) assert.equal(ask("Read", file(name)), "deny");
assert.equal(ask("Read", { file_path: linkInSkills }), "deny");          // prompts.md replaced by a link to /etc/hosts
assert.equal(ask("Skill", { skill: "studio:brimm-edit" }), "allow");
assert.equal(ask("Skill", { skill: "studio:brimm-edit" }, ""), "deny");
assert.equal(ask("Skill", { skill: "other:brimm-edit" }), "deny");
```

  Through `guard.sh` itself, with a `PATH` whose first folder holds a planted `dirname` that would lead to another `guard.mjs`: `ls` is still refused. `APP_ONLY` gains `chat-host.js`, so both guards refuse a command that runs it. The guard with two words answers every existing case as before.
- [ ] **Step 2: Run** `node --test tests/studio.test.js tests/guard-open.test.js tests/health-guard.test.js`. Expected: the new cases fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same. Expected: pass. Commit.

### Task 3: The lock, the start line and the skill folder

**Files:** Create `chat-lock.js`, `tests/chat-lock.test.js`.

**Interfaces:**
- Consumes: `settingsOf`, `studioFiles`, `quotingFault`, `REFUSED` (exported from `studio.js` here), `buildOf`, `isInstalled`, `runShort`.
- Produces:
  - `CHAT_PATH`, `LOCK_LIVE = "LOCK-LIVE"`.
  - `chatSettings({ checkout, node, folder, skill })` → the lock.
  - `chatArgs({ lock, skill, checkout, id, resume })` → the arguments, exactly as in "The start".
  - `chatEnv({ home, tmp, base = process.env, signIn = {} })` → the environment. `signIn` is `signInOf`'s `env`.
  - `writeSkill(at, { checkout, node, folder })` makes `at` (it must not be there) with `.claude-plugin/plugin.json` = `{"name":"studio","version":"1.0.0","description":"BRIMM Video Studio"}` and the three skill files as `studioFiles` fills them, strict. Folders 700, files 600.
  - `skillFault(at, { checkout, node, folder })` → "" or `"plugin"`: every file there with those bytes, a regular file, and nothing else in the folder.
  - `buildId(checkout, { run })` → `Promise<"b<build number>" | "g<40 hex>" | null>`; `buildFault(checkout, { run })` → `Promise<"" | "build">` (R4). The app is `resolve(checkout, "..", "..", "..")`. Git is `/usr/bin/git -C <checkout> status --porcelain --untracked-files=no -- tool`, which must exit 0 and print nothing. A broken `build.json` is a fault.

- [ ] **Step 1: Write the failing tests.**

```js
assert.deepEqual(chatArgs({ lock: { a: 1 }, skill: "/s", checkout: "/co", id: ID, resume: false }), ["--print", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--include-hook-events",
  "--permission-prompt-tool", "stdio", "--setting-sources", "", "--settings", '{"a":1}', "--strict-mcp-config", "--plugin-dir", "/s", "--append-system-prompt-file", "/co/tool/studio/CLAUDE.md", "--session-id", ID]);
assert.deepEqual(chatArgs({ …same, resume: true }).slice(-2), ["--resume", ID]);
const base = { USER: "u", LOGNAME: "u", PATH: "/planted", NODE_OPTIONS: "--require /x", ANTHROPIC_API_KEY: "made-up", CLAUDE_CODE_PLUGIN_DIRS: "/x", CLAUDECODE: "1" };
assert.deepEqual(Object.keys(chatEnv({ home: "/h", tmp: "/t", base })).sort(), ["CLAUDE_CODE_DISABLE_AUTO_MEMORY", "CLAUDE_CODE_DISABLE_FILE_MENTIONS", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "CLAUDE_CODE_TMPDIR", "DISABLE_AUTOUPDATER", "HOME", "LANG", "LOGNAME", "PATH", "SHELL", "TMPDIR", "USER"]);
assert.equal(OPEN_LOCK_CLAUDE, null);                                     // R20
```

  The lock is held whole, as one literal, for one made-up checkout. `settingsOf`'s own answer is unchanged by it (no shared arrays). `skillFault`: "" at once; `"plugin"` after one byte changed, a file more, a file gone, a file made a link. `writeSkill` throws when `at` is there. `buildFault`: the app signed / not; git clean / one changed line / git failing. The rules file has no `{{`.
- [ ] **Step 2: Run** `node --test tests/chat-lock.test.js`. Expected: fails, no module.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it with `tests/studio.test.js`. Expected: pass. Commit.

### Task 4: The records, deleting and reading back

**Files:** Create `chat-run.js`, `chat-store.js`, `tests/chat-store.test.js`.

**Interfaces:**
- Consumes: `settingsFile`, `processStart`, `isRunning`, `chatHeld`, `claudeDirName`, `SESSION_ID`, `studioFolder`, `programHome`.
- Produces, in `chat-run.js` (a leaf `busy.js` can load): `chatRunFile(home)`, `readChatRun(home)` → the record, `null` when there is none, or `"unread"`; `writeChatRun(home, record)`; `clearChatRun(home)`; `sameProcess({ pid, start }, { startOf = processStart })` → true only when that pid runs now with that start.
- In `chat-store.js`, each with `{ home, now = Date.now(), … }`:
  - `readChats(home)` → `[…]`, `[]` with no file, throws when it can't be read. `noteChatSaid(home, { id, video, build, now })` makes or updates a record. `markHeld(home, id, now)` sets `heldDay` once.
  - `transcriptOf(home, id)` → `<program's home>/.claude/projects/<claudeDirName(her folder's real path)>/<id>.jsonl`; throws unless `id` matches `SESSION_ID`.
  - `heldNow({ home, id, claude })` → `chatHeld(…)`'s answer, or false while the transcript isn't there.
  - `chatFor(chats, { video, build, today })` → the newest record of that video with this `build` and no `heldDay` before `today`, or `null`. `goesOn(chat, { build, today })` is the same rule for one.
  - `deleteChat(home, id)` → `true` once the transcript, `<id>/` beside it and the record are gone, in that order; `false`, the record kept, when a file stays. A link in either place is itself removed and never followed. What isn't there counts as gone.
  - `sweepChats({ home, now, open = null })` → the ids deleted: last message 30 × 86400000 ms ago or more, or `heldDay` before today, never `open`. A record whose transcript is gone is dropped too. Each chat not yet marked is asked `heldNow` first.
  - `historyOf(home, id)` → `{ messages, more }` or `null`. From lines with `isSidechain` not true: `user` ones not `isMeta`, whose content is text (a string or text blocks), but not one that begins `[Request interrupted by user` → `her`; `assistant` text blocks, model not `<synthetic>` → `claude`, blocks of one `message.id` joined by a blank line; a `toolUseResult` with `answers` → `card`, its answers joined with ", ". A line that isn't JSON is passed over.
- Studio's own marks, consents and records are never touched by a deletion.

- [ ] **Step 1: Write the failing tests.** The transcripts are made up, in the shape `scan.test.js` uses.

```js
assert.deepEqual(sweepChats({ home, now: day("2026-12-31") }), [thirtyDaysOld, heldYesterday]);
assert.ok(existsSync(transcriptOf(home, heldToday)) && existsSync(transcriptOf(home, twentyNineDays)));
assert.deepEqual(sweepChats({ home, now, open: heldYesterday }), []);                       // Review Focus 4
assert.equal(heldNow({ home: withAnyMark, id: fresh, claude: null }), false);                // Review Focus 1: no transcript yet
assert.throws(() => transcriptOf(home, "../../x"));
assert.deepEqual(historyOf(home, id), { messages: [{ by: "her", at, text: "It's a Reel." }, { by: "card", at, text: "Reel, No" }, { by: "claude", at, text: "One.\n\nTwo." }], more: false });
assert.ok(!readFileSync(chatsFile, "utf8").includes("ZZCLIENTZZ"));
```

  Also: midnight is local (one time in two time zones, `TZ` set in a child); `<id>/` a link to a folder outside: the link goes, the folder stays; a deletion refused by the disk leaves the record and gives `false`; 501 messages give 500 and `more: true`; a held chat's mark in `held/` is there after its deletion; `sameProcess` is false for the same pid with another start.
- [ ] **Step 2: Run** `node --test tests/chat-store.test.js`. Expected: fails, no module.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it with `tests/held.test.js tests/scan.test.js`. Expected: pass. Commit.

### Task 5: Starting `claude`, and words both ways

**Files:** Create `chat-claude.js`, `tests/chat-claude.test.js`, `tests/chat-world.js`, `tests/stand-ins/claude-chat.mjs`.

**Interfaces:**
- Produces:
  - `CHAT_LIMITS`; `class ChatFault extends Error { code }`, its message only the code.
  - `startClaude({ program, args, env, cwd, lock, expect, on, limits, spawn })` → `Promise<ChatRun>`, once check 6 has passed; rejects with a `ChatFault`, `claude` ended. `expect` is `{ id, folder, version, skill, apiKeySource = "none" }`. `on(event)` gets the protocol's events without `chat` and `id`.
  - `ChatRun`: `{ pid, answering, say(message, words), answer(card, answers), dismiss(card), stop(), stopJob(job), end(), closed }`. `closed` resolves with the code it ended by: `"asked"` or a fault's. This task makes `say`, `closed` and a plain `end`.
- What is written for a message: `{"type":"user","message":{"role":"user","content":[{"type":"text","text":<words>}]},"parent_tool_use_id":null,"uuid":<message>,"client_composed":true}`. The last field makes a `/` plain words.
- What is read:
  - `command_lifecycle` of a message sent: `queued` while a reply is under way → `message` `next`; `started` → `read`; `cancelled` → `dropped`.
  - `system/init` → the check of "After each message", then `turn`: `her` when a message of hers has started and its turn hasn't been said, else `job`.
  - Text: `stream_event` `text_delta` → `text`; the `assistant` line of the block then open → `text-whole`; with no stream (the program's fallback) a block of its own. Blocks are named `b1`, `b2`, … through the run. `abandoned_blocks` on a `message_stop` → `text-gone` for that message's blocks from `from_block_index`. Thinking, lines with a `parent_tool_use_id`, and `<synthetic>` ones are not shown.
  - `result` → `turn-end`, judged by `is_error` and never `subtype`: not an error → `done`; `terminal_reason` beginning `aborted_` → `stopped`; an `api_error` of `usage_limit_reached`, or a rejected `rate_limit_event` in the turn → `limit`, its time from `resetsAt` (seconds since 1970) when there is one; status 401 → `signed-out`; `connection_failed` → `offline`; else `failed`. Lines after a `result` are ordinary.
  - `system/api_retry` with status 401, `attempt` 2 or more → interrupt, then `signed-out` (R16).
  - A line over 16 MB, or one that isn't JSON → `report`. An unknown `type` is passed over.
- **The stand-in** `claude-chat.mjs` plays a plan and calls no network. `chatWorld({ plan })` puts it in a made-up home as `.local/bin/claude`, a two-line `sh` that `exec`s it, with `plan.json` beside it, and gives `{ home, folder, checkout, claude, log(), start(more), done() }`. It answers `--version` and `auth status --json` from the plan; on a start it writes its arguments, folder, environment names and each line it reads to a log, prints the real shapes from the trial's report (hook, `get_settings` from the `--settings` it was given, `command_lifecycle`, `init`, stream, `assistant`, `result`), and obeys `interrupt`, `stop_task`, SIGINT and SIGTERM. A plan can spoil any one: `{ sessionStart: "none" | "failed" }`, `{ settings: "extra-source" | "other" | "errors" | "silent" }`, `{ init: { …fields put over } }`, `{ turns: [ … ] }`, `{ deaf: ["SIGINT", …] }`, `{ dies: "in-turn" | "with-card" }`.

- [ ] **Step 1: Write the failing tests.**

```js
const run = await w.start(); run.say(M1, "/clear @notes Made-up words");
assert.deepEqual(w.log().lines.at(-1).message.content, [{ type: "text", text: "/clear @notes Made-up words" }]);
assert.deepEqual(names(events), ["message", "turn", "text", "text", "text-whole", "turn-end"]);
for (const [plan, code] of [[{ sessionStart: "none" }, "session-start"], [{ sessionStart: "failed" }, "session-start"], [{ settings: "extra-source" }, "settings"], [{ settings: "other" }, "settings"], [{ settings: "errors" }, "settings"], [{ settings: "silent" }, "settings"]]) {
  const spoilt = chatWorld({ plan });
  await assert.rejects(spoilt.start({ limits: { ready: 300 } }), { code });
  assert.equal(spoilt.log().lines.filter((l) => l.type === "user").length, 0); assert.equal(spoilt.alive(), false);
}
for (const [init, code] of [[{ permissionMode: "auto" }, "report"], [{ mcp_servers: [{ name: "x" }] }, "report"], [{ cwd: "/tmp" }, "report"], [{ apiKeySource: "ANTHROPIC_API_KEY" }, "report"], [{ plugins: [{ name: "x", path: "/x", source: "x@inline" }] }, "report"], [{ tools: ["Bash", "Write"] }, "report"], [{ claude_code_version: "2.1.999" }, "changed"]])
  assert.equal(await closedBy({ init }), code);
```

  Also each `turn-end` code from the report's shapes; a turn nobody started is `job`; a dropped stream gives `text-gone` for the half reply alone; a word split between two chunks of a pipe is whole; `quiet` once after the limit, again only after something new came, and never while a card is open; an unknown line passed over; nothing of the `claude` stand-in's stderr reaches an event.
- [ ] **Step 2: Run** `node --test tests/chat-claude.test.js`. Expected: fails, no module.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it. Expected: pass, with no stand-in left running. Commit.

### Task 6: Cards, Stop, jobs and ending

**Files:** Modify `chat-claude.js`, `tests/chat-claude.test.js`, `tests/stand-ins/claude-chat.mjs`.

**Interfaces:**
- **A card** is a `control_request` `can_use_tool` whose `tool_name` is `AskUserQuestion`, with 1 to 4 questions of different, non-empty text, each with options that have a non-empty `label`, different within the question. It is kept by `request_id`, which is `card`; two can be open. One of another shape is answered `deny`, "That card could not be shown. Ask in words instead."
- **`answer`** writes one line, and only for a card that is open:
  `{"type":"control_response","response":{"subtype":"success","request_id":<card>,"response":{"behavior":"allow","updatedInput":{"questions":<as they came>,"answers":{"<question>":<value>}}}}}`. The value is the label; an array of labels for a question with `multiSelect`; or her typed words. Each question needs an answer: a label that is one of its options, one label unless `multiSelect`, or typed words that aren't blank. Else it returns `"request"` and the card stays. Nothing else is in the line, `updatedPermissions` above all.
- **`dismiss`** writes `{"behavior":"deny","message":"She closed the card without answering."}`.
- A `control_cancel_request` takes its card down. When `claude` ends, every card is `card-gone` and forgotten.
- **Every other request is refused:** another tool, `deny` with `studio.js`'s `REFUSED`; any other `subtype`, a `control_response` of `subtype` `error`, "Not in this chat."
- **Who answered.** The run keeps the `id` of each `AskUserQuestion` `tool_use` block it sees in an `assistant` line. For each of those whose `tool_result` isn't an error, `tool_result_meta` for its `tool_use_id` must say `permission_decision.source` `"user_temporary"`, and the host must have answered that very card. Else, a missing record too, `card-source`.
- **`stop()`** writes `interrupt` with `"cancel_queued": true`. The turn ends with `stopped`; each id in the answer's `cancelled` gives `message` `dropped`. No `result` in `stop` ms → `end()`, and `closed` is `ended`. With nothing under way it does nothing. A background job goes on.
- **`stopJob(job)`** writes `stop_task` with its `task_id`, only for a job in the last `background_tasks_changed`, from which `jobs` is said.
- **`end()`**: cards dropped; when answering, interrupt with `cancel_queued` and `endInterrupt` ms for the `result`; SIGINT, `endInt`; SIGTERM, `endTerm`; SIGKILL, `endKill`. Each step is skipped once it has ended. Safe to call twice. `endLeft({ pid, start }, { kill, startOf, limits })` → `true` once gone does the same from SIGINT for a program that isn't a child, asking `sameProcess` before each signal.

- [ ] **Step 1: Write the failing tests.**

```js
run.answer(card, [{ picked: ["Red"] }, { picked: ["Square", "Star, big"] }, { typed: "Made-up words" }]);
assert.deepEqual(w.log().lines.at(-1), { type: "control_response", response: { subtype: "success", request_id: card, response: { behavior: "allow", updatedInput: { questions: QUESTIONS, answers: { "One?": "Red", "Two?": ["Square", "Star, big"], "Three?": "Made-up words" } } } } });
for (const bad of [[], [{ picked: ["Purple"] }, …], [{ picked: [] }, …], [{ typed: "  " }, …]]) assert.equal(run.answer(card, bad), "request");
assert.equal(run.answer(card, good), "request");                                             // a second click
for (const meta of ["hook", "user_permanent", undefined]) assert.equal(await closedBy({ source: meta }), "card-source");
await assertNoWrite(async () => { await died; run.answer(card, good); });                    // Review Focus 3
assert.deepEqual(dropped(events), [M2]);                                                      // Review Focus 2: said during a card, then Stop
assert.deepEqual(signals(await endOf({ deaf: ["SIGINT", "SIGTERM"] })), ["SIGINT", "SIGTERM", "SIGKILL"]);
```

  Also: a card the model wrote `answers` into goes back without them; two open cards answered in the other order; a `Bash` request, an `mcp_message` and an unknown `subtype` each refused; a result for a card the host was never asked about is `card-source`; Stop with no `result`; Stop leaves a job in `jobs`, `stopJob` ends it, a job it doesn't know writes nothing; `endLeft` signals nothing when the start differs, and stops when the pid is taken by another between two steps. One test reads every `chat-*.js` and `claude-at.js`: `updatedPermissions` is in none.
- [ ] **Step 2: Run** `node --test tests/chat-claude.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it. Expected: pass. Commit.

### Task 7: The self-test

**Files:** Create `chat-model.js`, `chat-selftest.js`, `tests/chat-selftest.test.js`.

**Interfaces:**
- `startModel(script)` → `Promise<{ url, requests, close() }>`: the trial's `harness/model.mjs`, less its files, its permission path and its `fill`. It answers `/v1/messages` (streamed or whole) from the script, side requests with a made-up title, `count_tokens` with 100, and refuses every CONNECT with 403. It writes nothing to disk and closes every connection at `close()`.
- `selfTest({ program, version, checkout, node, limits, spawn, tmp, uid })` → `Promise<{ ok: true } | { ok: false, code }>`. It makes a home of its own in a fresh folder, with `BRIMM Video Studio` in it, starts `claude` with Tasks 3 and 5's own functions, and removes the folder at the end, whatever happened. Its environment is `chatEnv`'s with that `HOME`, `USER` and `LOGNAME` = `standin` (so no sign-in in the keychain is asked for), and `ANTHROPIC_BASE_URL` = the model, `ANTHROPIC_API_KEY` = `sk-ant-made-up-for-the-self-test`, `HTTP_PROXY` and `HTTPS_PROXY` = the model, `NO_PROXY` = `127.0.0.1,localhost`; `expect.apiKeySource` is `ANTHROPIC_API_KEY`. So no account is used and nothing leaves the Mac. This is the only place such a name is set.
- What it does, and the code when it doesn't go so:
  1. starts, check 6 → `start`, `session-start` or `settings`;
  2. says "Made-up words one."; the model asks for `Bash` `ls`; the result must be an error that holds `REFUSED` → `guard`;
  3. the model asks a card, One or Two; the host answers Two; the source must be the user's and the model's next request must hold "Two" → `card`;
  4. the model says "Made-up reply."; `turn-end` `done`; the init checks → `report`;
  5. says "Made-up words two."; the model starts a reply and hangs; `stop()`; `turn-end` `stopped` → `stop`;
  6. `end()`; gone without SIGKILL → `end`;
  7. all within `selfTest` ms → `time`.
- `lastTried(home, { claude, build })` → `"passed"`, `"failed"` or `null`, and `noteTried(home, …)`, over `chat-claude.json`. R7: a `time` is not kept, and one failure alone gives `null` (changed by part 1's review).
- `node tool/chat-selftest.js` runs it against the program the finder gives, keeps nothing, prints `passed` or `failed: <code>`, and exits 0 or 1. It is for the one run of "For Jason" 1. Any argument exits 2.

- [ ] **Step 1: Write the failing tests.** The model by `fetch`: a scripted reply streams `message_start` to `message_stop` in order, and a CONNECT gets 403. The self-test with the stand-in `claude`:

```js
assert.deepEqual(await selfTest(world({})), { ok: true });
for (const [plan, code] of [[{ sessionStart: "none" }, "session-start"], [{ settings: "other" }, "settings"], [{ guard: "lets-through" }, "guard"], [{ source: "hook" }, "card"], [{ init: { permissionMode: "auto" } }, "report"], [{ stop: "ignored" }, "stop"], [{ deaf: ["SIGINT", "SIGTERM"] }, "end"], [{ silent: true }, "time"]])
  assert.deepEqual(await selfTest(world(plan)), { ok: false, code });
assert.equal(existsSync(made), false);                    // after each of them
assert.ok(env.HOME.startsWith(made)); assert.ok(env.ANTHROPIC_API_KEY.includes("made-up"));
assert.equal(lastTried(home, { claude: "2.1.355", build: "b14" }), null);   // passed for b13
```

  With the plan `asks: true` the stand-in sends its turns to `ANTHROPIC_BASE_URL`, so that the script, the model and the host are run together once.
- [ ] **Step 2: Run** `node --test tests/chat-selftest.test.js`. Expected: fails, no module.
- [ ] **Step 3: Implement.** Don't run the script by hand.
- [ ] **Step 4: Run** it. Expected: pass. Commit.

### Task 8: The host

**Files:** Create `chat-host.js`, `tests/chat-host.test.js`. Modify `tests/fixtures/library-words.json`, `tests/library.test.js`, `tests/duplicates.test.js`, `tests/studio-app-library.test.js` (only where they pin the list's sections or an empty `pending`).

**Interfaces:**
- Consumes everything above; `readProcesses`, `underClaude`, `takeEpisodeLock`, `releaseEpisodeLock`, `updatingWhy`, `readerOf`, `jsonLine`, `homeRefusal`, `studioHome`, `isMain`.
- Produces: `CHAT_WORDS`; `chatMain(argv, { home, env, stdin, stdout, deps })` → the exit code. The finder is given `first: [dirname(process.execPath)]` and the lock `node: process.execPath`; **`deps.first`, `deps.brew`, `deps.ps`, `deps.kill`, `deps.run`, `deps.tmp`, `deps.limits` and `deps.now` replace this Mac's own, and every test gives `first: []` and `brew: false`**, since node's own folder on the Mac Studio may hold the real program; `chatLog(home, code, facts)`.
- **Start:** the refusals of "Exit codes", with the table read once and `null` refusing, as `app-only.js` `claudeOrUntold`; the lock, waiting up to `other` ms, else `ended` `second`; what an earlier run left: `endLeft` for its `claude` when `sameProcess` says so, then its private folder removed (only one directly in `/private/tmp/claude-<uid>/` whose name is `c` and six characters, a folder and no link) and the record cleared. A `chat-run.json` that can't be read, or a leftover that won't end, is `ended` `fault`. Then the sweep, then `ready`. The sweep runs again every `sweep` ms, never on the open chat; the open chat whose day is past is then ended and deleted by itself once no reply is under way (changed by part 1's review).
- **`open`:** refused `busy` while a reply is under way. For an `id`: no record → `gone`; `goesOn` false → `before`. The chat already open: `opened` again. An idle other one is ended first. Then the checks; the run record is written as soon as `claude` has a pid; then `opened`.
- **`say`** writes the record first, then the message; `answering` is set in `chat-run.json` when the message is written and cleared at the `turn-end` with nothing waiting. A `job` turn sets it too.
- After each `turn-end`, and once as `claude` ends: `heldNow` with this `claude`'s `{ pid, start }`; the first yes marks it and says `chats`.
- **`delete`** of the open chat ends it first. Then `deleted` and `chats`, or `wrong` `kept`.
- **`end`:** the run's `end()`, its private folder and record removed, the lock let go, `ended` `asked`. A write the app no longer reads is not an error; the ending is always finished.
- `video` must match `/^[A-Za-z0-9._-]{1,128}$/` and `message` and `id` `SESSION_ID`. Anything else, an unknown `do`, or a line that isn't an object is `wrong` `request`.
- A throw nobody caught ends `claude`, logs `fault`, says `ended` `fault` with `shut`'s words, and exits 0. Its message is not logged.

- [ ] **Step 1: Write the failing tests.**

```js
assert.deepEqual(await host([], { env: { CLAUDECODE: "1" } }), { code: 2, out: "", readStdin: false });
assert.deepEqual(await host([], { ps: () => null }), { code: 2, out: "", readStdin: false });
for (const [spoil, code, words] of CHECKS) {              // one row for each line of "The checks", in its order
  const h = await opened(spoil);
  assert.deepEqual(h.last, { chat: 1, event: "shut", id: h.id, code, words });
  assert.equal(h.messagesReachedClaude, 0); assert.equal(h.claudeAlive, false); assert.equal(h.filesLeft.length, 0);
}
assert.deepEqual(await askAll(["not JSON", "[]", '{"chat":1,"do":"fly"}', '{"chat":1,"do":"say","id":"x"}']), Array(4).fill("request"));   // Review Focus 5, and a message sent after them is answered
assert.equal(resumed.args.at(-2), "--resume"); assert.equal(again.args.at(-2), "--session-id");      // the same video: this build, then the next
```

  Also: the first failed check stops the rest (no `auth status` when unsigned); a pass is kept, so the second open runs no self-test, and a new version or build does; a kept failure runs none and says `newVersion`; closing stdin in mid-reply ends `claude`, removes the private folder and exits 0; SIGTERM the same; a second host waits, then `second`; a leftover with the recorded start is ended, one with another start is not signalled; one chat open at a time; a session mark made in a turn gives `held: true` in the next `chats`; a held chat still open past midnight is swept only once it has ended; `delete` of the open chat. **Privacy:** a run whose message, reply, card, video title, `auth status` and thrown error all hold `ZZCLIENTZZ` leaves it in no log, no file of Studio's and no `shut`, `wrong` or `ended` line. **Words:** every line said is in the list's `chat` section, or is `updatingWhy`'s.

  In the word tests, a pending line must be in some section, as L4b had it.
- [ ] **Step 2: Run** `node --test tests/chat-host.test.js tests/library.test.js tests/duplicates.test.js tests/studio-app-library.test.js`. Expected: the new ones fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same. Expected: pass. Commit.

### Task 9: The gates, the status file, the lock files and the documents

**Files:** Modify `busy.js`, `health.js:136-143`, `health-status.js:28`, `studio-app/ship.js` (`LOCK_FILES`), `docs/wiki/architecture.md`, `docs/wiki/data-model.md`, `docs/memory/progress.md`. Test: `busy.test.js`, `busy-quiet.test.js`, `health.test.js`, `health-status.test.js`, `studio-app-ship-js.test.js`.

**Interfaces:**
- `busy.js`: `CHAT_ANSWERING`; `chatReplyWhy({ home, alive, startOf })` → that line when `chat-run.json` says `answering` and its `host` is `sameProcess`; `CANNOT_TELL` when the record can't be read; else "". It is asked by plain `idle-why`, after the one-run lock, and by `quietWhy`. `idleWhy` and `idle-why --launchd -` don't ask it: the installer calls them from inside a run, and a reply doesn't touch what they guard. An idle chat holds nothing back, since quitting the app ends it.
- `claudeCheck({ realHome, tools, home, build, deps })`: signed in, new enough, and `lastTried(home, { claude: <version>, build })` is `"failed"` → `fail:chat`. `build` is `b<build number>` of `buildOf(checkout)`, the same text `buildId` gives; on a git checkout, or left out, it isn't asked. `CODES.claude` gains `"chat"`. No record is `ok`, so a Mac whose chat was never opened is as today.
- `LOCK_FILES` gains, sorted: `chat-claude.js`, `chat-host.js`, `chat-lock.js`, `chat-model.js`, `chat-run.js`, `chat-selftest.js`, `chat-store.js`, `claude-at.js`, `claude-tmp.js`, each under `tool/`.

- [ ] **Step 1: Write the failing tests.**

```js
assert.equal(plain({ answering: true, host: alive }), "Claude is answering in Studio's chat.");
for (const run of [{ answering: false, host: alive }, { answering: true, host: { ...alive, start: OTHER } }, null]) assert.equal(plain(run), "");
assert.equal(idleWhy({ home, agentPid: null }), "");       // with a reply under way
assert.deepEqual(claudeCheck(worldWith({ tried: "failed" })), { result: "fail:chat", version: "2.1.355" });
assert.equal(claudeCheck(worldWith({ tried: "failed", forBuild: "b13" })).result, "ok");
for (const file of readdirSync(TOOL).filter((f) => /^(chat|claude)-.*\.js$/.test(f))) assert.ok(LOCK_FILES.includes(`tool/${file}`), file);
```

- [ ] **Step 2: Run** those five files. Expected: the new assertions fail.
- [ ] **Step 3: Implement,** then write the documents: the module map and entry points gain the host; the data model gains the four files and the log; the progress note says what part 1 did, that nothing shows yet, and whether "For Jason" 1 was run.
- [ ] **Step 4: Run** the five files, then once the whole suite: `cd tool && node --test`. Expected: pass, and `git status --short` shows nothing unexpected. Commit.

---

## What parts 2 and 3 take from this

- **Part 2 (window)** starts `chat-host.js` as it starts `add.js` (`toolCommand`, `childEnvironment`, `LineChild`), with no argument, and speaks "The line protocol". Closing its stdin ends everything, within 15 seconds; the app must not kill it sooner. It joins `video` to the library's own name for the title, asks her before it sends `stop` then `open` or `end` during a reply (R18), and puts back the words of a `dropped` message. It needs a stand-in, `studio-app/dev/fake-chat.mjs`, and approved lines for `held` chats and the list.
- **Part 3 (move)** writes the overlap's date at the first `turn-end` `done`, changes the skill's words, and shows storyboards and the guide from disk, since the chat is not offered the tool that publishes them. Until it lands, those skill rows can't work in the new chat, so part 2 should not reach Sallie without part 3.

## Not verified

- **The whole lock with the thirteen new denies and `enabledPlugins` in it was not run.** The trial's signed run had neither. If the program gives either back in another form from `get_settings`, check 6 shuts every chat. "For Jason" 1 finds this in a minute.
- Interrupt, SIGINT, SIGTERM and SIGKILL as one ending were never run together against the real program. The self-test does the first three steps of it.
- What an expired sign-in, a real plan limit, a sleeping Mac and a lost network look like on the pipe. The codes follow the trial's stand-in errors.
- Whether her `claude` on the laptop is signed in to the Team account.
- `/usr/bin/git` in the app's environment on the Mac Studio was not tried.
- Whether Claude Code leaves anything else of a chat after a deletion. The trial saw an empty `session-env/<id>/`.

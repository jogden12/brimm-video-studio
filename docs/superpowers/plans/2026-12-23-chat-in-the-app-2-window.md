# Chat in the app, part 2 (the window): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. One builder, then one independent review, one fix pass, and the whole suite once.

**Goal:** Sallie's Claude chat inside the library window: a Library | Chat switch, a list of chats, messages as they arrive, answer cards as buttons, and "Talk to Claude" that puts its sentence in the box. It is merged switched off.

**Architecture:** The app starts `chat-host.js` as it starts `add.js`, through `LineChild`, and keeps it for the app's life. Every decision is in three Foundation-only files compiled into `studio-check`: `Chat.swift` (the protocol and one state machine, a value that takes an act or an event and gives back the requests to send), `ChatText.swift` (Claude's words into a few plain shapes) and `ChatClient.swift` (the child). `ChatModel.swift` holds the state, the clock and the alerts; `ChatViews.swift` draws.

**Tech Stack:** Swift 5, macOS 13 floor, AppKit and SwiftUI, Command Line Tools only; Node 22+ with `node:test`, no npm packages.

**Spec:** `docs/superpowers/specs/2026-12-23-chat-in-the-app-design.md`, sections 4, 5, 7 and 8. The host's side: `docs/superpowers/plans/2026-12-23-chat-in-the-app-1-host.md`, "The line protocol". Code is cited at `78f9acb8`; `git grep` the names if lines have moved.

## What is off until part 3 lands

`chatShipped` is `false`. While it is, a real build has no switch, no View menu, no chat host started and no chat list, and "Talk to Claude" and "New idea" copy their sentence and open the Claude app, exactly as today. Only a stand-in build (`--fake-engine`) shows the chat, against a stand-in host. Part 3 changes that one word when the skill, the storyboards and the guide work in the app. Tests in Tasks 1 and 5 hold both halves.

## Global Constraints

- Work only in the worktree `.claude/worktrees/library-l5-window`, on `claude/library-l5-window`. Do not change `chat-*.js` or their tests: part 1 may still move. Nothing is pushed, merged, installed or released without Jason's yes for that step.
- A failing test first, then the code. No test or picture runs the real `claude`, HyperFrames or HeyGen, or touches Dropbox, `~/Movies`, `~/BRIMM Video Work`, `~/.claude` or a `.env` file.
- `@State` is a macro and does not compile here: keep view state in a small `ObservableObject` held by `@StateObject`.
- Brand: `Brand.*` colours and `LibraryFont.*` type only; square corners; sentence case; nothing bolder than Medium, nothing italic, no red. No new colour, font or button style.
- Nothing in a message can load or run: no `AttributedString(markdown:)`, `NSAttributedString(html:`, `WKWebView`, `WebKit`, `AsyncImage`, `NSImage(contentsOf` or `URLSession` in a Chat file.
- **`Text("… \(x)")` and `.accessibilityLabel("… \(x)")` take a `LocalizedStringKey`, which reads Markdown, links included.** In `ChatViews.swift` every `Text(` that holds her words, Claude's or a title is `Text(verbatim:)` or takes an `AttributedString` made span by span, and no string literal is given to either.
- No log line holds a chat's id, a title, a word of hers or Claude's, or a path. `LibraryLog` gets a code and an exit status.
- The host is ended by closing its stdin, never by `{do:"end"}`, which would wait behind an opening. It is sent SIGTERM only after 20 s.
- Every word she reads is in `LibraryWords` and in the fixture's `window`, and new ones also in `pending`. `tests/library.test.js` "pending is empty" is already red on this branch from part 1 and stays red until Jason approves both parts' words.

## Rulings

| # | Ruling | Cost if wrong |
|---|---|---|
| W1 | Off behind `chatShipped`, one constant, shown only in a stand-in build. | Jason sees pictures, not a working chat, until part 3. |
| W2 | The host is started when the library is first shown (on the Mac Studio, once its checkout is known), not at the first chat, so that part 1's sweep deletes a session's chat on its day. | One idle `node` while the app is open. |
| W3 | Choosing a chat opens it at once, so the checks are done before she types. Going to Chat with nothing chosen opens nothing. | A few seconds of `claude` for a chat she only reads. No words are sent. |
| W4 | One `open` is outstanding at a time; a later choice waits and replaces any earlier one waiting. | The new chat opens after the old one's checks, at worst 90 s. |
| W5 | Her unsent words are kept per chat, in memory only. Quitting loses them. | A half-typed message is retyped. |
| W6 | Return sends; ⇧Return or ⌥Return makes a line. See For Jason 1. | A message goes too early. |
| W7 | A card with one single-choice question is answered by one click. More questions, or "choose any", get "Send answer", which works once each question has an answer. | A slip can't be taken back; she says so in the next message, as in the Claude app. |
| W8 | "Something else…" replaces the picks of its question, since the protocol takes labels or words, not both. | For "choose any" she types the labels too. |
| W9 | No button to close a card unanswered. Stop does it. | One more click, and the reply ends. |
| W10 | Marked words are set in Medium; italics, underlines and strikes are plain; headings are a Medium line. There is no fixed-width font in the brand set, so code is in the window's small type with its spaces kept. | Columns in code may not line up. |
| W11 | A link shows its words and then its whole address; only the address can be clicked, only `http` or `https` to a plain-ASCII host with no user name in it. Any other stays as typed. | A few good links (mail, accented hosts) must be copied. |
| W12 | An image shows its written description, or nothing. HTML is shown as the characters it is. | An ugly line now and then. |
| W13 | A file dropped on Chat takes the library's own route: a video opens the Add sheet, anything else is refused there in `add.js`'s approved words. The box takes no drop. Add and Show it go to Library, where the rows are. | She changes back to Chat herself. |
| W14 | ↑, ↓ and Space are the library's keys only while Library is shown. Typing in the search, or ⌘F, goes to Library. | None known. |
| W15 | A chat is listed from its first message on. "New chat" and "New idea" reuse a new chat nobody has spoken in. | None known. |
| W16 | "Hide chats" lasts until the app is quit. | Before the next shared screen she hides them again. |
| W17 | Quit asks only while Claude is answering, not for a background job or an opening. The question has no "wait": Cancel is that. | A job's work is lost on quit; its own output says so on reopening. |
| W18 | Nothing restarts the host by itself. "Try again" does. | One click after a crash; no loop of crashes. |
| W19 | "Delete chat…" is off while that chat is answering, though the host would take it. | She presses Stop first. |
| W20 | VoiceOver is told when a card comes and when the line above the box changes, not each piece of a reply. | She moves to the reply herself. |

## For Jason

1. **Does Return send?** Default: yes, with ⇧Return for a new line, as in the Claude app she uses now.
2. **The words below.** Default: as drafted. They are pending with part 1's.

## Words

`<time>` is "14 Dec 10:05", on this Mac's clock.

| Where | Line | Name in `LibraryWords` |
|---|---|---|
| The switch and the View menu | "Library", "Chat", "View" | `library`, `chat`, `view` |
| The list | "New chat", "Hide chats", "Show chats" | `newChat`, `hideChats`, `showChats` |
| | "Chat, <time>" | `chatAt(_:)` |
| | "Deleted after today" | `chatHeld` |
| VoiceOver, the list | "Chats" | `chats` |
| Who spoke | "You", "Claude" | `you`, `claude` |
| Nothing chosen | "Choose a chat, or start a new one." | `chooseChat` |
| Above a long chat | "Older messages aren't shown." | `chatOlder` |
| The box | "Message", "Send" | `message`, `send` |
| A card | "Something else…", "Send answer" | `somethingElse`, `sendAnswer` |
| VoiceOver, a card | "Claude asks: <question>" | `asks(_:)` |
| Background jobs | "A background job is running." | `jobRunning` |
| | "<n> background jobs are running." | `jobsRunning(_:)` |
| | "Stop the job", "Stop the jobs" | `stopJob`, `stopJobs` |
| A closed chat | "Open again" | `openAgain` |
| The host ended or won't start | "Chat couldn't start. Ask Jason.", "Try again" | `chatFailed`, `tryAgain` |
| Quit, or open another chat, during a reply | "Claude is still answering." | `stillAnswering` |
| | "If you quit now, this reply stops here. The chat is kept." | `quitChatText` |
| | "If you open another chat, this reply stops here. The chat is kept." | `leaveChatText` |
| | "Stop and open" | `stopAndOpen` |
| Delete | "Delete chat…", "Delete this chat?", "Delete" | `deleteChat`, `deleteChatTitle`, `delete` |
| | "Its words are deleted from this Mac. Your videos and what Studio keeps of them stay." | `deleteChatText` |

Reused, already approved: `cancel`, `stop`, `quitStop` ("Stop and quit"), `newIdea`, `newIdeaSay`. The window also says five of the host's lines itself, so `LibraryWords` has copies, which a test holds to `CHAT_WORDS`: `chatChecking` (`checking`), `chatAnswering` (`answering`), `chatBefore` (`before`), `chatTooLong` (`long`), `chatNext` (`next`). They are in `chat` and `pending` already and are added to `window`.

## Every state, and what she sees

The one line above the box, with a small turning mark while something is under way. The first that holds is shown.

| State | Line | Box | Buttons |
|---|---|---|---|
| Host ended (`ended`, a crash, `ready` or an opening too late) | the host's words, or `chatFailed` | shut | Try again, once its process is gone |
| Opening, or waiting for the host's `ready` | `chatChecking`, then the host's `checking` words, the new-version line among them | open, Send off | |
| `shut`, or an `open` answered `wrong` (signed out, too old, open elsewhere, a failed check) | the host's words; `chatFailed` when they are "" | shut | Open again |
| Read-only (`goes` false) | `chatBefore` | shut | |
| Her message is over 100,000 UTF-16 units | `chatTooLong` | open, Send off | |
| A delete that failed | the host's words, until she sends, chooses a chat or asks again | open | |
| A card is open | none | open | Stop |
| Answering | the last `quiet` words, else `chatAnswering` | open, Send on | Stop |
| Ready | none | open, Send on | |

A shut box can be read and copied from, and keeps what was in it. In the thread, as small muted lines: a background job's turn, each `turn-end`'s words (limit, signed out, no internet, stopped, failed), and `chatNext` under a waiting message.

## Time limits

| | Limit | Then |
|---|---|---|
| The host's `ready` | 60 s | its stdin is closed; host ended, `chatFailed` |
| One `open`, until `opened`, `shut` or `wrong` (the host's own limits add up to less) | 360 s | the same |
| Closing the host's stdin, at a quit or after the two above | 20 s (the host promises 15) | SIGTERM; a quit goes on |
| A card, a draft, a reply | none | |

## Review Focus

1. **A chat opened a second time.** The host's block names start again at `b1`: a new reply must not write over an old one. (Task 2)
2. **Words caught between.** She sends as the chat shuts, or `claude` ends with three waiting: each comes back to the box once, in order, before what she has typed since. (Task 2)
3. **Hostile words in a reply.** A Markdown link whose text is another address, `javascript:`, an image, raw HTML, a half-arrived code block: nothing loads, and the address she clicks is the one she sees. (Tasks 3 and 7)
4. **A long opening while she changes her mind.** She picks another chat, or goes to Library and quits, during a 90 s self-test: one chat opens, the last chosen, and the quit isn't held past 20 s. (Tasks 2 and 8)
5. **The box and the library's keys.** Space, the arrows and Return typed in Chat never move the library, answer a card or press a button; Return while composing with an input method doesn't send. (Tasks 6 and 7)

## Files

| File | Holds |
|---|---|
| Create `Sources/Chat.swift` | the protocol's requests and events, titles, a card's draft, `ChatState` |
| Create `Sources/ChatText.swift` | `chatBlocks`, `chatLink` |
| Create `Sources/ChatClient.swift` | the host as a long-lived child |
| Create `Sources/ChatModel.swift` | the published state, clock, alerts, focus |
| Create `Sources/ChatViews.swift` | the switch, the page, the list, the thread, cards, the box |
| Create `dev/fake-chat.mjs` | the stand-in host |
| Modify `Sources/Library.swift` | `LibraryWords` |
| Modify `Sources/AppModel.swift`, `AppDelegate.swift`, `LibraryWindow.swift`, `LibraryViews.swift` | the pane, Talk to Claude, quitting, menus, toolbar, keys, pictures |
| Modify `Check/main.swift`, `build-app.sh`, `README.md` (all in `tool/studio-app/`) | new commands; the stand-in's copy |
| Create `tests/studio-app-chat.test.js`, `tests/studio-app-fake-chat.test.js`, `tests/chat-events.js` | the last: one good line of each event, for both |
| Modify `tests/studio-app-check.js`, `studio-app-library.test.js`, `studio-app-brand.test.js`, `studio-app-model.test.js`, `studio-app-build.test.js`, `fixtures/library-words.json` | |

`Sources/`, `dev/` and `Check/` are in `tool/studio-app/`; `tests/` is `tool/tests/`. Run tests from `tool/`. `SOURCE_NAMES` in `studio-app-check.js` gains `Chat.swift`, `ChatText.swift`, `ChatClient.swift` after `Files.swift`, in that order, each in the task that makes it.

---

### Task 1: The words, the protocol, titles and a card's answers

**Files:** Create `Sources/Chat.swift`, `tests/studio-app-chat.test.js`, `tests/chat-events.js`. Modify `Sources/Library.swift`, `Check/main.swift`, `tests/studio-app-check.js`, `tests/fixtures/library-words.json`.

**Interfaces**

Consumes: `studioScript(app:dev:checkout:script:arguments:)`, `objectOf`, `LineFields`, `Command`.

Produces, in `Chat.swift` (`import Foundation` only):

```swift
/// Part 3 makes this true (plan L5 part 2, "What is off until part 3 lands").
let chatShipped = false
func chatOffered(shipped: Bool, fake: Bool) -> Bool
func chatCommand(app: String, dev: Bool, checkout: String?) -> Command?   // chat-host.js, no argument

enum ChatPane: String { case library, chat }
enum ChatTarget: Hashable { case new, video(String), chat(String) }
enum ChatAnswer: Equatable { case picked([String]), typed(String) }
enum ChatRequest: Equatable {
    case list, open(ChatTarget), read(String), delete(String), stop(String)
    case say(id: String, message: String, words: String)
    case answer(id: String, card: String, answers: [ChatAnswer])
    case stopJob(id: String, job: String)
    var line: String?          // one JSON line with "chat": 1, slashes not escaped; nil only when it can't be made
}
struct ChatEntry: Equatable { let id: String; let video: String?; let started: Date; let last: Date; let open, goes, held: Bool }
struct ChatOption: Equatable { let label, description: String }
struct ChatQuestion: Equatable { let question, header: String; let options: [ChatOption]; let many: Bool }
struct ChatSaid: Equatable { let by, text: String }        // by: "her", "claude" or "card"
enum ChatEvent: Equatable {
    case ready([ChatEntry]), chats([ChatEntry]), checking(id: String, words: String)
    case opened(id: String, video: String?, resumed: Bool), shut(id: String, code: String, words: String)
    case turn(id: String, by: String, words: String), quiet(id: String, words: String)
    case message(id: String, message: String, state: String)
    case text(id: String, block: String, add: String), textWhole(id: String, block: String, text: String), textGone(id: String, block: String)
    case card(id: String, card: String, questions: [ChatQuestion]), cardGone(id: String, card: String)
    case jobs(id: String, jobs: [String]), turnEnd(id: String, code: String, words: String)
    case history(id: String, messages: [ChatSaid], more: Bool), deleted(id: String)
    case wrong(asked: String, id: String, code: String, words: String), ended(code: String, words: String)
}
/// Nil for a line that isn't one of these, whole: not JSON, another "chat", an unknown event, a field missing or of another kind.
/// A nil line is passed over. A chat of `chats` that can't be read is left out alone. `wrong` may lack do and id ("").
func readChatLine(_ line: String) -> ChatEvent?

func chatTime(_ at: Date, zone: TimeZone) -> String                       // "14 Dec 10:05", 24 hours
/// `names`: the library's rows, id to name. A video not in it, or none, gives LibraryWords.chatAt.
func chatTitle(_ chat: ChatEntry, names: [String: String], zone: TimeZone) -> String
/// Under a title: chatHeld when it is held and goes on; else, for a chat titled by its video, its started time; else nil.
func chatUnder(_ chat: ChatEntry, names: [String: String], zone: TimeZone) -> String?

struct CardDraft: Equatable {
    init(_ questions: [ChatQuestion])
    var atOnce: Bool { get }                                // one question, not many
    mutating func pick(_ question: Int, _ option: Int)      // one: replaces; many: turns on and off, kept in the options' order
    mutating func typing(_ question: Int, _ words: String)  // "Something else…": clears that question's picks
    func isPicked(_ question: Int, _ option: Int) -> Bool
    func typed(_ question: Int) -> String?                  // nil until "Something else…" is chosen
    var answers: [ChatAnswer]? { get }                      // nil until each question has a pick or words that aren't blank
}
```

`pick` clears that question's typed words. The protocol's times are read with `ISO8601DateFormatter`, with fractions of a second.

`studio-check`: `chat-offered <true|false> <true|false>` prints `{"offered","shipped"}`; `chat-command <app> <dev|laptop> <checkout|none>` as `files-command` prints; `chat-lines` reads stdin's lines and prints `{"read":[true,false,…]}`; `chat-titles <zone>` reads `{"line":…,"names":{…}}` and prints `[[title, under|null],…]`; `chat-card` reads `{"questions":[…],"acts":[["pick",q,o]|["type",q,words]]}` and prints `{"atOnce","answers"}`, answers as the protocol writes them.

- [ ] **Step 1: Write the failing tests** in `tests/studio-app-chat.test.js`, with `ask(command, args, input)` as `studio-app-files.test.js` has it:

```js
it("is offered only in a stand-in build until part 3", () => {
  assert.deepEqual(ask("chat-offered", ["false", "false"]), { offered: false, shipped: false });
  assert.deepEqual(ask("chat-offered", ["false", "true"]), { offered: true, shipped: false });
  assert.deepEqual(ask("chat-offered", ["true", "false"]), { offered: true, shipped: false });
});
it("runs chat-host.js with no argument: the app's own on a laptop, the checkout's on the Mac Studio, none before it is known", () => {
  assert.deepEqual(ask("chat-command", [APP, "laptop", "none"]), { program: NODE, arguments: [`${OWN}/chat-host.js`] });
  assert.deepEqual(ask("chat-command", [APP, "dev", CHECKOUT]), { program: NODE, arguments: [`${CHECKOUT}/tool/chat-host.js`] });
  assert.equal(ask("chat-command", [APP, "dev", "none"]), null);
});
it("reads each event of the protocol and passes over anything else", () => {
  // EVENTS: one good line for each row of the protocol's event table, and one more for a `message` `next`. Task 4 uses it, so it is in tests/chat-events.js.
  assert.deepEqual(ask("chat-lines", [], EVENTS.map((e) => JSON.stringify(e)).join("\n")).read, EVENTS.map(() => true));
  const bad = ["", "words", "[]", '{"event":"chats","chats":[]}', '{"chat":2,"event":"chats","chats":[]}', '{"chat":1,"event":"else"}',
    '{"chat":1,"event":"text","id":"a","block":"b1"}', '{"chat":1,"event":"card","id":"a","card":"c","questions":"no"}'];
  assert.deepEqual(ask("chat-lines", [], bad.join("\n")).read, bad.map(() => false));
});
it("titles a chat by the library's own name, else by its day and time, and never by its words", () => {
  const chat = (more) => ({ id: A, video: null, started: "2026-12-14T15:05:00.000Z", last: "2026-12-20T15:05:00.000Z", open: false, goes: true, held: false, ...more });
  const line = { chat: 1, event: "chats", chats: [chat({ video: ID }), chat({ video: SESSION, held: true }), chat({ video: "v-gone" }), chat({}), chat({ held: true, goes: false })] };
  assert.deepEqual(ask("chat-titles", ["America/New_York"], JSON.stringify({ line, names: { [ID]: "Spring offer", [SESSION]: "Session, 8 Dec" } })), [
    ["Spring offer", "14 Dec 10:05"], ["Session, 8 Dec", "Deleted after today"], ["Chat, 14 Dec 10:05", null], ["Chat, 14 Dec 10:05", null], ["Chat, 14 Dec 10:05", null]]);
});
it("gives a card's answers once each question has one, in order", () => {
  const one = { question: "Which?", header: "Kind", many: false, options: [{ label: "A", description: "" }, { label: "B", description: "" }] };
  const any = { ...one, many: true };
  const card = (questions, acts) => ask("chat-card", [], JSON.stringify({ questions, acts }));
  assert.deepEqual(card([one], [["pick", 0, 1]]), { atOnce: true, answers: [{ picked: ["B"] }] });
  assert.deepEqual(card([one, any], [["pick", 0, 0]]), { atOnce: false, answers: null });
  assert.deepEqual(card([one, any], [["pick", 0, 0], ["pick", 0, 1], ["pick", 1, 1], ["pick", 1, 0]]).answers, [{ picked: ["B"] }, { picked: ["A", "B"] }]);
  assert.equal(card([any], [["pick", 0, 1], ["pick", 0, 1]]).answers, null);
  assert.equal(card([one], [["pick", 0, 0], ["type", 0, "  "]]).answers, null);
  assert.deepEqual(card([one], [["type", 0, "Neither"]]).answers, [{ typed: "Neither" }]);
});
it("says the host's own five lines word for word", () => {
  const swift = readFileSync(LIBRARY_SWIFT, "utf8");
  for (const [name, key] of [["chatChecking", "checking"], ["chatAnswering", "answering"], ["chatBefore", "before"], ["chatTooLong", "long"], ["chatNext", "next"]])
    assert.ok(swift.includes(`static let ${name} = ${JSON.stringify(CHAT_WORDS[key])}`), name);
});
```

Add every line of "Words" to the fixture's `window` and, unless there already, `pending`.

- [ ] **Step 2: Run** `node --test tests/studio-app-chat.test.js tests/studio-app-library.test.js`. Expected: fail, `studio-check does not know the command "chat-offered"`, and the word test names the missing lines.
- [ ] **Step 3: Implement** the interfaces, the words and the checker's commands.
- [ ] **Step 4: Run** the same and `tests/duplicates.test.js`. Expected: pass. **Commit** "Chat window: the words, the protocol, titles and a card's answers (L5, part 2)".

### Task 2: The state machine

**Files:** Modify `Sources/Chat.swift`, `Check/main.swift`, `tests/studio-app-chat.test.js`.

**Interfaces**

Consumes: Task 1's types.

Produces:

```swift
enum ChatHost: Equatable { case off, starting, up, ended(String) }
enum ChatPhase: Equatable { case none, opening(String), ready, old, shut(String) }
enum ChatAsk: Equatable { case leave(ChatTarget, words: String?), delete(String) }
struct ChatCard: Equatable { let card: String; let questions: [ChatQuestion]; var answers: [ChatAnswer]?; var gone: Bool }
struct ChatItem: Equatable, Identifiable {
    enum Kind: Equatable { case hers(String, waits: Bool), claude(String), card(ChatCard), note(String) }
    let id: String; var kind: Kind
}
struct ChatState: Equatable {
    private(set) var host: ChatHost; private(set) var hostGone: Bool
    private(set) var entries: [ChatEntry]; private(set) var shown: ChatTarget?; private(set) var phase: ChatPhase
    private(set) var ask: ChatAsk?; private(set) var jobs: [String]
    var quitting: Bool
    // What the views draw, all worked out from the above and the chat shown:
    var items: [ChatItem] { get }; var older: Bool { get }; var draft: String { get }; var line: String? { get }; var working: Bool { get }
    var boxOpen: Bool { get }; var canSend: Bool { get }; var canStop: Bool { get }; var canDelete: Bool { get }
    var answering: Bool { get }          // of the open chat, shown or not
    var openID: String? { get }          // the chat the host has open
    var waitsForOpen: Bool { get }       // an open is outstanding: the model's 360 s
    // Acts and events. Each gives the requests to send, in order.
    mutating func started()                                                  // the host's process has begun
    mutating func took(_ event: ChatEvent) -> [ChatRequest]
    mutating func hostEnded(status: Int32)                                   // its process has gone
    mutating func gaveUp()                                                   // ready or an open came too late, or it couldn't be started
    mutating func choose(_ target: ChatTarget, words: String?) -> [ChatRequest]
    mutating func confirm() -> [ChatRequest]
    mutating func cancelAsk()
    mutating func type(_ words: String)
    mutating func send(message: String) -> [ChatRequest]
    mutating func answer(_ card: String, _ answers: [ChatAnswer]) -> [ChatRequest]
    mutating func stop() -> [ChatRequest]
    mutating func stopJobs() -> [ChatRequest]
    mutating func askDelete(_ id: String)
    mutating func openAgain() -> [ChatRequest]
}
/// What VoiceOver is told of a change (W20): a new card's asks(first question), else a new `line`, else a new last note; else nil.
func chatSays(from old: ChatState, to new: ChatState) -> String?
```

**The rules.** `canStop` is `answering` in the chat shown. `working` is an opening, or answering with no card open.

*Choosing.* In this order:
1. `.video(v)` becomes `.chat(id)` for the newest entry of `v` that goes on, or for the open chat when that is `v`'s and not listed yet. `.new` becomes the open chat when that is about no video and nothing has been sent in it. A chat that isn't listed counts as going on.
2. `words`, when given, go in the target's draft: alone if it is empty, unchanged if it already holds them, else after it on a new line. For 5 this waits for `confirm`.
3. An entry that doesn't go on is shown with phase `old`; `read` is sent if its thread isn't loaded; the open chat is left alone.
4. The open chat is shown again and nothing is sent.
5. While `answering`, `ask` is `.leave`. `confirm` sends `stop`, and the target is opened once `answering` is false. If it already is false, the target is opened at once.
6. Before `ready`, or with an `open` outstanding, the target is shown as opening and kept as the one wanted (W4).
7. Else `read` (only for `.chat` with no thread loaded), then `open`.

*Opening.* `checking` gives the id: `shown` and its draft move from `.new` or `.video` to `.chat(id)`. `opened` sets phase `ready`; if it is `resumed` and its thread isn't loaded, `read` is sent, and Send stays off until `history` or its `wrong`. `shut` for the chat being opened, and any `wrong open`, end the opening with phase `shut`. After any of them, a target wanted since is opened. An event of a chat that isn't shown changes that chat's thread, never `phase`.

*The thread.* `history` for a thread not yet loaded puts its messages first (`card` as hers) and is passed over for one that is. A chat started here counts as loaded. Item ids carry the count of `opened` lines of that chat and the block name, so a later `b1` is another item. A new item goes before the waiting messages at the end. `text` adds to its block or makes it; `text-whole` replaces; `text-gone` removes.

*Sending.* `send` needs `canSend`: phase `ready`, thread loaded, host up, not quitting, a draft that isn't blank and is at most 100,000 UTF-16 units. The message is held as sent until `read`. `next` sets `waits`, `read` clears it. `dropped` takes the item out and puts its words back in that chat's draft. On `shut`, `hostEnded`, `gaveUp` or `wrong say`, every message still held is put back the same way, once. Words put back stand in the order sent, one a line, before what she has typed since.

*Answering* is a turn open (from a `turn`, or a message `read`, to `turn-end`) or a message still held. `shut` and the host's end end both. `quiet` words last until the next `turn`, `text`, `text-whole` or `card`.

*Cards.* `answer` sets the card's answers and sends. `wrong answer` takes them off the newest answered card. At `card-gone`, a `turn-end`, `shut` or the host's end, a card with no answer is `gone`.

*The list.* `list` is sent after the first `read` of a message in a chat not in `entries`, after each `turn-end`, and after `shut`. `deleted` drops the entry, thread and draft, and shows nothing if it was shown.

*The host.* `ended` or `hostEnded`, unless `quitting`, gives `.ended` with the words `ended` gave, or `chatFailed` for none. `hostGone` is set by `hostEnded`, and by `gaveUp` only if nothing was started. After `started` and `ready`, the chat shown is opened again.

`studio-check chat-run` reads a JSON array of steps, applies them to a new state, and prints `{"sent":[…],"state":{…}}`: `sent` as the protocol's lines without `chat`, and `state` with every property above: `host` and `phase` by their case's name, `ask` as `["leave",target]` or `["delete",id]`, `items` as `["hers",words,waits]`, `["claude",text]`, `["card",card,answers|null,gone]`, `["note",words]`, `itemIds`, and `says` (each `chatSays` that wasn't nil). Steps are `["took",event]`, `["choose",target,words|null]` (target `"new"`, `{"video":…}`, `{"chat":…}`), and each other act by its name with its arguments.

- [ ] **Step 1: Write the failing tests.** Every helper gives a list of steps but `ev`, `card` and `dropped`, which give one, and `run(...steps)`, which joins the lists it is given (a lone step counts as a list of one), puts `["started"]` before it, and asks `chat-run`. `up(chats = [])` is a `ready`; `ev(event, fields)` a `took`; `opened(id, video, resumed = false)` is `checking` and `opened`; `live(id)` is `up`, `choose "new"` and `opened(id, null)`; `history(id)` is an empty `history`; `entry(id, more)` a listed chat that goes on; `card(card)` one single-choice question "Which?" with options A and B, in chat `A`; `dropped(message)` a `message` `dropped` in `A`; `say(message, words, state = "read")` is `type`, `send`, that `message` line and, for `read`, a `turn` by her. `LIBRARY` reads `LibraryWords`' lines by name. `sent(r)` is the list of `do` with its id or video, as `"open v1"`. Ids `A` and `B` are UUIDs, `V` and `W` video ids.

```js
it("opens what she chose last, one at a time, and once", () => {
  assert.deepEqual(sent(run(up(), ["choose", { video: V }, null], ["choose", { video: W }, null], ["choose", "new", null])), [`open ${V}`]);
  assert.deepEqual(sent(run(up(), ["choose", { video: V }, null], ["choose", { video: W }, null], ["choose", "new", null], ...opened(A, V))), [`open ${V}`, "open new"]);
  assert.deepEqual(sent(run([["choose", { video: V }, null], ev("ready", { chats: [] })])), [`open ${V}`]);
});
it("reads a listed chat back before it goes on, reads only one from before an update, and leaves the open chat open", () => {
  const goes = entry(A, { video: V }), before = entry(B, { video: W, goes: false });
  assert.deepEqual(sent(run(up([goes, before]), ["choose", { video: V }, null])), [`read ${A}`, `open ${A}`]);
  const r = run(up([goes, before]), ["choose", { chat: A }, null], history(A), ...opened(A, V), ["choose", { chat: B }, null], history(B), ["choose", { chat: A }, null]);
  assert.deepEqual(sent(r), [`read ${A}`, `open ${A}`, `read ${B}`]);
  assert.equal(r.state.phase, "ready");
  const old = run(up([before]), ["choose", { chat: B }, null]).state;
  assert.deepEqual([old.phase, old.line, old.boxOpen], ["old", CHAT_WORDS.before, false]);
});
it("puts Talk to Claude's sentence in the box, once, after what she had typed, and never sends it", () => {
  const talk = ["choose", { video: V }, "Talk about “Spring offer”"];
  const r = run(up(), talk, ...opened(A, V), talk, ["type", "Wait"], talk);
  assert.equal(r.state.draft, "Wait\nTalk about “Spring offer”");
  assert.equal(sent(r).some((s) => s.startsWith("say")), false);
  assert.equal(run(up(), talk, ...opened(A, V), talk).state.draft, "Talk about “Spring offer”");
});
it("keeps Send off until the chat is open and read back, and for blank or too long words", () => {
  const typed = (words) => run(up(), ["choose", "new", null], ...opened(A, null), ["type", words]).state;
  assert.equal(run(up(), ["choose", "new", null], ["type", "Hello"]).state.canSend, false);
  assert.equal(run(up([entry(A)]), ["choose", { chat: A }, null], ...opened(A, null, true), ["type", "Hello"]).state.canSend, false);
  assert.deepEqual([typed("Hello").canSend, typed(" \n").canSend, typed("é".repeat(100000)).canSend], [true, false, true]);
  assert.deepEqual([typed("🙂".repeat(50001)).canSend, typed("🙂".repeat(50001)).line], [false, CHAT_WORDS.long]);
});
it("keeps an old reply when the chat is opened again and its blocks start at b1", () => {
  const reply = (words) => [ev("text", { id: A, block: "b1", add: words }), ev("turn-end", { id: A, code: "done", words: "" })];
  const r = run(live(A), ...say("m1", "One"), ...reply("First"), ev("shut", { id: A, code: "changed", words: CHAT_WORDS.changed }), ["openAgain"], ...opened(A, null, true), ...say("m2", "Two"), ...reply("Second"));
  assert.deepEqual(r.state.items.filter((i) => i[0] === "claude"), [["claude", "First"], ["claude", "Second"]]);
  assert.equal(new Set(r.state.itemIds).size, r.state.itemIds.length);
});
it("shows what she sends during a reply as waiting, last, and gives it back on Stop, before what she typed since", () => {
  const r = run(live(A), ...say("m1", "One"), ...say("m2", "Two", "next"), ...say("m3", "Three", "next"), ev("text", { id: A, block: "b1", add: "Hi" }), ["type", "Four"]);
  assert.deepEqual(r.state.items, [["hers", "One", false], ["claude", "Hi"], ["hers", "Two", true], ["hers", "Three", true]]);
  const stopped = [["stop"], dropped("m2"), dropped("m3"), ev("turn-end", { id: A, code: "stopped", words: "Stopped." })];
  const s = run(live(A), ...say("m1", "One"), ...say("m2", "Two", "next"), ...say("m3", "Three", "next"), ["type", "Four"], ...stopped).state;
  assert.deepEqual([s.draft, s.items, s.answering], ["Two\nThree\nFour", [["hers", "One", false], ["note", "Stopped."]], false]);
});
it("loses no words when the chat shuts, the host ends or a message is refused, and gives none back twice", () => {
  const sentTwo = [...live(A), ["type", "One"], ["send", "m1"], ["type", "Two"], ["send", "m2"]];
  for (const end of [[ev("shut", { id: A, code: "ended", words: "x" }), dropped("m1"), dropped("m2")], [["hostEnded", 1]], [["gaveUp"]], [ev("wrong", { do: "say", id: A, code: "not-open", words: "" })]])
    assert.equal(run(...sentTwo, ...end).state.draft, "One\nTwo", JSON.stringify(end));
});
it("asks before a reply is stopped for another chat, and opens it when the reply has ended", () => {
  const busy = [...live(A), ...say("m1", "One")];
  const r = run(...busy, ["choose", { video: V }, "Talk"]);
  assert.deepEqual([r.state.ask, r.state.shown, sent(r).at(-1)], [["leave", { video: V }], { chat: A }, `say ${A}`]);
  assert.equal(run(...busy, ["choose", { video: V }, "Talk"], ["cancelAsk"]).state.ask, null);
  const yes = [...busy, ["choose", { video: V }, "Talk"], ["confirm"]];
  assert.deepEqual(sent(run(...yes)).at(-1), `stop ${A}`);
  const after = run(...yes, ev("turn-end", { id: A, code: "stopped", words: "Stopped." }));
  assert.ok(sent(after).includes(`open ${V}`));
  assert.equal(after.state.draft, "Talk");
});
it("takes a card's answer once, gives its buttons back if it was refused, and drops it at the turn's end", () => {
  const asked = [...live(A), ...say("m1", "One"), card("c1")];
  assert.equal(run(...asked).state.line, null);
  assert.deepEqual(run(...asked).state.says.at(-1), "Claude asks: Which?");
  const answered = [...asked, ["answer", "c1", [{ picked: ["A"] }]]];
  assert.deepEqual(run(...answered).state.items.at(-1), ["card", "c1", [{ picked: ["A"] }], false]);
  assert.equal(run(...answered, ["answer", "c1", [{ picked: ["B"] }]]).sent.filter((s) => s.do === "answer").length, 1);
  assert.deepEqual(run(...answered, ev("wrong", { do: "answer", id: A, code: "request", words: "" })).state.items.at(-1), ["card", "c1", null, false]);
  assert.deepEqual(run(...asked, ev("turn-end", { id: A, code: "stopped", words: "Stopped." })).state.items.at(-2), ["card", "c1", null, true]);
});
it("says each state's one line, as the plan's table has it", () => {
  const asked = ["choose", "new", null], words = CHAT_WORDS, busy = [...live(A), ...say("m1", "One")], more = ["type", "Two"];
  const quiet = ev("quiet", { id: A, words: words.quiet });
  const shut = (code, said) => ev("shut", { id: A, code, words: said });
  const no = LIBRARY.chatFailed;   // "Chat couldn't start. Ask Jason."
  for (const [steps, line, boxOpen, canSend, canStop, working] of [
    [[...up(), ["hostEnded", 1]], no, false, false, false, false],
    [[ev("ended", { code: "second", words: words.second })], words.second, false, false, false, false],
    [[...up(), asked, ["gaveUp"]], no, false, false, false, false],
    [[asked, more], words.checking, true, false, false, true],
    [[...up(), asked, ev("checking", { id: A, words: words.testing }), more], words.testing, true, false, false, true],
    [[...up(), asked, ev("checking", { id: A, words: words.checking }), shut("signed-out", words.signedOut), more], words.signedOut, false, false, false, false],
    [[...up(), ["choose", { video: V }, null], ev("wrong", { do: "open", id: "", code: "request", words: "" })], no, false, false, false, false],
    [[...live(A), ev("wrong", { do: "delete", id: A, code: "kept", words: words.kept }), more], words.kept, true, true, false, false],
    [[...busy, card("c1"), more], null, true, true, true, false],
    [[...busy, more], words.answering, true, true, true, true],
    [[...busy, quiet, more], words.quiet, true, true, true, true],
    [[...busy, quiet, ev("text", { id: A, block: "b1", add: "Hi" })], words.answering, true, false, true, true],
    [[...busy, ev("turn-end", { id: A, code: "limit", words: words.limit }), more], null, true, true, false, false],
    [[...live(A), more], null, true, true, false, false]
  ]) {
    const s = run(...steps).state;
    assert.deepEqual([s.line, s.boxOpen, s.canSend, s.canStop, s.working], [line, boxOpen, canSend, canStop, working], JSON.stringify(steps.at(-1)));
  }
});
it("asks for the list when a chat is first heard, at each turn's end and after a shut", () => {
  const lists = (...steps) => sent(run(...live(A), ...steps)).filter((s) => s === "list").length;
  const end = ev("turn-end", { id: A, code: "done", words: "" });
  assert.deepEqual([lists(), lists(...say("m1", "One")), lists(...say("m1", "One"), end), lists(ev("shut", { id: A, code: "ended", words: "x" }))], [0, 1, 2, 1]);
});
it("deletes only on her yes, never while it answers, and shows nothing after", () => {
  const listed = [...live(A), ev("chats", { chats: [entry(A)] })];
  assert.equal(run(...listed, ...say("m1", "One"), ["askDelete", A]).state.ask, null);
  assert.equal(run(...listed, ...say("m1", "One")).state.canDelete, false);
  assert.equal(sent(run(...listed, ["askDelete", A])).includes(`delete ${A}`), false);
  const gone = run(...listed, ["askDelete", A], ["confirm"], ev("deleted", { id: A }));
  assert.deepEqual([sent(gone).at(-1), gone.state.shown, gone.state.phase, gone.state.entries], [`delete ${A}`, null, "none", []]);
});
it("opens the chat shown again after Try again", () => {
  const r = run(...live(A), ["hostEnded", 1], ["started"], ev("ready", { chats: [entry(A)] }), ...opened(A, null, true));
  assert.deepEqual([r.state.phase, r.state.host, sent(r).at(-1)], ["ready", "up", `open ${A}`]);
});
it("says a background job's turn in the thread, and stops each job", () => {
  const r = run(...live(A), ev("jobs", { id: A, jobs: ["j1", "j2"] }), ev("turn", { id: A, by: "job", words: CHAT_WORDS.job }), ["stopJobs"]);
  assert.deepEqual([r.state.items, r.state.jobs], [[["note", CHAT_WORDS.job]], ["j1", "j2"]]);
  assert.deepEqual(r.sent.slice(-2), [{ do: "stop-job", id: A, job: "j1" }, { do: "stop-job", id: A, job: "j2" }]);
});
```

- [ ] **Step 2: Run** `node --test tests/studio-app-chat.test.js`. Expected: fail, no command `chat-run`.
- [ ] **Step 3: Implement** `ChatState`, `chatSays` and `chat-run`. Threads, drafts and held messages are keyed by chat id or target inside the struct.
- [ ] **Step 4: Run** the same. Expected: pass. **Commit** "Chat window: the state machine (L5, part 2)".

### Task 3: Claude's words, as plain shapes

**Files:** Create `Sources/ChatText.swift`. Modify `Check/main.swift`, `tests/studio-app-check.js`, `tests/studio-app-chat.test.js`.

**Interfaces** Produces:

```swift
struct ChatSpan: Equatable { var text: String; var medium: Bool; var link: Bool }   // a link's text is its whole address
enum ChatBlock: Equatable {
    case paragraph([ChatSpan]), heading([ChatSpan]), code(String)
    case item(depth: Int, mark: String, [ChatSpan])            // mark "•" or "1."; depth 0 to 3
    case table(header: [[ChatSpan]], rows: [[[ChatSpan]]])     // each row as wide as the header
}
func chatBlocks(_ text: String) -> [ChatBlock]
/// The address as a URL she may open (W11), or nil.
func chatLink(_ address: String) -> URL?
```

Lines: a blank line ends a paragraph, and single line ends inside one are kept. A fence of three backticks begins code until its close or the end of the text. A table needs a header and its `|---|` line; until that line has come, it is a paragraph. `>` marks and rules (`---`) are left out and their words kept. `**` or `__` in pairs give Medium; single `*` or `_` pairs are taken off; an unpaired mark stays. Backticks round a few words are taken off. In code, nothing is read. A bare address ends at a space, a quote mark, `<` or `>`, and any `.`, `,`, `;`, `:`, `!`, `?` or `)` at its end is left out. A link's own words are never read as an address. The parser never fails and is linear in the text's length.

`studio-check chat-text` reads the text from stdin and prints blocks as `["p",spans]`, `["h",spans]`, `["li",depth,mark,spans]`, `["code",text]`, `["table",header,rows]`, a span as its text, `["m",text]` or `["a",address]`. `chat-link <address>` prints the URL or null.

- [ ] **Step 1: Write the failing tests**

```js
it("reads paragraphs, lists, tables, code and headings, and nothing else", () => {
  assert.deepEqual(text("One **two** *three*\nfour\n\n## Five\n- six\n  - seven\n1. eight"), [
    ["p", ["One ", ["m", "two"], " three\nfour"]], ["h", ["Five"]], ["li", 0, "•", ["six"]], ["li", 1, "•", ["seven"]], ["li", 0, "1.", ["eight"]]]);
  assert.deepEqual(text("| a | b |\n|---|---|\n| 1 |"), [["table", [["a"], ["b"]], [[["1"], []]]]]);
  assert.deepEqual(text("```js\nlet  a = **1**\n"), [["code", "let  a = **1**"]]);
});
it("shows a link's own address, and makes only that clickable", () => {
  assert.deepEqual(text("[our site](https://thebrimm.com/a)."), [["p", ["our site (", ["a", "https://thebrimm.com/a"], ")."]]]);
  assert.deepEqual(text("[https://bank.com](https://evil.test)"), [["p", ["https://bank.com (", ["a", "https://evil.test"], ")"]]]);
  assert.deepEqual(text("See https://thebrimm.com/a, now"), [["p", ["See ", ["a", "https://thebrimm.com/a"], ", now"]]]);
});
it("opens only a plain web address", () => {
  assert.equal(link("https://thebrimm.com/a?b=c"), "https://thebrimm.com/a?b=c");
  for (const no of ["javascript:alert(1)", "file:///etc/hosts", "claude://x", "mailto:a@b.test", "https://", "https://a@evil.test", "https://bänk.test", "https://a.test/\u202Egpj", "https://a.test/ b", "//a.test"])
    assert.equal(link(no), null, no);
});
it("never makes an image or html anything but words", () => {
  assert.deepEqual(text("![A chart](https://evil.test/x.png)"), [["p", ["A chart"]]]);
  assert.deepEqual(text('<img src="https://evil.test/x"> <b>hi</b>'), [["p", ['<img src="', ["a", "https://evil.test/x"], '"> <b>hi</b>']]]);
});
it("reads any beginning of a reply, and a long one in time", () => {
  for (let n = 0; n <= SAMPLE.length; n += 1) assert.equal(ran("chat-text", [], SAMPLE.slice(0, n)).status, 0);   // SAMPLE has every shape
  const at = Date.now();
  text("*[`|".repeat(50000));
  assert.ok(Date.now() - at < 3000);
});
```

- [ ] **Step 2: Run** the file. Expected: fail, no command `chat-text`.
- [ ] **Step 3: Implement.** The beginnings test calls the checker once per beginning, so keep `SAMPLE` under 200 characters.
- [ ] **Step 4: Run.** Expected: pass. **Commit** "Chat window: Claude's words as plain shapes (L5, part 2)".

### Task 4: The child, and a stand-in host

**Files:** Create `Sources/ChatClient.swift`, `dev/fake-chat.mjs`, `tests/studio-app-fake-chat.test.js`. Modify `Check/main.swift`, `build-app.sh`, `README.md`, `tests/studio-app-check.js`, `tests/studio-app-chat.test.js`, `tests/studio-app-build.test.js`.

**Interfaces**

Consumes: `LineChild`, `EVENTS` (Task 1).

Produces:

```swift
final class ChatClient {
    var onLines: ([String]) -> Void      // each batch, on the main queue, empty lines left out
    var onEnd: (Int32) -> Void           // once
    init(command: Command, environment: [String: String])
    var isRunning: Bool { get }
    func start() -> Bool                 // false when it can't be started; then no callback
    func send(_ line: String)            // in order, on its own writing queue "com.thebrimm.video-studio.chat-stdin"; nothing after end()
    func end()                           // closes stdin, after what was sent
    func stop()                          // SIGTERM
}
```

`studio-check chat-client <program> <arguments…>` sends stdin's lines, calls `end()`, waits for the child's end, at most 5 s, and prints `{"started","lines","code","ends"}`.

`dev/fake-chat.mjs`: imports only node's own modules; its scenario is `<TMPDIR>/brimm-fake-engine/chat/scenario`, `reply` when it isn't there. It speaks the protocol by the real host's rules: one request at a time, one chat open, `wrong busy` to an `open` during a reply, `wrong not-open` for a chat that isn't, no `chats` after a `say`, `card-gone` at a turn's end, and `ended` `asked` with exit 0 within 1 s of stdin closing, an opening among what that ends. It lists two chats, Spring offer's (`v20261210-0900-b2`) and one about no video, each with a short made-up history. Pieces come 200 ms apart. Each request adds `{"script":"chat-host","do":…}` to `library-ran/ran.jsonl`, never her words. Its words are the fixture's `chat` lines and made-up ones about "Spring offer".

| Scenario | After a message |
|---|---|
| `reply` | five pieces, then `done` |
| `format` | a heading, both lists, a table, code, a link, an image and html, then `done` |
| `card` | one question, three options with descriptions; an answer goes on to a reply |
| `cards` | two questions, the second `many` |
| `waiting` | a reply that doesn't end by itself; later messages are `next` |
| `quiet` | `turn`, then `quiet` |
| `limit` | `turn-end` `limit` |
| `job` | a reply, then `jobs`, then a turn by the job 1 s on |
| `testing` | `open` stays at `checking` with the testing words |
| `signed-out`, `elsewhere` | `open` is `shut` with that code |
| `before` | both chats have `goes` false |
| `second` | the first line is `ended` `second` |

- [ ] **Step 1: Write the failing tests**

```js
// studio-app-chat.test.js, against dev/fake-chat.mjs with a TMPDIR of the test's own
it("sends in order, reads a batch, and ends the host by closing its stdin", () => {
  const r = client([{ chat: 1, do: "list" }, { chat: 1, do: "open" }]);
  assert.deepEqual([r.started, r.code, r.ends, r.lines.at(-1).event, r.lines.at(-1).code], [true, 0, 1, "ended", "asked"]);
  assert.deepEqual(r.lines.map((l) => l.event).slice(0, 4), ["ready", "chats", "checking", "opened"]);
});
it("says it did not start when the program can't be run", () => assert.deepEqual(client([], "/nonexistent/node"), { started: false, lines: [], code: null, ends: 0 }));
// studio-app-fake-chat.test.js
// `talk(scenario, requests)` starts it, sends each request (with the open chat's id and a new message id where
// it has none) once the one before is answered or 1 s has passed, closes stdin and gives { lines, code, took, files }.
// keysOf(line) is its sorted keys; shapeOf(line) is that of EVENTS' line for its event, a `message` `next` being its own. OPEN is an open of Spring offer's video.
it("gives, in every scenario, only lines the window reads, in the protocol's shapes and the host's own words", async () => {
  for (const scenario of SCENARIOS) {
    const { lines, code } = await talk(scenario, [OPEN, SAY, { do: "list" }, { do: "read" }]);
    for (const line of lines) assert.deepEqual(keysOf(line), shapeOf(line), `${scenario} ${line.event}`);
    assert.deepEqual(ask("chat-lines", [], lines.map((l) => JSON.stringify(l)).join("\n")).read, lines.map(() => true), scenario);
    for (const { words } of lines) if (words) assert.ok(APPROVAL.chat.includes(words), words);
    assert.deepEqual([lines.at(-1).event, code], ["ended", 0], scenario);
  }
});
it("and the real host's lines have those shapes too", async (t) => {
  // chatMain with chat-world.js's standIn(home, { asks: true }), given what mac() in chat-host.test.js gives it.
  const lines = await real(t, ["open", "say", "answer", "list", "read", "delete", "end"]);
  for (const line of lines) assert.deepEqual(keysOf(line), shapeOf(line), line.event);
  for (const event of ["ready", "checking", "opened", "message", "turn", "text", "text-whole", "card", "turn-end", "chats", "history", "deleted", "ended"]) assert.ok(lines.some((l) => l.event === event), event);
});
it("holds to the host's rules: busy, not-open, and what waited dropped on Stop", async () => {
  const { lines } = await talk("waiting", [{ do: "stop", id: A }, OPEN, SAY, SAY, { do: "open" }, { do: "stop" }]);
  assert.deepEqual(lines.filter((l) => l.event === "wrong").map((l) => [l.do, l.code]), [["stop", "not-open"], ["open", "busy"]]);
  assert.deepEqual(lines.filter((l) => l.event === "message").map((l) => l.state), ["read", "next", "dropped"]);
  assert.equal(lines.filter((l) => l.event === "turn-end").at(-1).code, "stopped");
});
it("writes nothing but ran.jsonl, and never her words", async () => {
  const { files } = await talk("reply", [OPEN, { ...SAY, words: "ZZCLIENTZZ" }]);
  assert.deepEqual(files.map((f) => f.name), ["library-ran/ran.jsonl"]);
  assert.equal(files[0].text.includes("ZZCLIENTZZ"), false);
});
```
 In `studio-app-build.test.js`, "--fake-engine leaves only the stand-ins": the tree gains `chat-host.js`, equal to `dev/fake-chat.mjs`.

- [ ] **Step 2: Run** the three files. Expected: fail, the files and the command are missing.
- [ ] **Step 3: Implement.** `build-app.sh`: name it in the header (:19-20) and copy it beside :200, stopping with "The stand-in chat could not be copied."; add it to `README.md`'s list.
- [ ] **Step 4: Run.** Expected: pass. **Commit** "Chat window: the host as a child, and a stand-in for it (L5, part 2)".

### Task 5: The model, and Talk to Claude

**Files:** Create `Sources/ChatModel.swift`. Modify `Sources/AppModel.swift`, `Sources/LibraryWindow.swift` (`LibraryLog`), `tests/studio-app-chat.test.js`, `tests/studio-app-model.test.js`, `tests/studio-app-library.test.js`.

**Interfaces**

Consumes: Tasks 1, 2 and 4.

Produces:

```swift
final class ChatModel: ObservableObject {
    @Published private(set) var state: ChatState
    @Published var listHidden: Bool
    @Published private(set) var focus: Int                     // goes up when the box should take the keyboard
    var onEnded: (() -> Void)?                                 // for a quit that waits
    var holdsQuit: Bool { get }                                // the host's process runs
    func begin(command: Command, environment: [String: String])  // once; does nothing while one runs
    func choose(_ target: ChatTarget, words: String? = nil)
    func type(_ words: String); func send(); func stop(); func stopJobs()
    func answer(_ card: String, _ answers: [ChatAnswer])
    func askDelete(_ id: String); func openAgain(); func tryAgain()
    func endForQuit()                                          // quitting, stdin closed
    func letGo()                                               // SIGTERM, and no longer waited for
}
func chatAlert(_ title: String, _ text: String, act: String) -> Bool   // true for act
// LibraryLog
static func chat(_ code: String, status: Int)                  // "started", "ended", "late"
// AppModel
let chat: ChatModel
@Published private(set) var pane: ChatPane
var chatOn: Bool { get }                                       // chatOffered(shipped: chatShipped, fake: fake)
func show(_ pane: ChatPane)
func talk(_ sentence: String, video: String?)
```

- Each batch of lines is taken into a copy of the state and published once, so a fast reply draws once a batch. `ChatModel` isn't observed by `AppModel`: a reply doesn't redraw the library.
- `send` makes the message's id with `UUID().uuidString.lowercased()`.
- An `ask` is put to her on the next turn of the main queue by `chatAlert`, and its answer goes to `confirm` or `cancelAsk`.
- `chatAlert` is an `NSAlert` with `act` first and `cancel` second: Escape is Cancel, and Return presses neither. Leaving uses `stillAnswering`, `leaveChatText`, `stopAndOpen`; deleting `deleteChatTitle`, `deleteChatText`, `delete`.
- `focus` goes up on `choose` and after a send. VoiceOver is told `chatSays` through `NSAccessibility.post(element:notification:userInfo:)`, `.announcementRequested`.
- The two clocks (60 s, 360 s) are `DispatchWorkItem`s, cancelled when what they wait for has come. Each calls `gaveUp()`, then `client.end()`, then `client.stop()` after 20 s if it still runs.
- `libraryTick` calls `chat.begin` once when `chatOn` and `chatCommand` gives one, before its look.
- `talk`: with `chatOn`, `show(.chat)` and `chat.choose(video.map(ChatTarget.video) ?? .new, words: sentence)`; else `say(sentence)`, unchanged. `newIdea()`, `run`'s `.say` and a reply that asks (`followOf`) call `talk`, a row's with `row.id`.
- `search`'s `didSet`: words that aren't empty show `.library`. `showIt` and `startAdding` show `.library`.

- [ ] **Step 1: Write the failing tests** on the sources, as `studio-app-model.test.js` reads them:

```js
it("starts no chat host and copies as today unless the chat is offered", () => {
  const model = codeOf(swiftSource("AppModel.swift"));
  assert.match(model, /var chatOn: Bool \{ chatOffered\(shipped: chatShipped, fake: fake\) \}/);
  assert.equal((model.match(/chat\.begin\(/g) ?? []).length, 1);
  assert.match(member(model, "    private func libraryTick()"), /if chatOn, let command = chatCommand\(app: app, dev: onDevMac, checkout: checkout\)/);
  const talk = member(model, "    func talk(_ sentence: String, video: String?)");
  assert.match(talk, /guard chatOn else \{\s*say\(sentence\)\s*return\s*\}/);
  assert.doesNotMatch(talk, /\.send\(/, "nothing is sent for her");
  assert.equal((model.match(/[^.\w]say\(/g) ?? []).length, 2, "say is called by talk alone, beside its own declaration");
});
it("sends her words only from send, and ends the host by its stdin", () => {
  const chat = codeOf(swiftSource("ChatModel.swift"));
  assert.equal((chat.match(/state\.send\(|\.send\(message:/g) ?? []).length, 1);
  assert.doesNotMatch(chat, /"end"/);
  assert.match(member(chat, "    func endForQuit()"), /client\?*\.end\(\)/);
});
it("asks with Return on neither button, and Escape on Cancel", () => {
  const alert = topLevel(codeOf(swiftSource("ChatModel.swift")), "func chatAlert(");
  assert.match(alert, /buttons\[0\]\.keyEquivalent = ""/);
  assert.match(alert, /buttons\[1\]\.keyEquivalent = "\\u\{1b\}"/);
});
it("logs a code and a status, never an id or a word", () => {
  assert.match(swiftSource("LibraryWindow.swift"), /static func chat\(_ code: String, status: Int\)/);
  assert.doesNotMatch(codeOf(swiftSource("ChatModel.swift")), /Logger|print\(|NSLog/);
});
```

Change `studio-app-library.test.js` where it pins `newIdea` or `run` calling `say` to `talk`. `say`'s own test stays.

- [ ] **Step 2: Run** the three files. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** them. Expected: pass, the typecheck of all Sources among them. **Commit** "Chat window: the model, and Talk to Claude (L5, part 2)".

### Task 6: The switch, the menus, the page and the list

**Files:** Create `Sources/ChatViews.swift`. Modify `Sources/LibraryViews.swift`, `Sources/LibraryWindow.swift`, `Sources/AppDelegate.swift`, `tests/studio-app-chat.test.js`, `tests/studio-app-library.test.js`, `tests/studio-app-brand.test.js`.

**Interfaces**

Consumes: `AppModel.pane`, `show`, `chatOn`, `ChatModel`.

Produces: `struct PaneSwitch: View` (`model: AppModel`), `struct ChatPage: View` (`model: AppModel`, `chat: ChatModel`), `struct ChatList: View`, `struct ChatThread: View` (empty until Task 7).

- **The switch** is one square control, 1px `Brand.primary` frame and middle rule, two plain Buttons in `LibraryFont.uiMedium`, padding 12 by 5; the chosen one is filled `Brand.primary` with `Brand.onPrimary` words and has `.isSelected`. It is the look of the Add sheet's Move | Copy.
- **The toolbar.** `LibraryToolbar.items(chat: Bool)`: today's list when false; when true `[.flexibleSpace, pane, .flexibleSpace, search, add, newIdea]`, `pane` = `"library.pane"`, with `centeredItemIdentifiers = [pane]`. The search is 240 wide, or 180 when the chat is offered, so that all fit at 980.
- **A View menu**, only when the chat is offered, between Edit and Videos: Library ⌘1, Chat ⌘2, a rule, Hide chats (Show chats when hidden; no key), Stop ⌘. (on only while `canStop`). ⌘F shows Library first. All are on only on the library screen.
- **The page.** `LibraryPage` draws `ChatPage` in place of its three panes when `chatOn` and `pane == .chat`. The foot, the drop and both sheets stay as they are, under and over both. `ChatPage` is `ChatList` 210 wide, a `PaneLine`, `ChatThread` filling the rest. `PaneLine` loses its `private`.
- **`LibraryKeys`** passes every key on unless `pane == .library`.
- **The list.** "New chat" as a square outlined button across the top; then the entries, newest first, each a plain Button with the padding and the `Brand.chosenView` ground of `SidebarEntry`, its title on one line cut at the end (`LibraryFont.ui`), and under it `chatUnder` in `LibraryFont.small`, muted, or `chatAnswering` for the chat that is answering while another is shown. VoiceOver: the title and the line under it, `.isSelected` when shown; the list is "Chats". "Hide chats" is at the foot. Hidden, the list and its line go, and "Show chats" is the first thing at the top left of the thread. Titles take `names` from `model.libraryState.list`.

- [ ] **Step 1: Write the failing tests**

```js
it("shows the switch, the menu and the page only when the chat is offered", () => {
  assert.match(windowSource, /static func items\(chat: Bool\) -> \[NSToolbarItem\.Identifier\]/);
  assert.match(windowSource, /chat \? \[\.flexibleSpace, pane, \.flexibleSpace, search, add, newIdea\] : \[\.flexibleSpace, search, add, newIdea\]/);
  assert.match(windowSource, /if model\.chatOn \{\s*toolbar\.centeredItemIdentifiers = \[LibraryToolbar\.pane\]/);
  assert.match(appSource, /if model\.chatOn \{[^}]*LibraryWords\.view/);
  assert.match(pageSource, /if model\.chatOn, model\.pane == \.chat \{\s*ChatPage\(model: model, chat: model\.chat\)/);
});
it("gives the library its keys only while it is shown", () => assert.match(windowSource, /model\.screen == \.library, model\.pane == \.library else \{ return event \}/));
it("titles the list through chatTitle and nothing else", () => {
  assert.match(list, /chatTitle\(/);
  assert.doesNotMatch(list, /\.items\b|\.draft\b/);
});
it("no string literal is a Text or a label in the chat's views, so no Markdown is read", () =>
  assert.doesNotMatch(codeOf(swiftSource("ChatViews.swift")), /Text\("|\.accessibility(Label|Hint|Value)\("/));
```

Replace `studio-app-library.test.js`:573-576 (no centre item until L5) with the first test's two toolbar lines, keeping that an empty item is never made. Add `ChatViews.swift` to `VIEWS` and to the three file lists of `studio-app-brand.test.js` (:182, :194 on, :220): one `LibraryFont.heading` (the chat's title, Task 7), no `LibraryFont.name`.

- [ ] **Step 2: Run** the four files. Expected: fail.
- [ ] **Step 3: Implement.** The brand count of `heading` is met by drawing the title at the thread's head now: `chatTitle` for a listed chat, the library's name for a video's new one, else `newChat`.
- [ ] **Step 4: Run.** Expected: pass. **Commit** "Chat window: the switch, the menu, the page and the list (L5, part 2)".

### Task 7: The thread, the cards and the box

**Files:** Modify `Sources/Chat.swift`, `Sources/ChatViews.swift`, `Sources/ChatModel.swift`, `Check/main.swift`, `tests/studio-app-chat.test.js`.

**Interfaces**

Consumes: `ChatState`, `CardDraft`, `chatBlocks`, `chatLink`, `Working`, `SheetButton`, `MainButtonStyle`, `SecondaryButtonStyle`, `brandField`.

Produces:

```swift
// Chat.swift
enum BoxKey: String { case send, line, pass }
/// `command` is the text view's own ("insertNewline:"), which never comes while an input method is composing.
func boxKey(command: String, shift: Bool) -> BoxKey   // insertNewline: → send, with shift line; insertNewlineIgnoringFieldEditor:, insertLineBreak: → line; else pass
func followsEnd(below: Double) -> Bool                // the points of thread below the view: at most 80
// ChatViews.swift
struct ChatWords: View, Equatable                     // one reply, parsed only when its text changes
struct ChatCardView: View                             // card: ChatCard, act: ([ChatAnswer]) -> Void
struct ChatBox: NSViewRepresentable                   // words, open, focus, type, send
```

- **The thread.** 20 of padding; a column at most 680 wide, at the left; 16 between items. Its head is the title (`LibraryFont.heading`) with "Delete chat…" at the right (`canDelete`). Then `chatOlder` when older messages are left out. Each message has its speaker in `LibraryFont.smallMedium` above it, once for a run of the same speaker. Hers is on `Brand.chosenRow`, padding 10, its line ends kept, with the waiting line under it. Claude's is `ChatWords` on the page's ground. All of it can be selected. Notes are `LibraryFont.small`, `Brand.muted`. With nothing shown, only `chooseChat`, in the middle, and the foot's line and button if the host has ended.
- **`ChatWords`.** A paragraph and a list item in `LibraryFont.ui`, Medium spans in `uiMedium`; an item is indented 16 for each depth with its mark in a 20 column; a heading in `uiMedium`; code in `small` in a box with a 1px `Brand.line`, padding 8, scrolling sideways; a table as a `Grid` with 1px `Brand.line` rules, cells in `small`, at most 260 wide, scrolling sideways. A link is underlined in `Brand.primary`. `.environment(\.openURL, …)` opens only `chatLink`'s URL, in her browser, and handles every other as done.
- **The end.** New words are followed while `followsEnd`; her own message always scrolls to the end. `ScrollViewReader`, with the end's place read through a preference key (macOS 13 has no scroll position).
- **A card.** A box with a 1px `Brand.primary` frame, padding 12. For each question: its header in `label`, the question in `uiMedium`, then one button an option, across the card, label in `uiMedium` and description under it in `small`, muted; then "Something else…", which opens a `brandField()` with "Send answer". Picked options are filled as the switch's chosen half and have `.isSelected`. `atOnce`: a pick answers. Else "Send answer" (`MainButtonStyle`) at the foot, off until `answers` isn't nil. Answered: the buttons are off and the picked ones stay filled, or her typed words show. Gone: the questions alone, muted. VoiceOver: the card is a container labelled `asks(question)`; an option's label is its label and its hint the description. A card never takes the keyboard when it comes, and nothing answers it but a press of its own button. The `CardDraft` lives in a `CardChoice: ObservableObject` by the card's id.
- **The foot of the thread.** A 1px rule, padding 12: the state's `line` with `Working`'s mark when `working`, and "Open again" or "Try again" beside it; the jobs' line with its button; then the box, Stop (`SecondaryButtonStyle`, only while `canStop`) and Send (`MainButtonStyle`, off unless `canSend`).
- **The box.** An `NSTextView` in a square field with the look of `brandField()`: `LibraryType`'s UI font, 1 line (36) to 8 lines (176) high, then it scrolls; "Message" in `Brand.muted` while it is empty, and as its accessibility label. Plain text; no smart quotes, dashes, links, data detection or graphics; Writing Tools off on macOS 15 and later; undo on. `acceptableDragTypes` is empty and `updateDragTypeRegistration()` does nothing, so a file dropped on it goes to the window. Tab and ⇧Tab move the focus. Shut, it isn't editable but can be selected.

- [ ] **Step 1: Write the failing tests**

```js
it("sends on Return, makes a line on ⇧Return and ⌥Return, and leaves every other key", () => {
  assert.deepEqual([key("insertNewline:", false), key("insertNewline:", true), key("insertNewlineIgnoringFieldEditor:", false), key("insertLineBreak:", false), key("cancelOperation:", false), key("moveUp:", false)],
    ["send", "line", "line", "line", "pass", "pass"]);
});
it("follows the end within 80 points of it", () => assert.deepEqual([follows(0), follows(80), follows(81)], [true, true, false]));
it("nothing in a message can load or run", () => {
  for (const name of ["Chat.swift", "ChatText.swift", "ChatClient.swift", "ChatModel.swift", "ChatViews.swift"])
    assert.doesNotMatch(codeOf(swiftSource(name)), /markdown:|\(html:|\.html\b|WebKit|WKWebView|AsyncImage|contentsOf|URLSession|LocalizedStringKey/, name);
  assert.equal((views.match(/NSWorkspace\.shared\.open\(/g) ?? []).length, 1);
  assert.match(views, /OpenURLAction \{ url in\s*if let safe = chatLink\(url\.absoluteString\) \{ NSWorkspace\.shared\.open\(safe\) \}\s*return \.handled/);
});
it("the box is plain text, takes no drop, and hands Return to boxKey", () => {
  for (const want of ["isRichText = false", "importsGraphics = false", "isAutomaticQuoteSubstitutionEnabled = false", "isAutomaticDashSubstitutionEnabled = false", "isAutomaticLinkDetectionEnabled = false", "override var acceptableDragTypes", "override func updateDragTypeRegistration()", "writingToolsBehavior = .none", "boxKey(command:"])
    assert.ok(views.includes(want), want);
});
it("a card's buttons are buttons with their words for VoiceOver, and no key is given one", () => {
  for (const want of [".accessibilityLabel(option.label)", ".accessibilityHint(option.description)", ".accessibilityAddTraits(", "LibraryWords.asks("]) assert.ok(cardView.includes(want), want);
  assert.doesNotMatch(views, /\.keyboardShortcut|\.onTapGesture/);
});
```

- [ ] **Step 2: Run** the file and `tests/studio-app-brand.test.js`. Expected: fail.
- [ ] **Step 3: Implement**, with `box-key` and `follows-end` in the checker.
- [ ] **Step 4: Run** both and `tests/studio-app-model.test.js`. Expected: pass. **Commit** "Chat window: messages, cards and the box (L5, part 2)".

### Task 8: Quitting and closing during a reply

**Files:** Modify `Sources/AppDelegate.swift`, `tests/studio-app-model.test.js`.

**Interfaces** Consumes: `ChatModel.state.answering`, `holdsQuit`, `endForQuit`, `letGo`, `onEnded`, `chatAlert`. Produces: nothing for later tasks.

Closing the window is quitting, as today (`windowShouldClose`). In `applicationShouldTerminate`:
1. After `mayQuit`, and beside `addWaiting || filesWaiting`, a new `chatWaiting` returns `.terminateLater`.
2. **Before** the adding question: if the chat is answering, `chatAlert(stillAnswering, quitChatText, act: quitStop)`. Cancel returns `.terminateCancel` and changes nothing. A reply that ended while it was up makes no difference to a yes.
3. `endForQuit()` is called once, right after that and before the adding question, which has no Cancel, so the host ends while adding or a file job is waited for.
4. `quitByRule()`, after the files' wait, waits for the host as it waits for files: `chatWaiting`, `onEnded` → `chatDone()`, and after 20 s `letGo()` and `chatDone()`. `chatDone` is `filesDone`'s twin.

An update asks nothing new: part 1's gates hold it while a chat answers, and its restart comes through the same quit.

- [ ] **Step 1: Write the failing test**

```js
it("asks before a quit stops a reply, changes nothing on Cancel, and waits at most 20 s for the host", () => {
  const quit = member(app, "    func applicationShouldTerminate(");
  assert.match(quit, /if addWaiting \|\| filesWaiting \|\| chatWaiting \{ return \.terminateLater \}/);
  assert.match(quit, /if model\.chat\.state\.answering, !chatAlert\(LibraryWords\.stillAnswering, LibraryWords\.quitChatText, act: LibraryWords\.quitStop\) \{ return \.terminateCancel \}/);
  assert.ok(quit.indexOf("quitChatText") < quit.indexOf("LibraryWords.quitTitle"), "the chat is asked about first");
  assert.ok(quit.indexOf("terminateCancel") < quit.indexOf("model.quitAsked()"));
  assert.equal((quit.match(/chat\.endForQuit\(\)/g) ?? []).length, 1);
  const rule = member(app, "    private func quitByRule()");
  assert.ok(rule.indexOf("filesHoldQuit") < rule.indexOf("chat.holdsQuit") && rule.indexOf("chat.holdsQuit") < rule.indexOf("switch model.quit"));
  assert.match(app, /private let chatWaitLimit = 20\.0/);
  assert.match(member(app, "    private func chatDone()"), /guard chatWaiting, !mayQuit else \{ return \}/);
});
```

- [ ] **Step 2: Run** `node --test tests/studio-app-model.test.js`. Expected: fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: pass. **Commit** "Chat window: a quit asks before it stops a reply (L5, part 2)".

### Task 9: Pictures, the whole suite and the documents

**Files:** Modify `Sources/LibraryWindow.swift` (`LibraryPictures`), `tests/studio-app-library.test.js`, `docs/wiki/architecture.md`, `docs/wiki/data-model.md`, `docs/memory/progress.md`, `docs/memory/decisions.md`, `docs/memory/gotchas.md`.

**Interfaces** Consumes: everything above.

`LibraryPictures`: with `library/picture` and `chat/scenario` both there, after the first look it shows Chat, chooses the first listed chat (or Spring offer's video when none is), waits 2 s, and, if the box is open, types "Make the second Reel shorter." and sends it (twice for `waiting`). It draws the window 2.5 s later into `library-pictures/chat-<scenario>-<light|dark>.png`. With `chat/small`, the window is first set to 980 × 620 and the name ends `-small`. It never presses a card's button. The stand-in host is the only one it can reach, since a stand-in build holds no other.

- [ ] **Step 1: Write the failing test.** In "drops only the made-up paths…": the folders gain `chat`, the asked files gain `chat/scenario` and `chat/small`. Add that `LibraryPictures` holds one `.send()` and no `.answer(`.
- [ ] **Step 2: Run** `node --test tests/studio-app-library.test.js`. Expected: fail.
- [ ] **Step 3: Implement**, then make a stand-in build as `studio-app/README.md` says, with `--fake-engine` and its output in the session's scratch folder, and draw every scenario of Task 4 in light, and `format`, `card`, `cards`, `waiting` and `signed-out` in dark, and `reply` with `small`. **Look at each** and put right what is wrong: words cut off, the switch off centre or any toolbar item missing at 980, a rounded or glass ground, a card's chosen option not plain in dark, code or a table spilling, a turning mark beside a line that isn't under way. Then in the same build, by hand with a test user's words: Return, ⇧Return, Stop with two waiting, a card by Tab and Space, ⌘1, ⌘2, ⌘., a text file dropped on the box, and ⌘Q during a reply, both answers. If the pointer or keyboard can't be driven here, say so in the report and leave these in "Not verified".
- [ ] **Step 4: Documents.** `architecture.md`: the new sources beside :103-106, `chat-host.js`'s row ("the app starts it in a stand-in build only, until part 3"), the pane and the quit order. `data-model.md`: nothing of the chat is written by the window. `progress.md`: part 2 built, off, words waiting. `decisions.md`: W1, W3, W6, W7, W11. `gotchas.md`: `Text("\(x)")` reads Markdown; the host's block names start again; `{do:"end"}` waits behind an opening.
- [ ] **Step 5: Run the whole suite once:** `node --test`. Expected: all pass but `tests/library.test.js` "pending", which names this plan's and part 1's words. **Commit** "Chat window: pictures and the documents (L5, part 2)".

---

## What part 3 takes from this

- `chatShipped = true` is the switch that brings it to her, in the pull request that changes the skill's words, opens storyboards and the guide in the app, and starts the two weeks' overlap. `chat-offered`'s test changes with it.
- During the overlap, "Talk to Claude" goes to the new chat. If the old way is to stay reachable, `say(_:)` still copies and opens the Claude app.
- A page beside the chat has room in `ChatPage` at the right of `ChatThread`, which can go down to 380.

## Not verified

- No code was built or run for this plan: the signatures, `centeredItemIdentifiers` beside today's items at 980 wide, and the box's selectors for ⇧Return and ⌥Return are from the SDK's behaviour as known, not tried.
- How the real host behaves with this window. Tests use its protocol, its stand-in `claude` and the stand-in host.
- That a file dropped on the box reaches the window's own drop once the text view takes none, and that SwiftUI lets VoiceOver reach a card's buttons inside a labelled container. Task 9 looks at the first.
- How smoothly a very long reply draws. It is parsed again at each batch.

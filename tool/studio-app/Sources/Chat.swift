// Her chat in the app, the window's side (design 2026-12-23-chat-in-the-app; plan L5 part 2): what the app asks of chat-host.js and
// what it says back, one JSON object a line ("chat": 1, plan part 1's line protocol), a chat's title, a card's answers and the whole
// state of one window's chat. It imports only Foundation, so studio-check is compiled from it and node's tests drive it.
import Foundation

/// Whether a real build shows the chat and starts its host: it does (L5, part 3). chat-move.js CHAT_SHIPPED says the same to Studio,
/// and a test holds the two equal.
let chatShipped = true

/// Whether the app has a chat: once it is shipped, and in a stand-in build.
func chatOffered(shipped: Bool, fake: Bool) -> Bool { shipped || fake }

/// The command line of the host, chat-host.js, with no argument, routed as edit.js is (`studioScript`).
func chatCommand(app: String, dev: Bool, checkout: String?) -> Command? {
    studioScript(app: app, dev: dev, checkout: checkout, script: "chat-host.js", arguments: [])
}

/// The host run only to note a failure the app saw and put her folder's skill back (chat-host.js --failed).
func chatFailedCommand(app: String, dev: Bool, checkout: String?) -> Command? {
    studioScript(app: app, dev: dev, checkout: checkout, script: "chat-host.js", arguments: ["--failed"])
}

// MARK: A chat that couldn't start

/// The dates of chat-move.json, as chat-move.js writes and reads them.
private let moveDates: ISO8601DateFormatter = {
    let dates = ISO8601DateFormatter()
    dates.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return dates
}()

/// The record in `file` as chat-move.js reads one: a plain file of 1 KB at most, no link followed and no pipe waited on; nil for any
/// other.
private func chatMoveRecord(_ file: String) -> [String: Any]? {
    let fd = open(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
    guard fd >= 0 else { return nil }
    let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
    var info = stat()
    guard fstat(fd, &info) == 0, info.st_mode & S_IFMT == S_IFREG, info.st_size <= 1024, let data = try? handle.read(upToCount: 1024),
          let record = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any], record["version"] as? Int == 1 else { return nil }
    let dateOrNone = { (value: Any?) -> Bool in value is NSNull || (value as? String).map { moveDates.date(from: $0) != nil } == true }
    return dateOrNone(record["began"]) && dateOrNone(record["failed"]) ? record : nil
}

/// A host that ends before it is ready, never starts or dies with nothing said can note nothing itself, so the app notes the failure in
/// chat-move.json (chat-move.js), which keeps the chat in the Claude app working. Nothing while an update of Studio is replacing the
/// app, as busy.js counts its marker. The file is written whole under another name and renamed. Whether the failure now stands.
func noteChatStartFailed(home: String, now: Date) -> Bool {
    if let marked = (try? FileManager.default.attributesOfItem(atPath: updatingMarkerFile(home: home)))?[.modificationDate] as? Date,
       abs(now.timeIntervalSince(marked)) < upkeepMarkerLive { return false }
    let folder = supportFolder(home: home)
    let file = (folder as NSString).appendingPathComponent("chat-move.json")
    let record = chatMoveRecord(file)
    if record?["failed"] is String { return true }
    var kept: [String: Any] = ["version": 1, "began": record?["began"] ?? NSNull(), "failed": moveDates.string(from: now)]
    if record?["missed"] as? Bool == true { kept["missed"] = true }
    guard let data = try? JSONSerialization.data(withJSONObject: kept, options: [.sortedKeys]) else { return false }
    let temp = "\(file).\(getpid()).\(UUID().uuidString).tmp"
    try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
    guard FileManager.default.createFile(atPath: temp, contents: data + Data([10]), attributes: [.posixPermissions: 0o600]) else { return false }
    if rename(temp, file) == 0 { return true }
    try? FileManager.default.removeItem(atPath: temp)
    return false
}

/// Which half of the window's middle is shown.
enum ChatPane: String {
    case library, chat
}

/// What she asks to open: a new chat about no one video, a video's chat, or a chat.
enum ChatTarget: Hashable {
    case new
    case video(String)
    case chat(String)
}

/// Her answer to one question of a card.
enum ChatAnswer: Equatable {
    case picked([String])
    case typed(String)

    /// As the protocol writes it.
    var object: [String: Any] {
        switch self {
        case .picked(let labels): return ["picked": labels]
        case .typed(let words): return ["typed": words]
        }
    }
}

/// One request of the app's. `end` is not one of them: the host is ended by closing its stdin, which it hears at once, where a
/// request would wait behind an opening.
enum ChatRequest: Equatable {
    case list
    case open(ChatTarget)
    case read(String)
    case delete(String)
    case stop(String)
    case say(id: String, message: String, words: String)
    case answer(id: String, card: String, answers: [ChatAnswer])
    case stopJob(id: String, job: String)
    case pageShown(id: String, at: Int, shown: Bool)

    /// The one line that asks it, with no line feed; nil only when it can't be made.
    var line: String? {
        var object: [String: Any] = ["chat": 1]
        switch self {
        case .list:
            object["do"] = "list"
        case .open(let target):
            object["do"] = "open"
            switch target {
            case .new: break
            case .video(let video): object["video"] = video
            case .chat(let id): object["id"] = id
            }
        case .read(let id):
            object["do"] = "read"
            object["id"] = id
        case .delete(let id):
            object["do"] = "delete"
            object["id"] = id
        case .stop(let id):
            object["do"] = "stop"
            object["id"] = id
        case .say(let id, let message, let words):
            object["do"] = "say"
            object["id"] = id
            object["message"] = message
            object["words"] = words
        case .answer(let id, let card, let answers):
            object["do"] = "answer"
            object["id"] = id
            object["card"] = card
            object["answers"] = answers.map(\.object)
        case .stopJob(let id, let job):
            object["do"] = "stop-job"
            object["id"] = id
            object["job"] = job
        case .pageShown(let id, let at, let shown):
            object["do"] = "page-shown"
            object["id"] = id
            object["at"] = at
            object["shown"] = shown
        }
        guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys, .withoutEscapingSlashes]) else { return nil }
        return String(decoding: data, as: UTF8.self)
    }
}

/// One chat of the host's list.
struct ChatEntry: Equatable {
    let id: String
    let video: String?
    let started: Date
    let last: Date
    /// Whether it is the one open now; whether it can be carried on; whether it is deleted tomorrow.
    let open, goes, held: Bool
}

struct ChatOption: Equatable {
    let label, description: String
}

struct ChatQuestion: Equatable {
    let question, header: String
    let options: [ChatOption]
    let many: Bool
}

/// One message of a chat read back: by "her", "claude" or "card".
struct ChatSaid: Equatable {
    let by, text: String
}

/// The page a chat shows beside it: the asking's time, and what the host read of the staged page (PageRule.swift says which it takes).
struct ChatPageShown: Equatable {
    let at: Int
    let kind, title, folder, file: String
}

/// One line of the host's.
enum ChatEvent: Equatable {
    case ready([ChatEntry])
    case chats([ChatEntry])
    case checking(id: String, words: String)
    case opened(id: String, video: String?, resumed: Bool)
    case shut(id: String, code: String, words: String)
    case turn(id: String, by: String, words: String)
    case quiet(id: String, words: String)
    case message(id: String, message: String, state: String)
    case text(id: String, block: String, add: String)
    case textWhole(id: String, block: String, text: String)
    case textGone(id: String, block: String)
    case card(id: String, card: String, questions: [ChatQuestion])
    case cardGone(id: String, card: String)
    case jobs(id: String, jobs: [String])
    case turnEnd(id: String, code: String, words: String)
    case history(id: String, messages: [ChatSaid], more: Bool)
    case deleted(id: String)
    case wrong(asked: String, id: String, code: String, words: String, message: String?)
    case ended(code: String, words: String)
    case page(id: String, ChatPageShown)
}

/// A time of the protocol's, ISO 8601, with or without the fraction of a second.
private func chatDate(_ text: String?) -> Date? {
    guard let text else { return nil }
    let parser = ISO8601DateFormatter()
    parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let date = parser.date(from: text) { return date }
    parser.formatOptions = [.withInternetDateTime]
    return parser.date(from: text)
}

/// The chats of a `ready` or a `chats` line, or nil when the field is not a list. One that can't be read is left out alone.
private func chatEntries(_ f: LineFields) -> [ChatEntry]? {
    guard let items = f.list("chats") else { return nil }
    return items.compactMap { item in
        guard let id = item.string("id"), let started = chatDate(item.string("started")), let last = chatDate(item.string("last")),
              let open = item.bool("open"), let goes = item.bool("goes"), let held = item.bool("held"),
              item.isAbsent("video") || item.string("video") != nil else { return nil }
        return ChatEntry(id: id, video: item.string("video"), started: started, last: last, open: open, goes: goes, held: held)
    }
}

/// Every item of the list `name`, made by `make`, or nil when the field is not a list or any item is not made.
private func whole<T>(_ f: LineFields, _ name: String, _ make: (LineFields) -> T?) -> [T]? {
    guard let items = f.object[name] as? [Any] else { return nil }
    let made = items.compactMap { ($0 as? [String: Any]).flatMap { make(LineFields(object: $0)) } }
    return made.count == items.count ? made : nil
}

private func chatQuestion(_ f: LineFields) -> ChatQuestion? {
    guard let question = f.string("question"), let header = f.string("header"), let many = f.bool("many"),
          let options: [ChatOption] = whole(f, "options", { option in
              guard let label = option.string("label"), let description = option.string("description") else { return nil }
              return ChatOption(label: label, description: description)
          }) else { return nil }
    return ChatQuestion(question: question, header: header, options: options, many: many)
}

/// Nil for a line that isn't one of the protocol's, whole: not JSON, another "chat", an unknown event, a field missing or of another
/// kind. A nil line is passed over. A chat of `chats` that can't be read is left out alone. `wrong` may lack `do` and `id` ("").
func readChatLine(_ line: String) -> ChatEvent? {
    guard let object = objectOf(line) else { return nil }
    let f = LineFields(object: object)
    guard f.int("chat") == 1, let event = f.string("event") else { return nil }
    let id = f.string("id")
    let words = f.string("words")
    switch event {
    case "ready":
        return chatEntries(f).map(ChatEvent.ready)
    case "chats":
        return chatEntries(f).map(ChatEvent.chats)
    case "checking":
        guard let id, let words else { return nil }
        return .checking(id: id, words: words)
    case "opened":
        guard let id, let resumed = f.bool("resumed"), f.isAbsent("video") || f.string("video") != nil else { return nil }
        return .opened(id: id, video: f.string("video"), resumed: resumed)
    case "shut":
        guard let id, let code = f.string("code"), let words else { return nil }
        return .shut(id: id, code: code, words: words)
    case "turn":
        guard let id, let by = f.string("by"), let words else { return nil }
        return .turn(id: id, by: by, words: words)
    case "quiet":
        guard let id, let words else { return nil }
        return .quiet(id: id, words: words)
    case "message":
        guard let id, let message = f.string("message"), let state = f.string("state"), ["next", "read", "dropped"].contains(state) else { return nil }
        return .message(id: id, message: message, state: state)
    case "text":
        guard let id, let block = f.string("block"), let add = f.string("add") else { return nil }
        return .text(id: id, block: block, add: add)
    case "text-whole":
        guard let id, let block = f.string("block"), let text = f.string("text") else { return nil }
        return .textWhole(id: id, block: block, text: text)
    case "text-gone":
        guard let id, let block = f.string("block") else { return nil }
        return .textGone(id: id, block: block)
    case "card":
        guard let id, let card = f.string("card"), let questions = whole(f, "questions", chatQuestion), !questions.isEmpty else { return nil }
        return .card(id: id, card: card, questions: questions)
    case "card-gone":
        guard let id, let card = f.string("card") else { return nil }
        return .cardGone(id: id, card: card)
    case "jobs":
        guard let id, let jobs = f.strings("jobs") else { return nil }
        return .jobs(id: id, jobs: jobs)
    case "turn-end":
        guard let id, let code = f.string("code"), let words else { return nil }
        return .turnEnd(id: id, code: code, words: words)
    case "history":
        guard let id, let more = f.bool("more"), let messages: [ChatSaid] = whole(f, "messages", { message in
            guard let by = message.string("by"), let text = message.string("text") else { return nil }
            return ChatSaid(by: by, text: text)
        }) else { return nil }
        return .history(id: id, messages: messages, more: more)
    case "deleted":
        guard let id else { return nil }
        return .deleted(id: id)
    case "wrong":
        guard let code = f.string("code"), let words else { return nil }
        return .wrong(asked: f.string("do") ?? "", id: id ?? "", code: code, words: words, message: f.string("message"))
    case "ended":
        guard let code = f.string("code"), let words else { return nil }
        return .ended(code: code, words: words)
    case "page":
        guard let id, let at = f.int("at"), let kind = f.string("kind"), let title = f.string("title"), let folder = f.string("folder"),
              let file = f.string("file"), pageWhole(folder: folder, file: file) else { return nil }
        return .page(id: id, ChatPageShown(at: at, kind: kind, title: title, folder: folder, file: file))
    default:
        return nil
    }
}

// MARK: Titles

/// A time as a chat's title and the line under it say it, "14 Dec 10:05", 24 hours.
func chatTime(_ at: Date, zone: TimeZone) -> String {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.timeZone = zone
    formatter.dateFormat = "d MMM HH:mm"
    return formatter.string(from: at)
}

/// A chat's title: the name the library calls its video (`names`, id to name), else, for no video or one the library doesn't list,
/// when it began.
func chatTitle(_ chat: ChatEntry, names: [String: String], zone: TimeZone) -> String {
    if let video = chat.video, let name = names[video] { return name }
    return LibraryWords.chatAt(chatTime(chat.started, zone: zone))
}

/// Under a title: that it is deleted tomorrow, when it is held and still goes on; else, for a chat titled by its video, when it
/// began; else nothing.
func chatUnder(_ chat: ChatEntry, names: [String: String], zone: TimeZone) -> String? {
    if chat.held && chat.goes { return LibraryWords.chatHeld }
    guard let video = chat.video, names[video] != nil else { return nil }
    return chatTime(chat.started, zone: zone)
}

// MARK: A card's answers

/// Her answers to a card being filled in: for each question, the options picked, or her own words in their place.
struct CardDraft: Equatable {
    let questions: [ChatQuestion]
    private var picks: [[Int]]
    private var words: [String?]

    init(_ questions: [ChatQuestion]) {
        self.questions = questions
        picks = questions.map { _ in [] }
        words = questions.map { _ in nil }
    }

    /// Whether one click answers it: one question, of one choice.
    var atOnce: Bool { questions.count == 1 && !questions[0].many }

    /// Picks an option: for a question of one choice it replaces the last; for one of many it turns that option on or off, the picks
    /// kept in the options' order.
    mutating func pick(_ question: Int, _ option: Int) {
        guard questions.indices.contains(question), questions[question].options.indices.contains(option) else { return }
        words[question] = nil
        guard questions[question].many else {
            picks[question] = [option]
            return
        }
        if picks[question].contains(option) {
            picks[question].removeAll { $0 == option }
        } else {
            picks[question] = (picks[question] + [option]).sorted()
        }
    }

    /// "Something else…": her own words, which clear that question's picks.
    mutating func typing(_ question: Int, _ words: String) {
        guard questions.indices.contains(question) else { return }
        picks[question] = []
        self.words[question] = words
    }

    func isPicked(_ question: Int, _ option: Int) -> Bool { picks.indices.contains(question) && picks[question].contains(option) }

    /// Her words for a question, or nil until "Something else…" is chosen.
    func typed(_ question: Int) -> String? { words.indices.contains(question) ? words[question] : nil }

    /// Every "Something else…" of hers with words in it, in the questions' order.
    var ownWords: [String] { words.compactMap { $0 }.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } }

    /// One answer a question, in order; nil until each has a pick or words that aren't blank.
    var answers: [ChatAnswer]? {
        var answers: [ChatAnswer] = []
        for (at, question) in questions.enumerated() {
            if let typed = words[at] {
                guard !typed.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
                answers.append(.typed(typed))
            } else {
                guard !picks[at].isEmpty else { return nil }
                answers.append(.picked(picks[at].map { question.options[$0].label }))
            }
        }
        return answers
    }
}

// MARK: The box and the thread's end

/// What a key command in the message box does.
enum BoxKey: String {
    case send, line, pass
}

/// `command` is the text view's own ("insertNewline:"), which never comes while an input method is composing.
func boxKey(command: String, shift: Bool) -> BoxKey {
    switch command {
    case "insertNewline:": return shift ? .line : .send
    case "insertNewlineIgnoringFieldEditor:", "insertLineBreak:": return .line
    default: return .pass
    }
}

/// Whether a card has been still long enough for one click to answer it: 0.4 s since it appeared or moved, so that a click meant for
/// what was there a moment before does not. Both times are the system's uptime.
func cardSettled(since moved: Double, now: Double) -> Bool { now - moved >= 0.4 }

/// Whether new words are followed: the thread's end is at most 80 points below what is in view.
func followsEnd(below: Double) -> Bool { below <= 80 }

// MARK: The state one window holds

/// The host's process: none begun, begun and not yet `ready`, `ready`, or ended, with the words the window says.
enum ChatHost: Equatable {
    case off, starting, up
    case ended(String)
}

/// How the chat shown stands: nothing, opening (with the line said meanwhile), ready, from before an update, or shut (with the
/// words the host gave).
enum ChatPhase: Equatable {
    case none
    case opening(String)
    case ready, old
    case shut(String)
}

/// What she is asked before it is done: to stop a reply for another chat, or to delete a chat.
enum ChatAsk: Equatable {
    case leave(ChatTarget, words: String?)
    case delete(String)
}

struct ChatCard: Equatable {
    let card: String
    let questions: [ChatQuestion]
    var answers: [ChatAnswer]?
    var gone: Bool
    /// The host, or its turn, has put it away: her answer refused after that does not bring it back.
    var went = false
}

/// One thing of a thread, in the order shown.
struct ChatItem: Equatable, Identifiable {
    enum Kind: Equatable {
        case hers(String, waits: Bool)
        case claude(String)
        case card(ChatCard)
        case note(String)
    }

    let id: String
    var kind: Kind
}

/// The most UTF-16 units one message may hold (the host's own limit).
let chatMostWords = 100_000

/// Everything one window holds of her chat: the host, the list, which chat is shown, and each chat's thread and box. Acts and the
/// host's events go in; the requests to send come out, in order. It has no clock, no process and no view of its own.
struct ChatState: Equatable {
    /// One chat's thread. `held` are her messages sent and not yet read, in the order sent. `opens` counts its `opened` lines, so that
    /// the host's block names, which start again at b1, never name two items alike.
    private struct Thread: Equatable {
        var items: [ChatItem] = []
        var held: [Held] = []
        var loaded = false
        var older = false
        var readFailed = false
        var opens = 0
    }

    private struct Held: Equatable {
        let message: String
        let words: String
        let order: Int
        /// The host has said it waits its turn: it was taken.
        var taken = false
    }

    /// One box's words: those the chat gave back, kept in the order they were sent, and what she has typed since.
    private struct Draft: Equatable {
        var returned: [Held] = []
        var typed = ""

        var text: String {
            (returned.sorted { $0.order < $1.order }.map(\.words) + (typed.isEmpty ? [] : [typed])).joined(separator: "\n")
        }

        /// Talk to Claude's sentence: alone in an empty box, else after what is there on a new line, and never twice.
        mutating func add(_ words: String) {
            let now = text
            if now.contains(words) { return }
            returned = []
            typed = now.isEmpty ? words : "\(now)\n\(words)"
        }

        /// Her own words from elsewhere, after what is there.
        mutating func append(_ words: [String]) {
            for line in words { typed = typed.isEmpty ? line : "\(typed)\n\(line)" }
        }

        mutating func join(_ other: Draft) {
            returned += other.returned
            if typed.isEmpty { typed = other.typed } else if !other.typed.isEmpty { typed += "\n\(other.typed)" }
        }
    }

    private struct Opening: Equatable {
        /// What was asked for, and what it is now that the host has named the chat.
        let origin: ChatTarget
        var target: ChatTarget
        var id: String?
        var words = LibraryWords.chatChecking
        /// Whether the host has said which chat it is opening.
        var named = false
    }

    private(set) var host: ChatHost = .off
    private(set) var hostGone = false
    /// How often the app itself has had to say the chat couldn't start: each is a failure to note (noteChatStartFailed).
    private(set) var failures = 0
    private(set) var entries: [ChatEntry] = []
    private(set) var shown: ChatTarget?
    private(set) var phase: ChatPhase = .none
    private(set) var ask: ChatAsk?
    var quitting = false

    /// The chat the host has open, the video it is about, whether a turn of it is under way, its background jobs, the `quiet` words.
    private(set) var openID: String?
    private var openVideo: String?
    /// The video each chat opened here is about.
    private var videos: [String: String] = [:]
    private var turnOpen = false
    private var openJobs: [String] = []
    private var quietWords: String?
    /// The host's words for a request it refused (a delete, a message, a read), shown until she sends, chooses or asks again.
    private var notice: String?
    /// The words of a job's refusal, which go from the line when the job does.
    private var jobNotice: String?
    /// The chats whose day is past: those still to leave the page, with the words that say why, and those that have left.
    private var dayOver: [String: String] = [:]
    private var gone: Set<String> = []
    /// The kind of chat shown where one left.
    private var anew: ChatTarget?

    private var opening: Opening?
    /// What she chose while the host wasn't ready, another chat was opening or a reply was being stopped.
    private var wanted: ChatTarget?
    /// A Stop sent so that another chat can be opened.
    private var leaving = false

    private var threads: [String: Thread] = [:]
    private var drafts: [ChatTarget: Draft] = [:]
    /// What she has picked or typed on each card not yet put away, by chat and item (`cardKey`), so that it lasts while she looks
    /// elsewhere.
    private var cardDrafts: [String: CardDraft] = [:]
    /// The page each chat shows beside it, until she closes it.
    private var pages: [String: ChatPageShown] = [:]
    private var reading: Set<String> = []
    private var listAsked: Set<String> = []
    private var count = 0

    // MARK: What the views draw

    private var shownID: String? {
        if case .chat(let id)? = shown { return id }
        return nil
    }

    var items: [ChatItem] { shownID.flatMap { threads[$0]?.items } ?? [] }
    /// The page of the chat shown.
    var page: ChatPageShown? { shownID.flatMap { pages[$0] } }
    var older: Bool { shownID.flatMap { threads[$0]?.older } ?? false }
    var draft: String { shown.flatMap { drafts[$0]?.text } ?? "" }
    var jobs: [String] { shownID != nil && shownID == openID ? openJobs : [] }
    var waitsForOpen: Bool { opening != nil }
    /// Whether what was shown left for its day being past, and going on opens a new chat.
    var startsAnew: Bool {
        guard case .shut = phase, let anew, shown == anew else { return false }
        if case .video(let video) = anew { return !entries.contains { $0.video == video && $0.goes } }
        return true
    }
    /// The video the chat shown is about, for its title until it is listed.
    var shownVideo: String? {
        switch shown {
        case .video(let video)?: return video
        case .chat(let id)?: return entry(id)?.video ?? videos[id]
        case .new?, nil: return nil
        }
    }

    /// Whether the chat the host has open is answering: a turn under way, or a message of hers not yet read. Once the app is
    /// quitting none is, so a quit asked for again does not ask about it again.
    var answering: Bool {
        guard !quitting, let id = openID else { return false }
        return turnOpen || !(threads[id]?.held.isEmpty ?? true)
    }

    private var answeringShown: Bool { answering && shownID == openID }

    private var hostEndedWords: String? {
        if case .ended(let words) = host { return words }
        return nil
    }

    /// Whether a card of the chat shown waits for her answer.
    private var cardOpen: Bool {
        items.contains { item in
            if case .card(let card) = item.kind { return card.answers == nil && !card.gone }
            return false
        }
    }

    private var tooLong: Bool { draft.utf16.count > chatMostWords }

    /// The one line above the box, by the plan's table; nil for none.
    var line: String? {
        if let words = hostEndedWords { return words }
        switch phase {
        case .opening(let words): return words
        case .shut(let words): return words
        case .old: return LibraryWords.chatBefore
        case .none, .ready: break
        }
        if tooLong { return LibraryWords.chatTooLong }
        if let notice { return notice }
        if cardOpen { return nil }
        if answeringShown { return quietWords ?? LibraryWords.chatAnswering }
        return nil
    }

    /// Whether the line is under way, and so has the turning mark beside it.
    var working: Bool {
        guard hostEndedWords == nil else { return false }
        if case .opening = phase { return true }
        return answeringShown && !cardOpen
    }

    var boxOpen: Bool {
        guard shown != nil, hostEndedWords == nil else { return false }
        switch phase {
        case .shut, .old: return false
        case .none, .opening, .ready: return true
        }
    }

    var canSend: Bool {
        guard boxOpen, phase == .ready, host == .up, !quitting, let id = shownID, id == openID, let thread = threads[id],
              thread.loaded || thread.readFailed else { return false }
        return !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !tooLong
    }

    var canStop: Bool { host == .up && answeringShown }

    var canDelete: Bool {
        guard host == .up, !quitting, let id = shownID, entry(id) != nil else { return false }
        return !(id == openID && answering)
    }

    // MARK: The host

    mutating func started() {
        host = .starting
        hostGone = false
        forgetHost()
        if shown != nil && phase != .old { phase = .opening(LibraryWords.chatChecking) }
    }

    mutating func hostEnded(status: Int32) {
        hostGone = true
        forgetHost()
        if !quitting, hostEndedWords == nil { couldNotStart() }
    }

    mutating func gaveUp() {
        if host == .off { hostGone = true }
        forgetHost()
        if !quitting { couldNotStart() }
    }

    private mutating func couldNotStart() {
        host = .ended(LibraryWords.chatFailed)
        failures += 1
    }

    /// Nothing the host had open is open any more: her words held come back to their boxes, its cards go.
    private mutating func forgetHost() {
        giveBackAll()
        for id in threads.keys { dropCards(id) }
        openID = nil
        openVideo = nil
        turnOpen = false
        openJobs = []
        quietWords = nil
        opening = nil
        wanted = nil
        leaving = false
        reading = []
    }

    mutating func took(_ event: ChatEvent) -> [ChatRequest] {
        var out = heard(event)
        // One whose day is past stays while a reply or a job of its is under way, then leaves.
        for (id, words) in dayOver where !(id == openID && (answering || !openJobs.isEmpty)) { leave(id, words) }
        if leaving && !answering && opening == nil {
            leaving = false
            if let target = wanted {
                wanted = nil
                out += begin(target)
            }
        }
        return out
    }

    private mutating func heard(_ event: ChatEvent) -> [ChatRequest] {
        switch event {
        case .ready(let chats):
            host = .up
            list(chats)
            let target = wanted ?? shown
            wanted = nil
            return target.map { begin($0) } ?? []
        case .chats(let chats):
            list(chats)
        case .checking(let id, let words):
            guard opening != nil else { break }
            forgetOpen()
            opening?.id = id
            opening?.words = words
            opening?.named = true
            named(id)
            if shown == .chat(id) { phase = .opening(words) }
        case .opened(let id, let video, let resumed):
            guard opening != nil else { break }
            opening?.id = id
            named(id)
            opening = nil
            openID = id
            openVideo = video
            videos[id] = video
            var thread = threads[id] ?? Thread()
            thread.opens += 1
            if !resumed { thread.loaded = true }
            threads[id] = thread
            var out: [ChatRequest] = []
            if shown == .chat(id) { phase = .ready }
            // A read that already failed is not asked again here: she can choose the chat again.
            if resumed && !thread.loaded && !thread.readFailed && !reading.contains(id) {
                reading.insert(id)
                out.append(.read(id))
            }
            return out + next()
        case .shut(let id, let code, let words):
            let wasOpening = opening?.id == id
            if code == "day-over" {
                if wasOpening { opening = nil }
                leave(id, words)
                if id == openID { forgetOpen() }
                return [.list] + (wasOpening ? next() : [])
            }
            // The host names the chat it is opening before it says anything of it: a shut that comes first is of that chat's own
            // run that was ending, and the opening goes on.
            if wasOpening && opening?.named == false {
                if id == openID { forgetOpen() }
                giveBack(id)
                dropCards(id)
                return [.list]
            }
            if wasOpening {
                named(id)
                opening = nil
            }
            if id == openID { forgetOpen() }
            giveBack(id)
            dropCards(id)
            if shown == .chat(id) { phase = .shut(words.isEmpty ? LibraryWords.chatFailed : words) }
            return [.list] + (wasOpening ? next() : [])
        case .turn(let id, let by, let words):
            guard id == openID else { break }
            turnOpen = true
            quietWords = nil
            if by == "job" { append(id, .note(words)) }
        case .quiet(let id, let words):
            if id == openID { quietWords = words }
        case .message(let id, let message, let state):
            return heardMessage(id, message, state)
        case .text(let id, let block, let add):
            if id == openID { quietWords = nil }
            let item = blockID(id, block)
            if let at = threads[id]?.items.firstIndex(where: { $0.id == item }), case .claude(let text)? = threads[id]?.items[at].kind {
                threads[id]?.items[at].kind = .claude(text + add)
            } else {
                insert(id, ChatItem(id: item, kind: .claude(add)))
            }
        case .textWhole(let id, let block, let text):
            if id == openID { quietWords = nil }
            let item = blockID(id, block)
            if let at = threads[id]?.items.firstIndex(where: { $0.id == item }) {
                threads[id]?.items[at].kind = .claude(text)
            } else {
                insert(id, ChatItem(id: item, kind: .claude(text)))
            }
        case .textGone(let id, let block):
            let item = blockID(id, block)
            threads[id]?.items.removeAll { $0.id == item }
        case .card(let id, let card, let questions):
            if id == openID { quietWords = nil }
            let opens = threads[id]?.opens ?? 0
            insert(id, ChatItem(id: "\(opens):card:\(card)", kind: .card(ChatCard(card: card, questions: questions, answers: nil, gone: false))))
        case .cardGone(let id, let card):
            dropCards(id) { $0.card == card }
        case .jobs(let id, let jobs):
            guard id == openID else { break }
            openJobs = jobs
            if jobs.isEmpty && notice == jobNotice { notice = nil }
        case .turnEnd(let id, _, let words):
            if id == openID {
                turnOpen = false
                quietWords = nil
            }
            dropCards(id)
            if !words.isEmpty { append(id, .note(words)) }
            return [.list]
        case .history(let id, let messages, let more):
            reading.remove(id)
            if gone.contains(id) { break }
            var thread = threads[id] ?? Thread()
            if thread.loaded { break }
            let before = messages.enumerated().map { at, message in
                ChatItem(id: "h\(at)", kind: message.by == "claude" ? .claude(message.text) : .hers(message.text, waits: false))
            }
            thread.items = before + thread.items
            thread.loaded = true
            thread.older = more
            threads[id] = thread
        case .deleted(let id):
            if id == openID { forgetOpen() }
            dayOver[id] = nil
            entries.removeAll { $0.id == id }
            threads[id] = nil
            drafts[.chat(id)] = nil
            forgetCards(id)
            pages[id] = nil
            if shown == .chat(id) {
                shown = nil
                phase = .none
            }
        case .wrong(let asked, let id, let code, let words, let message):
            return refused(asked, id, code, words, message)
        case .ended(_, let words):
            forgetHost()
            if quitting { break }
            if words.isEmpty { couldNotStart() } else { host = .ended(words) }
        case .page(let id, let page):
            // Only the chat the host has open asks for one.
            if id == openID { pages[id] = page }
        }
        return []
    }

    private mutating func heardMessage(_ id: String, _ message: String, _ state: String) -> [ChatRequest] {
        guard var thread = threads[id], let at = thread.held.firstIndex(where: { $0.message == message }) else { return [] }
        switch state {
        case "next":
            thread.held[at].taken = true
            if let item = thread.items.firstIndex(where: { $0.id == message }), case .hers(let words, _) = thread.items[item].kind {
                thread.items[item].kind = .hers(words, waits: true)
            }
            threads[id] = thread
        case "read":
            thread.held.remove(at: at)
            if let item = thread.items.firstIndex(where: { $0.id == message }), case .hers(let words, _) = thread.items[item].kind {
                thread.items[item].kind = .hers(words, waits: false)
            }
            threads[id] = thread
            if id == openID { turnOpen = true }
            if entry(id) == nil && !listAsked.contains(id) {
                listAsked.insert(id)
                return [.list]
            }
        case "dropped":
            let held = thread.held.remove(at: at)
            thread.items.removeAll { $0.id == message }
            threads[id] = thread
            drafts[.chat(id), default: Draft()].returned.append(held)
        default:
            break
        }
        return []
    }

    /// A request of the app's that the host did not do.
    private mutating func refused(_ asked: String, _ id: String, _ code: String, _ words: String, _ message: String?) -> [ChatRequest] {
        switch asked {
        case "open":
            guard let was = opening else { return [] }
            opening = nil
            let chosen = shown == was.target || (was.id != nil && shown == was.id.map(ChatTarget.chat))
            // A job holds the open chat: she is shown that one, where the job is and can be stopped.
            if code == "job", let open = openID, chosen || wanted != nil {
                wanted = nil
                shown = .chat(open)
                phase = .ready
                notice = words
                jobNotice = words
                return []
            }
            // One the host no longer has leaves as one whose day is past does: nothing of it stays on screen.
            if code == "day-over" || code == "gone", let chat = was.id {
                leave(chat, words)
                return [.list] + next()
            }
            if code == "before", let chat = was.id, chosen { return old(chat, nil) }
            if chosen {
                phase = .shut(words.isEmpty ? LibraryWords.chatFailed : words)
            }
            return next()
        case "say":
            // The host names the message it refused. One that names none: with no chat open none of hers will be read, and any other
            // refusal is of one message.
            if let message {
                giveBack(id, message: message)
            } else if code == "not-open" {
                giveBack(id)
            } else {
                giveBackRefused(id)
            }
            if !words.isEmpty { notice = words }
            if code == "day-over" { dayOver[id] = words }
        case "read":
            reading.remove(id)
            // No words of a chat whose day is past are given: it leaves.
            if code == "day-over" {
                dayOver[id] = words
                break
            }
            if threads[id]?.loaded != true {
                var thread = threads[id] ?? Thread()
                thread.readFailed = true
                threads[id] = thread
            }
            if !words.isEmpty { notice = words }
        case "delete":
            if !words.isEmpty { notice = words }
        case "answer":
            guard let at = threads[id]?.items.lastIndex(where: { item in
                if case .card(let card) = item.kind { return card.answers != nil }
                return false
            }), case .card(var card)? = threads[id]?.items[at].kind else { return [] }
            // A card that went while her answer was on its way stays gone, and what she typed waits in the box.
            if card.went {
                card.gone = true
                drafts[.chat(id), default: Draft()].append(
                    (card.answers ?? []).compactMap { answer in
                        if case .typed(let typed) = answer { return typed }
                        return nil
                    })
            }
            card.answers = nil
            threads[id]?.items[at].kind = .card(card)
        default:
            break
        }
        return []
    }

    // MARK: Her acts

    mutating func choose(_ target: ChatTarget, words: String?) -> [ChatRequest] {
        ask = nil
        notice = nil
        let target = resolved(target)
        // A held one that does not go on may be of a past day: the host is asked, and nothing of it is read first.
        if case .chat(let id) = target, let entry = entry(id), !entry.goes, !entry.held { return old(id, words) }
        if case .chat(let id) = target, id == openID, opening == nil {
            add(words, to: target)
            shown = target
            phase = .ready
            wanted = nil
            leaving = false
            return []
        }
        if answering && !leaving {
            ask = .leave(target, words: words)
            return []
        }
        add(words, to: target)
        return begin(target)
    }

    mutating func confirm() -> [ChatRequest] {
        guard let asked = ask else { return [] }
        ask = nil
        switch asked {
        case .delete(let id):
            notice = nil
            return [.delete(id)]
        case .leave(let target, let words):
            add(words, to: target)
            guard answering, let id = openID else { return begin(target) }
            leaving = true
            wanted = target
            shown = target
            phase = .opening(LibraryWords.chatChecking)
            return [.stop(id)]
        }
    }

    mutating func cancelAsk() { ask = nil }

    /// Talk to Claude's sentence into the box of `video`'s chat, or a new one's, as it stands: nothing is chosen, opened or shown.
    mutating func suggest(_ words: String, video: String?) {
        add(words, to: resolved(video.map(ChatTarget.video) ?? .new))
    }

    /// What she has on the card `item` of the chat shown.
    func cardDraft(_ item: String, _ questions: [ChatQuestion]) -> CardDraft {
        shownID.flatMap { cardDrafts[cardKey($0, item)] } ?? CardDraft(questions)
    }

    mutating func pickCard(_ item: String, _ question: Int, _ option: Int) {
        filling(item) { $0.pick(question, option) }
    }

    mutating func typeCard(_ item: String, _ question: Int, _ words: String) {
        filling(item) { $0.typing(question, words) }
    }

    private func cardKey(_ id: String, _ item: String) -> String { "\(id)/\(item)" }

    /// Changes what she has on a card of the chat shown that still waits for her.
    private mutating func filling(_ item: String, _ change: (inout CardDraft) -> Void) {
        guard let id = shownID, let held = threads[id]?.items.first(where: { $0.id == item }), case .card(let card) = held.kind,
              card.answers == nil, !card.gone else { return }
        var draft = cardDraft(item, card.questions)
        change(&draft)
        cardDrafts[cardKey(id, item)] = draft
    }

    private mutating func forgetCards(_ id: String) {
        cardDrafts = cardDrafts.filter { !$0.key.hasPrefix(cardKey(id, "")) }
    }

    mutating func type(_ words: String) {
        guard let shown else { return }
        drafts[shown] = Draft(returned: [], typed: words)
    }

    mutating func send(message: String) -> [ChatRequest] {
        guard canSend, let id = openID else { return [] }
        let words = draft
        count += 1
        // Her own goes last, after those of hers already waiting.
        threads[id, default: Thread()].items.append(ChatItem(id: message, kind: .hers(words, waits: false)))
        threads[id]?.held.append(Held(message: message, words: words, order: count))
        drafts[.chat(id)] = nil
        notice = nil
        return [.say(id: id, message: message, words: words)]
    }

    mutating func answer(_ card: String, _ answers: [ChatAnswer]) -> [ChatRequest] {
        guard host == .up, let id = openID, id == shownID, let at = threads[id]?.items.lastIndex(where: { item in
            if case .card(let held) = item.kind { return held.card == card && held.answers == nil && !held.gone }
            return false
        }), case .card(var held)? = threads[id]?.items[at].kind else { return [] }
        held.answers = answers
        threads[id]?.items[at].kind = .card(held)
        return [.answer(id: id, card: card, answers: answers)]
    }

    mutating func stop() -> [ChatRequest] {
        guard canStop, let id = openID else { return [] }
        return [.stop(id)]
    }

    mutating func stopJobs() -> [ChatRequest] {
        guard host == .up, let id = openID else { return [] }
        return jobs.map { .stopJob(id: id, job: $0) }
    }

    mutating func closePage() {
        if let id = shownID { pages[id] = nil }
    }

    /// The window's word on the page on screen, for the command that waits for it; nothing for a page no longer the one asked for.
    mutating func pageShown(at: Int, shown: Bool) -> [ChatRequest] {
        guard host == .up, let id = openID, id == shownID, pages[id]?.at == at else { return [] }
        return [.pageShown(id: id, at: at, shown: shown)]
    }

    mutating func askDelete(_ id: String) {
        guard entry(id) != nil, !(id == openID && answering) else { return }
        notice = nil
        ask = .delete(id)
    }

    mutating func openAgain() -> [ChatRequest] {
        guard let shown else { return [] }
        notice = nil
        return begin(shown)
    }

    // MARK: Helpers

    private func entry(_ id: String) -> ChatEntry? { entries.first { $0.id == id } }

    /// The host's list, without the chats that have left: it names one until it has deleted it.
    private mutating func list(_ chats: [ChatEntry]) { entries = chats.filter { !gone.contains($0.id) } }

    /// A chat whose day is past leaves the page and the list. What she had in its box waits for the next of its kind, and where
    /// it was shown the page says why.
    private mutating func leave(_ id: String, _ words: String) {
        dayOver[id] = nil
        guard !gone.contains(id) else { return }
        let kind = (entry(id)?.video ?? videos[id]).map(ChatTarget.video) ?? .new
        giveBack(id)
        dropCards(id)
        gone.insert(id)
        entries.removeAll { $0.id == id }
        threads[id] = nil
        forgetCards(id)
        pages[id] = nil
        move(.chat(id), to: kind)
        if wanted == .chat(id) { wanted = nil }
        guard shown == .chat(id) else { return }
        shown = kind
        phase = .shut(words.isEmpty ? LibraryWords.chatFailed : words)
        anew = kind
        notice = nil
    }

    /// A video's chat and a new chat as they stand now: the video's newest that goes on, or the open one when it is the video's and
    /// not yet listed; a new chat is the open one while that is about no video and nothing has been sent in it.
    private func resolved(_ target: ChatTarget) -> ChatTarget {
        // The one opening, chosen again.
        if let opening, opening.origin == target, let id = opening.id { return .chat(id) }
        // While another is opening the host is closing the open chat.
        let openID = opening == nil ? self.openID.flatMap { gone.contains($0) ? nil : $0 } : nil
        switch target {
        case .video(let video):
            if let id = openID, openVideo == video, entry(id) == nil { return .chat(id) }
            let newest = entries.filter { $0.video == video && $0.goes }.max { $0.last < $1.last }
            return newest.map { .chat($0.id) } ?? target
        case .new:
            if let id = openID, openVideo == nil, entry(id) == nil, unspoken(id) { return .chat(id) }
            return target
        case .chat:
            return target
        }
    }

    /// Whether nothing of hers is in a chat's thread, so that the host keeps no record of it.
    private func unspoken(_ id: String) -> Bool {
        !(threads[id]?.items.contains { item in
            if case .hers = item.kind { return true }
            return false
        } ?? false)
    }

    /// Talk to Claude's sentence into the box of `target`.
    private mutating func add(_ words: String?, to target: ChatTarget) {
        guard let words else { return }
        drafts[target, default: Draft()].add(words)
    }

    /// A chat from before an update is shown and read, never opened, and the open one is left as it is.
    private mutating func old(_ id: String, _ words: String?) -> [ChatRequest] {
        add(words, to: .chat(id))
        shown = .chat(id)
        phase = .old
        wanted = nil
        leaving = false
        guard host == .up, threads[id]?.loaded != true, !reading.contains(id) else { return [] }
        reading.insert(id)
        return [.read(id)]
    }

    /// Shows `target` and asks for it to be opened, now or once the host can.
    private mutating func begin(_ asked: ChatTarget) -> [ChatRequest] {
        var target = asked
        // A chat nothing was said in is gone once the host has closed it: another of its kind is opened.
        if case .chat(let id) = target, id != openID, id != opening?.id, entry(id) == nil, unspoken(id) {
            target = videos[id].map(ChatTarget.video) ?? .new
            move(asked, to: target)
            if shown == asked { shown = target }
        }
        let resolved = resolved(target)
        move(target, to: resolved)
        if case .chat(let id) = resolved, let entry = entry(id), !entry.goes, !entry.held { return old(id, nil) }
        shown = resolved
        if case .chat(let id) = resolved, id == openID, opening == nil {
            phase = .ready
            wanted = nil
            return []
        }
        guard host == .up, opening == nil, !(leaving && answering) else {
            if let opening, opening.target == resolved || opening.id.map(ChatTarget.chat) == resolved {
                wanted = nil
                phase = .opening(opening.words)
            } else {
                wanted = resolved
                phase = .opening(LibraryWords.chatChecking)
            }
            return []
        }
        var out: [ChatRequest] = []
        var id: String?
        if case .chat(let chat) = resolved {
            id = chat
            if threads[chat]?.loaded != true && !reading.contains(chat) && entry(chat)?.goes == true {
                reading.insert(chat)
                threads[chat]?.readFailed = false
                out.append(.read(chat))
            }
        }
        opening = Opening(origin: resolved, target: resolved, id: id)
        phase = .opening(LibraryWords.chatChecking)
        return out + [.open(resolved)]
    }

    /// What was wanted while the last open was outstanding.
    private mutating func next() -> [ChatRequest] {
        guard !leaving, let target = wanted else { return [] }
        wanted = nil
        return begin(target)
    }

    /// The chat that was opening turns out to be `id`: what she typed for it moves there, and so does what is shown.
    private mutating func named(_ id: String) {
        guard let was = opening?.target else { return }
        let chat = ChatTarget.chat(id)
        move(was, to: chat)
        if shown == was { shown = chat }
        if wanted == was { wanted = nil }
        opening?.target = chat
    }

    private mutating func move(_ from: ChatTarget, to: ChatTarget) {
        guard from != to, let draft = drafts.removeValue(forKey: from) else { return }
        drafts[to, default: Draft()].join(draft)
    }

    /// The host has ended the chat that was open, to open another or for good.
    private mutating func forgetOpen() {
        if let id = openID {
            giveBack(id)
            dropCards(id)
            // Words typed into a chat nothing was said in, no longer shown, wait for the next one of its kind.
            if shown != .chat(id), entry(id) == nil, unspoken(id) { move(.chat(id), to: videos[id].map(ChatTarget.video) ?? .new) }
        }
        openID = nil
        openVideo = nil
        turnOpen = false
        openJobs = []
        quietWords = nil
    }

    /// Every message of `id` still held goes back to its box, once, and out of the thread.
    private mutating func giveBack(_ id: String) {
        guard var thread = threads[id], !thread.held.isEmpty else { return }
        let held = thread.held
        thread.held = []
        thread.items.removeAll { item in held.contains { $0.message == item.id } }
        threads[id] = thread
        drafts[.chat(id), default: Draft()].returned += held
    }

    /// The message the host refused, when it names none: the newest it has not said it took. Those before it stay to be read.
    private mutating func giveBackRefused(_ id: String) {
        guard let held = threads[id]?.held.last(where: { !$0.taken }) else { return }
        giveBack(id, message: held.message)
    }

    /// One message of `id` still held goes back to its box and out of the thread.
    private mutating func giveBack(_ id: String, message: String) {
        guard var thread = threads[id], let at = thread.held.firstIndex(where: { $0.message == message }) else { return }
        let held = thread.held.remove(at: at)
        thread.items.removeAll { $0.id == held.message }
        threads[id] = thread
        drafts[.chat(id), default: Draft()].returned.append(held)
    }

    private mutating func giveBackAll() {
        for id in threads.keys { giveBack(id) }
    }

    /// The cards `which` picks are put away. One with no answer is gone, and what she had typed on it goes into the chat's box.
    private mutating func dropCards(_ id: String, _ which: (ChatCard) -> Bool = { _ in true }) {
        guard var thread = threads[id] else { return }
        for at in thread.items.indices {
            guard case .card(var card) = thread.items[at].kind, !card.gone, which(card) else { continue }
            card.went = true
            if card.answers == nil {
                card.gone = true
                if let draft = cardDrafts.removeValue(forKey: cardKey(id, thread.items[at].id)), !draft.ownWords.isEmpty {
                    drafts[.chat(id), default: Draft()].append(draft.ownWords)
                }
            }
            thread.items[at].kind = .card(card)
        }
        threads[id] = thread
    }

    private func blockID(_ id: String, _ block: String) -> String { "\(threads[id]?.opens ?? 0):\(block)" }

    /// A new item goes before her messages still waiting at the end.
    private mutating func insert(_ id: String, _ item: ChatItem) {
        var thread = threads[id] ?? Thread()
        var at = thread.items.endIndex
        while at > thread.items.startIndex, thread.held.contains(where: { $0.message == thread.items[at - 1].id }) { at -= 1 }
        thread.items.insert(item, at: at)
        threads[id] = thread
    }

    private mutating func append(_ id: String, _ kind: ChatItem.Kind) {
        count += 1
        insert(id, ChatItem(id: "n\(count)", kind: kind))
    }
}

/// What VoiceOver is told of a change (W20): a new card's question, else a new line, else a new last note; else nothing.
func chatSays(from old: ChatState, to new: ChatState) -> String? {
    let known = Set(old.items.map(\.id))
    for item in new.items.reversed() {
        if case .card(let card) = item.kind, card.answers == nil, !card.gone, !known.contains(item.id), let first = card.questions.first {
            return LibraryWords.asks(first.question)
        }
    }
    if let line = new.line, line != old.line { return line }
    if let last = new.items.last(where: { if case .note = $0.kind { return true }; return false }), !known.contains(last.id), case .note(let words) = last.kind {
        return words
    }
    return nil
}

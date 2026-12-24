// Her chat in the app, the window's side (design 2026-12-23-chat-in-the-app; plan L5 part 2): what the app asks of chat-host.js and
// what it says back, one JSON object a line ("chat": 1, plan part 1's line protocol), a chat's title, a card's answers and the whole
// state of one window's chat. It imports only Foundation, so studio-check is compiled from it and node's tests drive it.
import Foundation

/// Part 3 makes this true (plan L5 part 2, "What is off until part 3 lands"). Until then a real build shows no chat and starts no host.
let chatShipped = false

/// Whether the app has a chat: once it is shipped, and in a stand-in build.
func chatOffered(shipped: Bool, fake: Bool) -> Bool { shipped || fake }

/// The command line of the host, chat-host.js, with no argument, routed as edit.js is (`studioScript`).
func chatCommand(app: String, dev: Bool, checkout: String?) -> Command? {
    studioScript(app: app, dev: dev, checkout: checkout, script: "chat-host.js", arguments: [])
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
    case wrong(asked: String, id: String, code: String, words: String)
    case ended(code: String, words: String)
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
        return .wrong(asked: f.string("do") ?? "", id: id ?? "", code: code, words: words)
    case "ended":
        guard let code = f.string("code"), let words else { return nil }
        return .ended(code: code, words: words)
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

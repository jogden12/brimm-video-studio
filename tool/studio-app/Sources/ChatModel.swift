// The chat of one window, the model (plan L5 part 2, Task 5): it starts the host (ChatClient), puts her acts and the host's lines
// into the state (Chat.swift), sends what the state asks, puts its questions to her, tells VoiceOver what changed, and gives a host
// that never answers up. It is not observed by AppModel, so a reply does not redraw the library.
import AppKit
import Foundation

/// One question before something is done: `act` is the first button and `cancel` the second. Escape is Cancel and Return presses
/// neither, so a key pressed while typing never stops a reply or deletes a chat. True for `act`.
func chatAlert(_ title: String, _ text: String, act: String) -> Bool {
    let alert = NSAlert()
    alert.messageText = title
    alert.informativeText = text
    alert.addButton(withTitle: act)
    alert.addButton(withTitle: LibraryWords.cancel)
    alert.buttons[0].keyEquivalent = ""
    alert.buttons[1].keyEquivalent = "\u{1b}"
    return alert.runModal() == .alertFirstButtonReturn
}

/// How long the host has to say it is ready, and an opening to end: a self-test may take "a minute or so".
private let chatReadyLimit = 60.0
private let chatOpenLimit = 360.0
/// How long a host that was closed has to end before SIGTERM.
private let chatEndLimit = 20.0

final class ChatModel: ObservableObject {
    @Published private(set) var state = ChatState()
    /// Hide chats; it lasts until the app quits.
    @Published var listHidden = false
    /// It goes up when the box should take the keyboard.
    @Published private(set) var focus = 0

    /// The message box's view, while it is on screen.
    weak var boxView: NSTextView?

    /// Called when the last host has ended, for a quit that waits.
    var onEnded: (() -> Void)?
    /// Called when the app itself had to say the chat couldn't start, for the failure to be noted.
    var onFailed: (() -> Void)?

    private var client: ChatClient?
    /// Hosts that were closed and have not ended. Each is kept until its end, since its callbacks hold it weakly.
    private var closing: [ChatClient] = []
    private var command: Command?
    private var environment: [String: String] = [:]
    private var readyClock: DispatchWorkItem?
    private var openClock: DispatchWorkItem?
    /// Whether her question is up.
    private var asking = false

    /// Whether a host's process runs, so that a quit waits for it.
    var holdsQuit: Bool { client?.isRunning == true || closing.contains { $0.isRunning } }

    /// Starts the host the first time the chat can have one. A host that has ended is started again only by Try again.
    func begin(command: Command, environment: [String: String]) {
        guard state.host == .off, client == nil, !state.quitting else { return }
        self.command = command
        self.environment = environment
        start()
    }

    func tryAgain() {
        guard case .ended = state.host, state.hostGone else { return }
        start()
    }

    func choose(_ target: ChatTarget, words: String? = nil) {
        act { $0.choose(target, words: words) }
        focus += 1
    }

    func type(_ words: String) {
        act {
            $0.type(words)
            return []
        }
    }

    func send() {
        // What an input method is still composing is hers too: it is committed into the box before the box is read.
        if let box = boxView, box.hasMarkedText() {
            box.unmarkText()
            box.inputContext?.discardMarkedText()
            type(box.string)
        }
        let id = UUID().uuidString.lowercased()
        act { $0.send(message: id) }
        // At once: the emptied box is drawn only later, and a key that came first would bring the sent words back.
        if state.draft.isEmpty { boxView?.string = "" }
        focus += 1
    }

    func stop() { act { $0.stop() } }

    func stopJobs() { act { $0.stopJobs() } }

    func answer(_ card: String, _ answers: [ChatAnswer]) { act { $0.answer(card, answers) } }

    func askDelete(_ id: String) {
        act {
            $0.askDelete(id)
            return []
        }
    }

    func openAgain() { act { $0.openAgain() } }

    func closePage() {
        act {
            $0.closePage()
            return []
        }
    }

    func pageShown(at: Int, shown: Bool) { act { $0.pageShown(at: at, shown: shown) } }

    /// A sentence for a chat's box that nothing asked her for just now: the keyboard stays where it is.
    func suggest(_ words: String, video: String?) {
        act {
            $0.suggest(words, video: video)
            return []
        }
    }

    func pickCard(_ item: String, _ question: Int, _ option: Int) {
        act {
            $0.pickCard(item, question, option)
            return []
        }
    }

    func typeCard(_ item: String, _ question: Int, _ words: String) {
        act {
            $0.typeCard(item, question, words)
            return []
        }
    }

    /// The app is quitting: nothing starts after this, and the host's stdin is closed, which ends it.
    func endForQuit() {
        act {
            $0.quitting = true
            return []
        }
        client?.end()
    }

    /// The quit will not wait: what still runs gets SIGTERM and is no longer waited for.
    func letGo() {
        client?.stop()
        for old in closing { old.stop() }
        client = nil
        closing = []
    }

    // MARK: Inside

    private func start() {
        guard let command, !state.quitting else { return }
        if let old = client { close(old) }
        let client = ChatClient(command: command, environment: environment)
        client.onLines = { [weak self, weak client] lines in
            guard let self, let client, client === self.client else { return }
            self.heard(lines)
        }
        client.onEnd = { [weak self, weak client] status in
            guard let self, let client else { return }
            self.ended(client, status: status)
        }
        self.client = client
        act {
            $0.started()
            return []
        }
        if client.start() {
            LibraryLog.chat("started", status: 0)
        } else {
            ended(client, status: -1)
        }
    }

    /// A batch of the host's lines, taken into the state and drawn once.
    private func heard(_ lines: [String]) {
        let events = lines.compactMap(readChatLine)
        // An opening that ended starts the next one's clock afresh.
        if events.contains(where: { event in
            switch event {
            case .opened, .shut, .wrong: return true
            default: return false
            }
        }) {
            openClock?.cancel()
            openClock = nil
        }
        act { state in events.flatMap { state.took($0) } }
    }

    private func ended(_ ended: ChatClient, status: Int32) {
        closing.removeAll { $0 === ended }
        LibraryLog.chat("ended", status: Int(status))
        // One given up on was closed first, so it is no longer the client when it ends.
        if ended === client || (client == nil && closing.isEmpty) {
            client = nil
            act {
                $0.hostEnded(status: status)
                return []
            }
        }
        if !holdsQuit { onEnded?() }
    }

    /// Closes a host's stdin, and sends it SIGTERM if it has not ended in time.
    private func close(_ old: ChatClient) {
        if client === old { client = nil }
        guard old.isRunning else { return }
        closing.append(old)
        old.end()
        DispatchQueue.main.asyncAfter(deadline: .now() + chatEndLimit) {
            if old.isRunning { old.stop() }
        }
    }

    /// Something never came: the window says so and the host is closed.
    private func giveUp() {
        LibraryLog.chat("late", status: -1)
        act {
            $0.gaveUp()
            return []
        }
        if let client { close(client) }
    }

    /// Makes `change` to a copy of the state, publishes it once and sends what it asks for.
    private func act(_ change: (inout ChatState) -> [ChatRequest]) {
        var next = state
        let requests = change(&next)
        let failed = next.failures > state.failures
        publish(next)
        for request in requests {
            if let line = request.line { client?.send(line) }
        }
        watch()
        if failed { onFailed?() }
    }

    private func publish(_ next: ChatState) {
        let before = state
        guard next != before else { return }
        state = next
        if let words = chatSays(from: before, to: next) { announce(words) }
        // From the run loop, not the main queue: the question waits inside its block, and the host's lines come on that queue.
        if next.ask != nil && next.ask != before.ask { RunLoop.main.perform { [weak self] in self?.put() } }
    }

    /// Puts the state's question to her and takes the answer.
    private func put() {
        guard !asking, let asked = state.ask else { return }
        asking = true
        let yes: Bool
        switch asked {
        case .leave: yes = chatAlert(LibraryWords.stillAnswering, LibraryWords.leaveChatText, act: LibraryWords.stopAndOpen)
        case .delete: yes = chatAlert(LibraryWords.deleteChatTitle, LibraryWords.deleteChatText, act: LibraryWords.delete)
        }
        asking = false
        // The question changed while it was up: the new one is put instead.
        guard state.ask == asked else {
            RunLoop.main.perform { [weak self] in self?.put() }
            return
        }
        act { state in
            if yes { return state.confirm() }
            state.cancelAsk()
            return []
        }
    }

    /// Starts and stops the two clocks as the state says.
    private func watch() {
        readyClock = clock(readyClock, running: state.host == .starting, limit: chatReadyLimit)
        openClock = clock(openClock, running: state.host == .up && state.waitsForOpen, limit: chatOpenLimit)
    }

    private func clock(_ clock: DispatchWorkItem?, running: Bool, limit: Double) -> DispatchWorkItem? {
        guard running else {
            clock?.cancel()
            return nil
        }
        if let clock { return clock }
        let item = DispatchWorkItem { [weak self] in self?.giveUp() }
        DispatchQueue.main.asyncAfter(deadline: .now() + limit, execute: item)
        return item
    }

    private func announce(_ words: String) {
        guard let app = NSApp, let window = app.mainWindow ?? app.keyWindow else { return }
        NSAccessibility.post(
            element: window, notification: .announcementRequested,
            userInfo: [.announcement: words, .priority: NSAccessibilityPriorityLevel.high.rawValue])
    }
}

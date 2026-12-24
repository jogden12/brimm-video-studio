// The chat's views (plan L5 part 2, Tasks 6 and 7): the title bar's Library | Chat switch, and the Chat page, the list of chats beside
// the thread. They draw only what ChatState gives, and every word of hers, of Claude's and of a title is drawn as written (verbatim),
// so nothing is read as Markdown unless ChatText read it. The brand test reads this file: the window's bans hold for every line in it.
import AppKit
import SwiftUI

/// The names the library gives its videos, by id.
func videoNames(_ list: LibraryList?) -> [String: String] {
    Dictionary((list?.videos ?? []).compactMap { row in row.id.map { ($0, row.name) } }, uniquingKeysWith: { first, _ in first })
}

// MARK: The switch

/// Library | Chat in the middle of the title bar: one square control of two parts, as the Add sheet's Move and Copy are.
struct PaneSwitch: View {
    @ObservedObject var model: AppModel

    var body: some View {
        HStack(spacing: 0) {
            PanePart(model: model, words: LibraryWords.library, on: model.pane == .library) { model.show(.library) }
            Rectangle().fill(Brand.primary).frame(width: 1)
            PanePart(model: model, words: LibraryWords.chat, on: model.pane == .chat) { model.show(.chat) }
        }
        .fixedSize()
        .overlay(Rectangle().stroke(Brand.primary, lineWidth: 1))
        .accessibilityElement(children: .contain)
    }
}

private struct PanePart: View {
    let model: AppModel
    let words: String
    let on: Bool
    let act: () -> Void

    var body: some View {
        Button(action: act) {
            Text(verbatim: words)
                .font(LibraryFont.uiMedium)
                .foregroundColor(on ? Brand.onPrimary : Brand.text)
                .padding(.horizontal, 12)
                .padding(.vertical, 5)
                .background(on ? Brand.primary : Brand.background)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(words)
        .accessibilityAddTraits(on ? .isSelected : [])
        .modifier(TellsFocus(model: model))
    }
}

// MARK: The page

/// The Chat half of the window's middle: the list about 210 wide, a line, and the thread; and, when the chat shows a page, a line and
/// the page, the thread then 380 to 520 wide and the page the rest, at least 380.
struct ChatPage: View {
    @ObservedObject var model: AppModel
    @ObservedObject var chat: ChatModel

    var body: some View {
        let names = videoNames(model.libraryState.list)
        HStack(spacing: 0) {
            if !chat.listHidden {
                ChatList(chat: chat, names: names).frame(width: 210)
                PaneLine()
            }
            let page = chat.state.page
            ChatThread(chat: chat, names: names).frame(minWidth: page == nil ? nil : 380, maxWidth: page == nil ? .infinity : 520)
            if let page {
                PaneLine()
                PagePane(chat: chat, page: page).id(page.at).frame(minWidth: 380, maxWidth: .infinity)
            }
        }
    }
}

// MARK: The list

/// New chat, then the chats, newest first, and Hide chats at the foot.
struct ChatList: View {
    @ObservedObject var chat: ChatModel
    let names: [String: String]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: { chat.choose(.new) }) {
                ButtonWords(words: LibraryWords.newChat).frame(maxWidth: .infinity)
            }
            .buttonStyle(SecondaryButtonStyle())
            .accessibilityLabel(LibraryWords.newChat)
            .padding(12)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 2) {
                    ForEach(chat.state.entries.sorted { $0.last > $1.last }, id: \.id) { entry in
                        ChatRow(chat: chat, entry: entry, names: names)
                    }
                }
                .padding(.horizontal, 12)
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel(LibraryWords.chats)
            Button(action: { chat.listHidden = true }) {
                Text(verbatim: LibraryWords.hideChats)
                    .font(LibraryFont.small)
                    .foregroundColor(Brand.muted)
                    .padding(.horizontal, 20)
                    .padding(.vertical, 10)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(LibraryWords.hideChats)
        }
    }
}

/// One chat: its title, and under it its video's name or that it is deleted tomorrow, or that Claude is answering in it.
private struct ChatRow: View {
    @ObservedObject var chat: ChatModel
    let entry: ChatEntry
    let names: [String: String]

    var body: some View {
        let chosen = chat.state.shown == .chat(entry.id)
        let title = chatTitle(entry, names: names, zone: .current)
        let answering = chat.state.answering && chat.state.openID == entry.id && !chosen
        let under = answering ? LibraryWords.chatAnswering : chatUnder(entry, names: names, zone: .current)
        Button(action: { chat.choose(.chat(entry.id)) }) {
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: title).font(LibraryFont.ui).lineLimit(1).truncationMode(.tail)
                if let under {
                    Text(verbatim: under).font(LibraryFont.small).foregroundColor(chosen ? Brand.text : Brand.muted).lineLimit(1)
                }
            }
            .foregroundColor(Brand.text)
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(chosen ? Brand.chosenView : Color.clear)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityValue(under ?? "")
        .accessibilityAddTraits(chosen ? .isSelected : [])
    }
}

// MARK: The thread

/// The chat shown: its title at its head, then what was said, and the foot with the line, the jobs and the box.
struct ChatThread: View {
    @ObservedObject var chat: ChatModel
    let names: [String: String]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                if chat.listHidden {
                    Button(action: { chat.listHidden = false }) { ButtonWords(words: LibraryWords.showChats) }
                        .buttonStyle(SecondaryButtonStyle())
                        .accessibilityLabel(LibraryWords.showChats)
                }
                if let title {
                    Text(verbatim: title).font(LibraryFont.heading).lineLimit(1).accessibilityAddTraits(.isHeader)
                }
                Spacer(minLength: 0)
                if let id = listedID {
                    Button(action: { chat.askDelete(id) }) { ButtonWords(words: LibraryWords.deleteChat) }
                        .buttonStyle(SecondaryButtonStyle())
                        .accessibilityLabel(LibraryWords.deleteChat)
                        .disabled(!chat.state.canDelete)
                }
            }
            .frame(maxWidth: 680, alignment: .leading)
            .padding(20)
            if chat.state.shown == nil {
                Text(verbatim: LibraryWords.chooseChat)
                    .font(LibraryFont.ui)
                    .foregroundColor(Brand.muted)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ChatMessages(chat: chat)
            }
            if chat.state.shown != nil || chat.state.line != nil {
                ChatFoot(chat: chat)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .foregroundColor(Brand.text)
    }

    private var listedID: String? {
        guard case .chat(let id)? = chat.state.shown, chat.state.entries.contains(where: { $0.id == id }) else { return nil }
        return id
    }

    /// A listed chat's title; a video's new chat is its video's name, any other new one New chat.
    private var title: String? {
        guard let shown = chat.state.shown else { return nil }
        if case .chat(let id) = shown, let entry = chat.state.entries.first(where: { $0.id == id }) {
            return chatTitle(entry, names: names, zone: .current)
        }
        return chat.state.shownVideo.flatMap { names[$0] } ?? LibraryWords.newChat
    }
}

/// Whether the thread follows its end. It is not published: it only decides the next scroll.
private final class Following: ObservableObject {
    var on = true
    var height = CGFloat(0)
}

/// The messages, newest at the foot, which stays in view while she is there and jumps there when she sends.
private struct ChatMessages: View {
    @ObservedObject var chat: ChatModel
    @StateObject private var following = Following()

    private static let end = "chat-end"

    var body: some View {
        GeometryReader { space in
            ScrollViewReader { scroll in
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        if chat.state.older {
                            Text(verbatim: LibraryWords.chatOlder).font(LibraryFont.small).foregroundColor(Brand.muted)
                        }
                        ForEach(rows, id: \.item.id) { row in
                            ChatMessage(chat: chat, item: row.item, speaker: row.speaker)
                        }
                        Color.clear.frame(height: 1).id(ChatMessages.end)
                    }
                    .frame(maxWidth: 680, alignment: .leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 20)
                    // Where the column is in the scrolled view, so that new words can be followed: macOS 13 gives no scroll position,
                    // and a preference set in a ScrollView's content did not reach it here.
                    .background(
                        GeometryReader { column in
                            Color.clear.onChange(of: column.frame(in: .named("chat-thread"))) { place in
                                placed(place, in: space.size.height, scroll)
                            }
                        })
                }
                .coordinateSpace(name: "chat-thread")
                // A foot that grew takes from the view: the end stays in sight.
                .onChange(of: space.size.height) { _ in
                    if following.on { go(scroll) }
                }
                .onChange(of: hers) { _ in
                    following.on = true
                    go(scroll)
                }
                .onChange(of: chat.state.shown) { _ in
                    following.on = true
                    go(scroll)
                }
                .onAppear { go(scroll) }
            }
        }
    }

    /// Words that grew keep the decision made before they came; a scroll of hers makes it anew.
    private func placed(_ column: CGRect, in height: CGFloat, _ scroll: ScrollViewProxy) {
        if column.height == following.height {
            following.on = followsEnd(below: Double(column.maxY - height))
        } else {
            following.height = column.height
            if following.on { go(scroll) }
        }
    }

    private func go(_ scroll: ScrollViewProxy) {
        DispatchQueue.main.async { scroll.scrollTo(ChatMessages.end, anchor: .bottom) }
    }

    /// The ids of her messages, so that each one she sends is shown at once.
    private var hers: [String] {
        chat.state.items.compactMap { item in
            if case .hers = item.kind { return item.id }
            return nil
        }
    }

    /// Each item with its speaker's name, said once for a run of the same speaker.
    private var rows: [(item: ChatItem, speaker: String?)] {
        var last: String?
        return chat.state.items.map { item in
            let speaker: String?
            switch item.kind {
            case .hers: speaker = LibraryWords.you
            case .claude, .card: speaker = LibraryWords.claude
            case .note: speaker = nil
            }
            guard let speaker else { return (item, nil) }
            defer { last = speaker }
            return (item, speaker == last ? nil : speaker)
        }
    }
}

private struct ChatMessage: View {
    @ObservedObject var chat: ChatModel
    let item: ChatItem
    let speaker: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let speaker {
                Text(verbatim: speaker).font(LibraryFont.smallMedium).foregroundColor(Brand.sectionLabel)
            }
            switch item.kind {
            case .hers(let words, let waits):
                Text(verbatim: words)
                    .font(LibraryFont.ui)
                    .textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(10)
                    .background(Brand.chosenRow)
                if waits {
                    Text(verbatim: LibraryWords.chatNext).font(LibraryFont.small).foregroundColor(Brand.muted)
                }
            case .claude(let text):
                ChatWords(text: text).equatable()
            case .card(let card):
                ChatCardView(
                    card: card, draft: chat.state.cardDraft(item.id, card.questions), pick: { chat.pickCard(item.id, $0, $1) },
                    type: { chat.typeCard(item.id, $0, $1) }, act: { chat.answer(card.card, $0) })
            case .note(let words):
                Text(verbatim: words).font(LibraryFont.small).foregroundColor(Brand.muted).textSelection(.enabled)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: Claude's words

/// One of Claude's replies, parsed only when its text changes. Only a web address chatLink passes can be opened.
struct ChatWords: View, Equatable {
    let text: String

    var body: some View {
        let blocks = chatBlocks(text)
        VStack(alignment: .leading, spacing: 8) {
            ForEach(blocks.indices, id: \.self) { at in ChatBlockView(block: blocks[at]) }
        }
        .textSelection(.enabled)
        .environment(\.openURL, OpenURLAction { url in
            if let safe = chatLink(url.absoluteString) { NSWorkspace.shared.open(safe) }
            return .handled
        })
    }
}

/// A block's words as they are drawn, span by span: nothing in them is read as Markdown.
private func chatWords(_ spans: [ChatSpan], _ base: Font) -> AttributedString {
    var out = AttributedString()
    for span in spans {
        var part = AttributedString(span.text)
        part.font = span.medium ? LibraryFont.uiMedium : base
        if span.link, let url = chatLink(span.text) {
            part.link = url
            part.underlineStyle = .single
            part.foregroundColor = Brand.primary
        }
        out += part
    }
    return out
}

private struct ChatBlockView: View {
    let block: ChatBlock

    var body: some View {
        switch block {
        case .paragraph(let spans):
            words(spans, LibraryFont.ui)
        case .heading(let spans):
            words(spans, LibraryFont.uiMedium).accessibilityAddTraits(.isHeader)
        case .item(let depth, let mark, let spans):
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                Text(verbatim: mark).font(LibraryFont.ui).frame(width: 20, alignment: .leading)
                words(spans, LibraryFont.ui)
            }
            .padding(.leading, CGFloat(depth) * 16)
        case .code(let code):
            ScrollView(.horizontal) {
                Text(verbatim: code).font(LibraryFont.small).fixedSize().padding(8)
            }
            .overlay(Rectangle().stroke(Brand.line, lineWidth: 1))
        case .table(let header, let rows):
            ScrollView(.horizontal) {
                Grid(alignment: .topLeading, horizontalSpacing: 0, verticalSpacing: 0) {
                    GridRow { ForEach(header.indices, id: \.self) { at in cell(header[at], LibraryFont.smallMedium) } }
                    ForEach(rows.indices, id: \.self) { row in
                        GridRow { ForEach(rows[row].indices, id: \.self) { at in cell(rows[row][at], LibraryFont.small) } }
                    }
                }
                .fixedSize()
            }
        }
    }

    private func words(_ spans: [ChatSpan], _ font: Font) -> some View {
        Text(chatWords(spans, font)).tint(Brand.primary).fixedSize(horizontal: false, vertical: true)
    }

    /// A table's cell, at most 260 wide, its words wrapping.
    private func cell(_ spans: [ChatSpan], _ font: Font) -> some View {
        Text(chatWords(spans, font))
            .tint(Brand.primary)
            .frame(maxWidth: 260, alignment: .leading)
            .padding(6)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .border(Brand.line, width: 0.5)
    }
}

// MARK: A card

/// An option's button: its words as they are drawn, faded only while it is pressed. The system's plain style would also fade it once
/// the card is answered, and her choice with it.
private struct CardOptionStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.7 : 1)
    }
}

/// When a card last appeared or moved. It is not published: it only decides whether a click counts.
private final class Still: ObservableObject {
    private(set) var since = ProcessInfo.processInfo.systemUptime

    func moved() { since = ProcessInfo.processInfo.systemUptime }
}

/// Claude's question: one button an option and "Something else…". One question of one choice is answered by one click; any other by
/// Send answer. No key answers it. What she has picked and typed is the state's (`draft`), so it lasts while she looks elsewhere.
struct ChatCardView: View {
    let card: ChatCard
    let draft: CardDraft
    let pick: (Int, Int) -> Void
    let type: (Int, String) -> Void
    let act: ([ChatAnswer]) -> Void
    @StateObject private var still = Still()

    private var open: Bool { card.answers == nil && !card.gone }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(card.questions.indices, id: \.self) { at in question(at, card.questions[at]) }
            if open && !draft.atOnce {
                Button(action: send) { ButtonWords(words: LibraryWords.sendAnswer) }
                    .buttonStyle(MainButtonStyle())
                    .accessibilityLabel(LibraryWords.sendAnswer)
                    .disabled(draft.answers == nil)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(Rectangle().stroke(card.gone ? Brand.line : Brand.primary, lineWidth: 1))
        .background(
            GeometryReader { card in
                Color.clear
                    .onAppear { still.moved() }
                    .onChange(of: card.frame(in: .named("chat-thread"))) { _ in still.moved() }
            })
        .accessibilityElement(children: .contain)
        .accessibilityLabel(LibraryWords.asks(card.questions.first?.question ?? ""))
    }

    private func question(_ at: Int, _ question: ChatQuestion) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: question.header)
                .font(LibraryFont.label)
                .tracking(LibraryType.labelTracking)
                .textCase(.uppercase)
                .foregroundColor(card.gone ? Brand.muted : Brand.sectionLabel)
            Text(verbatim: question.question)
                .font(LibraryFont.uiMedium)
                .foregroundColor(card.gone ? Brand.muted : Brand.text)
                .fixedSize(horizontal: false, vertical: true)
            if !card.gone {
                ForEach(question.options.indices, id: \.self) { number in option(at, number, question.options[number]) }
                somethingElse(at)
            }
        }
    }

    /// Whether an option is filled: picked before she answers, and in her answer once she has.
    private func filled(_ at: Int, _ number: Int, _ option: ChatOption) -> Bool {
        guard let answers = card.answers else { return draft.isPicked(at, number) }
        if answers.indices.contains(at), case .picked(let labels) = answers[at] { return labels.contains(option.label) }
        return false
    }

    private func option(_ at: Int, _ number: Int, _ option: ChatOption) -> some View {
        let picked = filled(at, number, option)
        let words = picked ? Brand.onPrimary : (card.answers != nil && !picked ? Brand.muted : Brand.text)
        return Button(action: {
            // A card that has only just come or moved takes no click that answers it at once.
            if draft.atOnce && !cardSettled(since: still.since, now: ProcessInfo.processInfo.systemUptime) { return }
            var next = draft
            next.pick(at, number)
            pick(at, number)
            if next.atOnce, let answers = next.answers { act(answers) }
        }) {
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: option.label).font(LibraryFont.uiMedium)
                if !option.description.isEmpty {
                    Text(verbatim: option.description).font(LibraryFont.small).foregroundColor(picked ? Brand.onPrimary : Brand.muted)
                }
            }
            .foregroundColor(words)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(picked ? Brand.primary : Color.clear)
            .overlay(Rectangle().stroke(picked ? Brand.primary : Brand.lineStrong, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(CardOptionStyle())
        .disabled(card.answers != nil)
        .accessibilityLabel(option.label)
        .accessibilityHint(option.description)
        .accessibilityAddTraits(picked ? .isSelected : [])
    }

    @ViewBuilder
    private func somethingElse(_ at: Int) -> some View {
        if let answers = card.answers {
            if answers.indices.contains(at), case .typed(let words) = answers[at] {
                Text(verbatim: words).font(LibraryFont.ui).textSelection(.enabled)
            }
        } else if draft.typed(at) != nil {
            HStack(spacing: 8) {
                TextField(LibraryWords.somethingElse, text: Binding(get: { draft.typed(at) ?? "" }, set: { type(at, $0) }))
                    .font(LibraryFont.ui)
                    .brandField()
                    .accessibilityLabel(LibraryWords.somethingElse)
                if draft.atOnce {
                    Button(action: send) { ButtonWords(words: LibraryWords.sendAnswer) }
                        .buttonStyle(MainButtonStyle())
                        .accessibilityLabel(LibraryWords.sendAnswer)
                        .disabled(draft.answers == nil)
                }
            }
        } else {
            Button(action: { type(at, "") }) {
                Text(verbatim: LibraryWords.somethingElse).font(LibraryFont.ui)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .overlay(Rectangle().stroke(Brand.lineStrong, lineWidth: 1))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(LibraryWords.somethingElse)
        }
    }

    private func send() {
        if let answers = draft.answers { act(answers) }
    }
}

// MARK: The foot

/// The line above the box, what runs in the background, and the box with Stop and Send.
private struct ChatFoot: View {
    @ObservedObject var chat: ChatModel

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Rectangle().fill(Brand.line).frame(height: 1)
            VStack(alignment: .leading, spacing: 8) {
                if let line = chat.state.line {
                    HStack(spacing: 12) {
                        if chat.state.working {
                            Working(text: line)
                        } else {
                            Text(verbatim: line).foregroundColor(Brand.muted).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                        }
                        again
                    }
                    .font(LibraryFont.ui)
                }
                if !chat.state.jobs.isEmpty {
                    let count = chat.state.jobs.count
                    HStack(spacing: 12) {
                        Text(verbatim: count == 1 ? LibraryWords.jobRunning : LibraryWords.jobsRunning(count)).font(LibraryFont.ui)
                        small(count == 1 ? LibraryWords.stopJob : LibraryWords.stopJobs) { chat.stopJobs() }
                    }
                }
                if chat.state.shown != nil {
                    HStack(alignment: .bottom, spacing: 8) {
                        ZStack(alignment: .topLeading) {
                            ChatBox(
                                words: chat.state.draft, open: chat.state.boxOpen, focus: chat.focus, type: { chat.type($0) },
                                send: { chat.send() }, made: { chat.boxView = $0 })
                            if chat.state.draft.isEmpty {
                                Text(verbatim: LibraryWords.message)
                                    .font(LibraryFont.ui)
                                    .foregroundColor(Brand.muted)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 8)
                                    .allowsHitTesting(false)
                                    .accessibilityHidden(true)
                            }
                        }
                        .background(Brand.field)
                        .overlay(Rectangle().stroke(Brand.lineStrong, lineWidth: 1))
                        if chat.state.canStop {
                            small(LibraryWords.stop) { chat.stop() }
                        }
                        Button(action: { chat.send() }) { ButtonWords(words: LibraryWords.send) }
                            .buttonStyle(MainButtonStyle())
                            .accessibilityLabel(LibraryWords.send)
                            .disabled(!chat.state.canSend)
                    }
                }
            }
            .padding(12)
        }
    }

    /// Open again for a chat that was shut, New chat where one left for its day being past; Try again for a host that ended.
    @ViewBuilder private var again: some View {
        if case .ended = chat.state.host {
            // Only once its process has gone: one still ending has nothing to start again.
            if chat.state.hostGone {
                small(LibraryWords.tryAgain) { chat.tryAgain() }
            }
        } else if case .shut = chat.state.phase {
            small(chat.state.startsAnew ? LibraryWords.newChat : LibraryWords.openAgain) { chat.openAgain() }
        }
    }

    private func small(_ words: String, _ act: @escaping () -> Void) -> some View {
        Button(action: act) { ButtonWords(words: words) }
            .buttonStyle(SecondaryButtonStyle())
            .accessibilityLabel(words)
    }
}

// MARK: The box

/// The box's text view: it takes no drop, so a file dropped on it goes on to the window.
private final class ChatTextView: NSTextView {
    override var acceptableDragTypes: [NSPasteboard.PasteboardType] { [] }
    override func updateDragTypeRegistration() {}
}

/// The message box: plain text, 1 line to 8 and then it scrolls, Return sends and ⇧Return makes a line, Tab moves the focus. Its
/// ground and its frame are drawn round it.
struct ChatBox: NSViewRepresentable {
    let words: String
    let open: Bool
    let focus: Int
    let type: (String) -> Void
    let send: () -> Void
    /// Told of the text view once, so that a send can commit and empty it.
    let made: (NSTextView) -> Void

    private static let least = CGFloat(36)
    private static let most = CGFloat(176)
    private static let inset = NSSize(width: 4, height: 8)
    private static let padding = CGFloat(4)
    private static var font: NSFont { LibraryType.ui.font as NSFont }

    final class Coordinator: NSObject, NSTextViewDelegate {
        var box: ChatBox
        var focus = 0

        init(_ box: ChatBox) { self.box = box }

        func textDidChange(_ notification: Notification) {
            guard let view = notification.object as? NSTextView else { return }
            box.type(view.string)
        }

        func textView(_ textView: NSTextView, doCommandBy selector: Selector) -> Bool {
            let shift = NSApp.currentEvent?.modifierFlags.contains(.shift) ?? false
            switch boxKey(command: NSStringFromSelector(selector), shift: shift) {
            case .send:
                box.send()
                return true
            case .line:
                textView.insertNewlineIgnoringFieldEditor(nil)
                return true
            case .pass:
                if selector == #selector(NSResponder.insertTab(_:)) {
                    textView.window?.selectNextKeyView(nil)
                    return true
                }
                if selector == #selector(NSResponder.insertBacktab(_:)) {
                    textView.window?.selectPreviousKeyView(nil)
                    return true
                }
                return false
            }
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeNSView(context: Context) -> NSScrollView {
        let view = ChatTextView(frame: NSRect(x: 0, y: 0, width: 200, height: ChatBox.least))
        view.delegate = context.coordinator
        view.isRichText = false
        view.importsGraphics = false
        view.allowsUndo = true
        view.isAutomaticQuoteSubstitutionEnabled = false
        view.isAutomaticDashSubstitutionEnabled = false
        view.isAutomaticLinkDetectionEnabled = false
        view.isAutomaticDataDetectionEnabled = false
        view.isAutomaticTextReplacementEnabled = false
        if #available(macOS 15.0, *) {
            view.writingToolsBehavior = .none
        }
        view.font = ChatBox.font
        view.textColor = Brand.textColor
        view.insertionPointColor = Brand.primaryColor
        view.drawsBackground = false
        view.textContainerInset = ChatBox.inset
        view.textContainer?.lineFragmentPadding = ChatBox.padding
        view.textContainer?.widthTracksTextView = true
        view.minSize = NSSize(width: 0, height: 0)
        view.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
        view.isVerticallyResizable = true
        view.isHorizontallyResizable = false
        view.autoresizingMask = [.width]
        view.setAccessibilityLabel(LibraryWords.message)
        view.unregisterDraggedTypes()
        made(view)

        let scroll = NSScrollView()
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.drawsBackground = false
        scroll.borderType = .noBorder
        scroll.documentView = view
        return scroll
    }

    func updateNSView(_ scroll: NSScrollView, context: Context) {
        context.coordinator.box = self
        guard let view = scroll.documentView as? NSTextView else { return }
        // Never while an input method is composing: its marked words are not yet hers.
        if view.string != words && !view.hasMarkedText() {
            view.string = words
            view.setSelectedRange(NSRange(location: (words as NSString).length, length: 0))
            view.undoManager?.removeAllActions()
            view.scrollRangeToVisible(view.selectedRange())
        }
        view.isEditable = open
        view.isSelectable = true
        if focus != context.coordinator.focus {
            context.coordinator.focus = focus
            if open {
                DispatchQueue.main.async { view.window?.makeFirstResponder(view) }
            }
        }
    }

    /// As high as its words at the width given, from one line to eight.
    func sizeThatFits(_ proposal: ProposedViewSize, nsView: NSScrollView, context: Context) -> CGSize? {
        let width = proposal.width ?? 200
        let text = words.isEmpty || words.hasSuffix("\n") ? words + " " : words
        let inner = max(1, width - 2 * (ChatBox.inset.width + ChatBox.padding))
        let bounds = (text as NSString).boundingRect(
            with: NSSize(width: inner, height: CGFloat.greatestFiniteMagnitude), options: [.usesLineFragmentOrigin, .usesFontLeading],
            attributes: [.font: ChatBox.font])
        return CGSize(width: width, height: min(ChatBox.most, max(ChatBox.least, ceil(bounds.height) + 2 * ChatBox.inset.height)))
    }
}

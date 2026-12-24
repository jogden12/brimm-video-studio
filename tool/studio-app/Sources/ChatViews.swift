// The chat's views (plan L5 part 2, Tasks 6 and 7): the title bar's Library | Chat switch, and the Chat page, the list of chats beside
// the thread. They draw only what ChatState gives, and every word of hers, of Claude's and of a title is drawn as written (verbatim),
// so nothing is read as Markdown unless ChatText read it. The brand test reads this file: the window's bans hold for every line in it.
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

/// The Chat half of the window's middle: the list about 210 wide, a line, and the thread.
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
            ChatThread(chat: chat, names: names)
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

/// The chat shown: its title at its head, then what was said.
struct ChatThread: View {
    @ObservedObject var chat: ChatModel
    let names: [String: String]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                if chat.listHidden {
                    Button(action: { chat.listHidden = false }) { ButtonWords(words: LibraryWords.showChats) }
                        .buttonStyle(SecondaryButtonStyle())
                        .accessibilityLabel(LibraryWords.showChats)
                }
                if let title {
                    Text(verbatim: title).font(LibraryFont.heading).lineLimit(1).accessibilityAddTraits(.isHeader)
                }
                Spacer(minLength: 0)
            }
            .padding(20)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .foregroundColor(Brand.text)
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

// The library window's views (library window design, 5.1): the sidebar of views, the list of the chosen view, the chosen video's
// details, and the foot. They draw only what Library.swift gives from Node's line: which rows a view shows, in which groups, which
// button is the primary one, and every word. The brand test reads this file: the window's bans hold for every line put in it.
import AppKit
import SwiftUI
import UniformTypeIdentifiers

/// The library screen: three panes, a sidebar about 210 wide, the list at least 380 and the details 360, with 1px Lavender lines
/// between them, and the foot along the bottom. Every word is in Josefin Sans unless it says otherwise. The whole window takes drops
/// of videos (design 5.9).
struct LibraryPage: View {
    @ObservedObject var model: AppModel

    var body: some View {
        let shown = model.shown
        VStack(spacing: 0) {
            if model.chatOn, model.pane == .chat {
                ChatPage(model: model, chat: model.chat)
            } else {
                HStack(spacing: 0) {
                    LibrarySidebar(model: model).frame(width: 210)
                    PaneLine()
                    if let place = placeOf(view: model.chosenView) {
                        // A place has no details: its listing has the list pane, and the details pane is left empty.
                        PlaceListPane(model: model, place: place).frame(minWidth: 380, maxWidth: .infinity)
                        PaneLine()
                        Color.clear.frame(width: 360)
                    } else {
                        LibraryListPane(model: model, shown: shown).frame(minWidth: 380, maxWidth: .infinity)
                        PaneLine()
                        LibraryDetails(model: model, row: chosenRow(shown, key: model.chosenKey)).frame(width: 360)
                    }
                }
            }
            Rectangle().fill(Brand.line).frame(height: 1)
            LibraryFoot(model: model)
                // The sheet of Move to Trash… and Delete from Dropbox… (design 5.11), on the foot since the window's own sheet is the Add sheet's.
                .sheet(isPresented: Binding(get: { model.filesSheet != nil }, set: { if !$0 { model.cancelFilesSheet() } })) {
                    FilesSheetView(model: model)
                }
        }
        .font(LibraryFont.ui)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onDrop(of: LibraryDropDelegate.types, delegate: LibraryDropDelegate(model: model))
        // The Add sheet, while add.js look's answer is up; closed any way but Add, it adds nothing.
        .sheet(isPresented: Binding(get: { model.addSheet != nil }, set: { if !$0 { model.cancelSheet() } })) {
            AddSheetView(model: model)
        }
    }
}

// MARK: Drops (design 5.9)

/// Whether a drag is over the sidebar's box, so that its dashed line turns Lavender. SwiftUI's @State is a macro the Command Line
/// Tools cannot expand, so it is an object.
final class DropTargeted: ObservableObject {
    @Published var on = false
}

/// The paths a drop's file URLs give, kept by their order in the drop as each is read.
private final class DroppedPaths {
    var paths: [String?]
    init(_ count: Int) { paths = Array(repeating: nil, count: count) }
}

/// A drop on the window or on its sidebar box: files only. It reads the paths of the drop's file URLs and every item's types, and
/// asks dropKind what the drop holds: files are the model's drop, a promise of a file only (from Photos or Mail) gets its one line in
/// the foot, and anything else is passed over.
struct LibraryDropDelegate: DropDelegate {
    let model: AppModel
    /// The box's, to turn its line Lavender while a drag is over it; nil for the whole window.
    var targeted: DropTargeted?

    /// What the window takes: file URLs, and AppKit's own promise types, so that a promise is heard, and turned away with its line.
    static let types: [UTType] = [.fileURL] + NSFilePromiseReceiver.readableDraggedTypes.compactMap { UTType($0) }

    func validateDrop(info: DropInfo) -> Bool { info.hasItemsConforming(to: LibraryDropDelegate.types) }

    func dropEntered(info: DropInfo) { targeted?.on = true }

    func dropExited(info: DropInfo) { targeted?.on = false }

    func dropUpdated(info: DropInfo) -> DropProposal? { DropProposal(operation: .copy) }

    func performDrop(info: DropInfo) -> Bool {
        targeted?.on = false
        let types = info.itemProviders(for: LibraryDropDelegate.types).flatMap(\.registeredTypeIdentifiers)
        let files = info.itemProviders(for: [.fileURL])
        let read = DroppedPaths(files.count)
        let group = DispatchGroup()
        for (at, provider) in files.enumerated() {
            group.enter()
            _ = provider.loadObject(ofClass: URL.self) { url, _ in
                // A file reference URL is turned into its path; anything that is not a file's is passed over.
                let path = url.flatMap { ($0 as NSURL).filePathURL?.path }
                DispatchQueue.main.async {
                    read.paths[at] = path
                    group.leave()
                }
            }
        }
        let model = self.model
        group.notify(queue: .main) {
            switch dropKind(paths: read.paths.compactMap { $0 }, types: types, promiseTypes: NSFilePromiseReceiver.readableDraggedTypes) {
            case .files(let paths): model.dropped(paths)
            case .promised: model.promised()
            case .nothing: break
            }
        }
        return true
    }
}

/// The 1px line between two panes.
struct PaneLine: View {
    var body: some View { Rectangle().fill(Brand.line).frame(width: 1) }
}

/// A section label or a table head: Josefin Medium 12 in capitals, 0.20em apart, in Plum (Lavender in dark).
private struct SectionLabel: View {
    let words: String

    var body: some View {
        Text(words)
            .font(LibraryFont.label)
            .tracking(LibraryType.labelTracking)
            .textCase(.uppercase)
            .foregroundColor(Brand.sectionLabel)
            .accessibilityLabel(words)
            .accessibilityAddTraits(.isHeader)
    }
}

/// A button's words: Josefin Medium 14 in capitals, 0.10em apart. The Add sheet's buttons take them too.
struct ButtonWords: View {
    let words: String

    var body: some View {
        Text(words).font(LibraryFont.button).tracking(LibraryType.buttonTracking).textCase(.uppercase)
    }
}

/// A button of the window's: its words in capitals, the main style when `primary`, else the window's own outlined style, and its
/// own words for VoiceOver. One that is `off` is dimmed and cannot be pressed.
private struct LibraryButton: View {
    let model: AppModel
    let words: String
    var primary = false
    var off = false
    let act: () -> Void

    var body: some View {
        if primary {
            Button(action: act) { ButtonWords(words: words) }
                .buttonStyle(MainButtonStyle())
                .accessibilityLabel(words)
                .modifier(TellsFocus(model: model))
                .disabled(off)
        } else {
            Button(action: act) { ButtonWords(words: words) }
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityLabel(words)
                .modifier(TellsFocus(model: model))
                .disabled(off)
        }
    }
}

/// Tells the model while the button it is on has the keyboard's focus (LibraryFocus), so that Space goes on to that button, as Full
/// Keyboard Access presses it, and plays no row: a SwiftUI button is no control of AppKit's, so the window's first responder cannot
/// say. A button that goes while it has the focus says it has lost it.
struct TellsFocus: ViewModifier {
    let model: AppModel
    @FocusState private var focused: Bool

    func body(content: Content) -> some View {
        content
            .focused($focused)
            .onChange(of: focused) { now in model.buttonFocus.changed(now) }
            .onDisappear { if focused { model.buttonFocus.changed(false) } }
    }
}

/// Buttons side by side, going onto as many lines as the pane's width takes (wrappedRows), each at its own size.
private struct WrappedButtons: Layout {
    private let spacing: CGFloat = 8

    private func arranged(_ subviews: Subviews, width: CGFloat) -> (sizes: [CGSize], lines: [[Int]]) {
        let sizes = subviews.map { $0.sizeThatFits(.unspecified) }
        return (sizes, wrappedRows(sizes.map { Double($0.width) }, spacing: Double(spacing), width: Double(width)))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let (sizes, lines) = arranged(subviews, width: proposal.width ?? .infinity)
        let widths = lines.map { line in line.reduce(0) { $0 + sizes[$1].width } + spacing * CGFloat(line.count - 1) }
        let heights = lines.map { line in line.map { sizes[$0].height }.max() ?? 0 }
        return CGSize(width: widths.max() ?? 0, height: heights.reduce(0, +) + spacing * CGFloat(max(lines.count - 1, 0)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let (sizes, lines) = arranged(subviews, width: bounds.width)
        var y = bounds.minY
        for line in lines {
            var x = bounds.minX
            for at in line {
                subviews[at].place(at: CGPoint(x: x, y: y), anchor: .topLeading, proposal: ProposedViewSize(sizes[at]))
                x += sizes[at].width + spacing
            }
            y += (line.map { sizes[$0].height }.max() ?? 0) + spacing
        }
    }
}

/// A row's name and, at the row's end, its button if it has one, sharing the row's width as buttonShare says. A stack offered each
/// half whatever their words, and words given less width than a word needs are broken inside it: in 1.8.0, at the window's least
/// width, OPEN IN / HYPERFRA / MES and UNARCHIV / E. Here the button keeps its one line while the whole name fits beside it; with
/// less room its words go onto another line, whole, and it is never narrower than its widest word needs, the name being cut short
/// instead. With no button the name has the row.
private struct NameAndButton: Layout {
    /// How far under its one line the button can go: until its widest word has no more than it needs.
    private let give: CGFloat
    /// What a stack kept between the two: its 12, a space of at least 8, and its 12 again.
    private let between: CGFloat = 32
    /// And after a name with no button: its 12 and the space's 8.
    private let after: CGFloat = 20

    /// `words` are the button's, or nil for a row with none.
    init(words: String?) {
        give = words.map { LibraryType.buttonLineWidth(of: $0) - LibraryType.buttonLeastWidth(of: $0) } ?? 0
    }

    /// In a row `width` wide: the width its name has, and what its button is offered with the size it takes of that; no button, none.
    private func shared(_ subviews: Subviews, width: CGFloat) -> (name: CGFloat, button: (offer: ProposedViewSize, size: CGSize)?) {
        let name = subviews[0].sizeThatFits(.unspecified).width
        guard subviews.count > 1 else { return (min(name, max(width - after, 0)), nil) }
        let line = subviews[1].sizeThatFits(.unspecified).width
        let share = buttonShare(room: Double(width - between), name: Double(name), line: Double(line), least: Double(line - give))
        let offer = ProposedViewSize(width: CGFloat(share), height: nil)
        // On two lines its words may take less than their share, and the name has what they leave.
        let size = subviews[1].sizeThatFits(offer)
        return (min(name, max(width - between - size.width, 0)), (offer, size))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard !subviews.isEmpty else { return .zero }
        // Given no width, its own: the whole name, and the button on one line.
        let own = subviews[0].sizeThatFits(.unspecified).width + (subviews.count > 1 ? between + subviews[1].sizeThatFits(.unspecified).width : after)
        let width = proposal.width ?? own
        let (name, button) = shared(subviews, width: width)
        let height = subviews[0].sizeThatFits(ProposedViewSize(width: name, height: nil)).height
        // It takes the width it is given, and says so when its name and its button need more.
        return CGSize(width: max(width, name + (button.map { between + $0.size.width } ?? after)), height: max(height, button?.size.height ?? 0))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard !subviews.isEmpty else { return }
        let (name, button) = shared(subviews, width: bounds.width)
        subviews[0].place(at: CGPoint(x: bounds.minX, y: bounds.midY), anchor: .leading, proposal: ProposedViewSize(width: name, height: nil))
        if let button {
            subviews[1].place(at: CGPoint(x: bounds.maxX, y: bounds.midY), anchor: .trailing, proposal: button.offer)
        }
    }
}

// MARK: The sidebar

/// The sidebar: VIDEOS, MACS and OTHER PLACES, each entry with its count, the chosen one on a Lavender ground (Pine in dark), and the
/// drop folder's box at its foot. Other places shows only the places on this Mac, as the line gives them (design 5.7).
struct LibrarySidebar: View {
    @ObservedObject var model: AppModel

    var body: some View {
        let views = model.libraryState.list?.views ?? []
        let videos = views.filter { !$0.id.hasPrefix("mac:") }
        let macs = views.filter { $0.id.hasPrefix("mac:") }
        let places = otherPlaces(model.libraryState.list)
        let box = model.libraryState.dropBox
        VStack(alignment: .leading, spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 2) {
                    if !videos.isEmpty {
                        SectionLabel(words: LibraryWords.videos).padding(.horizontal, 8).padding(.bottom, 6)
                        ForEach(videos, id: \.id) { view in SidebarEntry(model: model, view: view) }
                    }
                    if !macs.isEmpty {
                        SectionLabel(words: LibraryWords.macs).padding(.horizontal, 8).padding(.top, 16).padding(.bottom, 6)
                        ForEach(macs, id: \.id) { view in SidebarEntry(model: model, view: view) }
                    }
                    if !places.isEmpty {
                        SectionLabel(words: LibraryWords.otherPlaces).padding(.horizontal, 8).padding(.top, 16).padding(.bottom, 6)
                        ForEach(places, id: \.id) { view in SidebarEntry(model: model, view: view) }
                    }
                }
                .padding(12)
            }
            if let words = box.words {
                DropBox(model: model, words: words, offers: box.offers) { model.addVideos() }.padding(12)
            }
        }
    }
}

/// One view of the sidebar: its words and, at the right, its count, with the rows being added that its list draws first.
private struct SidebarEntry: View {
    @ObservedObject var model: AppModel
    let view: LibraryView

    var body: some View {
        let chosen = model.chosenView == view.id
        let count = sidebarCount(view.count, adding: addingCount(view: view.id, rows: model.adding, list: model.libraryState.list, now: Date().timeIntervalSinceReferenceDate))
        Button(action: { model.choose(view: view.id) }) {
            HStack(spacing: 8) {
                Text(view.words).font(LibraryFont.ui).lineLimit(1)
                Spacer(minLength: 4)
                if let count {
                    Text(String(count)).font(LibraryFont.small).foregroundColor(chosen ? Brand.text : Brand.muted)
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
        .accessibilityLabel(view.words)
        .accessibilityValue(count.map(String.init) ?? "")
        .accessibilityAddTraits(chosen ? .isSelected : [])
        .modifier(TellsFocus(model: model))
    }
}

/// The drop folder's box: a dashed 1px Plum line (Lavender in dark), which turns Lavender while a drag is over it. It always takes
/// drops. While nothing but dotfiles is in the drop folder it reads "Drop videos here" and its click opens Add videos, never the drop
/// folder; while anything waits it says how many, and offers nothing.
private struct DropBox: View {
    let model: AppModel
    let words: String
    let offers: Bool
    let act: () -> Void
    @StateObject private var targeted = DropTargeted()

    var body: some View {
        Group {
            if offers {
                Button(action: act) {
                    Text(words).font(LibraryFont.small).multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(12).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(words)
                .modifier(TellsFocus(model: model))
            } else {
                Text(words).font(LibraryFont.small).multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(12)
            }
        }
        .foregroundColor(Brand.text)
        .overlay(Rectangle().strokeBorder(targeted.on ? Brand.line : Brand.sectionLabel, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
        .onDrop(of: LibraryDropDelegate.types, delegate: LibraryDropDelegate(model: model, targeted: targeted))
    }
}

// MARK: The list

/// The heading over the list pane, the chosen view's or place's words: Bodoni Moda at 28px, the only place it is set at that size.
private struct ViewHeading: View {
    let words: String

    var body: some View {
        Text(words)
            .font(LibraryFont.heading)
            .foregroundColor(Brand.text)
            .padding(.horizontal, 20)
            .padding(.top, 18)
            .padding(.bottom, 10)
            .accessibilityAddTraits(.isHeader)
    }
}

/// One line of the list pane: a group's label, or a row.
private enum ListItem {
    case label(Int, String)
    case row(LibraryRow)

    var id: String {
        switch self {
        case .label(let at, _): return "label \(at)"
        case .row(let row): return "row \(row.key)"
        }
    }

    /// The items of `shown`: each group's label, if it has one, then its rows.
    static func of(_ shown: LibraryShown) -> [ListItem] {
        var items: [ListItem] = []
        for (at, section) in shown.sections.enumerated() {
            if let label = section.label { items.append(.label(at, label)) }
            items += section.rows.map(ListItem.row)
        }
        return items
    }
}

/// The list of the chosen view, under its Bodoni heading: its empty line, or its groups of rows. In In progress and All, the rows of
/// the videos being added come first (design 5.9), and the empty line only when there are none. The window draws its own rows in a
/// plain list, since the system's selection is rounded and every corner here is square.
struct LibraryListPane: View {
    @ObservedObject var model: AppModel
    /// The posters the rows draw, loaded off the main thread (PosterImages).
    @StateObject private var posters = PosterImages()
    let shown: LibraryShown

    var body: some View {
        let adding = ["progress", "all"].contains(model.chosenView)
            ? addingShown(model.adding, list: model.libraryState.list, now: Date().timeIntervalSinceReferenceDate)
            : []
        VStack(alignment: .leading, spacing: 0) {
            ViewHeading(words: shown.heading)
            if let empty = shown.empty, adding.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    Text(empty).font(LibraryFont.ui).foregroundColor(Brand.muted).fixedSize(horizontal: false, vertical: true)
                    if shown.offersDrop {
                        LibraryButton(model: model, words: LibraryWords.openDrop) { model.openDropFolder() }
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 12)
            }
            // The list follows the row ↑ and ↓ choose, so a row chosen off screen is scrolled to.
            ScrollViewReader { proxy in
                List {
                    ForEach(adding, id: \.id) { row in
                        AddingRowView(model: model, row: row)
                            .listRowInsets(EdgeInsets())
                            .listRowSeparator(.hidden)
                            .listRowBackground(Color.clear)
                    }
                    ForEach(ListItem.of(shown), id: \.id) { item in
                        Group {
                            switch item {
                            case .label(_, let words):
                                SectionLabel(words: words).padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 6)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            case .row(let row):
                                LibraryRowView(model: model, posters: posters, row: row, look: buttonLook(row, chosen: model.chosenKey))
                            }
                        }
                        .listRowInsets(EdgeInsets())
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
                .onChange(of: model.chosenKey) { key in
                    if let key { proxy.scrollTo("row \(key)") }
                }
            }
        }
    }
}

/// One place's listing, read-only (design 5.7), under the place's Bodoni heading: each item's words over its second line (the day it last
/// changed, its number of files, or its size and length), and, on a HyperFrames project only, Open in HyperFrames. An item is never
/// chosen: there is nothing more of it to show, and no Move, Copy, Archive, Trash or Add.
struct PlaceListPane: View {
    @ObservedObject var model: AppModel
    let place: String

    var body: some View {
        let heading = otherPlaces(model.libraryState.list).first { $0.id == placeViewPrefix + place }?.words ?? ""
        let items = model.places.list?.place == place ? model.places.list?.items ?? [] : []
        VStack(alignment: .leading, spacing: 0) {
            ViewHeading(words: heading)
            List {
                ForEach(items, id: \.key) { item in
                    NameAndButton(words: item.action?.label) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(item.words).font(LibraryFont.uiMedium).foregroundColor(Brand.text).lineLimit(1)
                            if !item.detail.isEmpty {
                                Text(item.detail).font(LibraryFont.small).foregroundColor(Brand.muted).lineLimit(1)
                            }
                        }
                        if let action = item.action {
                            LibraryButton(model: model, words: action.label) { model.runPlace(action) }
                        }
                    }
                    .padding(.horizontal, 16)
                    .frame(height: 64)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel(item.words)
                    .listRowInsets(EdgeInsets())
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
        }
    }
}

/// One row: its tile, its name over its second line, and its one button, the primary one on the chosen row. The chosen row has a
/// Lilac ground (Pine in dark). Rows are 64 high.
private struct LibraryRowView: View {
    @ObservedObject var model: AppModel
    @ObservedObject var posters: PosterImages
    let row: LibraryRow
    let look: ButtonLook?

    var body: some View {
        let chosen = model.chosenKey == row.key
        HStack(spacing: 12) {
            Tile(tile: row.tile, poster: posters.image(for: row), chosen: chosen)
            NameAndButton(words: row.button?.label) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(row.name).font(LibraryFont.uiMedium).foregroundColor(Brand.text).lineLimit(1)
                    Text(model.fetches.line(row)).font(LibraryFont.small).foregroundColor(Brand.muted).lineLimit(1)
                }
                if let button = row.button, let look {
                    LibraryButton(model: model, words: button.label, primary: look == .primary) { model.run(button, on: row) }
                }
            }
        }
        .padding(.horizontal, 16)
        .frame(height: 64)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(chosen ? Brand.chosenRow : Color.clear)
        .contentShape(Rectangle())
        .onTapGesture { model.choose(key: row.key) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(row.name)
        .accessibilityAddTraits(.isButton)
        .accessibilityAddTraits(chosen ? .isSelected : [])
        .accessibilityAction { model.choose(key: row.key) }
    }
}

/// A row of a video being added: a plain tile, its name ("a video of 310 MB", never a file's), its words (add.js's, Waiting to be
/// added until it says any), and its Stop while it runs (AddingQueue.stopWords): Stop all adding on the running Add's rows, which
/// stops it and the Adds waiting their turn, and Stop adding on a waiting Add's rows, which stops only that Add. It is never chosen:
/// it is no video of the library's yet. Rows are 64 high.
private struct AddingRowView: View {
    @ObservedObject var model: AppModel
    let row: AddingRow

    var body: some View {
        HStack(spacing: 12) {
            Tile(tile: nil, chosen: false)
            NameAndButton(words: model.adds.stopWords(row)) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(row.name).font(LibraryFont.uiMedium).foregroundColor(Brand.text).lineLimit(1)
                    Text(row.words).font(LibraryFont.small).foregroundColor(Brand.muted).lineLimit(1)
                }
                if let words = model.adds.stopWords(row) {
                    LibraryButton(model: model, words: words) { model.stopAdding(run: row.run) }
                }
            }
        }
        .padding(.horizontal, 16)
        .frame(height: 64)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(row.name)
    }
}

/// A row's 72 × 44 tile: the video's poster when there is one (never a gated row's: Library.swift keeps none), square and cut to the
/// tile, which a screen reader skips; else a plain one: "?", "S", the video's length, or nothing. Lilac with Evergreen words (Pine with
/// Cream in dark); the chosen row's is Plum with white words (Lavender with Evergreen in dark).
private struct Tile: View {
    let tile: LibraryTile?
    var poster: NSImage? = nil
    let chosen: Bool

    var body: some View {
        if let poster {
            Image(nsImage: poster).resizable().scaledToFill().frame(width: 72, height: 44).clipped().accessibilityHidden(true)
        } else {
            plain
        }
    }

    private var plain: some View {
        Text(tile?.words ?? "")
            .font(LibraryFont.uiMedium)
            .foregroundColor(chosen ? Brand.chosenTileWords : Brand.tileWords)
            .frame(width: 72, height: 44)
            .background(chosen ? Brand.chosenTile : Brand.tile)
    }
}

// MARK: The details

/// The chosen video's details: its name in Bodoni, "kind · recorded <day> · length", the Next box, the trail, FILES, its HYPERFRAMES,
/// REEL KIT and BRIMM OPS sections, and its buttons. A gated row has no HyperFrames or Reel Kit section and no Show in Finder: Node
/// sends none, and Library.swift takes none. With none chosen, it asks her to choose.
struct LibraryDetails: View {
    @ObservedObject var model: AppModel
    let row: LibraryRow?

    var body: some View {
        if let row {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(row.name).font(LibraryFont.name).foregroundColor(Brand.text).fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                        let meta = metaLine(row)
                        if !meta.isEmpty { Text(meta).font(LibraryFont.small).foregroundColor(Brand.muted) }
                    }
                    if let next = row.nextText, !next.isEmpty { NextBox(text: next, after: row.nextAfter) }
                    if !row.trail.isEmpty { TrailView(steps: row.trail) }
                    if !row.files.isEmpty { FilesTable(model: model, row: row) }
                    if !row.projects.isEmpty {
                        DetailSection(words: LibraryWords.hyperFrames) {
                            ForEach(Array(row.projects.enumerated()), id: \.offset) { _, project in
                                HStack(spacing: 8) {
                                    Text(project.words).font(LibraryFont.small).fixedSize(horizontal: false, vertical: true)
                                    Spacer(minLength: 4)
                                    if let action = project.action {
                                        LibraryButton(model: model, words: action.label) { model.run(action, on: row) }
                                    }
                                }
                            }
                        }
                    }
                    if !row.reelKit.isEmpty {
                        DetailSection(words: LibraryWords.reelKit) {
                            ForEach(Array(row.reelKit.enumerated()), id: \.offset) { _, words in
                                Text(words).font(LibraryFont.small).fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                    if let ops = row.opsWords {
                        DetailSection(words: LibraryWords.brimmOps) {
                            Text(ops).font(LibraryFont.small).fixedSize(horizontal: false, vertical: true)
                            if let note = row.opsNote, !note.isEmpty {
                                Text(note).font(LibraryFont.small).foregroundColor(Brand.muted).fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                    if !row.actions.isEmpty {
                        WrappedButtons {
                            ForEach(Array(row.actions.enumerated()), id: \.offset) { _, action in
                                LibraryButton(model: model, words: action.label, off: action.isFiles && !model.filesMayStartNow) { model.run(action, on: row) }
                            }
                        }
                    }
                }
                .foregroundColor(Brand.text)
                .padding(20)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            Text(LibraryWords.chooseVideo)
                .font(LibraryFont.ui)
                .foregroundColor(Brand.muted)
                .padding(20)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }
}

/// A section of the details under its label.
private struct DetailSection<Content: View>: View {
    let words: String
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            SectionLabel(words: words)
            content
        }
    }
}

/// The Next box: an Evergreen ground with Cream words (Cream with Evergreen in dark), "Next: " and the guide's sentence word for word,
/// then what follows it, if anything.
private struct NextBox: View {
    let text: String
    let after: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            (Text(LibraryWords.next) + Text(text)).font(LibraryFont.ui).fixedSize(horizontal: false, vertical: true)
            if let after, !after.isEmpty {
                Text(after).font(LibraryFont.small).fixedSize(horizontal: false, vertical: true)
            }
        }
        .foregroundColor(Brand.nextWords)
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Brand.nextGround)
    }
}

/// The trail: its steps joined by " › ", those done in Plum (Lavender in dark), the current one in the words colour at Medium, and
/// those still to come muted. VoiceOver reads it as one line.
private struct TrailView: View {
    let steps: [LibraryStep]

    var body: some View {
        steps.enumerated().reduce(Text(verbatim: "")) { line, item in
            let (at, step) = item
            let words: Text
            switch step.state {
            case "done": words = Text(step.words).foregroundColor(Brand.sectionLabel)
            case "now": words = Text(step.words).font(LibraryFont.smallMedium).foregroundColor(Brand.text)
            default: words = Text(step.words).foregroundColor(Brand.muted)
            }
            return at == 0 ? line + words : line + Text(verbatim: " › ").foregroundColor(Brand.muted) + words
        }
        .font(LibraryFont.small)
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// FILES: one row per role, with WHERE and SIZE, in a 1px Lavender box, and each file's own buttons under it.
private struct FilesTable: View {
    @ObservedObject var model: AppModel
    let row: LibraryRow

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                SectionLabel(words: LibraryWords.files).frame(maxWidth: .infinity, alignment: .leading)
                SectionLabel(words: LibraryWords.whereLabel).frame(width: 110, alignment: .leading)
                SectionLabel(words: LibraryWords.size).frame(width: 64, alignment: .trailing)
            }
            .padding(8)
            Rectangle().fill(Brand.line).frame(height: 1)
            ForEach(Array(row.files.enumerated()), id: \.offset) { _, file in
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 8) {
                        Text(file.words).frame(maxWidth: .infinity, alignment: .leading)
                        HStack(spacing: 4) {
                            Text(file.whereWords ?? "")
                            if file.cloud { Image(systemName: "icloud").font(LibraryFont.small).accessibilityHidden(true) }
                        }
                        .frame(width: 110, alignment: .leading)
                        Text(sizeWords(file.bytes) ?? "").frame(width: 64, alignment: .trailing)
                    }
                    .font(LibraryFont.small)
                    if !file.actions.isEmpty {
                        WrappedButtons {
                            ForEach(Array(file.actions.enumerated()), id: \.offset) { _, action in
                                LibraryButton(model: model, words: action.label, off: action.isFiles && !model.filesMayStartNow) {
                                    model.run(action, on: row)
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 6)
            }
        }
        .overlay(Rectangle().stroke(Brand.line, lineWidth: 1))
    }
}

// MARK: The foot

/// The foot: this Mac's free space and Studio's version on the left, one notice in the middle of up to two lines (what was said of a
/// button is shown whole, on as many as it needs), shown with its
/// failure mark when the last look failed, and Studio Status… on the right, after "A new version is ready" and Restart to update while upkeep has
/// found a newer build (design 5.6). Restart to update starts the app's own Check for Updates, which waits until nothing is at work.
/// While a files job runs (design 5.11), the middle holds its words, or a turning mark before it has said any, with Stop for one that
/// hears it, and under them only what was said since it began.
struct LibraryFoot: View {
    @ObservedObject var model: AppModel

    var body: some View {
        let state = model.libraryState
        HStack(spacing: 12) {
            if let left = state.footLeft {
                Text(left).font(LibraryFont.small).foregroundColor(Brand.muted).lineLimit(1)
            }
            Spacer(minLength: 12)
            VStack(spacing: 4) {
                if let run = model.filesRun {
                    HStack(spacing: 8) {
                        if let words = run.progress {
                            // Cut in the middle, so that how far it has got is still read after a long name.
                            Text(words).font(LibraryFont.small).lineLimit(2).truncationMode(.middle)
                        } else {
                            ProgressView().controlSize(.small)
                        }
                        if run.offersStop {
                            LibraryButton(model: model, words: LibraryWords.stop) { model.stopFiles() }
                        }
                    }
                } else if model.filesLooking {
                    ProgressView().controlSize(.small)
                }
                if let notice = model.filesRun == nil ? state.footNotice : state.footNoticeWhileWorking {
                    if state.footFault {
                        Label(notice, systemImage: "exclamationmark.circle").font(LibraryFont.small).lineLimit(state.footNoticeLines).fixedSize(horizontal: false, vertical: true)
                    } else {
                        Text(notice).font(LibraryFont.small).lineLimit(state.footNoticeLines).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            .multilineTextAlignment(.center)
            Spacer(minLength: 12)
            if state.footUpdate {
                Text(LibraryWords.updateReady).font(LibraryFont.small).lineLimit(1)
                LibraryButton(model: model, words: LibraryWords.restartToUpdate) { model.checkForUpdates() }
            }
            LibraryButton(model: model, words: LibraryWords.studioStatus) { model.showStatus() }
        }
        .foregroundColor(Brand.text)
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
    }
}

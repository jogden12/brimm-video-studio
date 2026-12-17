// The library window's own AppKit parts (library window design, 5.1, "Shell"): the window's size, style and toolbar on each screen,
// and the library's title bar. On macOS 13 SwiftUI's toolbar cannot reach an AppKit window's title bar, so the title bar is an
// NSToolbar whose items host small SwiftUI views in the brand's styles. The brand test reads this file: the window's bans hold for
// every line put in it.
import AppKit
import SwiftUI

// MARK: The window on each screen

/// Gives `window` its size, style and toolbar for a screen of `size`: the library is resizable, carries `toolbar` and has its frame
/// saved under its own name; every other screen is fixed, with no toolbar. The library's saved frame is taken back when it is shown
/// again, and its first frame is centred; a fixed screen keeps the window's top edge and its centre.
func shape(_ window: NSWindow, as size: WindowSize, toolbar: NSToolbar) {
    let content = NSSize(width: size.width, height: size.height)
    let least = NSSize(width: size.minWidth, height: size.minHeight)
    if let name = size.autosave {
        window.styleMask.insert(.resizable)
        window.toolbarStyle = .unified
        if window.toolbar !== toolbar { window.toolbar = toolbar }
        window.contentMinSize = least
        window.contentMaxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
        guard window.frameAutosaveName != name else { return }
        if !window.setFrameUsingName(name) {
            window.setContentSize(content)
            window.center()
        }
        window.setFrameAutosaveName(name)
    } else {
        // The library's frame is saved before its name is let go, so a fixed screen's frame is never saved under it.
        if !window.frameAutosaveName.isEmpty {
            window.saveFrame(usingName: window.frameAutosaveName)
            window.setFrameAutosaveName("")
        }
        window.toolbar = nil
        window.styleMask.remove(.resizable)
        window.contentMinSize = least
        window.contentMaxSize = content
        let old = window.frame
        var frame = window.frameRect(forContentRect: NSRect(origin: .zero, size: content))
        frame.origin = NSPoint(x: old.midX - frame.width / 2, y: old.maxY - frame.height)
        window.setFrame(window.constrainFrameRect(frame, to: window.screen), display: true)
    }
}

// MARK: The library's title bar

/// The library's title bar (library window design, 5.1): the window's title on the left; a centre kept empty for L5's Library | Chat
/// switch; and on the right the search field, "+ Add videos", which may not be used until L2 gives it a drop target, and "New idea".
final class LibraryToolbar: NSObject, NSToolbarDelegate {
    private static let centre = NSToolbarItem.Identifier("library.centre")
    private static let search = NSToolbarItem.Identifier("library.search")
    private static let add = NSToolbarItem.Identifier("library.add")
    private static let newIdea = NSToolbarItem.Identifier("library.newIdea")
    private static let items: [NSToolbarItem.Identifier] = [.flexibleSpace, centre, .flexibleSpace, search, add, newIdea]

    private let model: AppModel
    let toolbar: NSToolbar
    /// The search item's view, kept so that Find can give its field the focus.
    private var searchView: NSView?

    init(model: AppModel) {
        self.model = model
        toolbar = NSToolbar(identifier: "Library")
        super.init()
        toolbar.delegate = self
        toolbar.displayMode = .iconOnly
        toolbar.allowsUserCustomization = false
        toolbar.autosavesConfiguration = false
        toolbar.centeredItemIdentifiers = [LibraryToolbar.centre]
    }

    func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] { LibraryToolbar.items }

    func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] { LibraryToolbar.items }

    func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier itemIdentifier: NSToolbarItem.Identifier, willBeInsertedIntoToolbar flag: Bool)
        -> NSToolbarItem?
    {
        let item = NSToolbarItem(itemIdentifier: itemIdentifier)
        switch itemIdentifier {
        case LibraryToolbar.centre:
            // Empty until L5 puts the Library | Chat switch here.
            item.view = NSView()
        case LibraryToolbar.search:
            item.label = LibraryWords.find
            let view = NSHostingView(rootView: LibrarySearchField(model: model))
            searchView = view
            item.view = view
        case LibraryToolbar.add:
            item.label = LibraryWords.addVideos
            item.view = NSHostingView(rootView: LibraryToolbarButton(words: LibraryWords.addVideos, act: {}).disabled(true))
        case LibraryToolbar.newIdea:
            item.label = LibraryWords.newIdea
            item.view = NSHostingView(rootView: LibraryToolbarButton(words: LibraryWords.newIdea, act: { [weak self] in self?.model.newIdea() }))
        default:
            return nil
        }
        return item
    }

    /// Find (⌘F): gives the search field the focus.
    func focusSearch(in window: NSWindow) {
        guard let field = searchView.flatMap(firstTextField) else { return }
        window.makeFirstResponder(field)
    }

    /// The first text field in `view`, itself or below it.
    private func firstTextField(_ view: NSView) -> NSTextField? {
        if let field = view as? NSTextField, field.isEditable { return field }
        for child in view.subviews {
            if let field = firstTextField(child) { return field }
        }
        return nil
    }
}

/// The title bar's search field: a square brand field reading "Find a video", which filters the list shown.
struct LibrarySearchField: View {
    @ObservedObject var model: AppModel

    var body: some View {
        TextField(LibraryWords.find, text: $model.search)
            .font(LibraryFont.ui)
            .brandField()
            .frame(width: 240)
            .foregroundColor(Brand.text)
            .tint(Brand.primary)
            .accessibilityLabel(LibraryWords.find)
    }
}

/// A title bar button: square, outlined, its words in capitals, and its own words for VoiceOver.
struct LibraryToolbarButton: View {
    let words: String
    let act: () -> Void

    var body: some View {
        Button(action: act) {
            Text(words).font(LibraryFont.button).tracking(LibraryType.buttonTracking).textCase(.uppercase)
        }
        .buttonStyle(SecondaryButtonStyle())
        .foregroundColor(Brand.text)
        .tint(Brand.primary)
        .accessibilityLabel(words)
    }
}

// The library window's own AppKit parts (library window design, 5.1, "Shell", and 5.3): the window's size, style and toolbar on each
// screen, the library's title bar, its log, the folders it watches, its keys, and the stand-in's pictures. On macOS 13 SwiftUI's
// toolbar cannot reach an AppKit window's title bar, so the title bar is an NSToolbar whose items host small SwiftUI views in the
// brand's styles. The brand test reads this file: the window's bans hold for every line put in it.
import AppKit
import Combine
import CoreServices
import SwiftUI
import WebKit
import os

// MARK: The window on each screen

/// Puts `hosting`, the app's SwiftUI, into `window` inside a plain view that it fills, never as the content view itself. As the content
/// view, a hosting view sets the window's least size back to zero (and its most to no limit) at each layout, even with `sizingOptions`
/// empty, which undid the least size `shape` gives: a drag could take the library narrower than its panes fit (25 Dec 2026). As the
/// content view it also tells the window to work its Tab order out again as its views change, so that is said here instead: without it
/// Shift-Tab stays in the chat's box and a field that comes later is never reached.
func setContent(_ hosting: NSView, of window: NSWindow) {
    let holder = NSView(frame: NSRect(origin: .zero, size: window.contentRect(forFrameRect: window.frame).size))
    hosting.frame = holder.bounds
    hosting.autoresizingMask = [.width, .height]
    holder.addSubview(hosting)
    window.contentView = holder
    window.autorecalculatesKeyViewLoop = true
}

/// Gives `window` its size, style and toolbar for a screen of `size`: the library is resizable, carries `toolbar` and has its frame
/// saved under its own name; every other screen is fixed, with no toolbar. The library's saved frame is taken back when it is shown
/// again (one under the least size is brought up to it, and saved so), and its first frame is centred; a fixed screen keeps the
/// window's top edge and its centre.
func shape(_ window: NSWindow, as size: WindowSize, toolbar: NSToolbar) {
    let content = NSSize(width: size.width, height: size.height)
    let least = NSSize(width: size.minWidth, height: size.minHeight)
    if let name = size.autosave {
        window.styleMask.insert(.resizable)
        window.toolbarStyle = .unified
        if window.toolbar !== toolbar { window.toolbar = toolbar }
        window.contentMaxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
        guard window.frameAutosaveName != name else {
            window.contentMinSize = least
            return
        }
        // Taken back with no least size set, so that a saved frame under it is seen as it was saved.
        window.contentMinSize = .zero
        if !window.setFrameUsingName(name) {
            window.setContentSize(content)
            window.center()
        }
        let restored = window.contentRect(forFrameRect: window.frame).size
        window.contentMinSize = least
        if restored.width < least.width || restored.height < least.height {
            window.setFrame(broughtUp(window, to: least), display: true)
            // Saved before the name is set, since setting it takes the saved frame back once more.
            window.saveFrame(usingName: name)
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

/// `window`'s frame with its content at least `least`: grown from its top left corner, then moved so that all of it is on its screen,
/// since the growing can take it past an edge. One larger than the screen keeps its top and its left edge on it.
private func broughtUp(_ window: NSWindow, to least: NSSize) -> NSRect {
    let old = window.frame
    let content = window.contentRect(forFrameRect: old).size
    var frame = window.frameRect(forContentRect: NSRect(x: 0, y: 0, width: max(content.width, least.width), height: max(content.height, least.height)))
    frame.origin = NSPoint(x: old.minX, y: old.maxY - frame.height)
    if let visible = (window.screen ?? NSScreen.main)?.visibleFrame {
        frame.origin.x = max(min(frame.origin.x, visible.maxX - frame.width), visible.minX)
        frame.origin.y = min(max(frame.origin.y, visible.minY), visible.maxY - frame.height)
    }
    return frame
}

// MARK: The library's title bar

/// The library's title bar (library window design, 5.1): the window's title on the left; and on the right the search field,
/// "+ Add videos", which opens the Open panel (design 5.9), and "New idea". In the middle, where the app has a chat, the Library | Chat
/// switch (plan L5 part 2); else nothing, with no item: on macOS 26 and later even an empty item draws a bar of glass.
final class LibraryToolbar: NSObject, NSToolbarDelegate {
    private static let pane = NSToolbarItem.Identifier("library.pane")
    private static let search = NSToolbarItem.Identifier("library.search")
    private static let add = NSToolbarItem.Identifier("library.add")
    private static let newIdea = NSToolbarItem.Identifier("library.newIdea")
    static func items(chat: Bool) -> [NSToolbarItem.Identifier] {
        chat ? [.flexibleSpace, pane, .flexibleSpace, search, add, newIdea] : [.flexibleSpace, search, add, newIdea]
    }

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
        if model.chatOn {
            toolbar.centeredItemIdentifiers = [LibraryToolbar.pane]
        }
    }

    func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] { LibraryToolbar.items(chat: model.chatOn) }

    func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] { LibraryToolbar.items(chat: model.chatOn) }

    func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier itemIdentifier: NSToolbarItem.Identifier, willBeInsertedIntoToolbar flag: Bool)
        -> NSToolbarItem?
    {
        let item = NSToolbarItem(itemIdentifier: itemIdentifier)
        // On macOS 26 and later the toolbar puts its items on a shared, rounded glass ground; an unbordered item keeps the title bar's
        // own square Cream (or Evergreen) ground behind its brand view.
        if #available(macOS 26, *) {
            item.isBordered = false
        }
        switch itemIdentifier {
        case LibraryToolbar.pane:
            item.label = LibraryWords.view
            item.view = NSHostingView(rootView: PaneSwitch(model: model))
        case LibraryToolbar.search:
            item.label = LibraryWords.find
            let view = NSHostingView(rootView: LibrarySearchField(model: model))
            searchView = view
            item.view = view
        case LibraryToolbar.add:
            item.label = LibraryWords.addVideos
            item.view = NSHostingView(rootView: LibraryToolbarButton(model: model, words: LibraryWords.addVideos, act: { [weak self] in self?.model.addVideos() }))
        case LibraryToolbar.newIdea:
            item.label = LibraryWords.newIdea
            item.view = NSHostingView(rootView: LibraryToolbarButton(model: model, words: LibraryWords.newIdea, act: { [weak self] in self?.model.newIdea() }))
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
            // Narrower beside the switch, so that at the window's smallest width all fit and the switch stays in the middle.
            .frame(width: model.chatOn ? 150 : 240)
            .foregroundColor(Brand.text)
            .tint(Brand.primary)
            .accessibilityLabel(LibraryWords.find)
    }
}

/// A title bar button: square, outlined, its words in capitals, and its own words for VoiceOver.
struct LibraryToolbarButton: View {
    let model: AppModel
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
        .modifier(TellsFocus(model: model))
    }
}

// MARK: The log

/// The library's log, in the Mac's unified log under the app's subsystem (design 5.3): one line for each look and each run, with the
/// time it took, its row count or its command's own words, and its codes. Never a name, a key or a path: a test reads each line.
private let libraryLogger = Logger(subsystem: "com.thebrimm.video-studio", category: "library")

enum LibraryLog {
    /// One look of `edit.js library`: how long it took, the rows it read, its outcome (lookOutcome) and node's exit status.
    static func looked(seconds: Double, rows: Int, outcome: String, status: Int) {
        libraryLogger.log("look: \(seconds, format: .fixed(precision: 2), privacy: .public) s, \(rows, privacy: .public) rows, \(outcome, privacy: .public), exit \(status, privacy: .public)")
    }

    /// One listing of another place, named by its command's own words ("library places hyperframes"): how long it took, the items it
    /// read and node's exit status.
    static func listed(verb: String, seconds: Double, rows: Int, status: Int) {
        libraryLogger.log("list \(verb, privacy: .public): \(seconds, format: .fixed(precision: 2), privacy: .public) s, \(rows, privacy: .public) rows, exit \(status, privacy: .public)")
    }

    /// The chat's host (plan L5 part 2): "started", "ended" with its exit status (-1 when it could not be started) or "late" when it
    /// never answered. Never a chat's id, its title, her words or a path.
    static func chat(_ code: String, status: Int) {
        libraryLogger.log("chat \(code, privacy: .public), exit \(status, privacy: .public)")
    }

    /// A `settings.js show` on the development Mac that did not give the checkout (design 5.5): its exit status (-1 when it could not be
    /// run). That look, and every run until a later look learns it, runs nothing: never the app's own copy (studioCommand).
    static func unlearned(status: Int) {
        libraryLogger.log("checkout not learned: nothing runs, exit \(status, privacy: .public)")
    }

    /// One run of a row's command, named by runVerb: how long it took, its reply's code (-1 for no reply) and node's exit status.
    static func ran(verb: String, seconds: Double, code: Int, status: Int) {
        libraryLogger.log("run \(verb, privacy: .public): \(seconds, format: .fixed(precision: 2), privacy: .public) s, code \(code, privacy: .public), exit \(status, privacy: .public)")
    }

    /// One files job (design 5.11): its name (FilesJob), how long it took, its last line's code, "none" without one, and node's exit
    /// status (-1 when it could not be started). Never its words, which name a video.
    static func files(verb: String, seconds: Double, code: String, status: Int) {
        libraryLogger.log("files \(verb, privacy: .public): \(seconds, format: .fixed(precision: 2), privacy: .public) s, \(code, privacy: .public), exit \(status, privacy: .public)")
    }

    /// One run of `add.js add` (design 5.9): how long it took, its code (addRunCode: done's counts and add.js's own failure codes,
    /// never its words) and node's exit status (-1 when it could not be started; 3 when another add held adding.lock).
    static func added(seconds: Double, code: String, status: Int) {
        libraryLogger.log("add: \(seconds, format: .fixed(precision: 2), privacy: .public) s, \(code, privacy: .public), exit \(status, privacy: .public)")
    }
}

// MARK: The folders it watches

/// The folders a list names in `watch`, watched with FSEvents (design 5.3), each with all that is in it. An event is only a sign that
/// something changed: its paths are never read, shown or logged. The stream is made again only when the folders change.
final class LibraryWatch {
    private var stream: FSEventStreamRef?
    private var folders: [String] = []
    private let changed: () -> Void

    /// `changed` is called on the main thread at each batch of events.
    init(changed: @escaping () -> Void) { self.changed = changed }

    deinit { stop() }

    /// Watches `folders` from now on, and no others.
    func watch(_ folders: [String]) {
        guard folders != self.folders else { return }
        stop()
        self.folders = folders
        guard !folders.isEmpty else { return }
        var context = FSEventStreamContext(
            version: 0, info: Unmanaged.passUnretained(self).toOpaque(), retain: nil, release: nil, copyDescription: nil)
        let callback: FSEventStreamCallback = { _, info, _, _, _, _ in
            guard let info else { return }
            Unmanaged<LibraryWatch>.fromOpaque(info).takeUnretainedValue().changed()
        }
        guard
            let made = FSEventStreamCreate(
                nil, callback, &context, folders as CFArray, FSEventStreamEventId(kFSEventStreamEventIdSinceNow), 0.5,
                FSEventStreamCreateFlags(kFSEventStreamCreateFlagNone))
        else { return }
        FSEventStreamSetDispatchQueue(made, DispatchQueue.main)
        FSEventStreamStart(made)
        stream = made
    }

    private func stop() {
        guard let stream else { return }
        FSEventStreamStop(stream)
        FSEventStreamInvalidate(stream)
        FSEventStreamRelease(stream)
        self.stream = nil
    }
}

// MARK: Its keys

/// The library's keys (design 5.1, "Keyboard and access"): ↑ and ↓ move the chosen row in the list, and Space plays it. A field she
/// types in keeps every key, and so does a key with ⌘, ⌃ or ⌥. Space is taken only when it played (spaceKey): while a button of the
/// window's has the focus, as it tells the model (TellsFocus), or a control of AppKit's own does (other than the list's table), it goes
/// on to it, as Full Keyboard Access presses a focused button with it; so it does with no row chosen or a chosen row with no Play; a
/// held Space plays once. Return is never taken: no step that writes runs on it.
final class LibraryKeys {
    private var monitor: Any?

    init(model: AppModel, window: NSWindow) {
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak model, weak window] event in
            guard let model, let window, event.window === window, model.screen == .library, model.pane == .library else { return event }
            guard event.modifierFlags.intersection([.command, .control, .option]).isEmpty else { return event }
            if window.firstResponder is NSText { return event }
            switch event.keyCode {
            case 49:
                let control = (window.firstResponder as? NSControl).map { !($0 is NSTableView) } ?? false
                switch spaceKey(repeated: event.isARepeat, buttonFocused: model.buttonFocus.any, controlFocused: control) {
                case .control: return event
                case .held: return nil
                case .play: return model.playChosen() ? nil : event
                }
            case 125:
                model.moveChoice(by: 1)
                return nil
            case 126:
                model.moveChoice(by: -1)
                return nil
            default:
                return event
            }
        }
    }

    deinit {
        if let monitor { NSEvent.removeMonitor(monitor) }
    }
}

// MARK: The stand-in's pictures

/// The stand-in build's picture of the library (plan L1 Task 21), made only when a stand-in build is asked for one: its folder
/// <TMPDIR>/brimm-fake-engine/library holds `picture`, "light" or "dark". The window then takes that appearance, and once its first look
/// has ended, whatever it read, and the panes have been drawn, its whole frame is drawn into
/// <TMPDIR>/brimm-fake-engine/library-pictures/<scenario>-<light|dark>.png: beside the watched folder, never in it, so that a picture
/// starts no look.
///
/// The Add sheet's pictures (plan L2 Task 17): when <TMPDIR>/brimm-fake-engine/add/drop is there too, its lines, made-up paths under
/// that add folder (a line that is not is passed over), are dropped on the window after its first look, in place of the library's
/// picture. The stand-in add.js answers them by its own scenario, add/scenario, and never looks at a path. Once the sheet is up, the
/// sheet alone is drawn into library-pictures/<add scenario>-sheet-<light|dark>.png; for `progress` and `failed`, In progress is
/// chosen, Add is chosen (for `progress`, the paths are then dropped again and Add chosen once more, so that a second Add waits its
/// turn), and after add.js's first event the window is drawn into library-pictures/<add scenario>-rows-<light|dark>.png; `progress` is
/// then stopped, and once its rows have ended the window is drawn into library-pictures/progress-stopped-<light|dark>.png.
///
/// A row's details and a files job (plan L4b Task 7): library/choose, a row's key, chooses that row after the first look, in the view
/// that shows it, and the window is drawn into library-pictures/<key>-<light|dark>.png. With library/job too, download or online (a job
/// that asks no folder), that job is started on the row, and the window is drawn into library-pictures/<job>-<light|dark>.png once it
/// has said a step, or at once for one that says none, or once it has ended without either. The stand-in cloud.js answers it by the
/// scenario files/scenario. With library/job trash or dropdelete, the look is started on the row as its button starts it, and once the
/// sheet is up it is drawn alone into library-pictures/<files scenario>-sheet-<light|dark>.png; its button is never chosen. With
/// chat/scenario, Chat is shown instead: the first chat listed is chosen (or Spring offer's video when none is), a made-up message is
/// typed and sent to the stand-in host (twice for waiting), and the window is drawn into library-pictures/chat-<scenario>-<light|dark>.png;
/// with chat/small, at 980 by 620, and the name ends -small; with chat/hidden, with the list of chats hidden, and it ends -hidden.
/// No card's button is pressed.
final class LibraryPictures {
    private let window: NSWindow
    private let model: AppModel
    private let folder: String
    private let appearance: String
    private let scenario: String
    /// add/drop's made-up paths, nil when it is not there, and add's scenario.
    private let drop: [String]?
    private let addScenario: String
    /// The row library/choose names, by its key, and the job library/job starts on it; nil when not asked.
    private let choose: String?
    private let job: FilesJob?
    private let filesScenario: String
    /// chat/scenario, nil when the chat's picture is not asked for; whether it is drawn small, and with the list of chats hidden.
    private let chatScenario: String?
    private let small: Bool
    private let hidden: Bool
    private var asked = false
    private var watching: [AnyCancellable] = []

    /// Nil unless a picture is asked for; the window then takes the appearance asked.
    init?(window: NSWindow, model: AppModel, temp: String = NSTemporaryDirectory()) {
        let folder = (temp as NSString).appendingPathComponent("brimm-fake-engine")
        let watched = (folder as NSString).appendingPathComponent("library")
        let added = (folder as NSString).appendingPathComponent("add")
        let files = (folder as NSString).appendingPathComponent("files")
        let talked = (folder as NSString).appendingPathComponent("chat")
        let text = { (dir: String, name: String) in
            try? String(contentsOfFile: (dir as NSString).appendingPathComponent(name), encoding: .utf8)
        }
        let word = { (dir: String, name: String) in text(dir, name)?.trimmingCharacters(in: .whitespacesAndNewlines) }
        guard let appearance = word(watched, "picture"), appearance == "light" || appearance == "dark" else { return nil }
        self.window = window
        self.model = model
        self.folder = folder
        self.appearance = appearance
        self.scenario = Self.plain(word(watched, "scenario")) ?? "layout-a"
        self.drop = text(added, "drop").map { Self.madeUp($0, under: added) }
        self.addScenario = Self.plain(word(added, "scenario")) ?? "mixed"
        self.choose = Self.plain(word(watched, "choose"))
        self.job = word(watched, "job").flatMap(FilesJob.init(rawValue:)).flatMap { job in !job.needsFolder ? job : nil }
        self.filesScenario = Self.plain(word(files, "scenario")) ?? "trash"
        self.chatScenario = Self.plain(word(talked, "scenario"))
        self.small = text(talked, "small") != nil
        self.hidden = text(talked, "hidden") != nil
        NSApp.appearance = NSAppearance(named: appearance == "dark" ? .darkAqua : .aqua)
    }

    /// `named` when it is a plain name (a to z, 0 to 9 and "-"), else nil.
    private static func plain(_ named: String?) -> String? {
        guard let named, !named.isEmpty,
            named.unicodeScalars.allSatisfy({ ("a"..."z").contains($0) || ("0"..."9").contains($0) || $0 == "-" })
        else { return nil }
        return named
    }

    /// The lines of `text` that are paths under `folder`, with no "..": only the made-up paths a picture's drop is written with.
    private static func madeUp(_ text: String, under folder: String) -> [String] {
        let top = (folder as NSString).standardizingPath + "/"
        return text.split(separator: "\n").map { String($0) }.filter { line in
            !line.split(separator: "/").contains("..") && (line as NSString).standardizingPath.hasPrefix(top)
        }
    }

    /// The first look has ended: the picture is drawn a moment later, once SwiftUI has drawn what it read; or, with a drop to make,
    /// the drop is made.
    func looked() {
        guard !asked else { return }
        asked = true
        if let chatScenario, model.chatOn {
            drawChat(chatScenario)
            return
        }
        guard let drop else {
            if let choose, let row = model.libraryState.list?.videos.first(where: { $0.key == choose }) {
                drawChosen(row)
            } else {
                drawSoon(as: "\(scenario)-\(appearance).png", after: 1.5)
            }
            return
        }
        // Each published value comes before it is set, so the value given is the one used. The sheet is drawn once, a moment after
        // it is up.
        model.$addSheet.first(where: { $0 != nil }).sink { [weak self] _ in
            guard let self else { return }
            self.watching.removeAll()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.drawSheet() }
        }.store(in: &watching)
        model.dropped(drop)
    }

    /// The chat's picture. The waits give the stand-in host its turn: to list its chats, to open one, and to answer.
    private func drawChat(_ scenario: String) {
        if small { window.setContentSize(NSSize(width: 980, height: 620)) }
        model.show(.chat)
        if hidden { model.chat.listHidden = true }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
            guard let self else { return }
            let first = model.chat.state.entries.max { $0.last < $1.last }
            model.chat.choose(first.map { ChatTarget.chat($0.id) } ?? .video("v20261210-0900-b2"), words: nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
                guard let self else { return }
                if model.chat.state.boxOpen {
                    for _ in 0..<(scenario == "waiting" ? 2 : 1) {
                        model.chat.type("Make the second Reel shorter.")
                        model.chat.send()
                    }
                }
                drawSoon(as: "chat-\(scenario)-\(appearance)\(small ? "-small" : "")\(hidden ? "-hidden" : "").png", after: 2.5)
            }
        }
    }

    /// The whole window, `seconds` on.
    private func drawSoon(as name: String, after seconds: Double) {
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
            guard let self else { return }
            drawWindow(as: name)
        }
    }

    /// `row`, chosen in the view that shows it, and then its job, when one is asked: drawn once it has said a step, or, for one that
    /// says none, a moment after it began; one that ends first is drawn with what it said.
    private func drawChosen(_ row: LibraryRow) {
        model.choose(view: viewShowing(row.key, in: model.libraryState.list))
        model.choose(key: row.key)
        guard let job, let id = row.id else {
            drawSoon(as: "\(row.key)-\(appearance).png", after: 1.5)
            return
        }
        if job.looksFirst {
            drawFilesSheet(job, on: id)
            return
        }
        let name = "\(job.rawValue)-\(appearance).png"
        // Past the value held before the job: from then on, none again means it has ended.
        model.$filesRun.dropFirst().first(where: { run in run.map { $0.progress != nil || !$0.job.hearsStop } ?? true }).sink { [weak self] _ in
            guard let self else { return }
            self.watching.removeAll()
            drawSoon(as: name, after: 1)
        }.store(in: &watching)
        model.startFiles(job, on: id)
    }

    /// The sheet of `job` for the video `id`, drawn a moment after its look has given it. Nothing is taken.
    private func drawFilesSheet(_ job: FilesJob, on id: String) {
        model.$filesSheet.first(where: { $0 != nil }).sink { [weak self] _ in
            guard let self else { return }
            self.watching.removeAll()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
                guard let self, let sheet = window.attachedSheet, let frame = sheet.contentView?.superview else { return }
                write(frame, as: "\(filesScenario)-sheet-\(appearance).png")
            }
        }.store(in: &watching)
        model.startLook(job, on: id)
    }

    /// The sheet the window holds, alone; then, for progress and failed, the Add that makes their rows.
    private func drawSheet() {
        guard let sheet = window.attachedSheet, let frame = sheet.contentView?.superview else { return }
        write(frame, as: "\(addScenario)-sheet-\(appearance).png")
        guard ["progress", "failed"].contains(addScenario) else { return }
        model.choose(view: "progress")
        model.startAdding()
        if addScenario == "progress", let drop {
            queueSecond(drop)
        } else {
            drawRows()
        }
    }

    /// progress's second Add: the same paths are dropped again while the first Add runs, and once their sheet is up, Add is chosen,
    /// so that it waits its turn; then the rows are drawn.
    private func queueSecond(_ drop: [String]) {
        model.$addSheet.first(where: { $0 != nil }).sink { [weak self] _ in
            guard let self else { return }
            self.watching.removeAll()
            // The sheet is set once its value has been published, so Add is chosen a moment later.
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                model.startAdding()
                drawRows()
            }
        }.store(in: &watching)
        model.dropped(drop)
    }

    /// The rows, drawn a moment after add.js's first words; for progress, then stopped.
    private func drawRows() {
        // A value already there is met at once, before the wait is stored, so the wait is met only once.
        model.$adds.first(where: { adds in adds.rows.contains(where: { $0.words != LibraryWords.waiting }) }).sink { [weak self] _ in
            guard let self else { return }
            self.watching.removeAll()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
                guard let self else { return }
                drawWindow(as: "\(addScenario)-rows-\(appearance).png")
                if addScenario == "progress" { drawStopped() }
            }
        }.store(in: &watching)
    }

    /// progress's Add, stopped as Stop adding stops it: once every row has ended, the window is drawn again, its rows saying Stopped.
    private func drawStopped() {
        model.$adds.first(where: { adds in !adds.rows.isEmpty && adds.rows.allSatisfy({ !$0.running }) }).sink { [weak self] _ in
            guard let self else { return }
            self.watching.removeAll()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
                guard let self else { return }
                drawWindow(as: "\(addScenario)-stopped-\(appearance).png")
            }
        }.store(in: &watching)
        model.stopAdding()
    }

    /// The window's whole frame, as a PNG named `name` in library-pictures.
    private func drawWindow(as name: String) {
        guard let frame = window.contentView?.superview else { return }
        write(frame, as: name)
    }

    /// `view`'s whole frame, as a PNG named `name` in library-pictures.
    private func write(_ view: NSView, as name: String) {
        let bounds = view.bounds
        guard let picture = view.bitmapImageRepForCachingDisplay(in: bounds) else { return }
        view.cacheDisplay(in: bounds, to: picture)
        draw(pages: Self.pages(in: view), of: view, into: picture) { [weak self] in self?.save(picture, as: name) }
    }

    /// The web views in `view`, at any depth.
    private static func pages(in view: NSView) -> [WKWebView] {
        if let page = view as? WKWebView { return [page] }
        return view.subviews.flatMap { pages(in: $0) }
    }

    /// A web view draws in a process of its own, so caching the display leaves its place empty: each is asked for its own picture,
    /// drawn into `picture` where it sits, and then `done` is called.
    private func draw(pages: [WKWebView], of view: NSView, into picture: NSBitmapImageRep, done: @escaping () -> Void) {
        guard let page = pages.first else { return done() }
        page.takeSnapshot(with: nil) { [weak self] shot, _ in
            guard let self else { return }
            if let shot, let context = NSGraphicsContext(bitmapImageRep: picture) {
                var at = view.convert(page.bounds, from: page)
                if view.isFlipped { at.origin.y = view.bounds.height - at.maxY }
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current = context
                shot.draw(in: at)
                NSGraphicsContext.restoreGraphicsState()
            }
            draw(pages: Array(pages.dropFirst()), of: view, into: picture, done: done)
        }
    }

    private func save(_ picture: NSBitmapImageRep, as name: String) {
        guard let png = picture.representation(using: .png, properties: [:]) else { return }
        let out = (folder as NSString).appendingPathComponent("library-pictures")
        try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
        try? png.write(to: URL(fileURLWithPath: (out as NSString).appendingPathComponent(name)))
    }
}

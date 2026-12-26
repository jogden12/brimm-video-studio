// The app's delegate: the one window, the menu, links to brimm-video-studio://, and quitting, which follows the model's quit rule.
import AppKit
import Combine
import SwiftUI

/// What the window says when quitting waits for the installer.
let setupFinishing = "Setup is finishing. BRIMM Video Studio closes when it is done."

/// The longest quitting waits for a cancelled run to end, in seconds.
let cancelWaitLimit: TimeInterval = 5

/// The menu items the delegate acts on: Check for Updates… and Studio Status… in the app's own menu, Find a video in the Edit menu,
/// and Add videos…, New idea and Look again in the Videos menu. Each has the delegate as its target.
struct MenuChoices {
    let updates: NSMenuItem
    let status: NSMenuItem
    let find: NSMenuItem
    let addVideos: NSMenuItem
    let newIdea: NSMenuItem
    let lookAgain: NSMenuItem
}

/// The menu bar: the app's own menu, an Edit menu, without which a code cannot be pasted into a field, the library's Videos menu, and
/// a Window menu. The Edit menu's own targets are nil, so the field that has the focus takes the action.
private func makeMainMenu(_ choices: MenuChoices) -> (main: NSMenu, window: NSMenu) {
    let main = NSMenu()

    let appItem = NSMenuItem()
    let appMenu = NSMenu(title: appName)
    appMenu.addItem(
        NSMenuItem(title: "About \(appName)", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: ""))
    appMenu.addItem(choices.updates)
    appMenu.addItem(choices.status)
    appMenu.addItem(NSMenuItem.separator())
    appMenu.addItem(NSMenuItem(title: "Quit \(appName)", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    appItem.submenu = appMenu
    main.addItem(appItem)

    let editItem = NSMenuItem()
    let edit = NSMenu(title: "Edit")
    edit.addItem(NSMenuItem(title: "Undo", action: Selector(("undo:")), keyEquivalent: "z"))
    let redo = NSMenuItem(title: "Redo", action: Selector(("redo:")), keyEquivalent: "z")
    redo.keyEquivalentModifierMask = [.command, .shift]
    edit.addItem(redo)
    edit.addItem(NSMenuItem.separator())
    edit.addItem(NSMenuItem(title: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x"))
    edit.addItem(NSMenuItem(title: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c"))
    edit.addItem(NSMenuItem(title: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v"))
    edit.addItem(NSMenuItem(title: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"))
    edit.addItem(NSMenuItem.separator())
    edit.addItem(choices.find)
    editItem.submenu = edit
    main.addItem(editItem)

    let videosItem = NSMenuItem()
    let videos = NSMenu(title: LibraryWords.videos)
    videos.addItem(choices.addVideos)
    videos.addItem(choices.newIdea)
    videos.addItem(choices.lookAgain)
    videosItem.submenu = videos
    main.addItem(videosItem)

    let windowItem = NSMenuItem()
    let window = NSMenu(title: "Window")
    window.addItem(NSMenuItem(title: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"))
    window.addItem(NSMenuItem(title: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: ""))
    window.addItem(NSMenuItem.separator())
    window.addItem(NSMenuItem(title: "Bring All to Front", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: ""))
    windowItem.submenu = window
    main.addItem(windowItem)

    return (main, window)
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuItemValidation {
    private let model = AppModel()
    private var window: NSWindow?
    /// The library's title bar, made once and put on the window while the library is shown.
    private lazy var libraryToolbar = LibraryToolbar(model: model)
    /// The folders the library's last list names, watched for changes, and the library's keys.
    private lazy var libraryWatch = LibraryWatch { [weak self] in self?.model.folderChanged() }
    private var libraryKeys: LibraryKeys?
    /// The stand-in's pictures, in a stand-in build asked for one.
    private var pictures: LibraryPictures?
    private var watching: [AnyCancellable] = []

    /// A check-for-updates link that came on a screen that passes by itself, kept until a screen that does not.
    private var updatesAsked = false

    /// Whether quitting waits for the run to end, and whether it may now end the app whatever the rule says.
    private var quitWhenEnded = false
    private var mayQuit = false
    /// Whether AppKit was told .terminateLater and waits for its reply. A logout, a restart or a shutdown then waits for the run
    /// instead of being cancelled.
    private var replyOwed = false
    /// Whether AppKit was told .terminateLater while videos were being added, and waits for adding to end (or for Stop and quit's
    /// limit) before today's rule is asked.
    private var addWaiting = false
    /// Whether AppKit was told .terminateLater while a move to the Trash or a delete was under way, and waits for it to end.
    private var filesWaiting = false
    /// Whether AppKit was told .terminateLater while the chat's host was still ending, and waits for it or for its limit.
    private var chatWaiting = false
    /// How long a quit waits for the chat's host to end.
    private let chatWaitLimit = 20.0

    func applicationWillFinishLaunching(_ notification: Notification) {
        let items = MenuChoices(
            updates: NSMenuItem(title: "Check for Updates…", action: #selector(checkForUpdatesChosen(_:)), keyEquivalent: ""),
            status: NSMenuItem(title: LibraryWords.studioStatus, action: #selector(statusChosen(_:)), keyEquivalent: ""),
            find: NSMenuItem(title: LibraryWords.find, action: #selector(findChosen(_:)), keyEquivalent: "f"),
            addVideos: NSMenuItem(title: LibraryWords.addVideosMenu, action: #selector(addVideosChosen(_:)), keyEquivalent: "o"),
            newIdea: NSMenuItem(title: LibraryWords.newIdea, action: #selector(newIdeaChosen(_:)), keyEquivalent: "n"),
            lookAgain: NSMenuItem(title: LibraryWords.lookAgain, action: #selector(lookAgainChosen(_:)), keyEquivalent: "r"))
        for item in [items.updates, items.status, items.find, items.addVideos, items.newIdea, items.lookAgain] { item.target = self }
        let menus = makeMainMenu(items)
        NSApp.mainMenu = menus.main
        NSApp.windowsMenu = menus.window
        // View, between Edit and Videos, only where the app has a chat.
        if model.chatOn {
            let view = NSMenu(title: LibraryWords.view)
            let items = [
                NSMenuItem(title: LibraryWords.library, action: #selector(libraryChosen(_:)), keyEquivalent: "1"),
                NSMenuItem(title: LibraryWords.chat, action: #selector(chatChosen(_:)), keyEquivalent: "2"), NSMenuItem.separator(),
                NSMenuItem(title: LibraryWords.hideChats, action: #selector(hideChatsChosen(_:)), keyEquivalent: ""),
                NSMenuItem(title: LibraryWords.stop, action: #selector(stopChosen(_:)), keyEquivalent: "."),
            ]
            for item in items { item.target = self; view.addItem(item) }
            let holder = NSMenuItem()
            holder.submenu = view
            menus.main.insertItem(holder, at: 2)
        }

        // The window's size, style and toolbar are set for each screen as it is shown; it starts at the fixed size. Its title bar is
        // see-through, so the brand's ground shows under the library's toolbar, and the window, not SwiftUI, sets its size (setContent).
        let made = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 760, height: 560), styleMask: [.titled, .closable, .miniaturizable], backing: .buffered,
            defer: false)
        made.title = appName
        made.isReleasedWhenClosed = false
        made.backgroundColor = Brand.backgroundColor
        made.titlebarAppearsTransparent = true
        // A screen of fixed size never fills the screen, so the window is never put in full screen.
        made.collectionBehavior.insert(.fullScreenNone)
        let hosting = NSHostingView(rootView: RootView(model: model))
        hosting.sizingOptions = []
        setContent(hosting, of: made)
        made.setContentSize(NSSize(width: 760, height: 560))
        made.center()
        made.delegate = self
        window = made

        // Each published value comes before it is set, so the value given is the one used, never the model's.
        model.$screen.sink { [weak self] screen in self?.screenChanged(screen) }.store(in: &watching)
        model.$state.sink { [weak self] state in self?.stateChanged(state) }.store(in: &watching)
        model.quitMayGo = { [weak self] in self?.quitNow() }

        // The library watches the folders its last list names, and takes its own keys.
        model.$libraryState.sink { [weak self] state in self?.libraryWatch.watch(state.list?.watch ?? []) }.store(in: &watching)
        libraryKeys = LibraryKeys(model: model, window: made)
        if model.fake {
            pictures = LibraryPictures(window: made, model: model)
            model.onLooked = { [weak self] in self?.pictures?.looked() }
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        front()
        model.begin(chosen: nil)
    }

    /// Coming to the front, the library looks again (library window design 5.3).
    func applicationDidBecomeActive(_ notification: Notification) {
        model.cameToFront()
    }

    // MARK: Check for Updates

    /// Each file, a video dropped on the Dock icon or opened with the app (it declares that it opens movies), is a drop of the
    /// window's (library window design 5.9): it brings the window to the front, and the model holds the files until the library can
    /// look at them. Each link is taken through urlAction. It brings the window to the front, and checks for updates where a check
    /// may be chosen. One that comes on a screen that passes by itself, such as the first status, is kept and acted on at the screen
    /// after, or once its run has ended. In a stand-in build the model says that it does not look for updates.
    func application(_ application: NSApplication, open urls: [URL]) {
        let files = urls.filter(\.isFileURL).map(\.path)
        if !files.isEmpty {
            front()
            model.dropped(files)
        }
        for url in urls where urlAction(url.absoluteString) == "check-for-updates" {
            if model.mayCheck || model.fake {
                front()
                model.checkForUpdates()
            } else if keepsUpdatesAsk(screen: model.screen) {
                updatesAsked = true
            } else {
                front()
            }
        }
    }

    /// The menu's Check for Updates…, enabled only where a check may be chosen.
    @objc private func checkForUpdatesChosen(_ sender: Any?) {
        front()
        model.checkForUpdates()
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        switch menuItem.action {
        case #selector(checkForUpdatesChosen(_:)): return model.mayCheck
        case #selector(statusChosen(_:)), #selector(findChosen(_:)), #selector(newIdeaChosen(_:)), #selector(lookAgainChosen(_:)),
            #selector(addVideosChosen(_:)):
            return model.screen == .library
        case #selector(libraryChosen(_:)), #selector(chatChosen(_:)):
            menuItem.state = model.pane == (menuItem.action == #selector(chatChosen(_:)) ? .chat : .library) ? .on : .off
            return model.screen == .library
        case #selector(hideChatsChosen(_:)):
            menuItem.title = model.chat.listHidden ? LibraryWords.showChats : LibraryWords.hideChats
            return model.screen == .library
        case #selector(stopChosen(_:)): return model.screen == .library && model.chat.state.canStop
        default: return true
        }
    }

    @objc private func libraryChosen(_ sender: Any?) { model.show(.library) }

    @objc private func chatChosen(_ sender: Any?) { model.show(.chat) }

    @objc private func hideChatsChosen(_ sender: Any?) { model.chat.listHidden.toggle() }

    @objc private func stopChosen(_ sender: Any?) { model.chat.stop() }

    // MARK: The library's menu items

    /// Studio Status…: the status screen, with Back to the library.
    @objc private func statusChosen(_ sender: Any?) {
        front()
        model.showStatus()
    }

    /// Find a video (⌘F): the search field takes the focus.
    @objc private func findChosen(_ sender: Any?) {
        guard let window, model.screen == .library else { return }
        front()
        model.show(.library)
        libraryToolbar.focusSearch(in: window)
    }

    /// Add videos… (⌘O): the Open panel of + Add videos.
    @objc private func addVideosChosen(_ sender: Any?) { model.addVideos() }

    @objc private func newIdeaChosen(_ sender: Any?) { model.newIdea() }

    @objc private func lookAgainChosen(_ sender: Any?) { model.lookAgain() }

    /// Each screen as it comes: the window takes its size, style and toolbar, videos dropped before the library was up are looked
    /// at once it is, and a check-for-updates link kept for a screen that does not pass by itself is acted on.
    private func screenChanged(_ screen: Screen) {
        if let window { shape(window, as: windowSize(screen: screen), toolbar: libraryToolbar.toolbar) }
        // The screen is not yet set while its change is told, so the drops are asked for once it is.
        DispatchQueue.main.async { [weak self] in self?.model.flushDrops() }
        guard updatesAsked, !keepsUpdatesAsk(screen: screen) else { return }
        updatesAsked = false
        // The screen is not yet set while its change is told, so the link is acted on once it is.
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.front()
            if self.model.mayCheck { self.model.checkForUpdates() }
        }
    }

    private func front() {
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    // MARK: Whether the window can be seen

    /// The window was covered, uncovered, minimized or brought back: the library's 60 s look waits while it cannot be seen
    /// (library window design 5.3). A look asked for by FSEvents or the app coming to the front starts either way.
    func windowDidChangeOcclusionState(_ notification: Notification) { seen() }

    func windowDidMiniaturize(_ notification: Notification) { seen() }

    func windowDidDeminiaturize(_ notification: Notification) { seen() }

    private func seen() {
        guard let window else { return }
        model.libraryVisible = window.occlusionState.contains(.visible) && !window.isMiniaturized
    }

    // MARK: Quitting

    /// Closing the window is quitting, by the same rule: through applicationShouldTerminate, which asks first while videos are being
    /// added.
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    /// `now` quits. `cancel` sends a cancel and quits when the run ends, or after five seconds. `wait` says the setup is finishing
    /// and quits when the run ends: the installer is never stopped. In both of those AppKit is told .terminateLater and is answered
    /// when the app may quit, so a logout, a restart or a shutdown waits for the run. While it waits, AppKit runs the main run loop in
    /// its modal panel mode; the engine's events and end, the five seconds and the model's timer all come through the main queue or
    /// the common modes, so they still come. Once a quit has been asked, the model starts no new run. Where no run holds the quit, a
    /// check for updates is asked: none or installing quits; waiting ends the check first and quits once the marker is taken away;
    /// from Offered on, the quit waits on the updates page until nothing is at work, or until the update is skipped.
    ///
    /// First, while videos are being added (design 5.9), it asks: Stop and quit stops adding (add.js removes its own half-made copy)
    /// and goes on when add.js has ended, or after cancelWaitLimit, when add.js is sent SIGTERM; Quit when done goes on when the last
    /// Add, queued ones too, has ended. AppKit is told .terminateLater either way, so a logout waits too, and today's rule is asked
    /// then (addingDone). Return is Quit when done's, so Return never stops a copy.
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if mayQuit { return .terminateNow }
        // A quit already waits for adding, a move to the Trash or a delete, or the chat's host, to end.
        if addWaiting || filesWaiting || chatWaiting { return .terminateLater }
        // A quit that would stop a reply asks first. Cancel changes nothing. The host is then ended at once, so it has gone while
        // adding or a file job is waited for; the question about adding has no Cancel.
        if model.chat.state.answering { front() }
        if model.chat.state.answering, !chatAlert(LibraryWords.stillAnswering, LibraryWords.quitChatText, act: LibraryWords.quitStop) { return .terminateCancel }
        model.chat.endForQuit()
        if addQuit(adding: model.isAdding) == .ask {
            let alert = NSAlert()
            alert.messageText = LibraryWords.quitTitle
            alert.informativeText = LibraryWords.quitText
            alert.addButton(withTitle: LibraryWords.quitStop)
            alert.addButton(withTitle: LibraryWords.quitWait)
            alert.buttons[0].keyEquivalent = ""
            alert.buttons[1].keyEquivalent = "\r"
            front()
            let stop = alert.runModal() == .alertFirstButtonReturn
            addWaiting = true
            // No new Add starts from now on; those queued still run for Quit when done.
            model.quitAsked()
            model.onAddingDone = { [weak self] in self?.addingDone() }
            if stop {
                model.stopAdding()
                DispatchQueue.main.asyncAfter(deadline: .now() + cancelWaitLimit) { [weak self] in self?.addWaitEnded() }
            }
            // Adding may have ended while the alert was up.
            if !model.isAdding { DispatchQueue.main.async { [weak self] in self?.addingDone() } }
            return .terminateLater
        }
        return quitByRule()
    }

    /// Today's rule for a quit, asked at once when no video is being added, and once adding has ended when one was. A files job under
    /// way (Download, Keep in the cloud only, Copy to…) is stopped first, and nothing is asked of it; a move to the Trash or a delete is
    /// waited for, and the rule is asked when it has ended (filesDone).
    private func quitByRule() -> NSApplication.TerminateReply {
        model.quitAsked()
        model.endFilesForQuit()
        if model.filesHoldQuit {
            filesWaiting = true
            model.onFilesDone = { [weak self] in self?.filesDone() }
            // A take that never answers holds no quit or logout for good.
            if let limit = model.filesRun.flatMap({ filesLimit(for: $0.job) }) {
                DispatchQueue.main.asyncAfter(deadline: .now() + limit) { [weak self] in self?.filesWaitEnded() }
            }
            return .terminateLater
        }
        if model.chat.holdsQuit {
            chatWaiting = true
            model.chat.onEnded = { [weak self] in self?.chatDone() }
            // A host that never ends holds no quit or logout for good.
            DispatchQueue.main.asyncAfter(deadline: .now() + chatWaitLimit) { [weak self] in
                guard let self, self.chatWaiting, !self.mayQuit else { return }
                self.model.chat.letGo()
                self.chatDone()
            }
            return .terminateLater
        }
        switch model.quit {
        case .now:
            // A quit already waits for its reply.
            if replyOwed { return .terminateLater }
            switch updateQuit(model.update) {
            case .now:
                return .terminateNow
            case .end:
                replyOwed = true
                model.endForQuit()
                return .terminateLater
            case .hold:
                replyOwed = true
                front()
                model.holdForQuit()
                return .terminateLater
            }
        case .cancel:
            guard !quitWhenEnded else { return .terminateLater }
            quitWhenEnded = true
            replyOwed = true
            model.cancel()
            DispatchQueue.main.asyncAfter(deadline: .now() + cancelWaitLimit) { [weak self] in self?.cancelWaitEnded() }
            return .terminateLater
        case .wait:
            quitWhenEnded = true
            replyOwed = true
            model.notice = setupFinishing
            return .terminateLater
        }
    }

    /// Adding has ended, after a quit that waited for it: today's rule is asked, and AppKit, which waits, is given its reply now if
    /// the rule says the app may end at once, and else when what the rule waits for has ended.
    private func addingDone() {
        guard addWaiting, !mayQuit else { return }
        addWaiting = false
        model.onAddingDone = nil
        if quitByRule() == .terminateNow {
            replyOwed = true
            quitNow()
        }
    }

    /// The quit's wait for a move to the Trash or a delete has passed its limit and it has not ended.
    private func filesWaitEnded() {
        guard filesWaiting, !mayQuit else { return }
        model.letFilesGo()
        filesDone()
    }

    /// A move to the Trash or a delete that a quit waited for has ended: today's rule is asked, as addingDone does after adding.
    private func filesDone() {
        guard filesWaiting, !mayQuit else { return }
        filesWaiting = false
        model.onFilesDone = nil
        if quitByRule() == .terminateNow {
            replyOwed = true
            quitNow()
        }
    }

    /// The chat's host that a quit waited for has ended, or been let go: today's rule is asked, as filesDone does.
    private func chatDone() {
        guard chatWaiting, !mayQuit else { return }
        chatWaiting = false
        model.chat.onEnded = nil
        if quitByRule() == .terminateNow {
            replyOwed = true
            quitNow()
        }
    }

    /// Stop and quit's limit is up and add.js has not ended: it is sent SIGTERM, which it takes as a stop, and the quit goes on.
    private func addWaitEnded() {
        guard addWaiting, !mayQuit else { return }
        model.stopAddingNow()
        addingDone()
    }

    /// The five seconds after a cancel are up: the app quits, unless the run has since reached the installer, which it then waits for.
    private func cancelWaitEnded() {
        guard quitWhenEnded, !mayQuit else { return }
        if model.quit == .wait {
            model.notice = setupFinishing
            return
        }
        quitNow()
    }

    private func stateChanged(_ state: SetupState) {
        if updatesAsked && !state.running {
            // A link kept while a run went on, which has now ended and may have stopped on its own screen. It is looked at again
            // on the next turn, since a status's end is told before what follows it starts another run.
            DispatchQueue.main.async { [weak self] in
                guard let self, self.updatesAsked, !self.model.state.running, !self.mayQuit, !self.quitWhenEnded, !self.replyOwed else { return }
                if self.model.mayCheck {
                    self.updatesAsked = false
                    self.front()
                    self.model.checkForUpdates()
                } else if !keepsUpdatesAsk(screen: self.model.screen) {
                    self.updatesAsked = false
                    self.front()
                }
            }
        }
        guard quitWhenEnded, !mayQuit, !state.running else { return }
        // The state is not yet set while its change is told, so the app quits once it is.
        DispatchQueue.main.async { [weak self] in self?.quitNow() }
    }

    /// Quits: AppKit is given the reply it waits for, or, when it waits for none, is asked to terminate again.
    private func quitNow() {
        guard !mayQuit else { return }
        mayQuit = true
        if replyOwed {
            replyOwed = false
            NSApp.reply(toApplicationShouldTerminate: true)
        } else {
            NSApp.terminate(nil)
        }
    }
}

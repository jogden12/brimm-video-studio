// What the windows show and do. Every launch runs a status first, and what comes next is asked of nextFromStatus; the setup, the
// repair and the update runs, the apps timer, the guide's PDF, the move to Applications, Uninstall, a check for updates and the
// status window's buttons are here. The decisions themselves are in the Foundation-only files, which node's tests ask: this file
// only calls them and publishes what they give.
import AppKit
import Combine
import UniformTypeIdentifiers

/// What the window says when the app is in a folder with a colon in its name, where the engine cannot be started. Finder shows a
/// colon in a name as a slash.
let colonRefused = "BRIMM Video Studio cannot run from a folder with a slash or a colon in its name. Move it to your Applications folder, then open it again."

/// What the window says when the guide could not be made into a PDF, before the HTML's path and a full stop.
let guideNotMade = "The Getting Started guide could not be made into a PDF. It is here as a web page:"

/// What the window says when a stand-in build is asked to move itself.
let fakeNeverMoved = "A stand-in build is never moved."

/// What the window says when the moved copy could not be opened.
let movedNotOpened = "BRIMM Video Studio is in your Applications folder now, but it could not be opened from there. Open it from your Applications folder."

/// What the window says when the other copy could not be opened.
let otherNotOpened = "The other copy could not be opened. Open it in Finder, or choose Use this copy instead."

/// Uninstall's own function, named here so that the model's uninstall() does not hide it.
private func stopBackgroundJob(app: String, fake: Bool, environment: [String: String]) -> Uninstalled {
    uninstall(app: app, fake: fake) { runToEnd($0, environment: environment) }
}

/// The checkout the app's own `settings.js show` says Studio runs from (checkoutOf), run with the app's own node, or nil when show
/// fails or does not say it (design 5.5, "The app learns that path from its own copy's settings.js show"), with show's exit status
/// (-1 when no command could be made). It waits for the run, so it is never called on the main thread.
private func learnedCheckout(app: String, environment: [String: String]) -> (checkout: String?, status: Int) {
    guard let command = toolCommand(app: app, script: "settings.js", arguments: ["show"]) else { return (nil, -1) }
    let ran = runToEnd(command, environment: environment, limit: 30)
    return (ran.status == 0 ? checkoutOf(show: ran.out) : nil, Int(ran.status))
}

/// The windows' model. It is made, used and changed on the main thread only.
final class AppModel: ObservableObject {
    @Published private(set) var screen: Screen = .checking {
        // Back to the library is offered only on the screen Studio Status… showed: any other screen forgets it.
        didSet { if screen != .status && screen != .refused { fromLibrary = false } }
    }
    /// What the engine's events of the run now shown have made.
    @Published private(set) var state = SetupState()
    /// One line under the buttons.
    @Published var notice: String?
    /// The other copy's path, when there are two copies.
    @Published private(set) var other: String?
    /// Whether the last guide the engine wrote was made into a PDF, or nil while none has been asked for since the run began.
    @Published private(set) var guideMade: Bool?
    /// True while the move or Uninstall runs off the main thread: the pages then show it and take no click.
    @Published private(set) var working = false
    /// Where a check for updates is, and the line its page shows: busy.js's own line while something is at work.
    @Published private(set) var update: UpdatePhase = .none
    @Published private(set) var updateLine = ""
    /// Whether the status or refused screen now shown was reached from the library by Studio Status…, so it offers Back to the library.
    @Published private(set) var fromLibrary = false
    /// What the library's search field holds. Words in it are found in the library, so the library is shown.
    @Published var search = "" {
        didSet { if !search.isEmpty { show(.library) } }
    }
    /// What the library's lines have given: the last list, the screen of the last line and the foot's notices.
    @Published private(set) var libraryState = LibraryState()
    /// The sidebar's chosen view, and the chosen row's key, or nil for none.
    @Published private(set) var chosenView = "waiting"
    @Published private(set) var chosenKey: String?
    /// The window's runs of `library fetch`, and a failed read's words on its row.
    @Published private(set) var fetches = LibraryFetches()
    /// The place open in the sidebar's Other places, its runs of `library places <id>`, and its listing.
    @Published private(set) var places = LibraryPlaces()
    /// Called on the main thread at the end of each look of the library, whatever it read.
    var onLooked: (() -> Void)?
    /// Whether the window can be seen: neither minimized nor wholly covered, as the window says. The 60 s look waits on it.
    var libraryVisible = true
    /// Which of the library's own buttons has the keyboard's focus, as each tells it (TellsFocus), for Space. Not published: no view
    /// draws it.
    var buttonFocus = LibraryFocus()
    /// The Add sheet, from add.js look, while it is up (library window design 5.9). Drops that came while it was up are looked at
    /// once it closes.
    @Published private(set) var addSheet: AddSheet? {
        didSet { if addSheet == nil && oldValue != nil { flushDrops() } }
    }
    /// The paths dropped while the window could not look at them (dropReady), in the order they came: held for this run only, and
    /// nothing is written.
    private(set) var pendingDrops: [String] = []
    /// add.js look, from its start until its end or its limit: a drop that comes meanwhile waits in pendingDrops (the plan's ruling
    /// F21), and the client is kept here, since its own callbacks hold it weakly.
    private var addLook: AddClient?
    /// Each look given up at its limit (lookGivenUp), kept from then until its end, which may never come.
    private var givenUpLooks: [ObjectIdentifier: AddClient] = [:]
    /// add.js add, from its start until its end, kept here since its own callbacks hold it weakly.
    private var adder: AddClient?
    /// The Adds she has chosen and their rows (design 5.9, Adding.swift's AddingQueue): one add.js add runs at a time, and each Add
    /// chosen while one runs waits its turn.
    @Published private(set) var adds = AddingQueue()
    /// The rows of the videos being added, drawn first in In progress and All: each run's, made at once when Add is chosen. An added
    /// row goes once the library lists it, or after a minute (addingShown); a failed or stopped one stays until the next Add.
    var adding: [AddingRow] { adds.rows }
    /// Whether add.js add runs, or a run waits its turn.
    var isAdding: Bool { adds.isAdding }
    /// Called on the main thread when the last run of add.js add has ended and none waits: a quit that waits for it then goes on.
    var onAddingDone: (() -> Void)?
    /// When the running run of add.js add began, for its log line.
    private var addBegan = 0.0
    /// The one files job under way (design 5.11, Files.swift), or nil: its words for the foot and whether the foot offers Stop. While
    /// one runs, the files buttons are off. It is apart from a row's command (rowRunning).
    @Published private(set) var filesRun: FilesRun?
    /// Its script, from its start until its end, kept here since its own callbacks hold it weakly, and when it began, for its log line.
    private var filesClient: AddClient?
    private var filesBegan = 0.0
    /// The sheet of Move to Trash… or Delete from Dropbox…, from the job's look, while it is up (design 5.11). Drops that came while it was up are looked at once it
    /// closes.
    @Published private(set) var filesSheet: FilesSheet? {
        didSet { if filesSheet == nil && oldValue != nil { flushDrops() } }
    }
    /// The job's look, from its start until its end, kept here since its own callbacks hold it weakly.
    @Published private var filesLook: AddClient?
    /// Whether a quit has stopped waiting for a move to the Trash or a delete that passed its limit (letFilesGo).
    private var filesWaitOver = false
    /// Called on the main thread when the files job under way has ended: a quit that waits for a move to the Trash or a delete then goes on.
    var onFilesDone: (() -> Void)?

    /// When the library looks again (library window design 5.3).
    private(set) var refresh = RefreshClock()
    /// True while a row's command runs: a second is not started under it.
    private var rowRunning = false
    /// On the Mac Studio, marked for development, the checkout its settings name, which every edit.js command the window runs comes from
    /// (design 5.5, studioCommand), learned before a look from the app's own `settings.js show`, and asked again at each look until it is
    /// known; nil on any other Mac, or while show has not said it, and then the Mac Studio's window runs nothing at all.
    private var checkout: String?
    /// Whether this is the Mac marked for development, the Mac Studio, whose refusal, coded dev, led to the library (Flow.swift).
    private var onDevMac: Bool { state.failure?.code == "dev" }
    /// The library's own timer, which asks the clock twice a second whether a look is due.
    private var libraryTimer: Timer?
    /// The longest one look of the library may take, in seconds.
    private let libraryLimit = 120.0
    /// The longest one of the window's own runs may take, in seconds: a row's command or a `library fetch`. Longer than a look, since
    /// `app` may make a project and copy its video in; it is only there so that a run that hangs frees the window.
    private let runLimit = 600.0

    /// Her chat in the app (plan L5 part 2). Its own model: a reply does not redraw the library.
    let chat = ChatModel()
    /// Which half of the library window's middle is shown.
    @Published private(set) var pane: ChatPane = .library

    /// Called when a quit that waits for a check for updates may go on. The delegate sets it to its reply to AppKit.
    var quitMayGo: (() -> Void)?

    /// Whether this is a stand-in build: a file named FAKE-ENGINE.txt is in the app's Resources.
    let fake: Bool

    /// The Applications folder the move goes into, worked out once.
    let moveFolder: String
    /// Whether the move goes into the home's own Applications folder.
    var movesToHome: Bool { moveFolder != "/Applications" }

    /// The app this copy is, and the home it works for.
    private let app = Bundle.main.bundlePath
    private let home = NSHomeDirectory()

    /// The Getting Started guide's HTML and PDF: in the home's BRIMM Video Work, or, in a stand-in build, in the stand-in's own folder
    /// in the app's temporary folder, where it writes its guide.
    private var guide: (html: String, pdf: String) {
        guidePaths(folder: guideFolder(home: home, fake: fake, temp: NSTemporaryDirectory()))
    }

    /// Each client from its start until its onEnd has come: the client's own callbacks hold it weakly, so it is kept here, or its
    /// run would be lost and the engine would read the closed stdin as a cancel.
    private var clients: [ObjectIdentifier: EngineClient] = [:]
    /// The client of the run now shown, while it runs.
    private var current: EngineClient?
    /// For each PDF being made, what waits for its answer. A second ask for the same PDF waits for the first, which is never doubled.
    private var pdfWaiting: [String: [(Bool) -> Void]] = [:]
    /// A begin the person asked for while the run shown had ended by its events but its client had not yet: it is done, with the
    /// run it chose, when the client has ended.
    private struct BeginAsked {
        let chosen: Run?
    }
    private var beginAsked: BeginAsked?
    /// True once the app has been asked to quit: no run starts after that, and the Add sheet's Add is off.
    @Published private(set) var quitting = false
    /// The sentence that the last guide could not be made into a PDF, kept for the screens that follow until a guide is made.
    private var guideNotice: String?
    private var timer: Timer?

    /// The updater. It is made here and started only when a check is first asked for.
    private let updater: SparkleUpdater
    /// The one queue that runs busy.js's updating begin and updating end --look, one at a time, in the order they were asked.
    private let markers = DispatchQueue(label: "com.thebrimm.video-studio.updating")
    /// Whether the last answer of idle-why was idle, when the check began or went on, and when the marker was last asked to be written.
    private var idleBefore = false
    private var began = 0.0
    private var lastMarked = 0.0
    /// Counts each entry into waiting or holding, so that an answer that belongs to an earlier one is never taken.
    private var entry = 0
    /// Whether the entry now may be looked at: from the end of its begin until holding lets go.
    private var mayLook = false
    /// True while an idle-why runs, so that no two run at once.
    private var looking = false
    /// When the look now running began, the entry it belongs to, and a count of the looks, so that a look given up after lookLimit
    /// seconds, or one of an earlier entry, has its late answer dropped.
    private var lookStarted = 0.0
    private var lookEntry = 0
    private var lookCount = 0
    /// True while a check waits for the cancelled setup run's client to end.
    private var updatesAfterRun = false
    /// True while a quit waits for the check.
    private var quitWaiting = false

    init() {
        fake = FileManager.default.fileExists(atPath: (app as NSString).appendingPathComponent("Contents/Resources/FAKE-ENGINE.txt"))
        moveFolder = moveTarget(home: home, systemWritable: FileManager.default.isWritableFile(atPath: "/Applications"))
        updater = SparkleUpdater()
        // Once, from the word kept: a check before any status has ended asks for what this Mac last said, and a Mac that has never
        // had a status gets none.
        updater.channels = channelsAfterStatus(word: nil, remembered: UserDefaults.standard.string(forKey: "updatesWord")).channels
        let made = Timer(timeInterval: checkEvery, repeats: true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(made, forMode: .common)
        timer = made
        let library = Timer(timeInterval: 0.5, repeats: true) { [weak self] _ in self?.libraryTick() }
        RunLoop.main.add(library, forMode: .common)
        libraryTimer = library

        // What the updater tells. Each is called on the main thread.
        updater.onUnpacked = { [weak self] in
            guard let self, self.update == .offered else { return }
            self.update = .unpacked
        }
        // A cycle that ends in Offered, or that failed from Unpacked on, ends the check as a skip does, so a quit that waits for
        // it gets its reply.
        updater.onEnded = { [weak self] error in
            guard let self, endsCheck(phase: self.update, failed: error != nil) else { return }
            self.endCheck(ended: { [weak self] in self?.replyToQuit() })
        }
        updater.onSkipped = { [weak self] in
            guard let self, self.update == .unpacked || self.update == .holding else { return }
            self.endCheck(ended: { [weak self] in self?.replyToQuit() })
        }
        // An install is held only when it is asked for from the update's window, in Offered or Unpacked, and on the updates page.
        updater.onInstallAsked = { [weak self] in
            guard let self, self.update == .offered || self.update == .unpacked else { return }
            self.screen = .updates
            self.enterHolding()
        }
    }

    deinit {
        timer?.invalidate()
        libraryTimer?.invalidate()
    }

    /// What the status window offers, and nothing on any other screen.
    var offers: [String] {
        guard screen == .status else { return [] }
        let files = FileManager.default
        let guide = self.guide
        return statusOffers(
            next: .status, agentFileThere: files.fileExists(atPath: agentFile(home: home)),
            guideThere: files.fileExists(atPath: guide.html) || files.fileExists(atPath: guide.pdf))
    }

    /// What quitting does now.
    var quit: Quit { quitRule(state) }

    // MARK: The runs

    /// The app is quitting: no run starts from now on.
    func quitAsked() { quitting = true }

    /// Starts with a status, and goes on to what follows it. `chosen` is the run the person asked for. It does nothing while a run
    /// is running, while the move or Uninstall works, while a check for updates is under way, or once the app is quitting. When the
    /// run shown has ended by its events and its client has not yet ended, it is done as soon as the client has. Every way back from
    /// a check sets the phase to none before it calls this.
    func begin(chosen: Run?) {
        guard !working, !quitting, update == .none else { return }
        if current != nil {
            if !state.running { beginAsked = BeginAsked(chosen: chosen) }
            return
        }
        beginAsked = nil
        notice = guideNotice
        other = nil
        if isTranslocated(app) {
            screen = .move
            return
        }
        guard engineCommand(run: .status, app: app) != nil else {
            var refused = SetupState()
            refused.take(.failure(Failure(code: "colon", message: colonRefused, advice: nil, contact: nil, details: nil)))
            state = refused
            screen = .refused
            return
        }
        screen = .checking
        start(.status) { [weak self] ended in
            guard let self, !self.quitting else { return }
            // The channels this Mac may take, from the status's word. A run that ended with no status asks for the word this Mac
            // last said, kept in the app's own defaults: the shell keeps only what the engine told it, never the settings file.
            let after = channelsAfterStatus(word: ended.status?.updates, remembered: UserDefaults.standard.string(forKey: "updatesWord"))
            if let word = after.remember { UserDefaults.standard.set(word, forKey: "updatesWord") }
            self.updater.channels = after.channels
            let found = otherCopy(of: self.app, home: self.home) { FileManager.default.fileExists(atPath: $0) }
            switch nextFromStatus(ended, translocated: isTranslocated(self.app), chosen: chosen, other: found != nil) {
            case .move: self.screen = .move
            case .refused: self.screen = .refused
            case .setup: self.startSetup()
            case .repair: self.startRepair()
            case .update: self.startUpdate()
            case .twoCopies:
                self.other = found
                self.screen = .twoCopies
            case .status: self.screen = .status
            case .library: self.screen = .library
            }
        }
    }

    private func startSetup() {
        screen = .setup
        start(.setup) { _ in }
    }

    /// A repair that ends repaired goes on to a status, so the library follows.
    private func startRepair() {
        screen = .repairing
        start(.repair) { [weak self] ended in
            if ended.done?.outcome == "repaired" { self?.begin(chosen: nil) }
        }
    }

    /// The update run, which a copy starts when the Mac was set up by another build. Nothing follows it by itself: its last page
    /// keeps the engine's note until the person chooses Continue, and a run that failed starts again only when the app is opened
    /// again or Repair is chosen. Only a status's end starts it.
    private func startUpdate() {
        screen = .updating
        start(.update) { _ in }
    }

    /// Starts `run` into a new state: began, then each event, then ended at the client's end, and then `then` with the state made.
    /// A program that cannot be started ends at once, on a fault of its own. With no command line at all, which only a colon in the
    /// app's path gives, the run ends at once too, through `then`, on the colon refusal.
    private func start(_ run: Run, then: @escaping (SetupState) -> Void) {
        guard let command = engineCommand(run: run, app: app) else {
            var refused = SetupState()
            refused.began()
            refused.take(.failure(Failure(code: "colon", message: colonRefused, advice: nil, contact: nil, details: nil)))
            refused.ended()
            state = refused
            then(state)
            return
        }
        let client = EngineClient(command: command, environment: childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app))
        let id = ObjectIdentifier(client)
        client.onEvent = { [weak self] event in self?.took(event, from: id) }
        client.onEnd = { [weak self] _ in self?.endedRun(id, then: then) }
        var fresh = SetupState()
        fresh.began()
        state = fresh
        guideMade = nil
        do {
            try client.start()
        } catch {
            state.ended()
            then(state)
            return
        }
        clients[id] = client
        current = client
    }

    private func took(_ event: Event, from id: ObjectIdentifier) {
        guard let current, ObjectIdentifier(current) == id else { return }
        state.take(event)
        if case .done(let done) = event, let guide = done.guide { madeGuide(guide, outcome: done.outcome) }
    }

    private func endedRun(_ id: ObjectIdentifier, then: (SetupState) -> Void) {
        clients[id] = nil
        guard let shown = current, ObjectIdentifier(shown) == id else { return }
        current = nil
        state.ended()
        then(state)
        if updatesAfterRun {
            // Check for Updates was chosen on the setup screen, and the run it cancelled has now ended.
            updatesAfterRun = false
            beginAsked = nil
            if current == nil && !quitting { startWaiting() }
            return
        }
        if let asked = beginAsked {
            beginAsked = nil
            if current == nil { begin(chosen: asked.chosen) }
        }
    }

    /// The apps timer: when the apps question is open and the last check was answered, it asks the engine to check again. Each tick
    /// also does a check for updates' part first, which sends no apps check.
    private func tick() {
        updateTick()
        guard shouldCheck(state), let question = state.question else { return }
        answer(question.id, .apps(.check))
    }

    // MARK: What the person does

    /// Answers the question `id`, which the button was drawn for. It does nothing unless that question is the one open now.
    func answer(_ id: String, _ reply: Reply) {
        guard let current, state.question?.id == id else { return }
        current.answer(id, reply)
        if case .apps(.check) = reply { state.sentCheck() }
    }

    func back() { current?.back() }

    /// Cancels the run while it runs. After a setup that installed, it closes the Done step, and the library follows, even
    /// when the ended engine's client has not yet ended: the decision is taken from the state.
    func cancel() {
        if screen == .setup, state.done?.outcome == "installed" {
            begin(chosen: nil)
        } else if state.running {
            current?.cancel()
        }
    }

    /// Moves this copy into an Applications folder, then opens the moved copy and quits. A sentence back is shown instead.
    func moveToApplications() {
        if fake {
            notice = fakeNeverMoved
            return
        }
        guard !working else { return }
        working = true
        let app = self.app
        let folder = moveFolder
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        // The model is kept until the move has said how it went.
        DispatchQueue.global().async { [self] in
            var said = moveApp(
                from: app, to: folder,
                trash: { path in (try? FileManager.default.trashItem(at: URL(fileURLWithPath: path), resultingItemURL: nil)) != nil },
                idle: { atWorkBeforeMove(app: app) { runToEnd($0, environment: environment) } })
            if said == nil {
                let moved = (folder as NSString).appendingPathComponent("\(appName).app")
                let opened = runToEnd(Command(program: "/usr/bin/open", arguments: ["-n", moved]), environment: ProcessInfo.processInfo.environment)
                if opened.status != 0 { said = movedNotOpened }
            }
            DispatchQueue.main.async { [self] in
                working = false
                if let said {
                    notice = said
                } else {
                    NSApp.terminate(nil)
                }
            }
        }
    }

    /// Repairs this copy, so that it is the one the Mac runs.
    func useThisCopy() {
        guard current == nil, !working, !quitting else { return }
        notice = nil
        startRepair()
    }

    /// Opens the other copy and quits this one. When it cannot be opened, this one stays and says so.
    func openOtherCopy() {
        guard let other else { return }
        NSWorkspace.shared.openApplication(at: URL(fileURLWithPath: other), configuration: NSWorkspace.OpenConfiguration()) { [weak self] opened, _ in
            DispatchQueue.main.async {
                if opened != nil {
                    NSApp.terminate(nil)
                } else {
                    self?.notice = otherNotOpened
                }
            }
        }
    }

    /// Opens the guide's PDF when it is there. Otherwise the HTML is made into the PDF first, and is opened itself if that fails.
    func openGuide() {
        let guide = self.guide
        let files = FileManager.default
        if files.fileExists(atPath: guide.pdf) {
            NSWorkspace.shared.open(URL(fileURLWithPath: guide.pdf))
        } else if files.fileExists(atPath: guide.html) {
            pdf(html: guide.html, pdf: guide.pdf) { made in
                NSWorkspace.shared.open(URL(fileURLWithPath: made ? guide.pdf : guide.html))
            }
        }
    }

    /// Puts the run's summary onto the pasteboard.
    func copySummary() {
        guard let done = state.done else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(done.summary, forType: .string)
    }

    /// Opens the Claude app, or shows the BRIMM Video Studio folder in Finder when it is in neither Applications folder.
    func openClaude() {
        let places = ["/Applications/Claude.app", (home as NSString).appendingPathComponent("Applications/Claude.app")]
        if let claude = places.first(where: { FileManager.default.fileExists(atPath: $0) }) {
            NSWorkspace.shared.openApplication(at: URL(fileURLWithPath: claude), configuration: NSWorkspace.OpenConfiguration())
        } else if let done = state.done {
            NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: done.studio)])
        }
    }

    /// Stops the background job, after the view's confirm. Off the status screen it does nothing. It runs off the main thread, since
    /// its two programs block, and publishes on the main thread.
    func uninstall() {
        guard screen == .status, !working else { return }
        working = true
        let app = self.app
        let fake = self.fake
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        // The model is kept until Uninstall has said how it went.
        DispatchQueue.global().async { [self] in
            let result = stopBackgroundJob(app: app, fake: fake, environment: environment)
            DispatchQueue.main.async { [self] in
                working = false
                switch result {
                case .removed:
                    // Uninstall's end never covers another screen, nor a run.
                    if screen == .status && current == nil { screen = .removed }
                case .notice(let said): notice = said
                }
            }
        }
    }

    // MARK: The library

    /// Studio Status…, from the library (library window design 5.1): today's status screen; or, on a Mac marked for development, whose
    /// status the dev refusal ended, today's refused screen with its development sentence. Either offers Back to the library.
    func showStatus() {
        guard screen == .library else { return }
        notice = guideNotice
        screen = state.failure != nil ? .refused : .status
        fromLibrary = true
    }

    /// Back to the library, from the screen Studio Status… showed.
    func backToLibrary() {
        guard fromLibrary, screen == .status || screen == .refused else { return }
        screen = .library
    }

    /// Whether the app has a chat: in a real build and a stand-in one.
    var chatOn: Bool { chatOffered(shipped: chatShipped, fake: fake) }

    /// Shows the library or the chat in the window's middle; the chat only where the app has one.
    func show(_ pane: ChatPane) {
        guard self.pane != pane, pane == .library || chatOn else { return }
        self.pane = pane
    }

    /// Talk to Claude: with the chat, opens `video`'s chat, or a new one, with `sentence` in its box, which she sends or not. Without
    /// the chat, copies it and opens the Claude app.
    func talk(_ sentence: String, video: String?) {
        guard chatOn else {
            say(sentence)
            return
        }
        show(.chat)
        chat.choose(video.map(ChatTarget.video) ?? .new, words: sentence)
    }

    /// New idea: talks of a new video (library window design 5.4).
    func newIdea() {
        guard screen == .library else { return }
        talk(LibraryWords.newIdeaSay, video: nil)
    }

    /// Copies `sentence` and opens the Claude app, where she pastes it into her Studio chat, and the foot says so.
    func say(_ sentence: String) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(sentence, forType: .string)
        openClaude()
        libraryState.said(LibraryWords.copied)
    }

    /// Look again (⌘R): asks the library for a look, which starts when the clock says one is due.
    func lookAgain() {
        guard screen == .library else { return }
        refresh.event(now: clock)
        // The open place is listed again too, at the next tick.
        places.again()
    }

    /// The app came to the front: the library looks again, with the clock's spacing.
    func cameToFront() { refresh.front(now: clock) }

    /// FSEvents said something changed in a folder the library watches: it looks again, with the clock's spacing. The event's path is
    /// never read.
    func folderChanged() { refresh.event(now: clock) }

    /// The list pane of the chosen view, as the search filters it.
    var shown: LibraryShown { libraryShown(libraryState.list, view: chosenView, search: search) }

    /// Chooses the sidebar's view `id`.
    func choose(view id: String) {
        guard chosenView != id else { return }
        chosenView = id
        libraryState.quiet()
        // A place is listed only while it is open: choosing it lists it, and choosing anything else closes it.
        places.choose(id, count: placeCount(libraryState.list, place: placeOf(view: id)))
        placeLook()
    }

    /// Chooses the row `key`.
    func choose(key: String) {
        guard chosenKey != key else { return }
        chosenKey = key
        libraryState.quiet()
    }

    /// ↑ or ↓: the row before or after the chosen one, among the rows shown.
    func moveChoice(by step: Int) {
        guard screen == .library, let key = movedChoice(shown, from: chosenKey, by: step), key != chosenKey else { return }
        chosenKey = key
        libraryState.quiet()
    }

    /// Space: plays the chosen row, through its own Play, when it has one. True when it played, so that Space is taken; false when
    /// there was nothing to play, and Space goes on to whatever has the focus.
    func playChosen() -> Bool {
        guard screen == .library, let play = playOf(shown, key: chosenKey) else { return false }
        run(play.action, on: play.row)
        return true
    }

    /// A row's button (design 5.4): one that copies copies; one that runs a command runs it, if it is on the list, off the main thread,
    /// and what follows its reply follows (outcomeOf). One row's command runs at a time.
    func run(_ action: LibraryAction, on row: LibraryRow) {
        guard screen == .library else { return }
        // Its row is chosen first, without letting go of what the foot says, so that the row's own tap, whichever comes first, never
        // clears what this button says.
        chosenKey = row.key
        switch action.kind {
        case .say(let sentence):
            talk(sentence, video: row.id)
        case .files(let job, let id) where job.looksFirst:
            startLook(job, on: id)
        case .files(let job, let id):
            startFiles(job, on: id)
        case .run(let words):
            guard allowedRun(words), !rowRunning else { return }
            rowRunning = true
            let started = runAllowed(words) { [weak self] reply in
                guard let self else { return }
                self.rowRunning = false
                // What follows is said while its row is still chosen; once she has chosen another, only a failure is (followOf), so that
                // a run that failed never ends without a word.
                switch followOf(action, row: row, reply: reply, chosen: self.chosenKey == row.key) {
                case .say(let sentence):
                    // This ends late. While she is in Chat it only leaves the sentence in that video's box: she is not moved.
                    if self.pane == .chat {
                        self.chat.suggest(sentence, video: row.id)
                    } else {
                        self.talk(sentence, video: row.id)
                    }
                case .foot(let words): self.libraryState.said(words)
                case nil: break
                }
                self.refresh.event(now: self.clock)
            }
            if !started { rowRunning = false }
        }
    }

    /// Open in HyperFrames, on a project in HyperFrames' place (design 5.7): `library places hyperframes open <key> --json`, if it is on the
    /// list, off the main thread, its reply's words in the foot. One command of the window's runs at a time.
    func runPlace(_ action: LibraryAction) {
        guard screen == .library, let words = action.run, allowedRun(words), !rowRunning else { return }
        rowRunning = true
        let started = runAllowed(words) { [weak self] reply in
            guard let self else { return }
            self.rowRunning = false
            let said = reply?.words.filter { !$0.isEmpty }.joined(separator: " ")
            self.libraryState.said(said)
        }
        if !started { rowRunning = false }
    }

    // MARK: A file's jobs (library window design 5.11)

    /// Download, Keep in the cloud only or Copy to… on the video `id`: the job's script is run through an AddClient with its one request
    /// line, and the foot says its words until it ends. One runs at a time. A copy first asks for one folder, which the panel may make;
    /// nothing is kept of it but what the request sends.
    func startFiles(_ job: FilesJob, on id: String) {
        // A job that looks first runs only from its sheet (takeFromSheet), with the keys its look gave.
        guard screen == .library, filesMayStartNow, !quitting, !job.looksFirst,
            let command = filesCommand(app: app, dev: onDevMac, checkout: checkout, job: job)
        else { return }
        var folder: String?
        if job.needsFolder {
            let panel = NSOpenPanel()
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            panel.canCreateDirectories = true
            panel.allowsMultipleSelection = false
            panel.prompt = LibraryWords.copyHere
            // The panel runs the app's loop while it is up, so what was so before it is asked again.
            guard panel.runModal() == .OK, let url = panel.url, screen == .library, filesMayStartNow, !quitting else { return }
            folder = url.path
        }
        guard let request = filesRequest(job: job, id: id, to: folder) else { return }
        runFiles(job, command: command, request: request)
    }

    /// `job`'s script, run with its one request line, its words in the foot until it ends.
    private func runFiles(_ job: FilesJob, command: Command, request: String) {
        // What was said of an earlier button is let go, so that the foot says this job's words.
        libraryState.quiet()
        filesWaitOver = false
        filesRun = FilesRun(job: job)
        filesBegan = clock
        let client = AddClient(command: command, environment: childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app))
        client.onLine = { [weak self] line in self?.filesRun?.took(line) }
        client.onEnd = { [weak self] status in self?.filesEnded(status) }
        filesClient = client
        if !client.start(request: request) { filesEnded(-1) }
    }

    /// The job's script ended, with `status`, or never started (-1): its log line is written, the foot says its last words, or that it
    /// didn't finish, and the library looks again.
    private func filesEnded(_ status: Int32) {
        filesClient = nil
        guard let run = filesRun else { return }
        filesRun = nil
        LibraryLog.files(verb: run.job.rawValue, seconds: clock - filesBegan, code: run.code, status: Int(status))
        libraryState.said(run.endWords)
        refresh.event(now: clock)
        onFilesDone?()
    }

    /// Move to Trash… or Delete from Dropbox…, on the video `id`: the job's look says what it would take. Its refusal goes in the foot;
    /// else the sheet is shown, and nothing has moved.
    func startLook(_ job: FilesJob, on id: String) {
        guard screen == .library, filesMayStartNow, !quitting,
            let command = filesLookCommand(app: app, dev: onDevMac, checkout: checkout, job: job),
            let request = filesRequest(job: job, id: id, to: nil)
        else { return }
        libraryState.quiet()
        let client = AddClient(command: command, environment: childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app))
        // look prints one line: the first is the one read.
        var said: String?
        client.onLine = { line in if said == nil { said = line } }
        client.onEnd = { [weak self] _ in
            guard let self else { return }
            self.filesLook = nil
            switch sheetOutcome(said) {
            case .sheet(let look):
                if self.screen == .library && !self.quitting { self.filesSheet = FilesSheet(id: id, job: job, look: look) }
            case .say(let words):
                self.libraryState.said(words)
            }
            // A look may have put back what a run that died left, so the list is looked at again.
            self.refresh.event(now: self.clock)
            self.flushDrops()
        }
        filesLook = client
        guard client.start(request: request) else {
            filesLook = nil
            libraryState.said(LibraryWords.filesFailed)
            return
        }
        // A look that outlasts its limit is given up, as add.js look is, so that the button and the drops are never held for good.
        if let limit = filesLimit(for: job) {
            DispatchQueue.main.asyncAfter(deadline: .now() + limit) { [weak self, weak client] in
                guard let self, let client, self.filesLook === client else { return }
                self.filesLookGivenUp(client)
            }
        }
    }

    /// The look has outlasted its limit: its late line and end are dropped, it is asked to end, and it is kept in givenUpLooks
    /// until its end, which the window does not wait for. The foot says it didn't finish, and the drops that waited are looked at now.
    private func filesLookGivenUp(_ client: AddClient) {
        guard filesLook === client else { return }
        let id = ObjectIdentifier(client)
        client.onLine = { _ in }
        client.onEnd = { [weak self] _ in self?.givenUpLooks[id] = nil }
        givenUpLooks[id] = client
        client.stop()
        filesLook = nil
        libraryState.said(LibraryWords.filesFailed)
        flushDrops()
    }

    /// Whether a files job or a look may start now: the foot's and the files' buttons are off while it may not.
    var filesMayStartNow: Bool { filesMayStart(running: filesRun != nil, looking: filesLook != nil, sheet: filesSheet != nil) }

    /// Whether a look is under way, when the foot shows its turning mark.
    var filesLooking: Bool { filesLook != nil }

    /// Cancel, Escape, or the sheet closed by the system: nothing is taken.
    func cancelFilesSheet() {
        filesSheet = nil
    }

    /// The sheet's button: its job's take is run with the keys the look gave, and the sheet closes.
    func takeFromSheet() {
        guard let sheet = filesSheet else { return }
        filesSheet = nil
        guard screen == .library, filesMayStartNow, !quitting,
            let command = filesCommand(app: app, dev: onDevMac, checkout: checkout, job: sheet.job),
            let request = takeRequest(id: sheet.id, keys: sheet.look.keys)
        else {
            libraryState.said(LibraryWords.filesFailed)
            return
        }
        runFiles(sheet.job, command: command, request: request)
    }

    /// Whether a quit waits for the files job under way to end.
    var filesHoldQuit: Bool { !filesWaitOver && (filesRun.map { quitWaits(for: $0.job) } ?? false) }

    /// A quit has waited for a move to the Trash or a delete as long as it may: it goes on. What a move leaves half way is put back by
    /// the next press of the button, and what a delete leaves, the launch agent settles (originals.js settleDeleted).
    func letFilesGo() {
        filesWaitOver = true
    }

    /// Stop, in the foot: the script is asked to stop by closing its stdin, and says what it left.
    func stopFiles() {
        guard filesRun?.stop() == true else { return }
        filesClient?.cancel()
    }

    /// The app is about to go, by a quit or an update's restart: the job under way is asked to stop, and nothing is asked of her, since
    /// nothing can be lost. A script that hears no Stop ends by itself. A move to the Trash or a delete is left to end, and the quit
    /// waits for it (filesHoldQuit).
    func endFilesForQuit() {
        guard !filesHoldQuit else { return }
        filesClient?.cancel()
    }

    // MARK: Adding videos (library window design 5.9)

    /// + Add videos and Add videos… (⌘O), and the sidebar box's click: an Open panel of movies only, several at once. The files chosen
    /// are a drop.
    func addVideos() {
        guard screen == .library else { return }
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = true
        panel.allowedContentTypes = [.movie]
        guard panel.runModal() == .OK else { return }
        dropped(panel.urls.map(\.path))
    }

    /// Videos dropped on the window or its box, on the Dock icon, or chosen in the Open panel. While the window may not look at them
    /// (dropReady: not on the library, a sheet or a look under way, or the Mac Studio's checkout not yet learned), they wait in
    /// pendingDrops. Otherwise `add.js look` is run through an AddClient with {"paths":[…]}, and its line becomes the Add sheet; its
    /// error's words, or the window's own when it could not run or said nothing it can read, go in the foot. A look that outlasts
    /// addLookLimit is given up (lookGivenUp). The paths are never drawn: the sheet keeps them only to send back to add.js.
    func dropped(_ paths: [String]) {
        guard !paths.isEmpty else { return }
        guard dropReady(screen: screen, onDevMac: onDevMac, checkout: checkout, sheetOpen: addSheet != nil || addLook != nil || filesSheet != nil || filesLook != nil) else {
            pendingDrops.append(contentsOf: paths)
            return
        }
        guard let command = addCommand(app: app, dev: onDevMac, checkout: checkout, verb: .look),
            let request = try? JSONSerialization.data(withJSONObject: ["paths": paths], options: [.withoutEscapingSlashes])
        else {
            libraryState.said(LibraryWords.lookFailed)
            return
        }
        let client = AddClient(command: command, environment: childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app))
        // look prints one line: the first is the one read.
        var said: String?
        client.onLine = { line in if said == nil { said = line } }
        client.onEnd = { [weak self] _ in
            guard let self else { return }
            self.addLook = nil
            switch lookOutcome(said.map { readAddLook($0) } ?? .garbled, paths: paths) {
            case .sheet(let sheet):
                self.addSheet = sheet
            case .say(let words):
                self.libraryState.said(words)
            }
            // Drops that came during the look: looked at now, unless the sheet it made is up.
            self.flushDrops()
        }
        addLook = client
        guard client.start(request: String(decoding: request, as: UTF8.self)) else {
            addLook = nil
            libraryState.said(LibraryWords.lookFailed)
            return
        }
        // A look that outlasts its limit, on a drive that slept or went away, is given up, so that drops are never held for good.
        let limit = addLookLimit(paths: paths.count)
        DispatchQueue.main.asyncAfter(deadline: .now() + limit) { [weak self, weak client] in
            guard let self, let client, self.addLook === client else { return }
            self.lookGivenUp(client)
        }
    }

    /// add.js look has outlasted its limit: its late line and end are dropped, it is sent SIGTERM (look sets no handler, so it ends),
    /// and it is kept in givenUpLooks until its end. The window does not wait for that end, since a look stuck in the kernel may never
    /// send it: the foot says the look failed, and the drops that waited are looked at now.
    private func lookGivenUp(_ client: AddClient) {
        guard addLook === client else { return }
        let id = ObjectIdentifier(client)
        client.onLine = { _ in }
        client.onEnd = { [weak self] _ in self?.givenUpLooks[id] = nil }
        givenUpLooks[id] = client
        client.stop()
        addLook = nil
        libraryState.said(LibraryWords.lookFailed)
        flushDrops()
    }

    /// The drops that waited, once the window may look at them: all of them, in order and without repeats, as one drop. Asked at each
    /// screen, when the Mac Studio's checkout is learned, and when a look ends or the sheet closes.
    func flushDrops() {
        guard !pendingDrops.isEmpty,
            dropReady(screen: screen, onDevMac: onDevMac, checkout: checkout, sheetOpen: addSheet != nil || addLook != nil || filesSheet != nil || filesLook != nil)
        else { return }
        let paths = dropsFlushed(pendingDrops)
        pendingDrops = []
        dropped(paths)
    }

    /// A drop that held only a promise of a file, as Photos or Mail make: the foot says to drag it from Finder or save it first.
    func promised() {
        guard screen == .library else { return }
        libraryState.said(LibraryWords.promised)
    }

    // MARK: The Add sheet (design 5.9)

    /// Move or Copy on line `line` of the sheet, which only a line that offers both takes.
    func setHow(line: Int, _ how: AddHow) {
        guard var sheet = addSheet, sheet.look.lines.indices.contains(line), sheet.control(line) == .choice || sheet.control(line) == .anyway,
            !sheet.look.lines[line].fixed
        else { return }
        sheet.how[line] = how
        addSheet = sheet
    }

    /// Add it anyway, on or off, on line `line`, a video already in the library.
    func setAnyway(line: Int, _ on: Bool) {
        guard var sheet = addSheet, sheet.look.lines.indices.contains(line), sheet.control(line) == .anyway else { return }
        if on { sheet.anyway.insert(line) } else { sheet.anyway.remove(line) }
        addSheet = sheet
    }

    /// Show it, on a video already in the library: the sheet closes and nothing is added; the search is cleared, since All shows only
    /// what it matches, and the video's row is chosen in All, or in
    /// Archived when it is archived.
    func showIt(_ key: String) {
        guard addSheet != nil else { return }
        addSheet = nil
        show(.library)
        choose(view: viewShowing(key, in: libraryState.list))
        search = ""
        chosenKey = key
        libraryState.quiet()
    }

    /// Cancel, Escape, or the sheet closed by the system: nothing is added.
    func cancelSheet() {
        addSheet = nil
    }

    /// Add n videos: the sheet closes, a row for each video comes at once, under the rows of earlier Adds that are still running or
    /// were added (a failed or stopped one goes now), and `add.js add` is run through an AddClient with the sheet's request, routed as
    /// look is. While one runs, the run waits its turn in the queue (AddingQueue): one add.js add runs at a time (it would end 3 for
    /// adding.lock). Nothing starts when nothing would be added, when the request cannot be made, or once the app is quitting.
    func startAdding() {
        guard let sheet = addSheet, sheet.count > 0, !quitting, let request = sheet.request(),
            addCommand(app: app, dev: onDevMac, checkout: checkout, verb: .add) != nil
        else { return }
        addSheet = nil
        show(.library)
        if let begun = adds.chose(sheet, request: request) {
            startAdd(begun.request)
        }
    }

    /// Runs `add.js add` with `request`, the queue's running run's. Each line it prints goes to addSaid, and its end to addEnded,
    /// which comes at once (-1) when it cannot be started.
    private func startAdd(_ request: String) {
        addBegan = clock
        guard let command = addCommand(app: app, dev: onDevMac, checkout: checkout, verb: .add) else {
            addEnded(-1)
            return
        }
        let client = AddClient(command: command, environment: childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app))
        client.onLine = { [weak self] line in self?.addSaid(line) }
        client.onEnd = { [weak self] status in self?.addEnded(status) }
        adder = client
        if !client.start(request: request) { addEnded(-1) }
    }

    /// One line of add.js add: an event changes the running run's rows (AddingQueue.took); a video added is a sign for the library to
    /// look again, so that its row comes and the adding row goes. A line that is no event is passed over.
    private func addSaid(_ line: String) {
        guard let event = readAddEvent(line) else { return }
        adds.took(event, now: clock)
        if case .added = event { refresh.event(now: clock) }
    }

    /// add.js add ended, with `status`, or never started (-1). Its log line is written; every row of its run still running says
    /// "Stopped." when it said done or she stopped it, else what went wrong (addEndWords), which the foot says too; and the next
    /// queued run starts. When none waits, a quit that waits for adding is told.
    private func addEnded(_ status: Int32) {
        adder = nil
        LibraryLog.added(seconds: clock - addBegan, code: addRunCode(adds.events), status: Int(status))
        let end = adds.ended(status: status)
        if let said = end.said { libraryState.said(said) }
        if let next = end.next {
            startAdd(next.request)
            return
        }
        onAddingDone?()
    }

    /// Stop and quit, or Stop all adding: the Adds waiting their turn are dropped (their rows say "Stopped."), the running one is
    /// marked as stopped by her, and add.js add is asked to stop by closing its stdin. It removes only its own half-made file and
    /// folder, says stopped and done, and ends.
    func stopAdding() {
        adds.stopAll()
        adder?.cancel()
    }

    /// The Stop on a row of run `run` (Jason, 18 Dec 2026): an Add waiting its turn is dropped alone, and nothing else stops; on the
    /// running Add's rows, Stop all adding, which asks add.js to stop as stopAdding does.
    func stopAdding(run: Int) {
        if adds.stop(run: run) == .all {
            adder?.cancel()
        }
    }

    /// When a stop has not ended add.js in time (a quit's cancelWaitLimit): SIGTERM, which add.js takes as it takes its stdin's end.
    func stopAddingNow() {
        adder?.stop()
    }

    /// Open the drop folder, from the empty list: `guide drop --json`, which opens it only while nothing but dotfiles is there, and says
    /// why not otherwise.
    func openDropFolder() {
        guard screen == .library, libraryState.dropBox.offers, !rowRunning else { return }
        rowRunning = true
        let started = runAllowed(["guide", "drop", "--json"]) { [weak self] reply in
            guard let self else { return }
            self.rowRunning = false
            let words = reply?.words.filter { !$0.isEmpty }.joined(separator: " ")
            self.libraryState.said(words)
        }
        if !started { rowRunning = false }
    }

    /// Runs `words`, an edit.js command on the window's list, off the main thread, and gives `then` its reply on the main thread, nil
    /// for a line that is no reply. One log line follows. False, with nothing run, when the command cannot be made. A run is stopped at
    /// runLimit, so that one that hangs frees the row buttons and the fetches.
    private func runAllowed(_ words: [String], then: @escaping (JsonReply?) -> Void) -> Bool {
        guard allowedRun(words), let command = studioCommand(app: app, dev: onDevMac, checkout: checkout, words: words) else { return false }
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        let began = clock
        let verb = runVerb(words)
        let limit = runLimit
        DispatchQueue.global().async { [weak self] in
            let ran = runToEnd(command, environment: environment, limit: limit)
            let reply = readReply(lastLine(ran.out))
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                LibraryLog.ran(verb: verb, seconds: self.clock - began, code: reply?.code ?? -1, status: Int(ran.status))
                then(reply)
            }
        }
        return true
    }

    /// The chat couldn't start, or ended with nothing said (Chat.swift noteChatStartFailed): the failure is noted, and her folder's
    /// skill is put back by the host's own script, off the main queue. A practice run notes nothing.
    private func noteChatFailure() {
        guard !fake, noteChatStartFailed(home: home, now: Date()), let command = chatFailedCommand(app: app, dev: onDevMac, checkout: checkout) else { return }
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        DispatchQueue.global(qos: .utility).async { _ = runToEnd(command, environment: environment, limit: 30) }
    }

    /// The library's half-second tick: a look when the clock says one is due, only on the library and never once the app is quitting.
    /// The 60 s look waits while the window cannot be seen; a look asked for, by FSEvents or the app coming to the front, does not. Then
    /// the open place's listing, when one is due (LibraryPlaces).
    private func libraryTick() {
        guard screen == .library, !quitting else { return }
        // An added row goes once the library lists it, or after a minute: the list is drawn again then.
        if addingShown(adding, list: libraryState.list, now: clock) != adding { adds.keepShown(list: libraryState.list, now: clock) }
        // The chat's host starts when the library is first shown, on the Mac Studio once its checkout is known, and once only. A
        // stand-in build starts its own stand-in wherever it is, never a checkout's host.
        if chatOn, let command = chatCommand(app: app, dev: onDevMac && !fake, checkout: checkout) {
            chat.onFailed = { [weak self] in self?.noteChatFailure() }
            chat.begin(command: command, environment: childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app))
        }
        if refresh.due(now: clock, visible: libraryVisible) { libraryLook() }
        placeLook()
    }

    /// Runs `edit.js library` off the main thread, reads its line there, and takes it on the main thread: the last list stays while
    /// it runs, and a failed look keeps it (LibraryState). Then any arriving record is brought down.
    private func libraryLook() {
        // The Mac Studio's checkout is learned before a look, off the main thread as the look is, and asked again at each look until it
        // is known; the look then runs from it. Until then nothing runs there, never the app's own copy (studioCommand): the foot says
        // the look failed, and the next look asks show again.
        let dev = onDevMac
        let learn = dev && checkout == nil
        let known = checkout
        guard learn || studioCommand(app: app, dev: dev, checkout: known, words: ["library"]) != nil else { return }
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        let began = clock
        let limit = libraryLimit
        let app = self.app
        refresh.started(now: began)
        DispatchQueue.global().async { [weak self] in
            let learned: (checkout: String?, status: Int) = learn ? learnedCheckout(app: app, environment: environment) : (known, 0)
            guard let command = studioCommand(app: app, dev: dev, checkout: learned.checkout, words: ["library"]) else {
                DispatchQueue.main.async { [weak self] in
                    guard let self else { return }
                    if learned.checkout == nil { LibraryLog.unlearned(status: learned.status) }
                    self.refresh.finished(now: self.clock)
                    self.libraryState.lookFailed()
                    self.onLooked?()
                }
                return
            }
            let ran = runToEnd(command, environment: environment, limit: limit)
            let read = readLibrary(lastLine(ran.out))
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                if learn {
                    self.checkout = learned.checkout
                    // On the Mac Studio, drops wait until the checkout add.js runs from is known.
                    self.flushDrops()
                }
                self.refresh.finished(now: self.clock)
                let made = lookOutcome(read)
                LibraryLog.looked(seconds: self.clock - began, rows: made.rows, outcome: made.outcome, status: Int(ran.status))
                self.libraryState.take(read)
                self.fetchNext()
                // The open place is listed again only when its count in the line changed (LibraryPlaces), never for a look alone.
                self.places.looked(count: placeCount(self.libraryState.list, place: self.places.open))
                self.placeLook()
                self.onLooked?()
            }
        }
    }

    /// Lists the open place, when one is to be listed (LibraryPlaces): `edit.js library places <id>`, the window's own run as `library` is,
    /// off the main thread, its line read there and kept only while that place is still open. One log line follows.
    private func placeLook() {
        guard screen == .library, let place = places.due(now: clock, visible: libraryVisible), let words = placeCommand(place),
            let command = studioCommand(app: app, dev: onDevMac, checkout: checkout, words: words)
        else { return }
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        let began = clock
        let limit = runLimit
        places.started(place, now: began)
        DispatchQueue.global().async { [weak self] in
            let ran = runToEnd(command, environment: environment, limit: limit)
            let read = readPlace(lastLine(ran.out))
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                LibraryLog.listed(verb: words.joined(separator: " "), seconds: self.clock - began, rows: read?.items.count ?? 0, status: Int(ran.status))
                self.places.ended(place, read: read)
                self.placeLook()
            }
        }
    }

    /// Brings the next arriving record down, one at a time and outside the look (design 5.2, "Online-only"); a record that came down
    /// asks for a look.
    private func fetchNext() {
        guard let list = libraryState.list, let key = fetches.next(list, now: clock) else { return }
        fetches.started(key, now: clock)
        let started = runAllowed(LibraryFetches.command(key)) { [weak self] reply in
            guard let self else { return }
            self.fetches.ended(key, reply: reply)
            if reply?.ok == true { self.refresh.event(now: self.clock) }
            self.fetchNext()
        }
        if !started { fetches.ended(key, reply: nil) }
    }

    // MARK: A check for updates

    /// Whether Check for Updates may be chosen now: the menu item is enabled by it, and a link is acted on by it.
    var mayCheck: Bool {
        !working && mayCheckForUpdates(screen: screen, quit: quit, failure: state.failure?.code, fake: fake, phase: update)
    }

    /// Check for Updates, from the menu, the status window's button or a link. Where it may not be chosen, a stand-in build says so
    /// and nothing else happens. The updater is started first; on the setup screen the run is cancelled, and the check waits for its
    /// client to end.
    func checkForUpdates() {
        guard mayCheck else {
            if fake { notice = updatesStandIn }
            return
        }
        guard updater.startUpdater() else {
            notice = updatesCannotStart
            return
        }
        if screen == .setup {
            updatesAfterRun = true
            cancel()
            return
        }
        // A begin kept from a run that has ended is not done under the check.
        beginAsked = nil
        startWaiting()
    }

    /// The updates page, waiting until nothing is at work.
    private func startWaiting() {
        screen = .updates
        enterWaiting()
    }

    /// Not now, shown only while waiting.
    func notNow() {
        guard update == .waiting else { return }
        endCheck()
    }

    /// Show the update window and Install now: the updater's own window, brought to the front.
    func showUpdateWindow() { updater.check() }

    /// Waiting: the look starts again from nothing, and the marker is written.
    private func enterWaiting() {
        update = .waiting
        idleBefore = false
        entered()
    }

    /// Holding the install until nothing is at work: the look starts again from nothing, and the marker is written.
    private func enterHolding() {
        update = .holding
        idleBefore = false
        entered()
    }

    /// The rest of entering waiting or holding. The check begins now with an empty line, updating begin is queued, and the first
    /// look is asked only once that has ended. A begin that did not end with 0 cannot tell.
    private func entered() {
        began = clock
        updateLine = ""
        entry += 1
        let mine = entry
        mayLook = false
        queueBegin { [weak self] status in
            guard let self, mine == self.entry, self.update == .waiting || self.update == .holding else { return }
            self.mayLook = true
            if status != 0 { self.gated(.cannotTell) }
        }
    }

    /// Every way back to the status: the phase is none and its line empty, then the marker is taken away and the job asked to look,
    /// then the status follows, with `said` under it. `ended` is called once the end command has ended.
    private func endCheck(saying said: String? = nil, ended: (() -> Void)? = nil) {
        update = .none
        updateLine = ""
        queueEnd(then: ended)
        begin(chosen: nil)
        if let said { notice = said }
    }

    /// A quit while waiting: the phase is none, the marker is taken away and the job asked to look, and the quit goes on once that
    /// has ended.
    func endForQuit() {
        update = .none
        updateLine = ""
        quitWaiting = true
        queueEnd(then: { [weak self] in self?.replyToQuit() })
    }

    /// A quit from Offered on: it waits on the updates page, holding until nothing is at work. Its reply comes when holding lets go,
    /// or with a skip.
    func holdForQuit() {
        quitWaiting = true
        screen = .updates
        if update != .holding { enterHolding() }
    }

    /// Lets a quit that waits for the check go on.
    private func replyToQuit() {
        guard quitWaiting else { return }
        quitWaiting = false
        quitMayGo?()
    }

    /// A check's part of each tick: waiting too long, a look that has run too long, the marker's upkeep, and one look at a time while
    /// waiting or holding.
    private func updateTick() {
        guard update != .none else { return }
        let at = clock
        if update == .waiting && waitedTooLong(now: at, began: began) {
            endCheck(saying: updatesWaitedTooLong)
            return
        }
        if looking && at - lookStarted >= lookLimit {
            // The look is given up: its late answer is dropped, and it counts as one that cannot tell, but only for the entry it
            // was asked for.
            looking = false
            lookCount += 1
            if lookEntry == entry, mayLook, update == .waiting || update == .holding {
                gated(.cannotTell)
                if update == .none { return }
            }
        }
        let limited = update == .waiting || update == .offered || update == .unpacked || update == .installing
        if markDue(now: at, lastMarked: lastMarked, began: began, limited: limited) { queueBegin() }
        guard update == .waiting || update == .holding, mayLook, !looking else { return }
        look()
    }

    /// Asks busy.js idle-why, the command Uninstall asks first, off the main thread, and gives its answer to the gate. An answer
    /// that comes after the phase or the entry has changed, or after the look was given up, is not taken.
    private func look() {
        looking = true
        lookStarted = clock
        lookEntry = entry
        lookCount += 1
        let mine = (entry: entry, look: lookCount)
        let command = uninstallCommands(app: app)[0]
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        DispatchQueue.global().async { [weak self] in
            let ran = runToEnd(command, environment: environment, limit: lookLimit)
            DispatchQueue.main.async { [weak self] in
                guard let self, mine.look == self.lookCount else { return }
                self.looking = false
                guard mine.entry == self.entry, self.mayLook, self.update == .waiting || self.update == .holding else { return }
                self.gated(gateNext(status: ran.status, out: ran.out, idleBefore: self.idleBefore))
            }
        }
    }

    /// What follows one answer of idle-why while waiting or holding. The two-idle count is kept by idleAfter for every answer.
    private func gated(_ next: GateNext) {
        idleBefore = idleAfter(next, before: idleBefore)
        switch next {
        case .again:
            break
        case .wait(let line):
            updateLine = line
        case .cannotTell:
            if update == .waiting {
                endCheck(saying: updatesCannotTell)
            } else {
                // While holding the marker stays, and nothing is asked to look.
                updateLine = updatesCannotTell
            }
        case .go:
            if update == .waiting {
                update = .offered
                began = clock
                updater.check()
            } else {
                // Holding lets go once: no look is asked from here on.
                mayLook = false
                queueBegin { [weak self] _ in
                    guard let self, self.update == .holding else { return }
                    self.update = .installing
                    // Installing begins anew, so its marker lapses half an hour on if the installer never ends the app.
                    self.began = self.clock
                    self.endFilesForQuit()
                    self.updater.install()
                    self.replyToQuit()
                }
            }
        }
    }

    /// Queues busy.js updating begin behind every marker command asked before it. When its turn comes it looks at the phase first,
    /// and is dropped when that is none. `then` is given its status on the main thread.
    private func queueBegin(then: ((Int32) -> Void)? = nil) {
        lastMarked = clock
        let command = updatingCommands(app: app)?.begin
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        markers.async { [weak self] in
            let phase: UpdatePhase = DispatchQueue.main.sync { self?.update ?? UpdatePhase.none }
            guard phase != .none else { return }
            let status = command.map { runToEnd($0, environment: environment, limit: lookLimit).status } ?? 127
            DispatchQueue.main.async { then?(status) }
        }
    }

    /// Queues busy.js updating end --look behind every marker command asked before it. `then` is called on the main thread once it
    /// has ended.
    private func queueEnd(then: (() -> Void)? = nil) {
        let command = updatingCommands(app: app)?.end
        let environment = childEnvironment(from: ProcessInfo.processInfo.environment, home: home, app: app)
        markers.async {
            if let command { _ = runToEnd(command, environment: environment, limit: lookLimit) }
            DispatchQueue.main.async { then?() }
        }
    }

    /// The time now, in seconds.
    private var clock: Double { Date().timeIntervalSinceReferenceDate }

    // MARK: The guide

    /// Makes the run's guide into its PDF: its answer is guideMade, a setup's PDF is opened in Preview, and a PDF that could not be
    /// made is told with the HTML's path.
    private func madeGuide(_ guide: Guide, outcome: String) {
        pdf(html: guide.html, pdf: guide.pdf) { [weak self] made in
            guard let self else { return }
            self.guideMade = made
            self.guideNotice = made ? nil : "\(guideNotMade) \(guide.html)."
            if !made {
                self.notice = self.guideNotice
            } else if outcome == "installed" {
                self.openInPreview(guide.pdf)
            }
        }
    }

    /// Makes the PDF at `pdf` from `html`, and gives `done` its answer on the main thread. While an earlier ask for the same PDF has
    /// not been answered, `done` waits for that answer and no second print is started.
    private func pdf(html: String, pdf: String, done: @escaping (Bool) -> Void) {
        if pdfWaiting[pdf] != nil {
            pdfWaiting[pdf]?.append(done)
            return
        }
        pdfWaiting[pdf] = [done]
        makePDF(html: URL(fileURLWithPath: html), pdf: URL(fileURLWithPath: pdf)) { [weak self] made in
            let waiting = self?.pdfWaiting.removeValue(forKey: pdf) ?? []
            waiting.forEach { $0(made) }
        }
    }

    private func openInPreview(_ path: String) {
        let file = URL(fileURLWithPath: path)
        if let preview = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Preview") {
            NSWorkspace.shared.open([file], withApplicationAt: preview, configuration: NSWorkspace.OpenConfiguration())
        } else {
            NSWorkspace.shared.open(file)
        }
    }
}

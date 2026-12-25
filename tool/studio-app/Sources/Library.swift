// The library window's logic that needs no screen (library window design 5.1-5.4): the window's size on each screen, what one line
// of `edit.js library` says, the commands the window may run from a row, what a command's --json reply says, when the window looks
// again, and the window's own words. Node keeps every rule (stage, next step, place words, privacy, buttons); this file only reads
// what Node sends and refuses what is not on the list. It is Foundation only, so studio-check is compiled with it and the tests ask
// it through studio-check.
import Foundation

// MARK: The window's words

/// The window's own words, its chrome only. Each is on the approval list, tests/fixtures/library-words.json's `window`, which Jason
/// approves word for word, and a test holds both ways to it. A sentence that names a video is never here: Node builds it and sends it
/// in a row's `say`.
enum LibraryWords {
    static let find = "Find a video"
    static let addVideos = "+ Add videos"
    static let newIdea = "New idea"
    /// What New idea copies before it opens the Claude app.
    static let newIdeaSay = "I have an idea for a new video."
    static let copied = "Copied: paste it into your Studio chat."
    static let chooseVideo = "Choose a video to see where its files are."
    static let studioStatus = "Studio Status…"
    static let backToLibrary = "Back to the library"
    /// The sidebar box, while no video file waits in the drop folder: it takes drops, and a click opens Add videos (design 5.9).
    static let dropHere = "Drop videos here"
    static let openDrop = "Open the drop folder"
    static let lookAgain = "Look again"
    static let videos = "Videos"
    static let macs = "Macs"
    static let otherPlaces = "Other places"
    static let files = "Files"
    static let whereLabel = "Where"
    static let size = "Size"
    static let hyperFrames = "HyperFrames"
    static let reelKit = "Reel Kit"
    static let brimmOps = "BRIMM Ops"
    static let inProgress = "In progress"
    static let next = "Next: "
    static let play = "Play"
    static let showInFinder = "Show in Finder"
    /// The details' "recorded <day>", as library.js WORDS.recorded says it: "recorded 12 Dec".
    static func recorded(_ day: String) -> String { "recorded \(day)" }
    /// The foot's notice when the window's last look failed: when the list it still shows is from, as "10:42".
    static func refreshFailed(_ time: String) -> String { "Couldn't look again: this list is from \(time)." }
    /// The foot's notice when the window's first look failed, with no list yet to say the time of.
    static let firstLookFailed = "Couldn't look at your videos just now."
    /// The foot's left words on a laptop: free space in whole gigabytes, and Studio's version.
    static func footLaptop(_ gb: Int, _ version: String) -> String { "This Mac: \(gb) GB free · Studio \(version)" }
    /// The foot's left words on the Mac Studio, run from its checkout (design 5.5): that checkout's commit, as "987decd0".
    static func footMacStudio(_ commit: String) -> String { "Mac Studio · checkout \(commit)" }
    /// The foot's notice when the line's shape is not the one this window knows.
    static let shapeLine = "This window and Studio's checkout differ: some details may not show."
    /// The foot's words while upkeep has found a newer build, and its button, which starts the app's own Check for Updates (design 5.6).
    static let updateReady = "A new version is ready"
    static let restartToUpdate = "Restart to update"
    /// The button on each of HyperFrames' projects in its place (design 5.7), which runs `library places hyperframes open <key>`.
    static let openInHyperFrames = "Open in HyperFrames"
    /// The Add sheet's title, for every video add.js looked at, and its button, for the videos it would add (design 5.9).
    static func addTitle(_ n: Int) -> String { n == 1 ? "Add 1 video" : "Add \(n) videos" }
    /// A line's two choices on the Add sheet; a line that is only copied shows Copy alone.
    static let move = "Move"
    static let copy = "Copy"
    static let cancel = "Cancel"
    /// On a line of a video already in the library: show that video's row instead, or add this copy all the same.
    static let showIt = "Show it"
    static let addAnyway = "Add it anyway"
    /// The foot's words for a drop that holds no file, only a promise of one, such as a picture from Photos or a mail's attachment.
    static let promised = "Drag the video from Finder, or save it first."
    /// The foot's words when add.js look could not be run, or said nothing the window can read: add.js's own line for a look that
    /// failed with nothing hers to try.
    static let lookFailed = "Couldn't look at these videos. Ask Jason."
    /// The button on a row of an Add waiting its turn: it stops only that Add.
    static let stopAdding = "Stop adding"
    /// The button on a row of the Add running now: it stops it and every Add waiting (Jason, 18 Dec 2026).
    static let stopAll = "Stop all adding"
    /// A row still running when its run of add.js ends: add.js's own line, said by the window for the rows it never reached.
    static let stopped = "Stopped."
    /// A row add.js has not reached yet, in the running Add or one waiting its turn (Jason, 18 Dec 2026).
    static let waiting = "Waiting to be added"
    /// A row still running, and the foot, when its run of add.js ends with no done though she stopped nothing: another add.js still
    /// holds adding.lock (it ended 3), or add.js could not start or threw.
    static let addBusy = "Another add is still finishing. Try again in a moment."
    static let addFailed = "Couldn't add this video. Ask Jason."
    /// A files job (plan L4b): the folder picker's button for Copy to…, the foot's button while a job runs, and the foot's words for one
    /// whose script ended with no last line.
    static let copyHere = "Copy here"
    static let stop = "Stop"
    static let filesFailed = "That didn't finish. Ask Jason."
    /// The Videos menu's item, ⌘O, which opens the same panel as + Add videos.
    static let addVideosMenu = "Add videos…"
    /// What a quit asks while videos are being added: its title, its words and its two choices.
    static let quitTitle = "Studio is still adding videos."
    static let quitText = "Stop now and the copy that isn't finished is removed, or quit once adding is done."
    static let quitStop = "Stop and quit"
    static let quitWait = "Quit when done"

    /// Her chat in the app (L5, part 2). The first five are the host's own words (chat-host.js CHAT_WORDS), copied, and a test holds
    /// the two to each other.
    static let chatChecking = "Getting Claude ready…"
    static let chatAnswering = "Claude is answering…"
    static let chatBefore = "Studio was updated since this chat. You can read it here. Start a new chat to go on."
    static let chatTooLong = "That message is too long. Send it in parts."
    static let chatNext = "Claude will read this next."
    /// The two halves of the title bar's switch, the View menu's name and its items.
    static let library = "Library"
    static let chat = "Chat"
    static let view = "View"
    static let newChat = "New chat"
    static let hideChats = "Hide chats"
    static let showChats = "Show chats"
    /// The title of a chat about no one video: when it began, as "14 Dec 10:05".
    static func chatAt(_ time: String) -> String { "Chat, \(time)" }
    /// Under the title of a chat that goes on but is deleted tomorrow.
    static let chatHeld = "Deleted after today"
    /// The list of chats, as VoiceOver names it.
    static let chats = "Chats"
    /// Who said a run of messages.
    static let you = "You"
    static let claude = "Claude"
    static let chooseChat = "Choose a chat, or start a new one."
    static let chatOlder = "Older messages aren't shown."
    /// The box, empty and as VoiceOver names it, and its button.
    static let message = "Message"
    static let send = "Send"
    /// A card's way to answer in her own words, and its button when one click can't answer it.
    static let somethingElse = "Something else…"
    static let sendAnswer = "Send answer"
    /// What VoiceOver says when a card comes.
    static func asks(_ question: String) -> String { "Claude asks: \(question)" }
    static let jobRunning = "A background job is running."
    static func jobsRunning(_ count: Int) -> String { "\(count) background jobs are running." }
    static let stopJob = "Stop the job"
    static let stopJobs = "Stop the jobs"
    static let openAgain = "Open again"
    static let chatFailed = "Chat couldn't start. Ask Jason. Until it works, use your Studio chat in the Claude app."
    /// The page beside the chat (L5, part 3).
    static let close = "Close"
    static let pageFault = "This page couldn't be shown. Say \"open it in my browser\"."
    static let stylePageFault = "This page couldn't be shown. Say \"show my style\" to try again, or ask Jason."
    static let tryAgain = "Try again"
    /// What a quit, or a choice of another chat, asks while Claude is answering.
    static let stillAnswering = "Claude is still answering."
    static let quitChatText = "If you quit now, this reply stops here. The chat is kept."
    static let leaveChatText = "If you open another chat, this reply stops here. The chat is kept."
    static let stopAndOpen = "Stop and open"
    static let deleteChat = "Delete chat…"
    static let deleteChatTitle = "Delete this chat?"
    static let delete = "Delete"
    static let deleteChatText = "Its words are deleted from this Mac. Your videos and what Studio keeps of them stay."
}

// MARK: The window's size

/// The window's size on one screen (library window design 5.1, "Screens and sizes"): its size, the least it may be made, whether it
/// may be resized, and the name its frame is saved under between launches, or nil when it is not saved.
struct WindowSize: Equatable {
    let width: Double
    let height: Double
    let minWidth: Double
    let minHeight: Double
    let resizable: Bool
    let autosave: String?
}

/// The window's size on `screen`: the library is 1200 × 760 at first, at least 980 × 620, resizable, and its frame is saved as
/// "Library"; every other screen keeps today's fixed 760 × 560.
func windowSize(screen: Screen) -> WindowSize {
    switch screen {
    case .library:
        return WindowSize(width: 1200, height: 760, minWidth: 980, minHeight: 620, resizable: true, autosave: "Library")
    case .checking, .move, .refused, .setup, .repairing, .updating, .twoCopies, .status, .removed, .updates:
        return WindowSize(width: 760, height: 560, minWidth: 760, minHeight: 560, resizable: false, autosave: nil)
    }
}

// MARK: The commands the window may run

/// Every form of command the window may run from a row, whole, each ending with "--json": library.js `RUNNABLE`, which a test
/// deep-equals to this. Each word is itself or a slot: "<id>" a record's id, "<key>" a row's key, "<n>" a Reel's number, "<role>" one
/// of the roles `reveal` shows. The window's own runs of `library` and `library places <id>` are not row actions, and are not here.
let allowedForms: [[String]] = [
    ["app", "<id>", "--json"],
    ["app", "<id>", "reel", "<n>", "--json"],
    ["which", "<id>", "--copy-only", "--json"],
    ["reveal", "<id>", "<role>", "--json"],
    ["archive", "<id>", "--json"],
    ["unarchive", "<id>", "--json"],
    ["free", "<id>", "--json"],
    ["guide", "ops", "--json"],
    ["guide", "drop", "--json"],
    ["library", "fetch", "<key>", "--json"],
    ["library", "places", "hyperframes", "open", "<key>", "--json"]
]

// MARK: Where the window's commands run from

/// The line of `settings.js show` that says where Studio runs from (settings.js show; settings.test.js pins it), before its path.
private let runFromLead = "  BRIMM Video Studio, run from:  "

/// The checkout `settings.js show` says Studio runs from, `show` being all it printed: the path on its run-from line, or nil when there
/// is no such line or its path is not whole.
func checkoutOf(show: String) -> String? {
    for line in show.split(separator: "\n", omittingEmptySubsequences: true) {
        var text = String(line)
        if text.hasSuffix("\r") { text.removeLast() }
        guard text.hasPrefix(runFromLead) else { continue }
        let path = String(text.dropFirst(runFromLead.count))
        return path.hasPrefix("/") ? path : nil
    }
    return nil
}

/// The command line of the edit.js command `words` that the window runs (design 5.5), as `studioScript` gives it.
func studioCommand(app: String, dev: Bool, checkout: String?, words: [String]) -> Command? {
    studioScript(app: app, dev: dev, checkout: checkout, script: "edit.js", arguments: words)
}

/// The command line of `script`, a script of Studio's tool folder, with `arguments`, that the window runs (design 5.5). On the Mac
/// Studio, marked for development (`dev`): the app's own node with tool/`script` of the checkout the window has learned (`checkout`,
/// a whole path), so that the window and the import read and write with one code; and nil while that checkout is not known, so that
/// nothing there ever runs the app's own copy, which would be a second version of Studio writing records on one Mac. On any other
/// Mac: the app's own script (toolCommand), whatever `checkout` is. Nil wherever the app's own command line is nil.
func studioScript(app: String, dev: Bool, checkout: String?, script: String, arguments: [String]) -> Command? {
    guard let own = toolCommand(app: app, script: script, arguments: arguments) else { return nil }
    guard dev else { return own }
    guard let checkout, checkout.hasPrefix("/") else { return nil }
    let path = ((checkout as NSString).appendingPathComponent("tool") as NSString).appendingPathComponent(script)
    return Command(program: own.program, arguments: [path] + arguments)
}

/// The roles `reveal` shows a file of.
private let revealRoles: Set<String> = ["recording", "original", "copy", "final"]

/// Whether `word` is an id or a key as the window passes one: ASCII letters, digits, dots, dashes and underscores, starting with a
/// letter or digit, so never a flag. Files.swift asks it of the id it sends.
func isWord(_ word: String) -> Bool {
    let scalars = Array(word.unicodeScalars)
    guard let first = scalars.first, isAlphanumeric(first) else { return false }
    return scalars.dropFirst().allSatisfy { isAlphanumeric($0) || $0 == "." || $0 == "_" || $0 == "-" }
}

private func isAlphanumeric(_ scalar: Unicode.Scalar) -> Bool {
    ("a"..."z").contains(scalar) || ("A"..."Z").contains(scalar) || ("0"..."9").contains(scalar)
}

/// Whether `word` is a Reel's number: 1 or more, with no leading 0.
private func isNumber(_ word: String) -> Bool {
    let scalars = Array(word.unicodeScalars)
    guard let first = scalars.first, ("1"..."9").contains(first) else { return false }
    return scalars.dropFirst().allSatisfy { ("0"..."9").contains($0) }
}

/// Whether `word` fills `slot`, a word of a form: a slot's rule, or the word itself.
private func fits(_ slot: String, _ word: String) -> Bool {
    switch slot {
    case "<id>", "<key>": return isWord(word)
    case "<n>": return isNumber(word)
    case "<role>": return revealRoles.contains(word)
    default: return slot == word
    }
}

/// Whether the window may run `run`, an edit.js command's words: only when they are one of `allowedForms`, word for word and slot
/// for slot, as library.js `mayRun` decides.
func allowedRun(_ run: [String]) -> Bool {
    allowedForms.contains { form in form.count == run.count && zip(form, run).allSatisfy { fits($0, $1) } }
}

// MARK: Reading a line

/// A JSON object's fields, read by type. Each read gives nil for a field that is missing or of another type. Adding.swift reads
/// add.js's lines with it too.
struct LineFields {
    let object: [String: Any]

    func string(_ name: String) -> String? { object[name] as? String }

    /// A JSON true or false, never a number.
    func bool(_ name: String) -> Bool? {
        guard let number = object[name] as? NSNumber, CFGetTypeID(number) == CFBooleanGetTypeID() else { return nil }
        return number.boolValue
    }

    /// A JSON whole number, never a true or false or a fraction.
    func int(_ name: String) -> Int? {
        guard let number = object[name] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
        let value = number.doubleValue
        guard value == value.rounded(), abs(value) < 1e15 else { return nil }
        return Int(value)
    }

    /// A JSON number, whole or not, never a true or false.
    func double(_ name: String) -> Double? {
        guard let number = object[name] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
        let value = number.doubleValue
        return value.isFinite ? value : nil
    }

    /// A list of strings; nil when the field is not a list or any of its items is not a string.
    func strings(_ name: String) -> [String]? { object[name] as? [String] }

    /// An object, or nil.
    func fields(_ name: String) -> LineFields? { (object[name] as? [String: Any]).map(LineFields.init) }

    /// A list's items that are objects, or nil when the field is not a list.
    func list(_ name: String) -> [LineFields]? {
        guard let items = object[name] as? [Any] else { return nil }
        return items.compactMap { ($0 as? [String: Any]).map(LineFields.init) }
    }

    /// Whether the field is missing or JSON's null.
    func isAbsent(_ name: String) -> Bool { object[name] == nil || object[name] is NSNull }
}

/// The JSON object `line` holds, or nil.
func objectOf(_ line: String) -> [String: Any]? {
    guard let data = line.data(using: .utf8) else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
}

/// One entry of the sidebar: a view, or another place, with the line it shows when empty, if Node gives one.
struct LibraryView: Equatable {
    let id: String
    let words: String
    let count: Int?
    var empty: String? = nil
}

/// A row's tile: "unanswered" ("?"), "session" ("S") or "length", with the words it shows, if any.
struct LibraryTile: Equatable {
    let kind: String
    let words: String?
}

/// A row's stage: its id, its words and the lifecycle view it puts the row in, if any.
struct LibraryStage: Equatable {
    let id: String
    let words: String
    let view: String?
}

/// One step of a row's trail, with its state: "done", "now" or "later".
struct LibraryStep: Equatable {
    let words: String
    let state: String
}

/// What a button does: runs an edit.js command that is on the list, copies a sentence and opens the Claude app, or starts a job that
/// only the app runs on the video `id` (Files.swift). A run carries the sentence Node built for it (`say`), which the window copies
/// instead when the command's reply asks her something; nil when the line held none.
struct LibraryAction: Equatable {
    enum Kind: Equatable {
        case run([String])
        case say(String)
        case files(FilesJob, id: String)
    }

    let kind: Kind
    let label: String
    let say: String?

    /// The command it runs, or nil for one that copies a sentence.
    var run: [String]? {
        if case .run(let words) = kind { return words }
        return nil
    }

    /// Whether it starts a files job.
    var isFiles: Bool {
        if case .files = kind { return true }
        return false
    }
}

/// One row of a video's FILES: its role, where it is and its size.
struct LibraryFile: Equatable {
    let role: String
    let words: String
    let place: String
    let whereWords: String?
    let cloud: Bool
    let bytes: Int?
    let actions: [LibraryAction]
}

/// One of a video's HyperFrames projects, with its one button, if any.
struct LibraryProject: Equatable {
    let words: String
    let action: LibraryAction?
}

/// One video of the list, as Node built it. A gated row (`gated`) never keeps a HyperFrames or Reel Kit section or a Show in Finder,
/// whatever the line holds: Node sends none, and the window takes none.
struct LibraryRow: Equatable {
    let id: String?
    let key: String
    let name: String
    let gated: Bool
    let session: Bool
    let tile: LibraryTile?
    let kind: String?
    let seconds: Int?
    let bytes: Int?
    let recorded: String?
    let mac: String?
    let here: Bool
    let stage: LibraryStage?
    let line: String
    let nextText: String?
    let nextAfter: String?
    let trail: [LibraryStep]
    let button: LibraryAction?
    let actions: [LibraryAction]
    let views: [String]
    let files: [LibraryFile]
    let projects: [LibraryProject]
    let reelKit: [String]
    let opsWords: String?
    let opsNote: String?
    let problem: String?
    /// The path of the video's poster, when Node sent one for a row that is not gated and `allowedPoster` holds; never in `words`.
    let poster: String?

    /// Every command the row's buttons run, in the order they are read: its button, its actions, its files' and its projects'.
    var runs: [[String]] {
        let all = [button].compactMap { $0 } + actions + files.flatMap(\.actions) + projects.compactMap(\.action)
        return all.compactMap(\.run)
    }

    /// Every word the window may draw, or copy, for this row, in the order of the row and its details.
    var words: [String] {
        var said: [String] = [name, line]
        said += [tile?.words, kind, recorded, stage?.words, nextText, nextAfter].compactMap { $0 }
        said += trail.map(\.words)
        let buttons = [button].compactMap { $0 } + actions + files.flatMap(\.actions) + projects.compactMap(\.action)
        for action in buttons {
            said.append(action.label)
            if case .say(let sentence) = action.kind { said.append(sentence) }
            if let sentence = action.say { said.append(sentence) }
        }
        for file in files { said += [file.words, file.whereWords].compactMap { $0 } }
        said += projects.map(\.words) + reelKit
        said += [opsWords, opsNote].compactMap { $0 }
        return said.filter { !$0.isEmpty }
    }
}

/// The drop folder, as the line says it: how many video files wait there (nil when the folder could not be read), and the line that
/// says so ("" at none).
struct LibraryDrop: Equatable {
    let waiting: Int?
    let words: String
}

/// One whole list: what one line of `edit.js library` says, and the commands it held that are not on the list (`refused`), which the
/// window dropped.
struct LibraryList: Equatable {
    let shape: Int
    /// When Node looked, as Node wrote it: "2026-12-16T10:42:00-05:00".
    let at: String
    let mac: String?
    let dev: Bool
    let version: String?
    let build: Int?
    let commit: String?
    let free: Int?
    let updateReady: Bool
    let drop: LibraryDrop
    let views: [LibraryView]
    let places: [LibraryView]
    let notes: [String]
    let watch: [String]
    let videos: [LibraryRow]
    let refused: [[String]]
}

/// The view Show it goes to for the row `key`: All, or, for one that is not in All (an archived video), the view it is in.
func viewShowing(_ key: String, in list: LibraryList?) -> String {
    guard let row = list?.videos.first(where: { $0.key == key }), !row.views.contains("all") else { return "all" }
    return row.views.first ?? "all"
}

/// What a line of `edit.js library` is: a list in the shape this window knows; Node's error, which keeps the last list; a list in
/// another shape, of which the window shows the fields it knows; or a line it cannot read.
enum LibraryRead: Equatable {
    case list(LibraryList)
    case error(code: String, words: String)
    case shape(Int, LibraryList)
    case garbled
}

/// The shape of `library`'s line this window knows.
let libraryShape = 1

/// Reads one sidebar entry; nil without an id or words.
private func readView(_ f: LineFields) -> LibraryView? {
    guard let id = f.string("id"), let words = f.string("words") else { return nil }
    return LibraryView(id: id, words: words, count: f.int("count"), empty: f.string("empty"))
}

/// Reads a list's items with `read`: in the known shape (`strict`) an item that cannot be read makes the whole list nil, in another
/// shape it is left out.
private func readAll<T>(_ f: LineFields, _ name: String, strict: Bool, _ read: (LineFields) -> T?) -> [T]? {
    guard let items = f.object[name] as? [Any] else { return strict ? nil : [] }
    var made: [T] = []
    for item in items {
        if let object = item as? [String: Any], let one = read(LineFields(object: object)) {
            made.append(one)
        } else if strict {
            return nil
        }
    }
    return made
}

/// Whether `path` may be drawn as the poster of the video `id`: absolute with no `.` or `..`, under `episodes` (the Episodes folder the
/// line's `watch` names), ending in `poster/<id>.jpg`, and, by `lstat`, a plain file and no link. Foundation only.
func allowedPoster(_ path: String, id: String, episodes: String) -> Bool {
    func parts(_ text: String) -> [String]? {
        guard text.hasPrefix("/") else { return nil }
        var made = text.split(separator: "/", omittingEmptySubsequences: false).dropFirst().map(String.init)
        if made.last == "" { made.removeLast() }
        return made.contains(where: { $0.isEmpty || $0 == "." || $0 == ".." }) ? nil : made
    }
    guard !id.isEmpty, !id.contains("/"), let own = parts(path), let base = parts(episodes), !base.isEmpty else { return false }
    guard own.count >= base.count + 3, Array(own.prefix(base.count)) == base, own[own.count - 2] == "poster", own[own.count - 1] == "\(id).jpg" else { return false }
    var found = stat()
    return lstat(path, &found) == 0 && (found.st_mode & S_IFMT) == S_IFREG
}

/// Reads the row facts of one line, noting each command it refuses.
private struct RowReader {
    var refused: [[String]] = []
    /// The Episodes folder: the first of the line's `watch`.
    var episodes: String?

    /// A button, or nil: one that runs a command not on the list is refused and noted; one of no kind this window knows is left out.
    /// A files job is taken only where `filesOf` (the row's own id) is given, and only when its job is known and `takes` it, its id is
    /// that row's, and no `run` or `path` stands beside it: the window makes the command and the request itself. Move to Trash… and
    /// Delete from Dropbox… (the jobs that look first) are taken among a row's own actions, a gated row's too; every other job on a
    /// file's row of a row that is not gated.
    mutating func action(_ f: LineFields?, filesOf: String? = nil, takes: (FilesJob) -> Bool = { !$0.looksFirst }) -> LibraryAction? {
        guard let f, let label = f.string("label") else { return nil }
        switch f.string("do") {
        case "run":
            guard let run = f.strings("run") else { return nil }
            guard allowedRun(run) else {
                refused.append(run)
                return nil
            }
            return LibraryAction(kind: .run(run), label: label, say: f.string("say"))
        case "say":
            guard let sentence = f.string("say") else { return nil }
            return LibraryAction(kind: .say(sentence), label: label, say: nil)
        case "files":
            guard let id = f.string("id"), id == filesOf, isWord(id), let job = f.string("job").flatMap(FilesJob.init(rawValue:)), takes(job),
                f.object["run"] == nil, f.object["path"] == nil
            else { return nil }
            return LibraryAction(kind: .files(job, id: id), label: label, say: nil)
        default:
            return nil
        }
    }

    mutating func actions(_ items: [LineFields]?, filesOf: String? = nil, takes: (FilesJob) -> Bool = { !$0.looksFirst }) -> [LibraryAction] {
        (items ?? []).compactMap { action($0, filesOf: filesOf, takes: takes) }
    }

    /// One row, or nil without a key or a name, or, in the known shape (`strict`), without its line.
    mutating func row(_ f: LineFields, strict: Bool) -> LibraryRow? {
        guard let key = f.string("key"), let name = f.string("name") else { return nil }
        let line = f.string("line")
        if strict && line == nil { return nil }
        let gated = f.bool("gated") ?? true
        // A gated row shows no Show in Finder: Node sends none, and the window takes none.
        let shows = { (action: LibraryAction) -> Bool in !(gated && action.run?.first == "reveal") }
        let id = f.string("id")
        // A files job is taken on a file's row of a row that is not gated; Move to Trash… and Delete from Dropbox… alone among the row's own actions.
        let filesOf = gated ? nil : id
        // Read in the order `runs` gives, so the refused commands are noted in that order too.
        let button = action(f.fields("button")).flatMap { shows($0) ? $0 : nil }
        let rowActions = actions(f.list("actions"), filesOf: id, takes: { $0.looksFirst }).filter(shows)
        var files: [LibraryFile] = []
        for file in f.list("files") ?? [] {
            guard let role = file.string("role"), let words = file.string("words"), let place = file.string("place") else { continue }
            files.append(LibraryFile(
                role: role, words: words, place: place, whereWords: file.string("where"), cloud: file.bool("cloud") ?? false,
                bytes: file.int("bytes"), actions: actions(file.list("actions"), filesOf: filesOf).filter(shows)))
        }
        var projects: [LibraryProject] = []
        for project in f.list("projects") ?? [] {
            guard let words = project.string("words") else { continue }
            projects.append(LibraryProject(words: words, action: action(project.fields("action"))))
        }
        let tile = f.fields("tile").flatMap { t in t.string("kind").map { LibraryTile(kind: $0, words: t.string("words")) } }
        let stage = f.fields("stage").flatMap { s -> LibraryStage? in
            guard let id = s.string("id"), let words = s.string("words") else { return nil }
            return LibraryStage(id: id, words: words, view: s.string("view"))
        }
        let trail = (f.list("trail") ?? []).compactMap { s -> LibraryStep? in
            guard let words = s.string("words"), let state = s.string("state") else { return nil }
            return LibraryStep(words: words, state: state)
        }
        let next = f.fields("next")
        let ops = f.fields("ops")
        // A poster only for a row that is not gated, whose path the rules allow; a gated row's is never kept.
        let poster = f.string("poster").flatMap { path -> String? in
            guard !gated, let id, let episodes, allowedPoster(path, id: id, episodes: episodes) else { return nil }
            return path
        }
        return LibraryRow(
            id: id, key: key, name: name, gated: gated, session: f.bool("session") ?? false, tile: tile, kind: f.string("kind"),
            seconds: f.double("seconds").flatMap { abs($0) < 1e15 ? Int($0.rounded()) : nil }, bytes: f.int("bytes"), recorded: f.string("recorded"), mac: f.string("mac"), here: f.bool("here") ?? false,
            stage: stage, line: line ?? "", nextText: next?.string("text"), nextAfter: next?.string("after"), trail: trail, button: button,
            actions: rowActions, views: f.strings("views") ?? [], files: files,
            projects: gated ? [] : projects,
            reelKit: gated ? [] : (f.list("reelKit") ?? []).compactMap { $0.string("words") },
            opsWords: ops?.string("words"), opsNote: ops?.string("note"), problem: f.string("problem"), poster: poster)
    }
}

/// A whole list from a line's fields, or nil: in the known shape (`strict`) its views and videos must be there and each readable;
/// in another shape only what can be read is kept.
private func readList(_ f: LineFields, shape: Int, strict: Bool) -> LibraryList? {
    guard let views = readAll(f, "views", strict: strict, readView) else { return nil }
    var reader = RowReader(episodes: f.strings("watch")?.first)
    guard let videos = readAll(f, "videos", strict: strict, { reader.row($0, strict: strict) }) else { return nil }
    let studio = f.fields("studio")
    let drop = f.fields("drop")
    return LibraryList(
        shape: shape, at: f.string("at") ?? "", mac: f.string("mac"), dev: f.bool("dev") ?? false, version: studio?.string("version"),
        build: studio?.int("build"), commit: studio?.string("commit"), free: f.fields("disk")?.int("free"),
        updateReady: f.fields("update")?.bool("ready") ?? false,
        drop: LibraryDrop(waiting: drop?.int("waiting"), words: drop?.string("words") ?? ""),
        views: views, places: readAll(f, "places", strict: false, readView) ?? [], notes: f.strings("notes") ?? [],
        watch: f.strings("watch") ?? [], videos: videos, refused: reader.refused)
}

/// What one line of `edit.js library` is. A line in another shape is read leniently: the fields this window knows.
func readLibrary(_ line: String) -> LibraryRead {
    guard let object = objectOf(line) else { return .garbled }
    let f = LineFields(object: object)
    guard let shape = f.int("library") else { return .garbled }
    if let error = f.fields("error") {
        let words = error.string("words") ?? error.strings("words")?.joined(separator: " ") ?? ""
        return .error(code: error.string("code") ?? "", words: words)
    }
    let strict = shape == libraryShape
    guard let list = readList(f, shape: shape, strict: strict) else { return .garbled }
    return strict ? .list(list) : .shape(shape, list)
}

// MARK: What the window shows

/// What the window shows from the lines it has read: the last list it could read, which screen of the library the last line gave,
/// and the foot's notice. A line that fails keeps the last list.
struct LibraryState {
    enum Screen: String {
        case library, error, shape, garbled
    }

    private(set) var list: LibraryList?
    /// What the last line was, or nil before any.
    private(set) var screen: Screen?
    /// The window's own notice about its last look, over the line's notes.
    private(set) var notice: String?
    /// What the window last said of a button she chose ("Copied: …", or a command's reply), over the look's notice until a look
    /// fails or she chooses another.
    private(set) var saidWords: String?

    mutating func take(_ read: LibraryRead) {
        switch read {
        case .list(let made):
            list = made
            screen = .library
            notice = nil
        case .shape(_, let made):
            list = made
            screen = .shape
            notice = LibraryWords.shapeLine
            saidWords = nil
        case .error(_, let words):
            screen = .error
            // An error nobody foresaw gives only its code, which is no words for her: the foot says when the list is from instead, or,
            // before any list, that the look failed (design 5.2, "Errors": a failed look is always said).
            notice = words.isEmpty ? staleNotice ?? LibraryWords.firstLookFailed : words
            saidWords = nil
        case .garbled:
            screen = .garbled
            notice = staleNotice ?? LibraryWords.firstLookFailed
            saidWords = nil
        }
    }

    /// The foot says `words` of a button she chose; nil says nothing new and keeps what it said.
    mutating func said(_ words: String?) {
        guard let words, !words.isEmpty else { return }
        saidWords = words
    }

    /// She chose another view or row: what was said of her last button is let go.
    mutating func quiet() { saidWords = nil }

    /// No look could run (on the Mac Studio, while its checkout is not known): the foot says the look failed, in the words a garbled
    /// line gives, and the last list stays.
    mutating func lookFailed() { take(.garbled) }

    /// "Couldn't look again: this list is from 10:42.", for the list still shown, or nil with none.
    private var staleNotice: String? {
        guard let list, let time = clockTime(list.at) else { return nil }
        return LibraryWords.refreshFailed(time)
    }

    /// The foot's middle, one notice at a time: what was said of her last button, else the window's own notice, else the line's
    /// first note, else nothing.
    var footNotice: String? { saidWords ?? notice ?? list?.notes.first }

    /// The most lines the foot's notice takes: two, and no limit for what was said of her last button. A command's reply is shown
    /// nowhere else, and a refusal ends with what clears it (design 5.11), so it is never cut.
    var footNoticeLines: Int? { saidWords == nil ? 2 : nil }

    /// The foot's notice under a files job's words: what was said of a button since the job began, or a look that failed, and never
    /// the line's notes, which the job's words stand in front of.
    var footNoticeWhileWorking: String? { saidWords ?? (footFault ? notice : nil) }

    /// Whether the foot's notice says the window's last look failed, which it shows with its failure mark.
    var footFault: Bool { saidWords == nil && notice != nil && (screen == .error || screen == .garbled) }

    /// Whether the foot says a new version is ready and offers Restart to update: while the list says so (`update.ready`), never on a
    /// Mac run from its checkout (the Mac Studio, design 5.6), whatever a line says.
    var footUpdate: Bool {
        guard let list else { return false }
        return list.updateReady && !list.dev
    }

    /// The foot's left: on the Mac Studio, run from its checkout (`dev`), that checkout's commit, or nothing when git did not say it;
    /// on any other Mac, its free space, in whole gigabytes, and Studio's version.
    var footLeft: String? {
        guard let list else { return nil }
        if list.dev {
            guard let commit = list.commit, !commit.isEmpty else { return nil }
            return LibraryWords.footMacStudio(commit)
        }
        guard let free = list.free, free >= 0, let version = list.version else { return nil }
        return LibraryWords.footLaptop(free / 1_000_000_000, version)
    }

    /// The sidebar box: "Drop videos here", offering Add videos, only while no video file waits in the drop folder; while one waits,
    /// the line's words for how many, offering nothing; and nothing when the folder could not be read.
    var dropBox: (words: String?, offers: Bool) { LibraryState.dropBoxOf(list) }

    /// The sidebar box for `list`, as `dropBox` says it.
    static func dropBoxOf(_ list: LibraryList?) -> (words: String?, offers: Bool) {
        guard let drop = list?.drop, let waiting = drop.waiting else { return (nil, false) }
        if waiting == 0 { return (LibraryWords.dropHere, true) }
        return (drop.words.isEmpty ? nil : drop.words, false)
    }
}

/// The hour and minute of an `at` as Node wrote it, in the Mac's own time ("2026-12-16T10:42:00-05:00" gives "10:42"), or nil.
func clockTime(_ at: String) -> String? {
    guard let t = at.firstIndex(of: "T") else { return nil }
    let time = at[at.index(after: t)...].prefix(5)
    let digits = time.unicodeScalars.enumerated().allSatisfy { index, scalar in index == 2 ? scalar == ":" : ("0"..."9").contains(scalar) }
    return time.count == 5 && digits ? String(time) : nil
}

// MARK: A command's reply

/// What a row's command said, from its --json line: whether it ended well, its exit code, its words for the foot, and whether it asks
/// something of her (a prompt card, or the video's name), in which case the window copies the row's sentence and opens the Claude app.
struct JsonReply: Equatable {
    let ok: Bool
    let code: Int
    let words: [String]
    let ask: Bool
}

/// The reply one line holds, or nil when it is not one.
func readReply(_ line: String) -> JsonReply? {
    guard let object = objectOf(line) else { return nil }
    let f = LineFields(object: object)
    guard let ok = f.bool("ok"), let code = f.int("code"), let words = f.strings("words") else { return nil }
    let ask: Bool
    if f.isAbsent("ask") {
        ask = false
    } else if f.fields("ask") != nil {
        ask = true
    } else {
        return nil
    }
    return JsonReply(ok: ok, code: code, words: words, ask: ask)
}

// MARK: When the window looks again

/// When the window runs `library` again (design 5.3): never twice at once; at most once in 2 seconds; once more when events came
/// during a run; on coming to the front, with the same spacing; and every 60 seconds. Times are seconds on any one clock.
struct RefreshClock {
    /// The least time between two looks.
    static let spacing: TimeInterval = 2
    /// The longest time between two looks.
    static let every: TimeInterval = 60

    private(set) var running = false
    /// Whether something asked for a look since the last one started. The first look, as the window opens, is asked for.
    private var wanted = true
    private var lastStart: TimeInterval?

    /// FSEvents said something changed. During a run, it asks for one more after it.
    mutating func event(now: TimeInterval) { wanted = true }

    /// The app came to the front.
    mutating func front(now: TimeInterval) { wanted = true }

    /// A look started.
    mutating func started(now: TimeInterval) {
        running = true
        wanted = false
        lastStart = now
    }

    /// The look ended, well or not.
    mutating func finished(now: TimeInterval) { running = false }

    /// Whether to start a look now. The 60 s look is only for a window that can be seen (`visible`); one asked for starts either way.
    func due(now: TimeInterval, visible: Bool = true) -> Bool {
        guard !running else { return false }
        guard let lastStart else { return true }
        let since = now - lastStart
        return since >= Self.spacing && (wanted || (visible && since >= Self.every))
    }
}

// MARK: The list pane

/// The lifecycle views, in sidebar order: a row is in at most one, by its stage (design 5.1, "Which view a video is in").
let lifecycleViews = ["waiting", "progress", "handed", "planned", "left"]

/// One group of the list pane: its label, or nil for none, and its rows, in Node's order.
struct LibrarySection: Equatable {
    let label: String?
    let rows: [LibraryRow]
}

/// What the list pane shows of one view: its heading, its groups, its empty line when the view has no rows at all, and whether that
/// line offers to open the drop folder.
struct LibraryShown: Equatable {
    let heading: String
    let sections: [LibrarySection]
    let empty: String?
    let offersDrop: Bool

    /// Every row shown, in order.
    var rows: [LibraryRow] { sections.flatMap(\.rows) }
}

/// The words a row is found by in the search (design 5.1, "Search"; ledger F18): its name, its line, its stage's and its kind's words,
/// and, for a row that is not gated, its HyperFrames titles. Never a file's role or place, and never a transcript's words.
func searchWords(_ row: LibraryRow) -> [String] {
    var words = [row.name, row.line]
    words += [row.stage?.words, row.kind].compactMap { $0 }
    if !row.gated { words += row.projects.map(\.words) }
    return words
}

/// Whether `row` is found by `search`: every word of the search is in one of its words, whatever its case or accents. An empty search
/// finds every row.
func matches(_ row: LibraryRow, search: String) -> Bool {
    let terms = search.split(whereSeparator: { $0.isWhitespace }).map(String.init)
    guard !terms.isEmpty else { return true }
    let words = searchWords(row)
    return terms.allSatisfy { term in
        words.contains { $0.range(of: term, options: [.caseInsensitive, .diacriticInsensitive]) != nil }
    }
}

/// What the list pane shows of `view` in `list`, filtered by `search`:
/// - Waiting on you: its own rows, then the In progress rows under the label "In progress";
/// - All and a Mac's view: grouped by lifecycle view in sidebar order, each under that view's words, then the rows in none, under no
///   label;
/// - any other view: its rows, under no label.
/// Within a group the rows keep Node's order, the guide's. A view with no rows of its own says its own empty line; one whose rows the
/// search hides says none.
func libraryShown(_ list: LibraryList?, view: String, search: String) -> LibraryShown {
    let views = list?.views ?? []
    let entry = views.first { $0.id == view }
    let videos = list?.videos ?? []
    let inView = videos.filter { $0.views.contains(view) }
    let found = inView.filter { matches($0, search: search) }
    var sections: [LibrarySection] = []
    if view == "waiting" {
        let progress = videos.filter { $0.views.contains("progress") && !$0.views.contains("waiting") && matches($0, search: search) }
        if !found.isEmpty { sections.append(LibrarySection(label: nil, rows: found)) }
        if !progress.isEmpty { sections.append(LibrarySection(label: LibraryWords.inProgress, rows: progress)) }
    } else if view == "all" || view.hasPrefix("mac:") {
        let lifecycle = { (row: LibraryRow) -> String? in lifecycleViews.first { row.views.contains($0) } }
        for id in lifecycleViews {
            let rows = found.filter { lifecycle($0) == id }
            guard !rows.isEmpty else { continue }
            sections.append(LibrarySection(label: views.first { $0.id == id }?.words ?? id, rows: rows))
        }
        let rest = found.filter { lifecycle($0) == nil }
        if !rest.isEmpty { sections.append(LibrarySection(label: nil, rows: rest)) }
    } else if !found.isEmpty {
        sections.append(LibrarySection(label: nil, rows: found))
    }
    // Waiting on you with none of its own says its empty line above the In progress rows.
    let offers = videos.isEmpty && view == "all" && LibraryState.dropBoxOf(list).offers
    return LibraryShown(heading: entry?.words ?? "", sections: sections, empty: inView.isEmpty ? entry?.empty : nil, offersDrop: offers)
}

/// A row's button style: the primary on the chosen row, the secondary on every other, so a view has one primary button; nil for a
/// row with no button.
enum ButtonLook: String {
    case primary, secondary
}

func buttonLook(_ row: LibraryRow, chosen: String?) -> ButtonLook? {
    guard row.button != nil else { return nil }
    return row.key == chosen ? .primary : .secondary
}

/// The width a row's button takes of the `room` it shares with the row's name: its one `line` while the whole name, `name` wide,
/// fits beside it; else what the name leaves or half the room, whichever is more, its words going onto as many lines as that
/// takes. It is never less than `least`, the width its widest word needs, since words given less are broken inside a word (OPEN IN
/// / HYPERFRA / MES in 1.8.0, where a stack gave each half): the name is cut short instead, and has what the button leaves. A
/// wider row never gives the button less.
func buttonShare(room: Double, name: Double, line: Double, least: Double) -> Double {
    max(least, min(line, max(room - name, room / 2)))
}

/// The row `key` among the rows shown, or nil: a chosen row the view does not show is not chosen there.
func chosenRow(_ shown: LibraryShown, key: String?) -> LibraryRow? {
    guard let key else { return nil }
    return shown.rows.first { $0.key == key }
}

/// The key of the row `by` rows on from `key` among the rows shown (↑ is -1, ↓ is 1), held at the ends; the first row's when none is
/// chosen; nil when none is shown.
func movedChoice(_ shown: LibraryShown, from key: String?, by step: Int) -> String? {
    let keys = shown.rows.map(\.key)
    guard !keys.isEmpty else { return nil }
    guard let key, let at = keys.firstIndex(of: key) else { return step < 0 ? keys.last : keys.first }
    return keys[min(max(at + step, 0), keys.count - 1)]
}

/// What Space plays (design 5.1, "Keyboard and access"): the chosen row's own Play, the `which` action it shows, and that row; nil
/// with no row chosen or a chosen row with no Play, when Space is left to whatever has the focus.
func playOf(_ shown: LibraryShown, key: String?) -> (action: LibraryAction, row: LibraryRow)? {
    guard let row = chosenRow(shown, key: key), let play = row.actions.first(where: { $0.run?.first == "which" }) else { return nil }
    return (play, row)
}

/// Which of the window's own buttons has the keyboard's focus, as each tells it (a SwiftUI button with Full Keyboard Access on is no
/// control of AppKit's, so the window's first responder cannot say). A count, not a flag: as the focus moves from one button to another,
/// the one taking it and the one losing it may tell in either order. Never below none.
struct LibraryFocus {
    private(set) var count = 0

    /// A button took the focus (true) or lost it (false).
    mutating func changed(_ focused: Bool) { count = max(count + (focused ? 1 : -1), 0) }

    /// True while a button of the window's has the focus.
    var any: Bool { count > 0 }
}

/// What Space does in the library (design 5.1, "Keyboard and access").
enum SpaceKey: String {
    /// Goes on to the button or control with the focus, which Full Keyboard Access presses with it.
    case control
    /// Held: taken, and nothing more is played.
    case held
    /// Plays the chosen row, when it has a Play; otherwise it goes on.
    case play
}

/// What Space does: a focused button of the window's, or a focused control of AppKit's own other than the list's table, has it; a held
/// key plays nothing more; otherwise it plays the chosen row.
func spaceKey(repeated: Bool, buttonFocused: Bool, controlFocused: Bool) -> SpaceKey {
    if buttonFocused || controlFocused { return .control }
    return repeated ? .held : .play
}

// MARK: The details pane

private let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/// A day as the library says it, from Node's "2026-12-12": "12 Dec". Nil for anything else.
func dayWords(_ iso: String?) -> String? {
    guard let iso else { return nil }
    let parts = iso.split(separator: "-", omittingEmptySubsequences: false)
    guard parts.count == 3, parts[0].count == 4, Int(parts[0]) != nil, let month = Int(parts[1]), (1...12).contains(month),
        let day = Int(parts[2]), (1...31).contains(day)
    else { return nil }
    return "\(day) \(months[month - 1])"
}

/// A length in seconds as the tile says it (library.js lengthWords): "0:48", "14:05", "1:02:10". Nil for none, or for 0 or less.
func lengthWords(_ seconds: Int?) -> String? {
    guard let seconds, seconds > 0 else { return nil }
    let (h, m, s) = (seconds / 3600, seconds % 3600 / 60, seconds % 60)
    let two = { (n: Int) in n < 10 ? "0\(n)" : "\(n)" }
    return h > 0 ? "\(h):\(two(m)):\(two(s))" : "\(m):\(two(s))"
}

/// A size as layout A says it, in thousands: "999 B", "40 KB", "310 MB", "1.2 GB", "12.5 GB". Nil for none, or below 0. This is the one
/// rule Studio says a size by: Node says each size by it too (kinds.js sizeText), in every dialog and message, and the tests hold the two
/// to one table of cases (tests/fixtures/size-words.json, by tests/size-words.test.js). Change neither alone.
func sizeWords(_ bytes: Int?) -> String? {
    guard let bytes, bytes >= 0 else { return nil }
    if bytes < 1000 { return "\(bytes) B" }
    var value = Double(bytes)
    for unit in ["KB", "MB", "GB", "TB"] {
        value /= 1000
        let wholes = unit == "KB" || unit == "MB"
        let shown = wholes ? value.rounded() : (value * 10).rounded() / 10
        if shown < 1000 || unit == "TB" {
            if wholes || shown == shown.rounded() { return "\(Int(shown)) \(unit)" }
            return "\(shown) \(unit)"
        }
    }
    return nil
}

/// The details' second line: "kind · recorded <day> · <length>", each part left out when the record has none.
func metaLine(_ row: LibraryRow) -> String {
    [row.kind, dayWords(row.recorded).map(LibraryWords.recorded), lengthWords(row.seconds)]
        .compactMap { $0 }
        .filter { !$0.isEmpty }
        .joined(separator: " · ")
}

// MARK: A row's run

/// Each of a row's buttons, in the order `runs` gives: its button, its actions, its files' and its projects'.
func buttonsOf(_ row: LibraryRow) -> [LibraryAction] {
    [row.button].compactMap { $0 } + row.actions + row.files.flatMap(\.actions) + row.projects.compactMap(\.action)
}

/// The sentence the row copies when a command it ran, whose line held no `say` of its own, asks something of her (design 5.4): its
/// button's, else its first action's that copies one. Node builds each: the window builds none. Nil when the row has none.
func sentenceOf(_ row: LibraryRow) -> String? {
    for action in [row.button].compactMap({ $0 }) + row.actions {
        if case .say(let sentence) = action.kind { return sentence }
    }
    return nil
}

/// What follows a row's button: a sentence copied, with the Claude app opened and the foot saying so, or words for the foot (nil for
/// none).
enum RowOutcome: Equatable {
    case say(String)
    case foot(String?)
}

/// What follows `action` on `row`: a button that copies copies; one that runs a command follows its reply. A reply that asks something
/// of her copies the run's own sentence instead (its `say`, which Node sends on every run), else the row's, when it has one; any other
/// reply puts its words in the foot. A line that is no reply says nothing.
func outcomeOf(_ action: LibraryAction, row: LibraryRow, reply: JsonReply?) -> RowOutcome {
    if case .say(let sentence) = action.kind { return .say(sentence) }
    // A files job has no reply of this kind: the foot follows its own lines (FilesRun).
    if action.isFiles { return .foot(nil) }
    guard let reply else { return .foot(nil) }
    if reply.ask, let sentence = action.say ?? sentenceOf(row) { return .say(sentence) }
    let words = reply.words.filter { !$0.isEmpty }.joined(separator: " ")
    return .foot(words.isEmpty ? nil : words)
}

/// What follows a row's run when its reply comes, `chosen` saying whether its row is still the chosen one: while it is, outcomeOf; once
/// she has chosen another row, only a failure is still said, so that a run that failed never ends without a word; nil when nothing is.
func followOf(_ action: LibraryAction, row: LibraryRow, reply: JsonReply?, chosen: Bool) -> RowOutcome? {
    guard chosen || reply?.ok == false else { return nil }
    return outcomeOf(action, row: row, reply: reply)
}

/// The last line of a command's output that holds anything: the one line `library` and every --json command print.
func lastLine(_ out: String) -> String {
    out.split(separator: "\n").last { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.map(String.init) ?? ""
}

// MARK: The window's log

/// A run as the log names it: its form's own words, without its slots and "--json", so never an id, a key or a role ("app reel",
/// "which --copy-only", "library fetch"); "refused" for a run that is on no form.
func runVerb(_ run: [String]) -> String {
    guard let form = allowedForms.first(where: { form in form.count == run.count && zip(form, run).allSatisfy { fits($0, $1) } }) else {
        return "refused"
    }
    return form.filter { !$0.hasPrefix("<") && $0 != "--json" }.joined(separator: " ")
}

/// The codes `library`'s error line gives (design 5.2, "Errors").
private let errorCodes: Set<String> = ["settings", "dropbox", "episodes", "internal"]

/// A look's outcome as the log names it: "list", "shape-<n>", "error-<code>" for a code Node gives, "error" for any other, or
/// "garbled"; and the rows it read.
func lookOutcome(_ read: LibraryRead) -> (outcome: String, rows: Int) {
    switch read {
    case .list(let list): return ("list", list.videos.count)
    case .shape(let shape, let list): return ("shape-\(shape)", list.videos.count)
    case .error(let code, _): return (errorCodes.contains(code) ? "error-\(code)" : "error", 0)
    case .garbled: return ("garbled", 0)
    }
}

// MARK: The other places

/// The other places, read-only (design 5.7), by their ids: HyperFrames' projects folder, the transcript tool's folders and the saved test
/// recordings. The window lists only these.
let placeIds = ["hyperframes", "transcripts", "tests"]

/// A place's sidebar entry is chosen as this, then its id, so that no place is ever taken for a view of videos.
let placeViewPrefix = "place:"

/// The place whose sidebar entry is the view `view`, or nil for a view of videos or a place the window does not know.
func placeOf(view: String) -> String? {
    guard view.hasPrefix(placeViewPrefix) else { return nil }
    let id = String(view.dropFirst(placeViewPrefix.count))
    return placeIds.contains(id) ? id : nil
}

/// The command the window runs itself to list the place `id`, as it runs `library`, never from a row: `library places <id>`. Nil for a
/// place it does not know.
func placeCommand(_ id: String) -> [String]? { placeIds.contains(id) ? ["library", "places", id] : nil }

/// The sidebar's Other places: each place of the line that the window knows, in the line's order, with its count, chosen as its view.
func otherPlaces(_ list: LibraryList?) -> [LibraryView] {
    (list?.places ?? []).filter { placeIds.contains($0.id) }.map { LibraryView(id: placeViewPrefix + $0.id, words: $0.words, count: $0.count) }
}

/// One item of another place's listing, as Node built it: a HyperFrames project by its own name, a dated folder of the transcript tool's,
/// or a saved test recording, never by a file's name; and, for a project only, its Open in HyperFrames.
struct PlaceItem: Equatable {
    let key: String
    let words: String
    /// The day it last changed, as Node wrote it: "2026-12-15".
    let when: String?
    let count: Int?
    let bytes: Int?
    let seconds: Int?
    let action: LibraryAction?

    /// Its second line: the day it last changed, its number of files, its size and its length, each left out when it has none.
    var detail: String {
        [dayWords(when), count.map(String.init), sizeWords(bytes), lengthWords(seconds)].compactMap { $0 }.joined(separator: " · ")
    }
}

/// One place's listing: what a line of `edit.js library places <id>` says, and the commands it held that the window refused, each with
/// its item.
struct PlaceList: Equatable {
    let place: String
    let items: [PlaceItem]
    let refused: [[String]]
}

/// The one command an item of `place` may carry: Open in HyperFrames of its own key, in HyperFrames' place, as allowedRun allows it.
private func placeMayRun(_ run: [String], place: String, key: String) -> Bool {
    place == "hyperframes" && run == ["library", "places", "hyperframes", "open", key, "--json"] && allowedRun(run)
}

/// What a line of `edit.js library places <id>` lists, or nil for a line that is no place's listing, or is of a place the window does
/// not know. An item without a key or words is left out. An item whose action is any other command than the one its place may carry is
/// dropped whole, and its command noted; one whose action is no command is dropped too.
func readPlace(_ line: String) -> PlaceList? {
    guard let object = objectOf(line) else { return nil }
    let f = LineFields(object: object)
    guard f.int("library") != nil, f.isAbsent("error"), let place = f.string("place"), placeIds.contains(place),
        let items = f.object["items"] as? [Any]
    else { return nil }
    var made: [PlaceItem] = []
    var refused: [[String]] = []
    for item in items {
        guard let fields = (item as? [String: Any]).map(LineFields.init), let key = fields.string("key"), let words = fields.string("words")
        else { continue }
        var action: LibraryAction?
        if !fields.isAbsent("action") {
            guard let run = fields.strings("action") else { continue }
            guard placeMayRun(run, place: place, key: key) else {
                refused.append(run)
                continue
            }
            action = LibraryAction(kind: .run(run), label: LibraryWords.openInHyperFrames, say: nil)
        }
        made.append(PlaceItem(
            key: key, words: words, when: fields.string("when"), count: fields.int("count"), bytes: fields.int("bytes"),
            seconds: fields.double("seconds").flatMap { abs($0) < 1e15 ? Int($0.rounded()) : nil }, action: action))
    }
    return PlaceList(place: place, items: made, refused: refused)
}

/// The count the library's line `list` gives the place `place` in its places, or nil when it gives none or there is no place.
func placeCount(_ list: LibraryList?, place: String?) -> Int? {
    guard let place else { return nil }
    return list?.places.first { $0.id == place }?.count
}

/// The window's runs of `library places <id>` (design 5.1, "Sidebar"; 5.3; 5.7): a place is listed only while it is open, one run at a
/// time: as it is chosen and on Look again; after a look whose line gives it another count, once the window can be seen; and otherwise
/// at most once every 60 s while the window can be seen. A look alone never lists it again, so that a look FSEvents asks for, every
/// 2 s during an import and hidden window included, never probes each of the Test recordings again. A listing that comes back once its
/// place is closed is let go.
struct LibraryPlaces {
    /// The place open now, or nil while a view of videos is.
    private(set) var open: String?
    /// The place whose listing runs now, if any.
    private(set) var running: String?
    /// The open place's listing, once one has come back.
    private(set) var list: PlaceList?
    /// Whether she asked for the open place to be listed: she chose it, or Look again.
    private var asked = false
    /// Whether a look's line gave the open place another count than the one it had when last seen.
    private var changed = false
    /// The open place's count in the last line seen, nil for none.
    private var seen: Int?
    /// When the open place's last listing started, or nil before one.
    private var listedAt: TimeInterval?

    /// She chose the sidebar entry `view`, whose count in the line is `count`: a place opens and is to be listed; anything else closes the
    /// place open.
    mutating func choose(_ view: String, count: Int?) {
        let place = placeOf(view: view)
        if place != open { list = nil }
        open = place
        asked = place != nil
        changed = false
        seen = count
        listedAt = nil
    }

    /// A look of the library ended, its line giving the open place `count`: the place is to be listed again only when that changed.
    mutating func looked(count: Int?) {
        guard open != nil, count != seen else { return }
        seen = count
        changed = true
    }

    /// Look again: the open place is to be listed again, at once.
    mutating func again() { asked = open != nil }

    /// The place to list now, at `now`, the window seen or not (`visible`), or nil: none while a listing runs or none is open. One asked
    /// for is listed seen or not; one whose count changed, or last listed 60 s ago or more, only while the window can be seen.
    func due(now: TimeInterval, visible: Bool) -> String? {
        guard running == nil, let open else { return nil }
        if asked { return open }
        guard visible else { return nil }
        if changed { return open }
        guard let listedAt, now - listedAt >= RefreshClock.every else { return nil }
        return open
    }

    /// The listing of `place` started at `now`.
    mutating func started(_ place: String, now: TimeInterval) {
        running = place
        asked = false
        changed = false
        listedAt = now
    }

    /// The listing of `place` ended with `read`: kept only while that place is still open, and only when it lists that place; a run that
    /// read nothing keeps the listing before it.
    mutating func ended(_ place: String, read: PlaceList?) {
        if running == place { running = nil }
        guard place == open, let read, read.place == place else { return }
        list = read
    }
}

// MARK: Records still arriving

/// The window's runs of `library fetch` (design 5.2, "Online-only"): one at a time, outside the look, each arriving row's key at most
/// once in 60 seconds; a read that failed has its reply's words shown on its row until it is tried again.
struct LibraryFetches {
    /// The least time between two tries of one key.
    static let again: TimeInterval = 60

    /// The key whose fetch runs now, if any.
    private(set) var running: String?
    private var tried: [String: TimeInterval] = [:]
    private var failed: [String: String] = [:]

    /// The command that brings `key` down.
    static func command(_ key: String) -> [String] { ["library", "fetch", key, "--json"] }

    /// The next key to bring down from `list`, or nil: none while one runs, and none tried in the last 60 seconds. Keys no longer
    /// arriving are forgotten.
    mutating func next(_ list: LibraryList, now: TimeInterval) -> String? {
        let arriving = list.videos.filter { $0.problem == "arriving" }.map(\.key)
        tried = tried.filter { arriving.contains($0.key) }
        failed = failed.filter { arriving.contains($0.key) }
        guard running == nil else { return nil }
        return arriving.first { key in
            guard allowedRun(Self.command(key)) else { return false }
            return tried[key].map { now - $0 >= Self.again } ?? true
        }
    }

    mutating func started(_ key: String, now: TimeInterval) {
        running = key
        tried[key] = now
        failed[key] = nil
    }

    /// The fetch of `key` ended with `reply`: a reply that did not end well, with words, shows them on the row.
    mutating func ended(_ key: String, reply: JsonReply?) {
        if running == key { running = nil }
        if let reply, !reply.ok {
            let words = reply.words.filter { !$0.isEmpty }.joined(separator: " ")
            if !words.isEmpty { failed[key] = words }
        }
    }

    /// The row's second line: a failed read's words while they stand, else Node's.
    func line(_ row: LibraryRow) -> String { failed[row.key] ?? row.line }
}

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
    /// The sidebar box, while no video file waits in the drop folder.
    static let openDropBox = "Add videos: open your drop folder"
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
    /// The foot's notice when the window's last look failed: when the list it still shows is from, as "10:42".
    static func refreshFailed(_ time: String) -> String { "Couldn't look again: this list is from \(time)." }
    /// The foot's left words on a laptop: free space in whole gigabytes, and Studio's version.
    static func footLaptop(_ gb: Int, _ version: String) -> String { "This Mac: \(gb) GB free · Studio \(version)" }
    /// The foot's notice when the line's shape is not the one this window knows.
    static let shapeLine = "This window and Studio's checkout differ: some details may not show."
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
    ["guide", "ops", "--json"],
    ["guide", "drop", "--json"],
    ["library", "fetch", "<key>", "--json"],
    ["library", "places", "hyperframes", "open", "<key>", "--json"]
]

/// The roles `reveal` shows a file of.
private let revealRoles: Set<String> = ["recording", "original", "copy", "final"]

/// Whether `word` is an id or a key as the window passes one: ASCII letters, digits, dots, dashes and underscores, starting with a
/// letter or digit, so never a flag.
private func isWord(_ word: String) -> Bool {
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

/// A JSON object's fields, read by type. Each read gives nil for a field that is missing or of another type.
private struct LineFields {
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
private func objectOf(_ line: String) -> [String: Any]? {
    guard let data = line.data(using: .utf8) else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
}

/// One entry of the sidebar: a view, or another place.
struct LibraryView: Equatable {
    let id: String
    let words: String
    let count: Int?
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

/// What a button does: runs an edit.js command that is on the list, or copies a sentence and opens the Claude app.
struct LibraryAction: Equatable {
    enum Kind: Equatable {
        case run([String])
        case say(String)
    }

    let kind: Kind
    let label: String

    /// The command it runs, or nil for one that copies a sentence.
    var run: [String]? {
        if case .run(let words) = kind { return words }
        return nil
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
    return LibraryView(id: id, words: words, count: f.int("count"))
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

/// Reads the row facts of one line, noting each command it refuses.
private struct RowReader {
    var refused: [[String]] = []

    /// A button, or nil: one that runs a command not on the list is refused and noted; one of no kind this window knows is left out.
    mutating func action(_ f: LineFields?) -> LibraryAction? {
        guard let f, let label = f.string("label") else { return nil }
        switch f.string("do") {
        case "run":
            guard let run = f.strings("run") else { return nil }
            guard allowedRun(run) else {
                refused.append(run)
                return nil
            }
            return LibraryAction(kind: .run(run), label: label)
        case "say":
            guard let sentence = f.string("say") else { return nil }
            return LibraryAction(kind: .say(sentence), label: label)
        default:
            return nil
        }
    }

    mutating func actions(_ items: [LineFields]?) -> [LibraryAction] { (items ?? []).compactMap { action($0) } }

    /// One row, or nil without a key or a name, or, in the known shape (`strict`), without its line.
    mutating func row(_ f: LineFields, strict: Bool) -> LibraryRow? {
        guard let key = f.string("key"), let name = f.string("name") else { return nil }
        let line = f.string("line")
        if strict && line == nil { return nil }
        let gated = f.bool("gated") ?? true
        // A gated row shows no Show in Finder: Node sends none, and the window takes none.
        let shows = { (action: LibraryAction) -> Bool in !(gated && action.run?.first == "reveal") }
        // Read in the order `runs` gives, so the refused commands are noted in that order too.
        let button = action(f.fields("button")).flatMap { shows($0) ? $0 : nil }
        let rowActions = actions(f.list("actions")).filter(shows)
        var files: [LibraryFile] = []
        for file in f.list("files") ?? [] {
            guard let role = file.string("role"), let words = file.string("words"), let place = file.string("place") else { continue }
            files.append(LibraryFile(
                role: role, words: words, place: place, whereWords: file.string("where"), cloud: file.bool("cloud") ?? false,
                bytes: file.int("bytes"), actions: actions(file.list("actions")).filter(shows)))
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
        return LibraryRow(
            id: f.string("id"), key: key, name: name, gated: gated, session: f.bool("session") ?? false, tile: tile, kind: f.string("kind"),
            seconds: f.int("seconds"), bytes: f.int("bytes"), recorded: f.string("recorded"), mac: f.string("mac"), here: f.bool("here") ?? false,
            stage: stage, line: line ?? "", nextText: next?.string("text"), nextAfter: next?.string("after"), trail: trail, button: button,
            actions: rowActions, views: f.strings("views") ?? [], files: files,
            projects: gated ? [] : projects,
            reelKit: gated ? [] : (f.list("reelKit") ?? []).compactMap { $0.string("words") },
            opsWords: ops?.string("words"), opsNote: ops?.string("note"), problem: f.string("problem"))
    }
}

/// A whole list from a line's fields, or nil: in the known shape (`strict`) its views and videos must be there and each readable;
/// in another shape only what can be read is kept.
private func readList(_ f: LineFields, shape: Int, strict: Bool) -> LibraryList? {
    guard let views = readAll(f, "views", strict: strict, readView) else { return nil }
    var reader = RowReader()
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
    /// The window's own notice, over the line's notes.
    private(set) var notice: String?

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
        case .error(_, let words):
            screen = .error
            // An error nobody foresaw gives only its code, which is no words for her: the foot says when the list is from instead.
            notice = words.isEmpty ? staleNotice : words
        case .garbled:
            screen = .garbled
            notice = staleNotice
        }
    }

    /// "Couldn't look again: this list is from 10:42.", for the list still shown, or nil with none.
    private var staleNotice: String? {
        guard let list, let time = clockTime(list.at) else { return nil }
        return LibraryWords.refreshFailed(time)
    }

    /// The foot's middle: the window's own notice, else the line's first note, else nothing.
    var footNotice: String? { notice ?? list?.notes.first }

    /// The foot's left: this Mac's free space, in whole gigabytes, and Studio's version.
    var footLeft: String? {
        guard let free = list?.free, free >= 0, let version = list?.version else { return nil }
        return LibraryWords.footLaptop(free / 1_000_000_000, version)
    }

    /// The sidebar box: "Add videos: open your drop folder", offered only while no video file waits in the drop folder; while one
    /// waits, the line's words for how many, offering nothing; and nothing when the folder could not be read.
    var dropBox: (words: String?, offers: Bool) {
        guard let drop = list?.drop, let waiting = drop.waiting else { return (nil, false) }
        if waiting == 0 { return (LibraryWords.openDropBox, true) }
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

    /// Whether to start a look now.
    func due(now: TimeInterval) -> Bool {
        guard !running else { return false }
        guard let lastStart else { return true }
        let since = now - lastStart
        return since >= Self.spacing && (wanted || since >= Self.every)
    }
}

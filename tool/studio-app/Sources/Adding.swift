// Adding videos to the library, the logic that needs no screen (library window design 5.9, plan L2 Task 12): where add.js runs from,
// what its look says, the Add sheet's choices and the request it sends, the events add.js sends back, the rows they make, what a drop
// holds, when a drop may be looked at, and whether a quit must ask. add.js keeps every rule (places, duplicates, words); this file only
// reads what it sends. Nothing here ever draws a path: the window passes paths in, and look hands back indexes, keys and words. It is
// Foundation only, so studio-check is compiled with it and the tests ask it through studio-check.
import Foundation

// MARK: Where add.js runs from

/// add.js's two commands: `look` at the videos dropped, and `add` the ones she chose.
enum AddVerb: String {
    case look, add
}

/// The command line of add.js `verb`, routed as edit.js is (`studioScript`): on the Mac Studio, the checkout's add.js once the checkout
/// is known, and nothing before; on any other Mac, the app's own.
func addCommand(app: String, dev: Bool, checkout: String?, verb: AddVerb) -> Command? {
    studioScript(app: app, dev: dev, checkout: checkout, script: "add.js", arguments: [verb.rawValue])
}

/// The longest `add.js look` at `paths` dropped paths may take, in seconds: the library's own look's two minutes, and ffprobe's own ten
/// seconds for each file, since look reads each one's length. A look stuck on a drive that slept or went away is given up then.
func addLookLimit(paths: Int) -> Double { 120 + 10 * Double(max(0, paths)) }

// MARK: What look says

/// How a video comes into the drop folder: moved, so the original leaves its place once Studio's copy is whole, or copied.
enum AddHow: String {
    case move, copy
}

/// One video look found: its key (the drop key of its device and inode), the name add.js gives it, which names no file ("a video of
/// 310 MB"), and its size in bytes, which the request sends back so that add.js can tell a file that changed since.
struct AddItem: Equatable {
    let key: String
    let name: String
    let bytes: Int
}

/// One line of the Add sheet, as look sends it: its place's words, its detail ("1 video · 0:48 · 310 MB"), its note, its place's
/// Move line ("" when it is only copied), the choice it starts with, whether that choice is fixed (only Copy), whether it is turned
/// away (`refused`, with its reason in `note`), the indexes of its items, and, for a video already in the library, that video's name
/// and the key of its row (`show`, nil when it has none).
struct AddLine {
    let words: String
    let detail: String
    let note: String
    let move: String
    let how: AddHow
    let fixed: Bool
    let refused: Bool
    let items: [Int]
    let duplicate: (name: String, show: String?)?
}

/// What one look says: how many videos can be added, a duplicate among them and none turned away (the sheet's title; Jason, 18 Dec
/// 2026), an item for each path (nil for one that is no file, or a second path to a file already given), the sheet's lines, and the
/// line under them for Copy.
struct AddLook {
    let videos: Int
    let items: [AddItem?]
    let lines: [AddLine]
    let copy: String
}

/// A look's line read: the look, its error's words, or a line this window cannot read.
enum AddLookRead {
    case look(AddLook)
    case error(String)
    case garbled
}

extension LineFields {
    /// A list of JSON whole numbers, or nil when the field is not a list or any item is not one.
    func ints(_ name: String) -> [Int]? {
        guard let values = object[name] as? [Any] else { return nil }
        var made: [Int] = []
        for value in values {
            guard let int = LineFields(object: ["n": value]).int("n") else { return nil }
            made.append(int)
        }
        return made
    }
}

/// The look `line` holds, add.js's `{"add":1,…}`. Any field missing or of another type, a line's item out of range, an item that is
/// not there on a line that is not turned away, or an item on two lines (or twice on one), makes the whole line garbled: the sheet
/// never shows half a look, and never counts or sends one video twice.
func readAddLook(_ line: String) -> AddLookRead {
    guard let object = objectOf(line) else { return .garbled }
    let f = LineFields(object: object)
    guard f.int("add") == 1 else { return .garbled }
    if !f.isAbsent("error") {
        guard let words = f.fields("error")?.string("words") else { return .garbled }
        return .error(words)
    }
    guard let videos = f.int("videos"), videos >= 0, let copy = f.string("copy"),
          let givenItems = object["items"] as? [Any], let givenLines = object["lines"] as? [Any] else { return .garbled }
    var items: [AddItem?] = []
    for given in givenItems {
        if given is NSNull {
            items.append(nil)
            continue
        }
        guard let fields = (given as? [String: Any]).map(LineFields.init), let key = fields.string("key"), let name = fields.string("name"),
              let bytes = fields.int("bytes"), bytes >= 0 else { return .garbled }
        items.append(AddItem(key: key, name: name, bytes: bytes))
    }
    var lines: [AddLine] = []
    var placed = Set<Int>()
    for given in givenLines {
        guard let fields = (given as? [String: Any]).map(LineFields.init), let line = addLineOf(fields, items: items) else { return .garbled }
        for index in line.items {
            guard placed.insert(index).inserted else { return .garbled }
        }
        lines.append(line)
    }
    return .look(AddLook(videos: videos, items: items, lines: lines, copy: copy))
}

/// One line of a look, or nil when it is not whole.
private func addLineOf(_ f: LineFields, items: [AddItem?]) -> AddLine? {
    guard let words = f.string("words"), let detail = f.string("detail"), let note = f.string("note"), let move = f.string("move"),
          let how = f.string("how").flatMap(AddHow.init(rawValue:)), let fixed = f.bool("fixed"), let refused = f.bool("refused"),
          let indexes = f.ints("items"), !indexes.isEmpty else { return nil }
    for index in indexes {
        guard index >= 0, index < items.count else { return nil }
        if !refused && items[index] == nil { return nil }
    }
    var duplicate: (name: String, show: String?)?
    if !f.isAbsent("duplicate") {
        guard let given = f.fields("duplicate"), let name = given.string("name") else { return nil }
        let show: String?
        if given.isAbsent("show") {
            show = nil
        } else {
            guard let key = given.string("show") else { return nil }
            show = key
        }
        duplicate = (name, show)
    }
    return AddLine(words: words, detail: detail, note: note, move: move, how: how, fixed: fixed, refused: refused, items: indexes, duplicate: duplicate)
}

// MARK: The sheet

/// What a line of the Add sheet offers: Move or Copy (`choice`); Copy alone (`fixed`); a video already in the library, with Add it anyway
/// (`anyway`); or nothing, for a line turned away (`none`).
enum AddControl: String {
    case choice, fixed, anyway, none
}

/// The Add sheet: the look, the paths the window gave it (in the look's item order, sent back in the request and never drawn), her
/// choice of Move or Copy on each line that offers one, and the duplicate lines she turned Add it anyway on for.
struct AddSheet {
    let look: AddLook
    let paths: [String]
    var how: [Int: AddHow] = [:]
    var anyway: Set<Int> = []

    /// The choice on line `line`: Copy on a fixed or turned-away line, else hers, else the one look gave.
    func choice(_ line: Int) -> AddHow {
        let given = look.lines[line]
        if given.fixed || given.refused { return .copy }
        return how[line] ?? given.how
    }

    /// What line `line` offers: nothing when it is turned away, Add it anyway on a duplicate, Copy alone on a fixed line, else Move or
    /// Copy. The sheet draws by it, and studio-check's add-look prints it.
    func control(_ line: Int) -> AddControl {
        let given = look.lines[line]
        if given.refused { return .none }
        if given.duplicate != nil { return .anyway }
        return given.fixed ? .fixed : .choice
    }

    /// The choice line `line` shows: none on a line turned away, nor on a duplicate until Add it anyway is on; else its choice.
    func shownChoice(_ line: Int) -> AddHow? {
        switch control(line) {
        case .none: return nil
        case .anyway: return anyway.contains(line) ? choice(line) : nil
        case .choice, .fixed: return choice(line)
        }
    }

    /// Whether line `line`'s videos would be added: not turned away, and not a duplicate unless Add it anyway is on.
    func counts(_ line: Int) -> Bool {
        let given = look.lines[line]
        return !given.refused && (given.duplicate == nil || anyway.contains(line))
    }

    /// Each video that would be added, as its line and its item's index, in the order of the lines.
    var counted: [(line: Int, item: Int)] {
        look.lines.indices.filter { counts($0) }.flatMap { line in
            look.lines[line].items.filter { $0 < look.items.count && look.items[$0] != nil }.map { (line: line, item: $0) }
        }
    }

    /// How many videos would be added.
    var count: Int { counted.count }

    /// The sheet's title, for every video look found that can be added, so that it and the button agree once each duplicate is added
    /// anyway; a drop of only videos turned away reads Add 0 videos in both.
    var title: String { LibraryWords.addTitle(look.videos) }

    /// The sheet's button, for the videos that would be added.
    var button: String { LibraryWords.addTitle(count) }

    /// The lines under the sheet's lines: the Move line of each place that offers Move on a line that would be added, once each,
    /// whichever side is chosen (Jason, 18 Dec 2026), then the Copy line when any would be copied.
    func notes() -> [String] {
        var said: [String] = []
        var copies = false
        for line in look.lines.indices where counts(line) {
            let given = look.lines[line]
            if !given.fixed && !given.move.isEmpty && !said.contains(given.move) { said.append(given.move) }
            if choice(line) == .copy { copies = true }
        }
        return copies ? said + [look.copy] : said
    }

    /// The key of the library row line `line` is a duplicate of, when the library she sees lists it (`listed`, its rows' keys), so that
    /// Show it can go to it; nil for any other line, and for a row that is not listed.
    func showable(_ line: Int, listed: Set<String>) -> String? {
        guard let show = look.lines[line].duplicate?.show, listed.contains(show) else { return nil }
        return show
    }

    /// The one line `add.js add` reads: each video that would be added, with its index, its path, its item's key and size, its choice
    /// and whether it is added anyway. Nil when the paths are not one for each of the look's items, since a path could then go with
    /// another video's key.
    func request() -> String? {
        guard paths.count == look.items.count else { return nil }
        var files: [[String: Any]] = []
        for (line, index) in counted {
            guard let item = look.items[index] else { continue }
            files.append([
                "index": index, "path": paths[index], "key": item.key, "bytes": item.bytes, "how": choice(line).rawValue,
                "anyway": look.lines[line].duplicate != nil && anyway.contains(line)
            ])
        }
        guard let data = try? JSONSerialization.data(withJSONObject: ["files": files], options: [.sortedKeys, .withoutEscapingSlashes]) else { return nil }
        return String(decoding: data, as: UTF8.self)
    }
}

/// What one look at a drop comes to: the sheet, or the foot's words.
enum LookOutcome {
    case sheet(AddSheet)
    case say(String)
}

/// What the look `read` makes of the drop of `paths`: the sheet, for a look with an item for each path; its own words, for its error;
/// and lookFailed for a line the window cannot read, or a look with more or fewer items than paths, whose Add could send nothing.
func lookOutcome(_ read: AddLookRead, paths: [String]) -> LookOutcome {
    switch read {
    case .look(let look) where look.items.count == paths.count:
        return .sheet(AddSheet(look: look, paths: paths))
    case .look, .garbled:
        return .say(LibraryWords.lookFailed)
    case .error(let words):
        return .say(words)
    }
}

// MARK: What add sends back

/// One event of `add.js add`, for the video at `index` of the look: its progress words, added (with the drop key of the file now in
/// the drop folder, which is its library row's key), failed (with add.js's own code, "room" or "changed", which the log keeps), or
/// stopped, each with its words; and last, done, with its counts.
enum AddEvent: Equatable {
    case progress(Int, String)
    case added(Int, String, String)
    case failed(Int, String, code: String?)
    case stopped(Int, String)
    case done(added: Int, failed: Int, stopped: Bool)
}

/// The event `line` holds, or nil for a line that is not one.
func readAddEvent(_ line: String) -> AddEvent? {
    guard let object = objectOf(line) else { return nil }
    let f = LineFields(object: object)
    guard let event = f.string("event") else { return nil }
    if event == "done" {
        guard let added = f.int("added"), let failed = f.int("failed"), let stopped = f.bool("stopped") else { return nil }
        return .done(added: added, failed: failed, stopped: stopped)
    }
    guard let index = f.int("index"), index >= 0, let words = f.string("words") else { return nil }
    switch event {
    case "progress": return .progress(index, words)
    case "added":
        guard let key = f.string("key") else { return nil }
        return .added(index, key, words)
    case "failed":
        if f.isAbsent("code") { return .failed(index, words, code: nil) }
        guard let code = f.string("code") else { return nil }
        return .failed(index, words, code: code)
    case "stopped": return .stopped(index, words)
    default: return nil
    }
}

// MARK: The rows while adding

/// A row of a video being added: its item's index and name, its words (Waiting to be added until add.js says any), the key of its library row once
/// added, whether it is still running, when it was added, and the run of `add.js add` it belongs to (the window counts them), since
/// two runs' rows can have the same index.
struct AddingRow: Equatable {
    let index: Int
    let name: String
    var words: String
    var key: String?
    var running: Bool
    var addedAt: Double?
    var run = 0

    /// The row's own id in the list: its run and its index, never a name or a place.
    var id: String { "adding \(run) \(index)" }
}

/// A row for each video the sheet would add, made at once, before add.js says anything: each Waiting to be added until it does.
func addingRows(_ sheet: AddSheet) -> [AddingRow] {
    sheet.counted.compactMap { counted in
        sheet.look.items[counted.item].map {
            AddingRow(index: counted.item, name: $0.name, words: LibraryWords.waiting, key: nil, running: true, addedAt: nil)
        }
    }
}

/// The rows of one run after add.js's `event`, at `now`: a row still running takes a progress's, a failure's or a stop's words, and an
/// added one its words, its key and `now`; done ends the run (addingEnded). An event for a row that has ended, or for no row, changes
/// nothing. The rows stay as many and in their order.
func addingAfter(_ rows: [AddingRow], _ event: AddEvent, now: Double) -> [AddingRow] {
    func change(_ index: Int, _ made: (inout AddingRow) -> Void) -> [AddingRow] {
        rows.map { row in
            guard row.index == index, row.running else { return row }
            var changed = row
            made(&changed)
            return changed
        }
    }
    switch event {
    case .progress(let index, let words):
        return change(index) { $0.words = words }
    case .added(let index, let key, let words):
        return change(index) { row in
            row.words = words
            row.key = key
            row.running = false
            row.addedAt = now
        }
    case .failed(let index, let words, _), .stopped(let index, let words):
        return change(index) { row in
            row.words = words
            row.running = false
        }
    case .done:
        return addingEnded(rows)
    }
}

/// The rows of one run once it has ended, with done or without: each still running, begun or not, says `words`, since no word of
/// add.js will come for it now. "Stopped." by default (the plan's ruling F11), for a run that said done or that she stopped; a run
/// that ended with no done though she stopped nothing says addEndWords' failure.
func addingEnded(_ rows: [AddingRow], words: String = LibraryWords.stopped) -> [AddingRow] {
    rows.map { row in
        guard row.running else { return row }
        var ended = row
        ended.words = words
        ended.running = false
        return ended
    }
}

/// What the rows still running say when their run of add.js ends with `status`: "Stopped." when it said done or she asked it to
/// stop; else, since she stopped nothing and "Stopped." would be untrue, addBusy when another add.js held adding.lock (3), and
/// addFailed for anything else (it could not start, -1, or threw, 1).
func addEndWords(status: Int32, done: Bool, stopAsked: Bool) -> String {
    if done || stopAsked { return LibraryWords.stopped }
    return status == 3 ? LibraryWords.addBusy : LibraryWords.addFailed
}

/// The code the log gives one run of `add.js add`, from its events: done's counts and whether it stopped, or "no done", then each
/// failure's own code once, in the order they came. A code that is not a short word of small letters is "other": the log never holds
/// add.js's words, a name or a path.
func addRunCode(_ events: [AddEvent]) -> String {
    var parts: [String] = []
    if let done = events.lazy.compactMap({ event -> (Int, Int, Bool)? in
        if case .done(let added, let failed, let stopped) = event { return (added, failed, stopped) }
        return nil
    }).first {
        parts = ["added \(done.0)", "failed \(done.1)"] + (done.2 ? ["stopped"] : [])
    } else {
        parts = ["no done"]
    }
    var codes: [String] = []
    for event in events {
        guard case .failed(_, _, let given) = event, let given else { continue }
        let plain = given.count <= 20 && !given.isEmpty && given.unicodeScalars.allSatisfy { $0.value >= 97 && $0.value <= 122 }
        let code = plain ? given : "other"
        if !codes.contains(code) { codes.append(code) }
    }
    return (parts + codes).joined(separator: ", ")
}

/// How long an added row stays when the library never lists it by its key, in seconds: a video held, or filed at once, may never be.
let addedRowLasts: Double = 60

/// The rows to show at `now`: each, but an added one once `list` holds its key, or a minute after it was added.
func addingShown(_ rows: [AddingRow], list: LibraryList?, now: Double) -> [AddingRow] {
    let listed = Set((list?.videos ?? []).map(\.key))
    return rows.filter { row in
        guard let at = row.addedAt else { return true }
        if now - at >= addedRowLasts { return false }
        if let key = row.key, listed.contains(key) { return false }
        return true
    }
}

/// How many rows being added the sidebar's view `view` counts: in In progress and All, where they are drawn first, those shown at
/// `now` (addingShown), so that the count and the list agree; none in any other view.
func addingCount(view: String, rows: [AddingRow], list: LibraryList?, now: Double) -> Int {
    guard view == "progress" || view == "all" else { return 0 }
    return addingShown(rows, list: list, now: now).count
}

/// A sidebar view's count: Node's `count` and the rows being added it draws; nil, for no count, only when Node gives none and no row
/// is being added there.
func sidebarCount(_ count: Int?, adding: Int) -> Int? {
    if count == nil && adding == 0 { return nil }
    return (count ?? 0) + adding
}

// MARK: The queue of Adds

/// What Stop on a row did: stopped only its Add, which was waiting its turn (`waiting`); stopped the running Add and every Add waiting
/// (`all`), so that add.js must be asked to stop; or nothing, for a run that has ended or was never chosen.
enum AddStop: Equatable {
    case waiting, all, none
}

/// The Adds she has chosen and their rows (design 5.9): one `add.js add` runs at a time (a second would end 3 for adding.lock), and
/// each Add chosen while one runs waits its turn. Each Add is a run, numbered from 1 in the order chosen, and its rows carry its
/// number, since two runs' rows can have the same index. This holds only the arithmetic; the window holds one, starts a client for
/// each run it hands back, and gives it add.js's events and ends. studio-check's adding-queue runs it.
struct AddingQueue {
    /// Every run's rows, made at once when Add is chosen.
    private(set) var rows: [AddingRow] = []
    /// The runs waiting their turn, in the order chosen, each with its request.
    private(set) var queued: [(run: Int, request: String)] = []
    /// The run add.js add is running now, or nil.
    private(set) var running: Int?
    /// How many Adds have been chosen.
    private(set) var runs = 0
    /// The events the running run has sent, which the log's code is made of.
    private(set) var events: [AddEvent] = []
    /// Whether she asked the running run to stop (stopAll), so that its end with no done says "Stopped." truly.
    private(set) var stopAsked = false

    /// Whether add.js add runs, or a run waits its turn.
    var isAdding: Bool { running != nil || !queued.isEmpty }

    /// Add chosen on `sheet`, whose request is `request`: its rows come at once, under the rows of earlier runs that are still
    /// running or were added (a failed or stopped one goes now). Gives back the run to start now and its request, or nil when a run is
    /// under way and this one waits.
    mutating func chose(_ sheet: AddSheet, request: String) -> (run: Int, request: String)? {
        runs += 1
        let run = runs
        let made = addingRows(sheet).map { row -> AddingRow in
            var numbered = row
            numbered.run = run
            return numbered
        }
        rows = rows.filter { $0.running || $0.addedAt != nil } + made
        if isAdding {
            queued.append((run: run, request: request))
            return nil
        }
        begin(run)
        return (run: run, request: request)
    }

    /// One of add.js's events, for the running run's rows (addingAfter) at `now`. With no run under way, nothing changes.
    mutating func took(_ event: AddEvent, now: Double) {
        guard let running else { return }
        events.append(event)
        rows = changing(run: running) { addingAfter($0, event, now: now) }
    }

    /// The running run's add.js has ended with `status`: its rows still running end with addEndWords, and the first run waiting
    /// starts. Gives back the words for the foot (addEndWords' failure, when a row still ran and the words are not "Stopped."), and
    /// the run to start and its request, or nil when none waits.
    mutating func ended(status: Int32) -> (said: String?, next: (run: Int, request: String)?) {
        var said: String?
        if let running {
            let done = events.contains { if case .done = $0 { return true } else { return false } }
            let words = addEndWords(status: status, done: done, stopAsked: stopAsked)
            if words != LibraryWords.stopped && rows.contains(where: { $0.run == running && $0.running }) { said = words }
            rows = changing(run: running) { addingEnded($0, words: words) }
        }
        running = nil
        events = []
        stopAsked = false
        guard !queued.isEmpty else { return (said, nil) }
        let next = queued.removeFirst()
        begin(next.run)
        return (said, next)
    }

    /// The words of the Stop on `row` (Jason, 18 Dec 2026): Stop all adding on a row of the running run, Stop adding on a row of a
    /// run waiting its turn, and none on a row that has ended.
    func stopWords(_ row: AddingRow) -> String? {
        guard row.running else { return nil }
        if row.run == running { return LibraryWords.stopAll }
        return queued.contains { $0.run == row.run } ? LibraryWords.stopAdding : nil
    }

    /// Stop, on a row of run `run`: a run waiting its turn is dropped alone, and only its rows say "Stopped.", while the running run
    /// and the other waiting runs go on; the running run's Stop is stopAll. Gives back which it was, so that the window asks add.js
    /// to stop only for `all`.
    mutating func stop(run: Int) -> AddStop {
        if let at = queued.firstIndex(where: { $0.run == run }) {
            queued.remove(at: at)
            rows = changing(run: run) { addingEnded($0) }
            return .waiting
        }
        guard running == run else { return .none }
        stopAll()
        return .all
    }

    /// Stop all adding, or Stop and quit: the runs waiting their turn are dropped, and their rows say "Stopped."; the running run ends
    /// when its add.js does, and its rows say "Stopped." then, with done or without.
    mutating func stopAll() {
        for waiting in queued {
            rows = changing(run: waiting.run) { addingEnded($0) }
        }
        queued = []
        if running != nil { stopAsked = true }
    }

    /// The rows, but an added one once `list` holds its key, or a minute after it was added (addingShown).
    mutating func keepShown(list: LibraryList?, now: Double) {
        rows = addingShown(rows, list: list, now: now)
    }

    /// Run `run` is now running, with no events yet and no stop asked of it.
    private mutating func begin(_ run: Int) {
        running = run
        events = []
        stopAsked = false
    }

    /// The rows, with run `run`'s changed by `change`, which gives them back as many and in their order; every other row as it was.
    private func changing(run: Int, _ change: ([AddingRow]) -> [AddingRow]) -> [AddingRow] {
        let own = rows.filter { $0.run == run }
        let changed = change(own)
        guard changed.count == own.count else { return rows }
        var at = 0
        return rows.map { row in
            guard row.run == run else { return row }
            defer { at += 1 }
            return changed[at]
        }
    }
}

// MARK: Drops

/// What a drop holds: files, by their paths; only a promise of a file, which the window does not take; or nothing it can use.
enum DropKind: Equatable {
    case files([String])
    case promised
    case nothing
}

/// What a drop holds, from its file paths and its pasteboard types. Any path makes it files. Otherwise a type of `promiseTypes` (the
/// window passes AppKit's NSFilePromiseReceiver.readableDraggedTypes) makes it a promise. Anything else is nothing.
func dropKind(paths: [String], types: [String], promiseTypes: [String]) -> DropKind {
    if !paths.isEmpty { return .files(paths) }
    if types.contains(where: promiseTypes.contains) { return .promised }
    return .nothing
}

/// The drops that waited, to be looked at as one: each path once, where it first came.
func dropsFlushed(_ drops: [String]) -> [String] {
    var seen = Set<String>()
    return drops.filter { seen.insert($0).inserted }
}

/// Whether the window may look at a drop now: only on the library, with no sheet up, and, on the Mac Studio, once its checkout is
/// known, as `addCommand` needs. Until then, drops wait.
func dropReady(screen: Screen, onDevMac: Bool, checkout: String?, sheetOpen: Bool) -> Bool {
    guard screen == .library, !sheetOpen else { return false }
    return !onDevMac || checkout?.hasPrefix("/") == true
}

// MARK: Quitting

/// What a quit does while videos may be being added: go on as today, or ask first.
enum AddQuit {
    case go, ask
}

/// Whether a quit asks first: only while videos are being added.
func addQuit(adding: Bool) -> AddQuit { adding ? .ask : .go }

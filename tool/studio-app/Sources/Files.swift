// The jobs a row offers that only the app runs: Download, Keep in the cloud only, Copy to…, Move to Trash… and Delete from Dropbox…
// (library window design 5.11, plan L4b Tasks 7 and 12, plan L4c Task 5). Here are the command and the request of each, the lines
// their scripts print, the look that makes the sheet the last two ask with, and what the foot says while one is under way. It imports
// only Foundation, so studio-check is compiled from it and node's tests drive it.
import Foundation

/// One job a row offers, named as library.js FILES_JOBS names it. This is the only place a job's script and verb are written.
enum FilesJob: String {
    case download, online, copyOriginal = "copy-original", copyFinal = "copy-final", trash, dropdelete

    /// The script of Studio's tool folder that does it.
    var script: String {
        switch self {
        case .download, .online: return "cloud.js"
        case .copyOriginal, .copyFinal: return "copyout.js"
        case .trash: return "trash.js"
        case .dropdelete: return "dropdelete.js"
        }
    }

    /// The script's one word.
    var verb: String {
        switch self {
        case .download: return "down"
        case .online: return "online"
        case .copyOriginal, .copyFinal: return "copy"
        case .trash, .dropdelete: return "take"
        }
    }

    /// What a copy copies, "original" or "final", as copyout.js names it; nil for a job that copies nothing.
    var what: String? {
        switch self {
        case .copyOriginal: return "original"
        case .copyFinal: return "final"
        case .download, .online, .trash, .dropdelete: return nil
        }
    }

    /// Whether the window asks for a folder before it runs.
    var needsFolder: Bool { what != nil }

    /// Whether its script hears a Stop. Keep in the cloud only does not: it waits on Dropbox in one call, and hears nothing meanwhile.
    /// Nor does a move to the Trash or a delete once it has begun: each is soon over, so no Stop is offered for it.
    var hearsStop: Bool { self != .online && !looksFirst }

    /// Whether the window asks its script what it would do first, shows that in the sheet, and runs it only on the sheet's button: Move
    /// to Trash… and Delete from Dropbox….
    var looksFirst: Bool { self == .trash || self == .dropdelete }
}

/// Whether the app's quit waits for `job` to end rather than asks it to stop: a move to the Trash or a delete, which is soon over.
func quitWaits(for job: FilesJob) -> Bool { job.looksFirst }

/// The longest `job` may be waited for, in seconds: the look of a move to the Trash or a delete, and the quit that waits for its take. A look
/// that never answers, on a drive that slept or Dropbox not answering, would else hold the button and the drops for good, and a take the
/// quit. A take that never answers while the app stays open is not given up. Nil for every other job, which may rightly take long.
func filesLimit(for job: FilesJob) -> Double? { job.looksFirst ? 120 : nil }

/// Whether a files job, or a look, may start: only while no job runs, no look runs and no sheet is up, so that no sheet
/// ever opens over a job.
func filesMayStart(running: Bool, looking: Bool, sheet: Bool) -> Bool { !running && !looking && !sheet }

/// The command line of `job`'s script and verb, routed as edit.js is (`studioScript`): on the Mac Studio, the checkout's script once the
/// checkout is known, and nothing before; on any other Mac, the app's own.
func filesCommand(app: String, dev: Bool, checkout: String?, job: FilesJob) -> Command? {
    studioScript(app: app, dev: dev, checkout: checkout, script: job.script, arguments: [job.verb])
}

/// The one line `job`'s script reads: the video's id, and for a copy what to copy and the folder `to` she chose. Nil for an id that is
/// not one, or for a copy with no whole path of a folder. For a job that looks first it is what `look` reads; `take` reads takeRequest's.
func filesRequest(job: FilesJob, id: String, to: String?) -> String? {
    guard isWord(id) else { return nil }
    var request = ["id": id]
    if let what = job.what {
        guard let to, to.hasPrefix("/") else { return nil }
        request["what"] = what
        request["to"] = to
    }
    guard let data = try? JSONSerialization.data(withJSONObject: request, options: [.sortedKeys, .withoutEscapingSlashes]) else { return nil }
    return String(decoding: data, as: UTF8.self)
}

/// One line a files script prints: a step, or how it ended.
enum FilesLine: Equatable {
    case progress(String)
    case done(ok: Bool, code: String, words: String)
}

/// What a line of app-only.js's is, or nil for one that is neither: garbled, empty, of another version, or with no words. An end's code
/// is taken only as a plain word of small letters and dashes, since the log prints it.
func readFilesLine(_ line: String) -> FilesLine? {
    guard let object = objectOf(line) else { return nil }
    let f = LineFields(object: object)
    guard f.int("files") == 1, let words = f.string("words"), !words.isEmpty else { return nil }
    switch f.string("event") {
    case "progress":
        return .progress(words)
    case "done":
        guard let ok = f.bool("ok"), let code = f.string("code"), isCode(code) else { return nil }
        return .done(ok: ok, code: code, words: words)
    default:
        return nil
    }
}

// MARK: The look and its sheet: Move to Trash… and Delete from Dropbox…

/// The command line of `job`'s look, which says what of a video the job would take, routed as the jobs are (filesCommand). Nil for a
/// job with no look.
func filesLookCommand(app: String, dev: Bool, checkout: String?, job: FilesJob) -> Command? {
    guard job.looksFirst else { return nil }
    return studioScript(app: app, dev: dev, checkout: checkout, script: job.script, arguments: ["look"])
}

/// What a look said (trash.js look, dropdelete.js look): the sheet's words, and the keys of what would go, which the window never shows
/// and sends back to take.
struct SheetLook: Equatable {
    let title: String
    /// What the job would take, a line each.
    let list: [String]
    let stays: String
    /// What she should know before she chooses the button, when there is something.
    let warning: String?
    let button: String
    let keys: [String]
}

/// The sheet of one video's look: the video's id, the job that asked, and what was said of it.
struct FilesSheet: Equatable {
    let id: String
    let job: FilesJob
    let look: SheetLook
}

/// The sheet `line`, a look's answer, makes; nil for one of another version or that lacks any of the words the sheet shows or the keys
/// take needs.
func readSheetLook(_ line: String) -> SheetLook? {
    guard let object = objectOf(line) else { return nil }
    let f = LineFields(object: object)
    guard f.int("files") == 1,
        let title = f.string("title"), !title.isEmpty,
        let list = object["list"] as? [String], !list.isEmpty, list.allSatisfy({ !$0.isEmpty }),
        let stays = f.string("stays"), !stays.isEmpty,
        let button = f.string("button"), !button.isEmpty,
        let keys = object["keys"] as? [String], !keys.isEmpty, keys.allSatisfy(isWord)
    else { return nil }
    return SheetLook(title: title, list: list, stays: stays, warning: f.string("warning"), button: button, keys: keys)
}

/// What follows a look: its sheet, or the words for the foot.
enum SheetOutcome: Equatable {
    case sheet(SheetLook)
    case say(String)
}

/// The sheet of `line`, the look's one line, or its refusal's words; that it didn't finish when the script said nothing it can read.
func sheetOutcome(_ line: String?) -> SheetOutcome {
    guard let line else { return .say(LibraryWords.filesFailed) }
    if let look = readSheetLook(line) { return .sheet(look) }
    if let object = objectOf(line), LineFields(object: object).int("files") == 1,
        let error = object["error"] as? [String: Any], let words = LineFields(object: error).string("words"), !words.isEmpty {
        return .say(words)
    }
    return .say(LibraryWords.filesFailed)
}

/// The one line a take reads: the video's id and the keys its look gave. Nil for an id or a key that is not a plain word, or no keys.
func takeRequest(id: String, keys: [String]) -> String? {
    guard isWord(id), !keys.isEmpty, keys.allSatisfy(isWord) else { return nil }
    let request: [String: Any] = ["id": id, "keys": keys]
    guard let data = try? JSONSerialization.data(withJSONObject: request, options: [.sortedKeys, .withoutEscapingSlashes]) else { return nil }
    return String(decoding: data, as: UTF8.self)
}

private func isCode(_ code: String) -> Bool {
    !code.isEmpty && code.unicodeScalars.allSatisfy { ("a"..."z").contains($0) || $0 == "-" }
}

/// The one files job under way: the foot's words while it runs, whether it may still be stopped, and what is said when it ends. One runs
/// at a time, so it is not queued as adds are.
struct FilesRun {
    let job: FilesJob
    /// The words of the last step it said, or nil before any.
    private(set) var progress: String?
    private var stopped = false
    private var last: (code: String, words: String)?

    init(job: FilesJob) { self.job = job }

    /// Takes a line the script printed. Nothing after its last line is taken.
    mutating func took(_ line: String) {
        guard last == nil else { return }
        switch readFilesLine(line) {
        case .progress(let words): progress = words
        case .done(_, let code, let words): last = (code, words)
        case nil: break
        }
    }

    /// Whether the foot offers Stop: for a job that hears one, until she has chosen it or the script has said how it ended.
    var offersStop: Bool { job.hearsStop && !stopped && last == nil }

    /// She chose Stop. False when there was nothing to stop.
    mutating func stop() -> Bool {
        guard offersStop else { return false }
        stopped = true
        return true
    }

    /// What the foot says once the script has ended: its last line's words, or, with none, that it didn't finish.
    var endWords: String { last?.words ?? LibraryWords.filesFailed }

    /// The code the log gives: the last line's, or "none".
    var code: String { last?.code ?? "none" }
}

/// The lines buttons of widths `widths` go onto, `spacing` apart, in a pane `width` wide: each line as its indexes, in order. One wider
/// than the pane has a line to itself. Half a point over is no new line, so that a width worked out from the same buttons fits them.
func wrappedRows(_ widths: [Double], spacing: Double, width: Double) -> [[Int]] {
    var lines: [[Int]] = []
    var used = 0.0
    for (at, one) in widths.enumerated() {
        if !lines.isEmpty && used + spacing + one <= width + 0.5 {
            lines[lines.count - 1].append(at)
            used += spacing + one
        } else {
            lines.append([at])
            used = one
        }
    }
    return lines
}

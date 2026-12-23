// The jobs a file's row offers that only the app runs: Download, Keep in the cloud only and Copy to… (library window design 5.11, plan
// L4b Task 7). Here are the command and the request of each, the lines their scripts print, and what the foot says while one is under
// way. It imports only Foundation, so studio-check is compiled from it and node's tests drive it.
import Foundation

/// One job a file's row offers, named as library.js FILES_JOBS names it. This is the only place a job's script and verb are written.
enum FilesJob: String {
    case download, online, copyOriginal = "copy-original", copyFinal = "copy-final"

    /// The script of Studio's tool folder that does it.
    var script: String {
        switch self {
        case .download, .online: return "cloud.js"
        case .copyOriginal, .copyFinal: return "copyout.js"
        }
    }

    /// The script's one word.
    var verb: String {
        switch self {
        case .download: return "down"
        case .online: return "online"
        case .copyOriginal, .copyFinal: return "copy"
        }
    }

    /// What a copy copies, "original" or "final", as copyout.js names it; nil for a job that copies nothing.
    var what: String? {
        switch self {
        case .copyOriginal: return "original"
        case .copyFinal: return "final"
        case .download, .online: return nil
        }
    }

    /// Whether the window asks for a folder before it runs.
    var needsFolder: Bool { what != nil }

    /// Whether its script hears a Stop. Keep in the cloud only does not: it waits on Dropbox in one call, and hears nothing meanwhile.
    var hearsStop: Bool { self != .online }
}

/// The command line of `job`'s script and verb, routed as edit.js is (`studioScript`): on the Mac Studio, the checkout's script once the
/// checkout is known, and nothing before; on any other Mac, the app's own.
func filesCommand(app: String, dev: Bool, checkout: String?, job: FilesJob) -> Command? {
    studioScript(app: app, dev: dev, checkout: checkout, script: job.script, arguments: [job.verb])
}

/// The one line `job`'s script reads: the video's id, and for a copy what to copy and the folder `to` she chose. Nil for an id that is
/// not one, or for a copy with no whole path of a folder.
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

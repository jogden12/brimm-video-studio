// The take-over: the decisions of the windowless program that get-studio.sh starts with --take-over, as a launchd job of its own, so that
// this copy takes the place of the Mac's older ones. It reads the words it was started with, gives take-over.js each phase's words and
// reads the one line each phase prints, and decides how long it waits for the app's other copies to quit, which of them it asks, and
// when the wait writes the update marker. take-over.js, run with this copy's own node, makes every other decision and does all the file
// work; this file writes none. It imports only Foundation, so studio-check is compiled from it.
import Foundation

/// What the take-over's words ask for: whether the Mac is to take early releases from now on.
struct TakeOverWords: Equatable {
    let early: Bool
}

/// The take-over's words, those after `--take-over`: none, or exactly `--updates early`, which the line for an early Mac carries. Nil
/// for anything else, such as `--updates proven` or a word it does not know.
func takeOverWords(_ rest: [String]) -> TakeOverWords? {
    switch rest {
    case []: return TakeOverWords(early: false)
    case ["--updates", "early"]: return TakeOverWords(early: true)
    default: return nil
    }
}

/// The words take-over.js is given for `phase`, may, begin or swap: the phase; this program's process number, in whose name take-over.js
/// holds the one-run lock from begin on; for the swap, how the wait for the other copies ended (`quit`) and when the half hour is up
/// (`until`, in milliseconds since 1970), added only when both are given; and last `--updates early` for an early Mac.
func takeOverPhase(_ phase: String, words: TakeOverWords, holder: Int32, quit: String? = nil, until: Int64? = nil) -> [String] {
    var said = [phase, "--holder", "\(holder)"]
    if let quit, let until { said += ["--quit", quit, "--until", "\(until)"] }
    if words.early { said += ["--updates", "early"] }
    return said
}

/// take-over.js's command line, from inside the app (toolCommand): the app's node with the app's take-over.js and then `arguments`.
/// Nil where the engine's own command line is nil, for an app that is not absolute or holds a colon.
func takeOverCommand(app: String, arguments: [String]) -> Command? {
    toolCommand(app: app, script: "take-over.js", arguments: arguments)
}

/// What take-over.js's line says comes next: begin, after may; the swap, after begin, with when the half hour is up in milliseconds
/// since 1970; or the end, once a phase has written its result.
enum TakeOverNext: Equatable {
    case begin, swap(until: Int64), end
}

/// `value` as a whole number: a JSON number from 0 up with no fractional part that fits in 64 bits. JSONSerialization gives true and
/// false as numbers too, which would read as 1 and 0, so they are told apart by their type and refused.
private func wholeNumber(_ value: Any?) -> Int64? {
    guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(), let whole = value as? Int64, whole >= 0 else {
        return nil
    }
    return whole
}

/// What take-over.js's line in `out` says: its last line that is not blank, read as a JSON object (lastJSONObject) that is exactly
/// {"next":"begin"}, {"next":"end"} or {"next":"swap","until":<whole number>}. Nil for anything else, such as a log line last, a key
/// or a next it does not know, or an until with a fraction, in quotes, below 0, or true.
func takeOverNext(_ out: String) -> TakeOverNext? {
    guard let object = lastJSONObject(out), let next = object["next"] as? String else { return nil }
    let keys = Set(object.keys)
    switch next {
    case "begin" where keys == ["next"]: return .begin
    case "end" where keys == ["next"]: return .end
    case "swap" where keys == ["next", "until"]: return wholeNumber(object["until"]).map { TakeOverNext.swap(until: $0) }
    default: return nil
    }
}

/// What the wait for the app's other copies to quit does next: end, no other copy running; wait another turn; or give up, the half hour
/// being up with a copy still open.
enum QuitAct: Equatable {
    case done, wait, gaveUp
}

/// What follows a look at the app's running copies at `now`: done when no other copy runs (`others` false), else given up once `now`
/// has reached `until`, the end of the half hour that began with begin, else another turn. Times are in milliseconds since 1970, as
/// take-over.js gives them.
func quitAct(others: Bool, now: Int64, until: Int64) -> QuitAct {
    if !others { return .done }
    return now >= until ? .gaveUp : .wait
}

/// Whether the wait for the other copies writes the update marker at a turn at `now`, having last written it at `lastMarked` (nil
/// before its first write), both in seconds on the wall clock. take-over.js is not running meanwhile, so the wait keeps the marker
/// written: at the first turn, since when begin last wrote it is not known here, and then once updateMarkEvery seconds have passed,
/// forward or back, so that a sleep or a clock set back writes it at once.
func takeOverMarkDue(lastMarked: Double?, now: Double) -> Bool {
    guard let lastMarked else { return true }
    return abs(now - lastMarked) >= updateMarkEvery
}

/// The copies to ask to quit at a turn: the process numbers in `running`, in their order, that are neither `me` nor in `asked`, the
/// copies asked already. So each copy is asked once, and a copy opened since the last turn is asked at the next.
func toAsk(running: [Int32], me: Int32, asked: Set<Int32>) -> [Int32] {
    running.filter { $0 != me && !asked.contains($0) }
}

// Upkeep: the decisions of the windowless run that launchd starts with --upkeep. It reads upkeep.js's one line, which says whether to
// start the updater, and what follows when that line cannot be read; it decides what follows each thing the updater says, when its
// cycle is given up, when the update is handed over to be installed, and when the window waits for an update under way. node makes
// every other decision and writes every file; this file writes none. It imports only Foundation and names no type of the updater's
// own framework, so studio-check is compiled from it.
import Foundation

/// What the window says when it is opened while upkeep is updating the app.
let updatingNotice = "BRIMM Video Studio is updating itself. Open it again in a minute."

/// Upkeep's times, in seconds: the longest the wait for an idle Mac lasts, the longest the updater's cycle lasts before it unpacks,
/// the longest an unpacking lasts before the update is handed over, how long the note stays fresh, how long the marker stays live,
/// and the gap between two writes of the marker that means the Mac slept. The three limits count time the Mac is awake; the gap is
/// the wall clock's, which goes on while the Mac sleeps.
let upkeepIdleLimit = 600.0
let upkeepUpdateLimit = 1800.0
let upkeepUnpackLimit = 600.0
let upkeepNoteFresh = 300.0
let upkeepMarkerLive = 120.0
let upkeepSleptAfter = 60.0

/// What upkeep.js's line says comes next: nothing, another run soon, or an update for a Mac whose updates are the word given.
enum UpkeepNext: Equatable {
    case none, again, update(String)
}

/// What upkeep.js's line in `out` says: its last line that is not blank, read as a JSON object with exactly the keys `next` (none,
/// again or update) and `updates` (early or proven). Nil for anything else, such as a log line last or a word it does not know.
func upkeepNext(_ out: String) -> UpkeepNext? {
    let lines = out.split(separator: "\n", omittingEmptySubsequences: false).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
    guard let line = lines.last(where: { !$0.isEmpty }),
        let object = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any],
        Set(object.keys) == ["next", "updates"],
        let next = object["next"] as? String,
        let updates = object["updates"] as? String,
        ["early", "proven"].contains(updates)
    else { return nil }
    switch next {
    case "none": return UpkeepNext.none
    case "again": return .again
    case "update": return .update(updates)
    default: return nil
    }
}

/// upkeep.js's command line, from inside the app: the app's node with the app's upkeep.js and then `words`. Nil where the engine's own
/// command line is nil, for an app that is not absolute or holds a colon.
func upkeepCommand(app: String, words: [String]) -> Command? {
    guard engineCommand(run: .status, app: app) != nil else { return nil }
    let node = (toolsFolder(app: app) as NSString).appendingPathComponent("node")
    let upkeep = (((studioFolder(app: app) as NSString).appendingPathComponent("tool")) as NSString).appendingPathComponent("upkeep.js")
    return Command(program: node, arguments: [upkeep] + words)
}

/// Runs the plain upkeep.js through `run` and reads its line: what comes next, and what it said on stderr. Where there is no command
/// line or its line will not do, `unread` says what comes next, asked only then: nothing, unless upkeep gives it the note's rule.
func upkeepLine(
    app: String, run: (Command) -> (status: Int32, out: String, err: String), unread: () -> UpkeepNext = { UpkeepNext.none }
) -> (next: UpkeepNext, err: String) {
    guard let command = upkeepCommand(app: app, words: []) else { return (next: unread(), err: "") }
    let ran = run(command)
    return (next: upkeepNext(ran.out) ?? unread(), err: ran.err)
}

/// What comes next when upkeep.js could not be run or its line will not do, given the note's age in seconds (nil where there is no
/// note). While the note is fresh, another run soon: launchd starts upkeep again the moment it hands an update over, and that start
/// can fall between the installer's two renames, when the bundle's node is not there. Otherwise nothing, as before.
func noLineNext(noteAge: Double?) -> UpkeepNext {
    guard let noteAge, -upkeepNoteFresh < noteAge && noteAge < upkeepNoteFresh else { return UpkeepNext.none }
    return .again
}

/// Studio's support folder in `home`, which holds the settings, and the note and the marker beside them.
func supportFolder(home: String) -> String {
    (((home as NSString).appendingPathComponent("Library") as NSString).appendingPathComponent("Application Support") as NSString).appendingPathComponent("BRIMM Video")
}

/// The note upkeep.js leaves while upkeep hands an update over.
func upkeepNoteFile(home: String) -> String { (supportFolder(home: home) as NSString).appendingPathComponent("upkeep-note.json") }

/// The marker busy.js keeps while an update is under way.
func updatingMarkerFile(home: String) -> String { (supportFolder(home: home) as NSString).appendingPathComponent("updating.json") }

/// Whether the window waits instead of opening: only when there is a note and either the note is fresh or the marker is live. A note
/// left by a run that died, or a marker that lapsed, never keeps it shut. Ages are in seconds, nil where there is no such file.
func windowWaits(noteAge: Double?, markerAge: Double?) -> Bool {
    guard let noteAge else { return false }
    if -upkeepNoteFresh < noteAge && noteAge < upkeepNoteFresh { return true }
    guard let markerAge else { return false }
    return -upkeepMarkerLive <= markerAge && markerAge < upkeepMarkerLive
}

/// Whether the Mac slept between the marker's write at `lastMarked` and `now`, both on the wall clock.
func slept(lastMarked: Double, now: Double) -> Bool { now - lastMarked > upkeepSleptAfter }

/// Whether upkeep writes the marker at `now`: the first time (`lastMarked` nil), at once when the Mac `slept`, and whenever
/// updateMarkEvery seconds have passed since the last write at `lastMarked`. Both times count time the Mac is awake, which never
/// steps back, so a wall clock set back never stops the marker.
func upkeepMarkerDue(lastMarked: Double?, now: Double, slept: Bool) -> Bool {
    guard let lastMarked else { return true }
    return slept || now - lastMarked >= updateMarkEvery
}

/// Whether the wait for an idle Mac that began at `began` has lasted long enough by `now` to be given up.
func idleGaveUp(now: Double, began: Double) -> Bool { now - began >= upkeepIdleLimit }

/// Whether `pids`, the running copies of the app, hold any but `me`.
func otherCopies(_ pids: [Int32], me: Int32) -> Bool { pids.contains { $0 != me } }

/// What the updater said: it is unpacking, it will install the update at a quit, it is installing now, or its cycle ended, with no
/// update, with a failure, or with one that needs a person.
enum UpdaterSaid: Equatable {
    case unpacking, onQuit, installingNow
    case ended(noUpdate: Bool, failed: Bool, needsPerson: Bool)
}

/// What upkeep does next: keep waiting, hand the update over, end because the update is being installed, or end with an outcome's code.
enum UpkeepAct: Equatable {
    case keepWaiting, handOver, endInstalling
    case end(String)
}

/// The outcome's code for a cycle that ended: needs-person, else none for no update or no failure, else download.
func endedCode(noUpdate: Bool, failed: Bool, needsPerson: Bool) -> String {
    if needsPerson { return "needs-person" }
    if noUpdate || !failed { return "none" }
    return "download"
}

/// What follows `said`. An update to install at a quit is handed over; one being installed now ends the run, whether or not it is
/// being handed over, since the bundle is being swapped; a cycle that ends while the update is being handed over is waited past. A
/// cycle that ends with no error, an update found and nobody needed, once unpacking began (`unpackingBegan`), left an update that
/// waits for the quit, so it is handed over too: the hand-over then never depends on whether the updater says it will install at the
/// quit before or after it says its cycle ended, and ending with 0 there would take the marker away with an install about to land.
/// A cycle in which the driver was asked to show the update, as when its install needs a password, is recorded needs-person and
/// ended, never handed over, unpacking begun or not: its installer never started, so nothing waits for the quit.
func afterUpdater(_ said: UpdaterSaid, handingOver: Bool, unpackingBegan: Bool) -> UpkeepAct {
    switch said {
    case .unpacking: return .keepWaiting
    case .onQuit: return .handOver
    case .installingNow: return .endInstalling
    case .ended(let noUpdate, let failed, let needsPerson):
        if handingOver { return .keepWaiting }
        if unpackingBegan && !noUpdate && !failed && !needsPerson { return .handOver }
        return .end(endedCode(noUpdate: noUpdate, failed: failed, needsPerson: needsPerson))
    }
}

/// When the unpacking the limit counts from began, once the updater has said `said` at `now`, `since` being when it began before (nil
/// until the updater first says it is unpacking). Each time it says so, the limit counts from then: a delta that will not apply is
/// unpacked, fails, and the full update is downloaded and unpacked in its place, and its unpacking starts the ten minutes again.
func unpackingAfter(_ said: UpdaterSaid, since: Double?, now: Double) -> Double? { said == .unpacking ? now : since }

/// What the clock decides at `now` for a cycle that began at `began`. Once unpacking has begun, at `unpackingSince`, the update is
/// handed over when the unpacking has lasted its limit; before then the cycle ends with timeout when it has lasted its own. Nil until
/// either.
func timeUp(now: Double, began: Double, unpackingSince: Double?) -> UpkeepAct? {
    if let unpackingSince { return now - unpackingSince >= upkeepUnpackLimit ? .handOver : nil }
    return now - began >= upkeepUpdateLimit ? .end("timeout") : nil
}

/// The windowless update's one decision to end. The updater's calls can arrive inside a program upkeep runs on the main thread, while
/// an outcome is still being written, so the end is marked decided before anything of it runs; once it is decided no other act is
/// taken, no second outcome is ever written, and "ended" is never sent twice.
struct UpkeepDecision {
    /// Whether the run's end is decided.
    private(set) var decided = false

    /// Whether `act` may be acted on: every act until the end is decided, and none after it. An act that ends the run, an end with an
    /// outcome's code or the end while an update is being installed, decides it here, before it is acted on.
    mutating func take(_ act: UpkeepAct) -> Bool {
        switch act {
        case .end, .endInstalling: return takeEnd()
        case .keepWaiting, .handOver: return !decided
        }
    }

    /// Whether the run may end now, as the hand-over's end does: only once, and this decides it.
    mutating func takeEnd() -> Bool {
        guard !decided else { return false }
        decided = true
        return true
    }
}

/// Whether the hand-over goes: on the gate's go, the second idle answer, with no other copy of the app running.
func handOverGoes(_ gate: GateNext, otherCopy: Bool) -> Bool { gate == .go && !otherCopy }

/// Whether the window app may ask the updater to look: never in the background, which is upkeep's alone.
func windowMayCheck(inBackground: Bool) -> Bool { !inBackground }

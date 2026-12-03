// TakeOverMain: the program's run when get-studio.sh starts this copy with --take-over, so that it takes the place of the Mac's older
// copies. macOS lets an app replace another app signed by the same team, as the app's own updater has replaced it on these Macs, while
// Terminal would need a person's leave (App Management). So the new copy does the replacing: this program is that copy, which
// get-studio.sh starts as a launchd job of its own, so that macOS takes it for a process of its own and not for Terminal's child.
// take-over.js, run with this copy's own node, makes every decision and does all the file work, in three phases: may, begin and swap.
// This program runs them in turn and, between them, only asks the app's other running copies to quit, as a person's Quit does, and
// waits for them. It never ends a copy by force, which would cut an installer halfway. may comes first because it only reads: a line
// it refuses, on a development Mac, for a step down or for a copy signed otherwise, ends there, before any window is asked to close.
// The copies are asked after may and before begin, since a window at a setup question holds the one-run lock and, asked to quit,
// cancels its run and quits within five seconds, so that begin can take the lock; and again at each turn of the wait after begin, so
// that a copy opened since is asked once too. A copy opened while begin waits, whose own setup or Repair then takes the lock, is asked
// only once begin ends, and begin gives up at the half hour. From begin on, take-over.js holds the lock in this program's name, and
// while the copies are waited for, with no take-over.js running, this program keeps the update marker written. It is a plain program
// with a run loop and no application object: AppKit is imported only to see the app's other running copies and to ask them to quit.
// runTakeOver gives the program's status, and main.swift ends the program with it; but a phase that a signal came to is ended in
// runToEnd (in Uninstall.swift), once node has ended, with node's status, so that no later phase is started.
import AppKit
import Foundation

/// Asks the app's other running copies to quit, each once. It reads the running copies afresh, asks each that toAsk names, which
/// leaves out this program and the copies in `asked`, as a person's Quit asks, and adds it to `asked`. It gives the process numbers
/// it read. A copy is only ever asked: a window at a setup question cancels its run and quits within five seconds (quitRule,
/// cancelWaitLimit), and a copy whose installer runs quits once its installer has finished, which an end by force would cut halfway.
func askOthers(asked: inout Set<Int32>) -> [Int32] {
    let running = NSRunningApplication.runningApplications(withBundleIdentifier: "com.thebrimm.video-studio")
    let pids = running.map { $0.processIdentifier }
    let asking = toAsk(running: pids, me: getpid(), asked: asked)
    for copy in running where asking.contains(copy.processIdentifier) {
        // Whether the ask could be sent is not minded: the wait reads the running copies again at each turn.
        _ = copy.terminate()
        asked.insert(copy.processIdentifier)
    }
    return pids
}

/// The take-over's run, for the app at `app` started with --take-over and then `rest`. It gives 2, having run nothing, for words it
/// does not know; 0 when may or begin says the take-over has ended, or when the swap ends with 0; and 1 otherwise: a phase that could
/// not be started or ended with another status, or a line from may or begin that will not do or names a phase out of turn. Each phase
/// is given this program's process number, in whose name take-over.js holds the one-run lock from begin on.
func runTakeOver(app: String, rest: [String]) -> Int32 {
    guard let words = takeOverWords(rest) else { return 2 }
    let environment = ProcessInfo.processInfo.environment
    let me = getpid()
    var asked = Set<Int32>()

    /// take-over.js run with `arguments` to its end, its stderr passed on to the job's log: its status and its stdout, or nil where
    /// its command line is nil, for an app that is not absolute or holds a colon. It has no limit: begin may wait half an hour for a
    /// free Mac, and a limit would end node in the middle of a swap. The signals launchd sends, at a log-out or a restart, are passed
    /// on to it (runToEnd's passingOn), and a run so told ends the program with node's status, starting no later phase: get-studio.sh
    /// boots this job out only once it has ended, and neither the finish nor the installer touches it.
    func takeOver(_ arguments: [String]) -> (status: Int32, out: String)? {
        guard let command = takeOverCommand(app: app, arguments: arguments) else { return nil }
        let ran = runToEnd(command, environment: environment, passingOn: true)
        if !ran.err.isEmpty { try? FileHandle.standardError.write(contentsOf: Data(ran.err.utf8)) }
        return (status: ran.status, out: ran.out)
    }

    // 1: may, which only reads. A line it refuses ends here, before any copy is asked to quit.
    guard let may = takeOver(takeOverPhase("may", words: words, holder: me)), may.status == 0 else { return 1 }
    switch takeOverNext(may.out) {
    case .begin: break
    case .end: return 0
    case .swap, nil: return 1
    }

    // 2: the other copies asked to quit, so that a window at a setup question lets the one-run lock go before begin waits for it.
    _ = askOthers(asked: &asked)

    // 3: begin, which waits for a free Mac, writes the marker and takes the lock, and says when the half hour is up.
    guard let begin = takeOver(takeOverPhase("begin", words: words, holder: me)), begin.status == 0 else { return 1 }
    let until: Int64
    switch takeOverNext(begin.out) {
    case .swap(let end): until = end
    case .end: return 0
    case .begin, nil: return 1
    }

    // 4: the wait for the other copies to quit. The marker's command line and take-over.js's are nil for the same apps only, those
    // engineCommand refuses (not absolute, or holding a colon), and begin has just run with take-over.js's command line for this same
    // app, so the marker's is never nil here. Were it nil, the program would end with 1 and leave both to lapse by themselves: the
    // one-run lock is in this program's name, so the next run finds it stale once the program has ended, and the marker lapses two
    // minutes after begin wrote it.
    guard let marker = updatingCommands(app: app) else { return 1 }

    /// How the wait for the other copies ended: "done" once no other copy runs, or "open" once the half hour is up with one still
    /// running. take-over.js is not running meanwhile, so a turn writes the marker when takeOverMarkDue says: at the first turn, and
    /// then once thirty seconds have passed on the wall clock, forward or back. Each turn asks any copy opened since the last, and the
    /// next comes checkEvery seconds later, the main run loop turned meanwhile. A timer that does nothing keeps a source on it, so a
    /// turn waits instead of returning at once.
    func waitForCopies() -> String {
        let keep = Timer(timeInterval: checkEvery, repeats: true) { _ in }
        RunLoop.main.add(keep, forMode: .default)
        defer { keep.invalidate() }
        var lastMarked: Double?
        while true {
            if takeOverMarkDue(lastMarked: lastMarked, now: Date().timeIntervalSince1970) {
                _ = runToEnd(marker.begin, environment: environment, limit: lookLimit)
                lastMarked = Date().timeIntervalSince1970
            }
            let running = askOthers(asked: &asked)
            switch quitAct(others: otherCopies(running, me: me), now: Int64(Date().timeIntervalSince1970 * 1000), until: until) {
            case .done: return "done"
            case .gaveUp: return "open"
            case .wait: _ = RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: checkEvery))
            }
        }
    }
    let quit = waitForCopies()

    // 5: the swap, told how the wait ended and when the half hour is up.
    guard let swap = takeOver(takeOverPhase("swap", words: words, holder: me, quit: quit, until: until)) else { return 1 }
    return swap.status == 0 ? 0 : 1
}

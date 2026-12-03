// UpkeepMain: the program's run when launchd starts it with --upkeep, and the window's notice while an update is under way. It runs
// the plain upkeep.js and, only when its line says update, the windowless update of the design's section 6: it waits for an idle Mac,
// starts upkeep's updater, keeps the marker written, and hands the update over to be installed when the program ends. It is a plain
// program with a run loop and no application object; AppKit is imported only to see the app's other running copies. Every decision
// is asked of Upkeep.swift and Updates.swift, and every file is written by busy.js and upkeep.js, but for the note's time, which an
// install under way sets so the run after the swap reads the note as fresh. Each function gives the program's status, which main.swift
// ends the program with, and none ends it here; but a run of the plain upkeep.js that a signal came to is ended in runToEnd (in
// Uninstall.swift), once node has ended, with node's status, so that the windowless update is never started.
import AppKit
import Foundation

/// The age in seconds of the file at `path`, from its modification time, or nil when there is no such file.
private func modifiedAge(_ path: String) -> Double? {
    guard let modified = (try? FileManager.default.attributesOfItem(atPath: path))?[.modificationDate] as? Date else { return nil }
    return Date().timeIntervalSince(modified)
}

/// Upkeep's run: the plain upkeep.js, whose line says what comes next. Its stderr is passed on to upkeep's log. Nothing gives 0,
/// another run soon gives 75, and an update goes on to the windowless update. Where upkeep.js could not be run or its line will not
/// do, noLineNext decides from the note's age, read then. The plain upkeep.js has no time limit, since it may carry the engine's whole
/// update and Studio Check; a limit would end node, and an engine whose input closes takes it as a cancel. The signals launchd sends
/// are passed on to it (runToEnd's passingOn), so that its own handler stops Reel Kit's chore and lets the locks go; a run so told
/// ends the program with node's status, and the windowless update is never started. Nothing boots out or signals this job from
/// inside its own update: the installer, given --from-upkeep, leaves it loaded as it is.
func runUpkeep(app: String) -> Int32 {
    let home = FileManager.default.homeDirectoryForCurrentUser.path
    let line = upkeepLine(
        app: app,
        run: { command in runToEnd(command, environment: ProcessInfo.processInfo.environment, passingOn: true) },
        unread: { noLineNext(noteAge: modifiedAge(upkeepNoteFile(home: home))) })
    if !line.err.isEmpty { try? FileHandle.standardError.write(contentsOf: Data(line.err.utf8)) }
    switch line.next {
    case .none:
        return 0
    case .again:
        return 75
    case .update(let word):
        return runSilentUpdate(app: app, updates: word)
    }
}

/// The windowless update, for a Mac whose updates are `updates`. It ends with 0 when there is nothing to install, with 75 once the
/// update is handed over or is being installed, and turns the main run loop in its default mode until one of those is decided.
/// Each program it runs here is a short one, given lookLimit; it runs them on the main thread, since there is no window to keep.
func runSilentUpdate(app: String, updates: String) -> Int32 {
    // The updater is never started unless the marker is live, so a run that could not write it starts nothing.
    guard let marker = updatingCommands(app: app) else { return 0 }
    let home = FileManager.default.homeDirectoryForCurrentUser.path
    let environment = ProcessInfo.processInfo.environment
    let me = getpid()

    /// The time the Mac has been awake, in seconds: ProcessInfo's systemUptime, which stops while the Mac sleeps and never steps
    /// back. Every limit here counts it, so a lid shut during a download adds nothing to the thirty minutes.
    func awake() -> Double { ProcessInfo.processInfo.systemUptime }

    /// The wall clock, in seconds, which goes on while the Mac sleeps. It is read only to see that the Mac slept between two writes
    /// of the marker, where it is what tells.
    func wall() -> Double { Date().timeIntervalSinceReferenceDate }

    /// Runs one short program, given lookLimit. A command line that is nil cannot be started and gives 127.
    func short(_ command: Command?) -> (status: Int32, out: String, err: String) {
        guard let command else { return (status: 127, out: "", err: "") }
        return runToEnd(command, environment: environment, limit: lookLimit)
    }

    /// upkeep.js with `words`: its status.
    func upkeep(_ words: [String]) -> Int32 { short(upkeepCommand(app: app, words: words)).status }

    /// Whether another copy of the app is running.
    func copies() -> Bool {
        let running = NSRunningApplication.runningApplications(withBundleIdentifier: "com.thebrimm.video-studio")
        return otherCopies(running.map { $0.processIdentifier }, me: me)
    }

    /// What busy.js idle-why's answer gives, `before` being whether the answer before it was idle.
    func idle(before: Bool) -> GateNext {
        let asked = short(uninstallCommands(app: app)[0])
        return gateNext(status: asked.status, out: asked.out, idleBefore: before)
    }

    // A timer that does nothing keeps a source on the run loop, so each turn waits its half second instead of returning at once.
    let keep = Timer(timeInterval: 0.5, repeats: true) { _ in }
    RunLoop.main.add(keep, forMode: .default)
    defer { keep.invalidate() }

    /// One turn of the main run loop, in which the updater's calls are answered.
    func turn() { _ = RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.5)) }

    /// When the marker was last written, on both clocks.
    var lastMarked: (awake: Double, wall: Double)?
    var idleBefore = false
    var lastAsked = -Double.infinity

    /// Writes the marker the first time, whenever updateMarkEvery seconds awake have passed, and at once after a sleep, which only
    /// the wall clock tells. A sleep starts the two-idle count again.
    func keepMarker() {
        let asleep = lastMarked.map { slept(lastMarked: $0.wall, now: wall()) } ?? false
        if asleep { idleBefore = false }
        guard upkeepMarkerDue(lastMarked: lastMarked?.awake, now: awake(), slept: asleep) else { return }
        _ = short(marker.begin)
        lastMarked = (awake: awake(), wall: wall())
    }

    // 1 and 2: another copy of the app ends the run before it begins, and after it, with the window's code.
    if copies() { return 0 }
    if upkeep(["begin"]) != 0 { return 0 }
    if copies() {
        _ = upkeep(["ended", "--code", "window"])
        return 0
    }

    // 3: two idle answers in a row, asked every checkEvery seconds, or the wait is given up.
    let waitBegan = awake()
    waiting: while true {
        keepMarker()
        if awake() - lastAsked >= checkEvery {
            lastAsked = awake()
            let next = idle(before: idleBefore)
            idleBefore = idleAfter(next, before: idleBefore)
            if next == .go { break waiting }
            if idleGaveUp(now: awake(), began: waitBegan) {
                _ = upkeep(["ended", "--code", "busy"])
                return 0
            }
        }
        turn()
    }

    // 4: the updater looks in the background, with the channels of this Mac's updates.
    let updater = SilentUpdater(channels: allowedChannels(updates: updates))
    if !updater.startUpdater() {
        _ = upkeep(["ended", "--code", "download"])
        return 0
    }

    var result: Int32?
    var handingOver = false
    var unpackingSince: Double?
    var decision = UpkeepDecision()

    /// What follows `act`: nothing yet, or the program's status, nil too for an act taken after the end was decided. The decision is
    /// marked taken before anything of the act runs: an updater's call that arrives inside the program run below, while waitUntilExit
    /// turns the run loop, is never taken as a second outcome, and "ended" is never sent twice. A hand-over starts the two-idle count
    /// afresh and asks at once: the design's step 6 asks twice more, and the idle answers of step 3, from before the download, are not
    /// counted again.
    func outcome(_ act: UpkeepAct) -> Int32? {
        guard decision.take(act) else { return nil }
        switch act {
        case .keepWaiting:
            return nil
        case .handOver:
            if !handingOver {
                handingOver = true
                idleBefore = false
                lastAsked = -Double.infinity
            }
            return nil
        case .end(let code):
            if code == "timeout" { updater.cancelDownload() }
            _ = upkeep(["ended", "--code", code])
            return 0
        case .endInstalling:
            try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: upkeepNoteFile(home: home))
            return 75
        }
    }

    // 5: each thing the updater says, and each turn's clock, decide what follows. Whether unpacking began is noted first, so a cycle
    // that ends with nothing wrong after it is handed over, whichever of the updater's two last calls comes first. The unpack limit
    // counts from the last time the updater said it was unpacking, so a full update unpacked after a delta failed has its ten minutes.
    updater.onSaid = { said in
        guard result == nil else { return }
        unpackingSince = unpackingAfter(said, since: unpackingSince, now: awake())
        if let status = outcome(afterUpdater(said, handingOver: handingOver, unpackingBegan: unpackingSince != nil)) { result = status }
    }
    updater.checkInBackground()
    let began = awake()
    // A result decided inside a program run here, the marker's or idle-why's, ends the loop at its top, and is never written over.
    while true {
        if let decided = result { return decided }
        keepMarker()
        if result != nil { continue }
        if !handingOver, let act = timeUp(now: awake(), began: began, unpackingSince: unpackingSince) {
            if let status = outcome(act) { result = status }
            continue
        }
        // 6: the hand-over goes on two idle answers in a row with no other copy running, however long that takes. Its end is decided
        // as an outcome's is, before handed runs, so an install under way decided during idle-why stops it, and it stops a later one.
        if handingOver && awake() - lastAsked >= checkEvery {
            lastAsked = awake()
            let next = idle(before: idleBefore)
            idleBefore = idleAfter(next, before: idleBefore)
            if handOverGoes(next, otherCopy: copies()), decision.takeEnd() {
                _ = upkeep(["handed"])
                return 75
            }
        }
        turn()
    }
}

/// Whether an update is under way, so the window shows the notice instead of opening: the ages of the note and the marker, from
/// their modification times, asked of windowWaits.
func updateUnderWay(home: String) -> Bool {
    windowWaits(noteAge: modifiedAge(upkeepNoteFile(home: home)), markerAge: modifiedAge(updatingMarkerFile(home: home)))
}

/// macOS's own notice that the app is updating itself. It needs no application object and does not wait for a click.
func showUpdatingNotice() {
    _ = CFUserNotificationDisplayNotice(0, kCFUserNotificationNoteAlertLevel, nil, nil, nil, appName as CFString, updatingNotice as CFString, "OK" as CFString)
}

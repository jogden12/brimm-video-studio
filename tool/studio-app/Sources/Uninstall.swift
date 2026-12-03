// Uninstall: the app asks busy.js whether this Mac is at work, and only when it is not runs install.sh --remove, which stops both
// launch agents and deletes their files and leaves the folders, the settings and the model. Its first ask, busy.js idle-why, ends at
// once while a setup, a repair, an update or Studio Check holds the one-run lock, so nothing is stopped then. It runs install.sh
// through run-lock.js, which waits only for a run that took the lock after that ask, and says so when one outlasts the wait. It
// imports only Foundation, so studio-check is compiled from it.
import Foundation

/// What Uninstall gave: the background job was removed, or a sentence to show.
enum Uninstalled: Equatable {
    case removed
    case notice(String)
}

/// What the window says when busy.js refused and said nothing.
let cannotTell = "BRIMM Video Studio could not tell whether it is at work, so nothing was stopped."

/// What the window says when install.sh --remove failed.
let notStopped = "BRIMM Video Studio could not stop its background job. Open it again and choose Repair."

/// Runs `command` with `environment` and gives its status and its whole output and error. Both are read at the same time, so a full
/// pipe never stops the program. A program that cannot be started gives 127, and one ended by a signal 128 and the signal. It blocks
/// until the program has ended, so the app never calls it on the main thread. The app's Uninstall and its move, and studio-check, all
/// use it. With a `limit`, in seconds, a program still running when it is up is sent TERM, and KILL three seconds later if it is
/// running still, so its status is then 143 or 137.
///
/// With `passingOn`, for the long node runs of upkeep's and the take-over's programs, the signals launchd sends are passed on to the
/// program as the agent passes them (SignalPasser): a child of Foundation's Process sits in a process group of its own, so launchd's
/// TERM at a log-out or a boot-out would otherwise reach this program alone, and node would be left running without its handler.
/// A run a signal came to ends this program once the child has ended, since the job was told to end: the child's error is first
/// written to this program's own (the job's log), as both callers write it, and the program then ends with the child's status, as the
/// agent does, so that nothing after the run is started. A signal that comes to a run whose child could not be started acts as it
/// would have with no passing on. The uninstall, the move, Studio Check and the short runs with a limit pass nothing on: each is
/// short, or the window's, and a signal ends the program at once, as before.
func runToEnd(_ command: Command, environment: [String: String], limit: Double? = nil, passingOn: Bool = false) -> (status: Int32, out: String, err: String) {
    let passer = passingOn ? SignalPasser() : nil
    let child = Process()
    child.executableURL = URL(fileURLWithPath: command.program)
    child.arguments = command.arguments
    child.environment = environment
    child.standardInput = FileHandle.nullDevice
    let out = Pipe()
    let err = Pipe()
    child.standardOutput = out
    child.standardError = err
    do {
        try child.run()
    } catch {
        if let first = passer?.end().first { raise(first) }
        return (status: 127, out: "", err: "")
    }
    passer?.started(child)
    if let limit {
        let id = child.processIdentifier
        DispatchQueue.global().asyncAfter(deadline: .now() + limit) {
            guard child.isRunning else { return }
            child.terminate()
            DispatchQueue.global().asyncAfter(deadline: .now() + 3) {
                if child.isRunning { kill(id, SIGKILL) }
            }
        }
    }
    var errors = Data()
    let group = DispatchGroup()
    group.enter()
    DispatchQueue.global().async {
        errors = err.fileHandleForReading.readDataToEndOfFile()
        group.leave()
    }
    let output = out.fileHandleForReading.readDataToEndOfFile()
    group.wait()
    child.waitUntilExit()
    let status = child.terminationReason == .uncaughtSignal ? 128 + child.terminationStatus : child.terminationStatus
    if let passer, !passer.end().isEmpty {
        if !errors.isEmpty { try? FileHandle.standardError.write(contentsOf: errors) }
        exit(status)
    }
    return (status: status, out: String(decoding: output, as: UTF8.self), err: String(decoding: errors, as: UTF8.self))
}

/// Uninstall's two command lines, both from inside the app: busy.js idle-why, then install.sh --remove, which takes neither
/// --tools nor --app, run by run-lock.js once no setup, repair or update is under way.
func uninstallCommands(app: String) -> [Command] {
    let tool = (studioFolder(app: app) as NSString).appendingPathComponent("tool")
    let node = (toolsFolder(app: app) as NSString).appendingPathComponent("node")
    return [
        Command(program: node, arguments: [(tool as NSString).appendingPathComponent("busy.js"), "idle-why"]),
        Command(program: node, arguments: [(tool as NSString).appendingPathComponent("run-lock.js"), "run", "/bin/zsh", (tool as NSString).appendingPathComponent("install.sh"), "--remove"]),
    ]
}

/// The first line of `text` with no blank around it, or nil when there is none. The move asks it too.
func firstLine(_ text: String) -> String? {
    let line = text.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: "\n", maxSplits: 1).first.map(String.init)
    let trimmed = line?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    return trimmed.isEmpty ? nil : trimmed
}

/// Uninstall for the app at `app`. A stand-in build (`fake`) runs nothing and gives .removed. Otherwise `run` starts busy.js
/// idle-why: any status but 0 gives its first line of stdout, else of stderr, else `cannotTell`, and nothing is stopped. Then it
/// starts install.sh --remove through run-lock.js: 0 gives .removed; 75, run-lock.js's word that it ran nothing (a setup, repair or
/// update that outlasted the wait, or anything else it says), gives run-lock.js's first line of stdout, else `notStopped`; anything
/// else `notStopped`. run-lock.js is started as the app's own child, never through a shell, so that a wait whose app has quit can see
/// its parent gone and run nothing.
func uninstall(app: String, fake: Bool, run: (Command) -> (status: Int32, out: String, err: String)) -> Uninstalled {
    if fake { return .removed }
    let commands = uninstallCommands(app: app)
    let asked = run(commands[0])
    if asked.status != 0 {
        return .notice(firstLine(asked.out) ?? firstLine(asked.err) ?? cannotTell)
    }
    let removed = run(commands[1])
    switch removed.status {
    case 0: return .removed
    case 75: return .notice(firstLine(removed.out) ?? notStopped)
    default: return .notice(notStopped)
    }
}

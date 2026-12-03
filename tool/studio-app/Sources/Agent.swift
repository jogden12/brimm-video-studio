// The background job: what the app does when launchd starts it with --agent. It starts the node the app carries on unedited.js as
// its child, passes on the signals launchd sends, and ends with node's status. It creates no NSApplication, shows nothing and reads
// no file. It imports only Foundation. Its passing on (SignalPasser) is shared with runToEnd, which upkeep's and the take-over's
// programs ask for it.
import Foundation

/// The signals passed on to node: launchd stops a job with TERM, and a Terminal sends INT and HUP.
let passedOn: [Int32] = [SIGTERM, SIGINT, SIGHUP]

/// Passes `passedOn` on to a child. A child of Foundation's Process sits in a process group of its own, so a signal launchd sends to
/// the job reaches this program alone: unless it is passed on, node is left running and never runs its handler. From `init`, each
/// signal is ignored by this program and watched on a queue of its own, so that none is lost and none ends the program before node
/// does; node starts with the default dispositions. A signal that comes before `started` is kept, and sent on as soon as it is
/// called. `end` gives each signal back the disposition it had and says which came; until it is called, each source holds the passer,
/// so a signal that comes late finds it still there. `child`, `kept` and `came` are read and changed on the queue only.
final class SignalPasser {
    private let queue = DispatchQueue(label: "com.thebrimm.video-studio.signals")
    private var child: Process?
    private var kept: [Int32] = []
    private var came: [Int32] = []
    private var sources: [DispatchSourceSignal] = []
    private var dispositions: [(number: Int32, was: sig_t?)] = []

    init() {
        for number in passedOn {
            dispositions.append((number: number, was: signal(number, SIG_IGN)))
            let source = DispatchSource.makeSignalSource(signal: number, queue: queue)
            source.setEventHandler {
                self.came.append(number)
                if let child = self.child {
                    if child.isRunning { kill(child.processIdentifier, number) }
                } else {
                    self.kept.append(number)
                }
            }
            source.resume()
            sources.append(source)
        }
    }

    /// Node has started as `child`: any signal kept is sent on now, and each later one as it comes.
    func started(_ child: Process) {
        queue.sync {
            self.child = child
            for number in kept where child.isRunning { kill(child.processIdentifier, number) }
            kept = []
        }
    }

    /// Gives each signal back the disposition it had, first, so that one that comes from then on acts as it would have, then stops
    /// watching, and gives the signals that came, in the order they came.
    func end() -> [Int32] {
        for (number, was) in dispositions { signal(number, was) }
        sources.forEach { $0.cancel() }
        return queue.sync { came }
    }
}

/// Runs node on unedited.js with `rest` and gives back node's status, or 128 plus the signal's number when a signal ended it. Node
/// has the app's own environment, unchanged, since launchd's plist sets PATH and unedited.js reads XPC_SERVICE_NAME, and the app's
/// own output and error, so its lines go to the log launchd names. It gives back 1, having said why on stderr, when node cannot be
/// started. The signals launchd sends are passed on to node (SignalPasser), and the job then ends with node's status.
func runAgent(rest: [String], app: String) -> Int32 {
    let command = agentCommand(rest: rest, app: app)
    let child = Process()
    child.executableURL = URL(fileURLWithPath: command.program)
    child.arguments = command.arguments
    let passer = SignalPasser()
    do {
        try child.run()
    } catch {
        // The error's own words usually end with a full stop, and the sentence gives its own.
        var words = error.localizedDescription
        while words.hasSuffix(".") { words.removeLast() }
        FileHandle.standardError.write(Data("BRIMM Video Studio could not start its background job: \(words).\n".utf8))
        return 1
    }
    passer.started(child)
    child.waitUntilExit()
    let status = child.terminationStatus
    return child.terminationReason == .uncaughtSignal ? 128 + status : status
}

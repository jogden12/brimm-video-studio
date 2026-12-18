// The engine's client: it starts the engine, reads its events as they come and sends it the answers. stdout is split at line feeds
// only, stderr is read and thrown away, and stdin stays open for the whole run, since closing it is a cancel. The process, its pipes
// and its one end are LineChild's. It imports only Foundation, so studio-check is compiled from it and node's tests drive it.
import Foundation

/// Starts one run of the engine and tells what it says. The callbacks come on the main queue, in the order the lines came, and onEnd
/// comes once, after the last of them, when the process has ended and its stdout has been read to its end. start, answer, back and
/// cancel are called on the main queue. An answer's text is sent and never kept. The client's own callbacks hold it weakly, so its
/// owner must keep it until onEnd has come: a client let go before then loses its run, and the engine reads the closed stdin as a
/// cancel.
final class EngineClient {
    /// Each line that is one of the engine's events.
    var onEvent: ((Event) -> Void)?
    /// Each line that is not empty and is none of the engine's events.
    var onUndecoded: (() -> Void)?
    /// The process's status, or 128 plus the signal's number when a signal ended it.
    var onEnd: ((Int32) -> Void)?

    /// The engine as a child: its launch, its pipes, its lines and its one end.
    private let child: LineChild

    init(command: Command, environment: [String: String]) {
        child = LineChild(command: command, environment: environment, label: "engine")
        child.onLines = { [weak self] lines in self?.tell(lines) }
        child.onEnd = { [weak self] status in self?.onEnd?(status) }
    }

    /// Whether the run has started and its end has not yet been told.
    var isRunning: Bool { child.isRunning }

    /// Starts the engine. It throws when the program cannot be started, and then no callback comes.
    func start() throws {
        try child.start()
    }

    /// Sends the answer `reply` to the question `id`.
    func answer(_ id: String, _ reply: Reply) {
        send(["answer": id, "value": replyValue(reply)])
    }

    /// Asks the engine to go back a step.
    func back() { send(["back": true]) }

    /// Asks the engine to stop the run.
    func cancel() { send(["cancel": true]) }

    // MARK: Inside

    /// Writes `object` as one line of JSON in one write. A write after the engine has ended does nothing, and a write that fails is
    /// passed over: the engine's end is told by onEnd.
    private func send(_ object: [String: Any]) {
        guard child.isLive, let input = child.input,
            let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys, .withoutEscapingSlashes])
        else { return }
        try? input.write(contentsOf: data + Data([10]))
    }

    /// Tells each of `lines`: an event, or an undecoded line. Empty lines are passed over.
    private func tell(_ lines: [Data]) {
        for line in lines where !line.isEmpty {
            if let event = decodeEvent(line) {
                onEvent?(event)
            } else {
                onUndecoded?()
            }
        }
    }
}

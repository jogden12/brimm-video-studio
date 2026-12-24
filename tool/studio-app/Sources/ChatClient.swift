// The host of her chat as the app's child (plan L5 part 2, Task 4): it starts chat-host.js, writes each request as one line in the
// order given, and hands on the lines the host prints. It is ended by closing its stdin, which the host hears at once, and only then
// by SIGTERM. The process, its pipes and its one end are LineChild's. It imports only Foundation, so studio-check is compiled from it
// and node's tests drive it.
import Foundation

/// One run of the host. The callbacks come on the main queue, in the order the lines came, and onEnd comes exactly once, after the
/// last lines. start, send, end and stop are called on the main queue. Its own callbacks hold it weakly, so its owner must keep it
/// until onEnd has come.
final class ChatClient {
    /// Each batch of lines the host printed, the empty ones left out, without their line ends.
    var onLines: ([String]) -> Void = { _ in }
    /// The process's status, or 128 plus the signal's number when a signal ended it.
    var onEnd: (Int32) -> Void = { _ in }

    private let child: LineChild
    /// Requests are written here, never on main: a message bigger than a pipe's buffer would block it. The close of stdin comes on
    /// this queue too, so it follows what was sent.
    private let writing: DispatchQueue
    private var ending = false

    init(command: Command, environment: [String: String]) {
        let writing = DispatchQueue(label: "com.thebrimm.video-studio.chat-stdin")
        self.writing = writing
        child = LineChild(command: command, environment: environment, label: "chat", closeInput: { handle in
            writing.async { try? handle.close() }
        })
        child.onLines = { [weak self] lines in self?.tell(lines) }
        child.onEnd = { [weak self] status in self?.onEnd(status) }
    }

    /// Whether the host has started and its end has not yet been told.
    var isRunning: Bool { child.isRunning }

    /// Starts the host. False when the program cannot be started, or this client has already been started; then no callback comes.
    func start() -> Bool {
        guard !child.hasStarted else { return false }
        do {
            try child.start()
        } catch {
            return false
        }
        return true
    }

    /// Writes one request line. Nothing is written after end().
    func send(_ line: String) {
        guard !ending, let handle = child.input else { return }
        var data = Data(line.utf8)
        data.append(10)
        // A write that fails, because the host has gone, is passed over: its end is told by onEnd.
        writing.async { try? handle.write(contentsOf: data) }
    }

    /// Closes the host's stdin, after what was sent: the host ends.
    func end() {
        ending = true
        child.closeInput()
    }

    /// Sends the host SIGTERM, for when the closed stdin has not ended it in time.
    func stop() {
        child.terminate()
    }

    private func tell(_ lines: [Data]) {
        let text = lines.filter { !$0.isEmpty }.map { String(decoding: $0, as: UTF8.self) }
        if !text.isEmpty { onLines(text) }
    }
}

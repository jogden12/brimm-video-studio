// add.js's client (library window design 5.9, plan L2 Task 13): it starts `add.js look` or `add.js add`, writes its one request line,
// and hands on each line add.js prints as it comes. stdout is split at line feeds only, stderr is read and thrown away (it may name a
// file, so it is never logged or shown), and stdin stays open for the whole run: closing it is how a run is stopped. The process,
// its pipes and its one end are LineChild's, as EngineClient's are. It is built after LineChild.swift and imports only Foundation,
// so studio-check is compiled from it and node's tests drive it.
import Foundation

/// Runs one `add.js` command and tells what it prints. The callbacks come on the main queue, in the order the lines came, and onEnd
/// comes exactly once, after the last line, when the process has ended and its stdout has been read to its end. start, cancel and
/// stop are called on the main queue. The client's own callbacks hold it weakly, so its owner must keep it until onEnd has come: a
/// client let go before then loses its run, and add.js reads the closed stdin as a stop.
final class AddClient {
    /// Each line add.js prints that is not empty, without its line end. The owner reads it (readAddLook, readAddEvent).
    var onLine: (String) -> Void = { _ in }
    /// The process's status, or 128 plus the signal's number when a signal ended it.
    var onEnd: (Int32) -> Void = { _ in }

    /// add.js as a child: its launch, its pipes, its lines and its one end.
    private let child: LineChild
    /// The request is written here, never on main: a request bigger than a pipe's buffer (64 KB) blocks until add.js reads it, and
    /// a live add.js that never read it would otherwise freeze the window. Every close of the input comes on this queue too, so it
    /// always comes after the write.
    private let writing: DispatchQueue

    init(command: Command, environment: [String: String]) {
        let writing = DispatchQueue(label: "com.thebrimm.video-studio.add-stdin")
        self.writing = writing
        child = LineChild(command: command, environment: environment, label: "add", closeInput: { handle in
            writing.async { try? handle.close() }
        })
        child.onLines = { [weak self] lines in self?.tell(lines) }
        child.onEnd = { [weak self] status in self?.onEnd(status) }
    }

    /// Whether the run has started and its end has not yet been told.
    var isRunning: Bool { child.isRunning }

    /// Starts add.js and writes `request` to it as one line, leaving its stdin open. False when the program cannot be started, or
    /// this client has already been started; then no callback comes.
    func start(request: String) -> Bool {
        guard !child.hasStarted else { return false }
        do {
            try child.start()
        } catch {
            return false
        }
        guard let handle = child.input else { return true }
        var line = Data(request.utf8)
        if line.last != 10 { line.append(10) }
        // A write that fails, because add.js has already ended, is passed over: its end is told by onEnd.
        writing.async { try? handle.write(contentsOf: line) }
        return true
    }

    /// Asks add.js to stop by closing its stdin: it removes its own half-made file, says stopped and done, and ends. The close comes
    /// after the request has been written whole; if add.js never reads it, stop() is what ends it.
    func cancel() {
        closeInput()
    }

    /// Sends add.js SIGTERM, which it takes as it takes the end of its stdin. For when a cancel has not ended it in time.
    func stop() {
        child.terminate()
    }

    // MARK: Inside

    /// Tells each of `lines` that is not empty, as text.
    private func tell(_ lines: [Data]) {
        for line in lines where !line.isEmpty {
            onLine(String(decoding: line, as: UTF8.self))
        }
    }

    /// Closes add.js's stdin once, on the writing queue, after the request's write.
    private func closeInput() {
        child.closeInput()
    }
}

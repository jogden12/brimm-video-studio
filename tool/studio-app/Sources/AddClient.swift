// add.js's client (library window design 5.9, plan L2 Task 13): it starts `add.js look` or `add.js add`, writes its one request line,
// and hands on each line add.js prints as it comes. stdout is split at line feeds only, stderr is read and thrown away (it may name a
// file, so it is never logged or shown), and stdin stays open for the whole run: closing it is how a run is stopped. It is built
// after EngineClient.swift and imports only Foundation, so studio-check is compiled from it and node's tests drive it.
import Foundation

/// Runs one `add.js` command and tells what it prints. The callbacks come on the main queue, in the order the lines came, and onEnd
/// comes exactly once, after the last line, when the process has ended and its stdout has been read to its end. start, cancel and
/// stop are called on the main queue. The client's own callbacks hold it weakly, so its owner must keep it until onEnd has come: a
/// client let go before then loses its run, and add.js reads the closed stdin as a stop.
final class AddClient {
    private let command: Command
    private let environment: [String: String]

    /// Each line add.js prints that is not empty, without its line end. The owner reads it (readAddLook, readAddEvent).
    var onLine: (String) -> Void = { _ in }
    /// The process's status, or 128 plus the signal's number when a signal ended it.
    var onEnd: (Int32) -> Void = { _ in }

    private var process: Process?
    private var input: FileHandle?
    /// The request is written here, never on main: a request bigger than a pipe's buffer (64 KB) blocks until add.js reads it, and
    /// a live add.js that never read it would otherwise freeze the window. Every close of the input comes on this queue too, so it
    /// always comes after the write.
    private let writing = DispatchQueue(label: "com.thebrimm.video-studio.add-stdin")
    private var started = false
    private var exited = false
    private var exitStatus: Int32 = 0
    private var outputRead = false
    private var finished = false

    init(command: Command, environment: [String: String]) {
        self.command = command
        self.environment = environment
    }

    /// Whether the run has started and its end has not yet been told.
    var isRunning: Bool { started && !finished }

    /// Starts add.js and writes `request` to it as one line, leaving its stdin open. False when the program cannot be started, or
    /// this client has already been started; then no callback comes.
    func start(request: String) -> Bool {
        guard !started else { return false }
        // A write to an add.js that has gone gives an error, which is passed over, and never a signal that ends the app.
        signal(SIGPIPE, SIG_IGN)

        let child = Process()
        child.executableURL = URL(fileURLWithPath: command.program)
        child.arguments = command.arguments
        child.environment = environment
        let stdin = Pipe()
        let stdout = Pipe()
        let stderr = Pipe()
        child.standardInput = stdin
        child.standardOutput = stdout
        child.standardError = stderr
        child.terminationHandler = { [weak self] ended in
            let status = ended.terminationReason == .uncaughtSignal ? 128 + ended.terminationStatus : ended.terminationStatus
            DispatchQueue.main.async { self?.exitedWith(status) }
        }
        do {
            try child.run()
        } catch {
            return false
        }
        process = child
        input = stdin.fileHandleForWriting
        started = true

        let reading = stdout.fileHandleForReading
        DispatchQueue(label: "com.thebrimm.video-studio.add-stdout").async { [weak self] in
            var splitter = LineSplitter()
            AddClient.readToEnd(reading) { bytes in
                let lines = splitter.feed(bytes)
                if !lines.isEmpty { DispatchQueue.main.async { self?.tell(lines) } }
            }
            let rest = splitter.rest()
            try? reading.close()
            DispatchQueue.main.async {
                self?.tell([rest])
                self?.outputEnded()
            }
        }
        // add.js's stderr may hold a file's name, so it is read to its end and dropped: never kept, logged or shown.
        let errors = stderr.fileHandleForReading
        DispatchQueue(label: "com.thebrimm.video-studio.add-stderr").async {
            AddClient.readToEnd(errors) { _ in }
            try? errors.close()
        }

        var line = Data(request.utf8)
        if line.last != 10 { line.append(10) }
        // A write that fails, because add.js has already ended, is passed over: its end is told by onEnd.
        let handle = stdin.fileHandleForWriting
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
        guard started, !exited, !finished, let process, process.isRunning else { return }
        process.terminate()
    }

    // MARK: Inside

    /// Tells each of `lines` that is not empty, as text.
    private func tell(_ lines: [Data]) {
        for line in lines where !line.isEmpty {
            onLine(String(decoding: line, as: UTF8.self))
        }
    }

    private func exitedWith(_ status: Int32) {
        exited = true
        exitStatus = status
        finishIfDone()
    }

    private func outputEnded() {
        outputRead = true
        finishIfDone()
    }

    /// Tells the end once both the process has ended and its stdout has been read to its end, whichever comes first.
    private func finishIfDone() {
        guard exited, outputRead, !finished else { return }
        finished = true
        closeInput()
        process = nil
        onEnd(exitStatus)
    }

    /// Closes add.js's stdin once, on the writing queue, after the request's write.
    private func closeInput() {
        guard let handle = input else { return }
        input = nil
        writing.async { try? handle.close() }
    }

    /// Reads `handle` until its end, giving each piece to `take` as it comes.
    private static func readToEnd(_ handle: FileHandle, _ take: (Data) -> Void) {
        let descriptor = handle.fileDescriptor
        var buffer = [UInt8](repeating: 0, count: 65536)
        while true {
            let count = buffer.withUnsafeMutableBytes { read(descriptor, $0.baseAddress, $0.count) }
            if count > 0 {
                take(Data(buffer[0..<count]))
            } else if count < 0 && errno == EINTR {
                continue
            } else {
                return
            }
        }
    }
}

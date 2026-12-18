// A child process read line by line, the plumbing EngineClient and AddClient share: it starts the program with three pipes, splits its
// stdout at line feeds only (LineSplitter) and hands the lines to the main queue, reads stderr to its end and drops it, and tells the
// end once, after both the process has ended and its stdout has been read to its end. stdin stays open until the owner closes it.
// It imports only Foundation, so studio-check is compiled from it, and the clients' tests drive it.
import Foundation

/// One run of a program whose stdout is read line by line. The callbacks come on the main queue, in the order the lines came, and
/// onEnd comes exactly once, after the last lines, when the process has ended and its stdout has been read to its end. start,
/// closeInput and terminate are called on the main queue. Its own callbacks hold it weakly, so its owner must keep it until onEnd has
/// come.
final class LineChild {
    private let command: Command
    private let environment: [String: String]
    /// The name its reading queues are given: "engine", "add".
    private let label: String
    /// How the child's stdin is closed: at once by default; AddClient closes it on its writing queue, after its request.
    private let closer: (FileHandle) -> Void

    /// Each batch of lines from stdout, as they were split; a line may be empty.
    var onLines: ([Data]) -> Void = { _ in }
    /// The process's status, or 128 plus the signal's number when a signal ended it.
    var onEnd: (Int32) -> Void = { _ in }

    private var process: Process?
    /// The child's stdin, until it is closed.
    private(set) var input: FileHandle?
    private var started = false
    private var exited = false
    private var exitStatus: Int32 = 0
    private var outputRead = false
    private var finished = false

    init(command: Command, environment: [String: String], label: String, closeInput: @escaping (FileHandle) -> Void = { try? $0.close() }) {
        self.command = command
        self.environment = environment
        self.label = label
        self.closer = closeInput
    }

    /// Whether the run has started and its end has not yet been told.
    var isRunning: Bool { started && !finished }

    /// Whether the run has started, and its process has neither ended nor been told to have ended: a write to it may still be read.
    var isLive: Bool { started && !exited && !finished }

    /// Whether start has started it.
    var hasStarted: Bool { started }

    /// Starts the program, once: a second start does nothing. It throws when the program cannot be started, and then no callback
    /// comes.
    func start() throws {
        guard !started else { return }
        // A write to a child that has gone gives an error, which is passed over, and never a signal that ends the app.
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
        try child.run()
        process = child
        input = stdin.fileHandleForWriting
        started = true

        let reading = stdout.fileHandleForReading
        DispatchQueue(label: "com.thebrimm.video-studio.\(label)-stdout").async { [weak self] in
            var splitter = LineSplitter()
            LineChild.readToEnd(reading) { bytes in
                let lines = splitter.feed(bytes)
                if !lines.isEmpty { DispatchQueue.main.async { self?.onLines(lines) } }
            }
            let rest = splitter.rest()
            try? reading.close()
            DispatchQueue.main.async {
                self?.onLines([rest])
                self?.outputEnded()
            }
        }
        // stderr may hold a file's name, so it is read to its end and dropped: never kept, logged or shown.
        let errors = stderr.fileHandleForReading
        DispatchQueue(label: "com.thebrimm.video-studio.\(label)-stderr").async {
            LineChild.readToEnd(errors) { _ in }
            try? errors.close()
        }
    }

    /// Closes the child's stdin once, by the closer it was given.
    func closeInput() {
        guard let handle = input else { return }
        input = nil
        closer(handle)
    }

    /// Sends the child SIGTERM, while it runs.
    func terminate() {
        guard isLive, let process, process.isRunning else { return }
        process.terminate()
    }

    // MARK: Inside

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

    /// Reads `handle` until its end, giving each piece to `take` as it comes.
    static func readToEnd(_ handle: FileHandle, _ take: (Data) -> Void) {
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

// studio-check: the tests' way into the app's Swift. `studio-check <command> …` prints one JSON value and a line feed and ends with
// 0, or says why on stderr and ends with 2. Each command is one small function, and the switch at the end names them all: a later
// task adds its own functions, cases and an import it needs (Adding's added AppKit, for the drop's promise types), and touches no other.
import AppKit
import CoreText
import Foundation
import PDFKit
import WebKit

/// Prints `value` as JSON and ends with 0. A nil prints as null, a Bool as true or false and a String as a JSON string.
func emit(_ value: Any?) -> Never {
    do {
        let data = try JSONSerialization.data(withJSONObject: value ?? NSNull(), options: [.fragmentsAllowed, .sortedKeys, .withoutEscapingSlashes])
        FileHandle.standardOutput.write(data + Data([10]))
        exit(0)
    } catch {
        fail("studio-check could not write its answer as JSON: \(error)")
    }
}

/// Says why on stderr and ends with 2.
func fail(_ why: String) -> Never {
    FileHandle.standardError.write(Data("\(why)\n".utf8))
    exit(2)
}

/// `args`, which must be exactly `count` words long for `command`.
func exactly(_ count: Int, _ args: [String], _ command: String) -> [String] {
    if args.count != count { fail("\(command) takes \(count) words, and was given \(args.count).") }
    return args
}

/// `args`, which must be at least `count` words long for `command`.
func atLeast(_ count: Int, _ args: [String], _ command: String) -> [String] {
    if args.count < count { fail("\(command) takes at least \(count) words, and was given \(args.count).") }
    return args
}

/// The Bool that `word` says: yes or no.
func yesNo(_ word: String) -> Bool {
    switch word {
    case "yes": return true
    case "no": return false
    default: fail("\"\(word)\" is neither yes nor no.")
    }
}

/// The Run that `word` names.
func runOf(_ word: String) -> Run {
    guard let run = Run(rawValue: word) else { fail("\"\(word)\" is not a run the shell starts.") }
    return run
}

/// All of stdin.
func readInput() -> Data { FileHandle.standardInput.readDataToEndOfFile() }

/// A Command as JSON's { program, arguments }, or nil.
func commandValue(_ command: Command?) -> Any? {
    guard let command else { return nil }
    return ["program": command.program, "arguments": command.arguments]
}

// MARK: Core.swift

/// stdin's bytes, fed to a LineSplitter a few at a time: { lines, rest }.
func checkSplit(_ args: [String]) -> Never {
    _ = exactly(0, args, "split")
    let input = readInput()
    var splitter = LineSplitter()
    var lines: [Data] = []
    var at = input.startIndex
    while at < input.endIndex {
        let end = input.index(at, offsetBy: 7, limitedBy: input.endIndex) ?? input.endIndex
        lines += splitter.feed(input.subdata(in: at..<end))
        at = end
    }
    let text = { (data: Data) in String(decoding: data, as: UTF8.self) }
    emit(["lines": lines.map(text), "rest": text(splitter.rest())])
}

func checkEngineCommand(_ args: [String]) -> Never {
    let words = exactly(2, args, "engine-command")
    emit(commandValue(engineCommand(run: runOf(words[0]), app: words[1])))
}

func checkAgentCommand(_ args: [String]) -> Never {
    let words = atLeast(1, args, "agent-command")
    emit(commandValue(agentCommand(rest: Array(words.dropFirst()), app: words[0])))
}

/// stdin is a JSON object of strings: the environment the app was given.
func checkEnvironment(_ args: [String]) -> Never {
    let words = exactly(2, args, "environment")
    guard let from = (try? JSONSerialization.jsonObject(with: readInput())) as? [String: String] else {
        fail("environment reads a JSON object of strings on stdin.")
    }
    emit(childEnvironment(from: from, home: words[0], app: words[1]))
}

func checkLaunch(_ args: [String]) -> Never {
    switch launchOf(args) {
    case .agent(let rest): emit(["agent": rest])
    case .upkeep: emit(["upkeep": true])
    case .takeOver(let rest): emit(["takeOver": rest])
    case .end: emit(["end": true])
    case .window: emit(["window": true])
    }
}

func checkTranslocated(_ args: [String]) -> Never {
    emit(isTranslocated(exactly(1, args, "translocated")[0]))
}

func checkMoveTarget(_ args: [String]) -> Never {
    let words = exactly(2, args, "move-target")
    emit(moveTarget(home: words[0], systemWritable: yesNo(words[1])))
}

/// The words after the app and the home are the paths that exist.
func checkOtherCopy(_ args: [String]) -> Never {
    let words = atLeast(2, args, "other-copy")
    let there = Set(words.dropFirst(2))
    emit(otherCopy(of: words[0], home: words[1], exists: { there.contains($0) }))
}

func checkAgentFile(_ args: [String]) -> Never {
    emit(agentFile(home: exactly(1, args, "agent-file")[0]))
}

func checkGuidePaths(_ args: [String]) -> Never {
    let paths = guidePaths(home: exactly(1, args, "guide-paths")[0])
    emit(["html": paths.html, "pdf": paths.pdf])
}

/// guide-folder <home> <stand-in build yes|no> <temp>.
func checkGuideFolder(_ args: [String]) -> Never {
    let words = exactly(3, args, "guide-folder")
    emit(guideFolder(home: words[0], fake: yesNo(words[1]), temp: words[2]))
}

func checkURL(_ args: [String]) -> Never {
    emit(urlAction(exactly(1, args, "url")[0]))
}

func checkNames(_ args: [String]) -> Never {
    _ = exactly(0, args, "names")
    emit([
        "appName": appName, "agentLabel": agentLabel, "guideName": guideName, "workFolderName": workFolderName,
        "crashMessage": crashMessage, "crashAdvice": crashAdvice, "damagedAdvice": damagedAdvice, "checkEvery": checkEvery,
        "busyCannotTell": busyCannotTell, "updatesHeading": updatesHeading, "updatesWaiting": updatesWaiting, "updatesOffered": updatesOffered,
        "updatesUnpacked": updatesUnpacked, "updatesHolding": updatesHolding, "updatesCannotTell": updatesCannotTell,
        "updatesWaitedTooLong": updatesWaitedTooLong, "updatesCannotStart": updatesCannotStart, "updatesStandIn": updatesStandIn,
        "updatesNotNow": updatesNotNow, "updatesShowWindow": updatesShowWindow, "updatesInstallNow": updatesInstallNow,
        "updateMarkEvery": updateMarkEvery, "updateMarkLimit": updateMarkLimit, "lookLimit": lookLimit,
    ])
}

/// next <translocated yes|no> <needs: setup|repair|update|nothing|none> <failed yes|no> <chosen: setup|repair|update|none>
/// <other yes|no>.
func checkNext(_ args: [String]) -> Never {
    let words = exactly(5, args, "next")
    let needs: String?
    switch words[1] {
    case "setup", "repair", "update", "nothing": needs = words[1]
    case "none": needs = nil
    default: fail("\"\(words[1])\" is not setup, repair, update, nothing or none.")
    }
    let chosen: Run?
    switch words[3] {
    case "setup", "repair", "update": chosen = runOf(words[3])
    case "none": chosen = nil
    default: fail("\"\(words[3])\" is not setup, repair, update or none.")
    }
    emit(nextStep(translocated: yesNo(words[0]), needs: needs, failed: yesNo(words[2]), chosen: chosen, other: yesNo(words[4])).rawValue)
}

// MARK: State.swift

/// `value`, or JSON's null for a nil.
func orNull(_ value: Any?) -> Any { value ?? NSNull() }

func stepValue(_ s: StepEvent) -> [String: Any] { ["id": s.id, "n": s.n, "of": s.of, "title": s.title, "body": s.body] }

func questionValue(_ q: Question) -> [String: Any] {
    [
        "id": q.id, "kind": q.kind.rawValue, "prompt": q.prompt, "warning": orNull(q.warning), "fault": orNull(q.fault), "ok": orNull(q.ok),
        "suggested": orNull(q.suggested), "words": orNull(q.words), "purpose": orNull(q.purpose),
        "options": q.options.map { ["value": $0.value, "label": $0.label, "detail": orNull($0.detail)] },
        "apps": q.apps.map { ["id": $0.id, "name": $0.name, "here": $0.here, "link": orNull($0.link), "note": orNull($0.note), "action": orNull($0.action)] },
        "link": orNull(q.link), "paste": q.paste,
    ]
}

func barValue(_ b: Bar) -> [String: Any] {
    ["part": b.part, "label": b.label, "done": b.done, "total": orNull(b.total), "state": b.state, "detail": orNull(b.detail)]
}

func summaryValue(_ s: Summary) -> [String: Any] {
    ["id": s.id, "ok": s.ok, "lines": s.lines.map { ["label": $0.label, "value": $0.value] }, "details": orNull(s.details), "needs": orNull(s.needs), "updates": orNull(s.updates)]
}

func doneValue(_ d: Done) -> [String: Any] {
    let guide: Any? = d.guide.map { ["html": $0.html, "pdf": $0.pdf] }
    return ["outcome": d.outcome, "summary": d.summary, "studio": d.studio, "guide": orNull(guide), "notes": d.notes]
}

func failureValue(_ f: Failure) -> [String: Any] {
    ["code": f.code, "message": f.message, "advice": orNull(f.advice), "contact": orNull(f.contact), "details": orNull(f.details)]
}

/// The state as the tests read it, with `undecoded`, the number of lines that were no event. A later task adds its own keys here.
func stateValue(_ s: SetupState, undecoded: Int) -> [String: Any] {
    [
        "rows": s.rows.map { ["id": $0.id, "title": $0.title, "mark": $0.mark.rawValue] },
        "step": orNull(s.step.map(stepValue)), "question": orNull(s.question.map(questionValue)), "bars": s.bars.map(barValue),
        "review": orNull(s.review.map(summaryValue)), "result": orNull(s.result.map(summaryValue)), "status": orNull(s.status.map(summaryValue)),
        "done": orNull(s.done.map(doneValue)), "failure": orNull(s.failure.map(failureValue)),
        "running": s.running, "installing": s.installing, "checking": s.checking, "awaitingCheck": s.awaitingCheck, "undecoded": undecoded,
        "quit": quitRule(s).rawValue, "shouldCheck": shouldCheck(s),
    ]
}

/// The lines of stdin, split as the shell splits the engine's output. Empty lines are passed over.
func inputLines() -> [Data] {
    var splitter = LineSplitter()
    let lines = splitter.feed(readInput()) + [splitter.rest()]
    return lines.filter { !$0.isEmpty }
}

/// The line on the state command's stdin that stands for the shell sending a check at that point.
let sentCheckLine = Data("sent-check".utf8)

/// state [--idle] [--sent-check] [--ended]: stdin is the engine's lines, one event each. A line that is exactly `sent-check` is
/// the shell sending a check there, and is not counted as undecoded.
func checkState(_ args: [String]) -> Never {
    let known = ["--idle", "--sent-check", "--ended"]
    for word in args where !known.contains(word) { fail("state does not know \"\(word)\".") }
    var state = SetupState()
    if !args.contains("--idle") { state.began() }
    var undecoded = 0
    for line in inputLines() {
        if line == sentCheckLine {
            state.sentCheck()
        } else if let event = decodeEvent(line) {
            state.take(event)
        } else {
            undecoded += 1
        }
    }
    if args.contains("--sent-check") { state.sentCheck() }
    if args.contains("--ended") { state.ended() }
    emit(stateValue(state, undecoded: undecoded))
}

func checkSteps(_ args: [String]) -> Never {
    let word = exactly(1, args, "steps")[0]
    guard let of = Int(word) else { fail("\"\(word)\" is not a number of steps.") }
    emit(stepList(of: of).map { ["id": $0.id, "title": $0.title] })
}

// MARK: Flow.swift

/// The Reply that a reply command's words say: its kind, then its text. `confirm` takes no text; `text`, `choice`, `folder` and
/// `apps` take one; `sign-in` takes a code or none. `reply` and `drive` both read their answers with it.
func replyOf(_ words: [String]) -> Reply {
    guard let kind = words.first else { fail("a reply needs its kind.") }
    let rest = Array(words.dropFirst())
    /// The one text the kind takes.
    let one = { () -> String in
        guard rest.count == 1, let text = rest.first else { fail("reply \(kind) takes 2 words, and was given \(words.count).") }
        return text
    }
    switch kind {
    case "confirm":
        if !rest.isEmpty { fail("reply confirm takes 1 word, and was given \(words.count).") }
        return .confirm
    case "text": return .text(one())
    case "choice": return .choice(one())
    case "folder": return .folder(one())
    case "apps":
        let word = one()
        guard let value = AppsReply(rawValue: word) else { fail("\"\(word)\" is not an answer to the apps question.") }
        return .apps(value)
    case "sign-in":
        if rest.count > 1 { fail("reply sign-in takes at most 2 words, and was given \(words.count).") }
        return .signIn(code: rest.first)
    default: fail("\"\(kind)\" is not a question's kind.")
    }
}

/// reply <kind> [<text>]: the line the shell sends for an answer of `kind` to a question whose id is "q".
func checkReply(_ args: [String]) -> Never {
    emit(["answer": "q", "value": replyValue(replyOf(atLeast(1, args, "reply")))])
}

/// next-from-status <translocated yes|no> <chosen: setup|repair|update|none> <other yes|no>: stdin is a status run's event lines,
/// and the run then ended. A line that is no event ends it with 2.
func checkNextFromStatus(_ args: [String]) -> Never {
    let words = exactly(3, args, "next-from-status")
    let chosen: Run?
    switch words[1] {
    case "setup", "repair", "update": chosen = runOf(words[1])
    case "none": chosen = nil
    default: fail("\"\(words[1])\" is not setup, repair, update or none.")
    }
    var state = SetupState()
    state.began()
    for line in inputLines() {
        guard let event = decodeEvent(line) else { fail("a line of next-from-status's input is no event: \(String(decoding: line, as: UTF8.self))") }
        state.take(event)
    }
    state.ended()
    emit(nextFromStatus(state, translocated: yesNo(words[0]), chosen: chosen, other: yesNo(words[2])).rawValue)
}

/// offers <next> <agent file yes|no> <guide yes|no>.
func checkOffers(_ args: [String]) -> Never {
    let words = exactly(3, args, "offers")
    guard let next = Next(rawValue: words[0]) else { fail("\"\(words[0])\" is not a screen that follows a status.") }
    emit(statusOffers(next: next, agentFileThere: yesNo(words[1]), guideThere: yesNo(words[2])))
}

// MARK: Agent.swift

/// agent <app> <arguments…>: the background job itself. It prints nothing and ends with what runAgent gives back.
func checkAgent(_ args: [String]) -> Never {
    let words = atLeast(1, args, "agent")
    exit(runAgent(rest: Array(words.dropFirst()), app: words[0]))
}

// MARK: EngineClient.swift

/// An event as one JSON object: its name as the engine writes it, and its fields as the state command gives them.
func eventValue(_ event: Event) -> [String: Any] {
    let (name, fields): (String, [String: Any])
    switch event {
    case .step(let given): (name, fields) = ("step", stepValue(given))
    case .question(let given): (name, fields) = ("question", questionValue(given))
    case .progress(let given): (name, fields) = ("progress", barValue(given))
    case .summary(let given): (name, fields) = ("summary", summaryValue(given))
    case .done(let given): (name, fields) = ("done", doneValue(given))
    case .failure(let given): (name, fields) = ("error", failureValue(given))
    }
    return fields.merging(["event": name]) { _, named in named }
}

/// Writes `value` as one line of JSON on stdout.
func writeLine(_ value: Any) {
    guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys, .withoutEscapingSlashes]) else {
        fail("studio-check could not write a line as JSON.")
    }
    FileHandle.standardOutput.write(data + Data([10]))
}

/// One of a drive's answers: a reply command's words, or ["back"] or ["cancel"].
enum DriveAnswer {
    case reply(Reply)
    case back
    case cancel
}

/// The answer that `words` say: back, cancel, or a reply command's words.
func driveAnswer(_ words: [String]) -> DriveAnswer {
    switch words {
    case ["back"]: return .back
    case ["cancel"]: return .cancel
    default: return .reply(replyOf(words))
    }
}

/// The answers file's answers, one JSON array of strings a line. Empty lines are passed over.
func driveAnswers(_ path: String) -> [DriveAnswer] {
    guard let data = FileManager.default.contents(atPath: path) else { fail("drive could not read the answers file.") }
    var splitter = LineSplitter()
    let lines = (splitter.feed(data) + [splitter.rest()]).filter { !$0.isEmpty }
    return lines.map { line in
        guard let words = (try? JSONSerialization.jsonObject(with: line)) as? [String] else {
            fail("a line of the answers file is not a JSON array of strings.")
        }
        return driveAnswer(words)
    }
}

/// The client that drive runs, kept here for the whole run.
var driven: EngineClient?

/// drive [--answer-after-end] <answers file> <program> <arguments…>: starts the program through an EngineClient with the checker's
/// own environment and prints each event as a line as it comes. The next answer is sent at each question. At the end it prints
/// { ended, undecoded }; with --answer-after-end it first sends one more answer. The answers themselves are never printed.
func checkDrive(_ args: [String]) -> Never {
    var words = args
    let afterEnd = words.first == "--answer-after-end"
    if afterEnd { words.removeFirst() }
    words = atLeast(2, words, "drive")
    var answers = driveAnswers(words[0])
    let client = EngineClient(command: Command(program: words[1], arguments: Array(words.dropFirst(2))), environment: ProcessInfo.processInfo.environment)
    var undecoded = 0
    var lastQuestion = "q"

    // Sends the next answer, if there is one left, to the question `id`.
    let sendNext = { (id: String) in
        guard !answers.isEmpty else { return }
        switch answers.removeFirst() {
        case .reply(let reply): client.answer(id, reply)
        case .back: client.back()
        case .cancel: client.cancel()
        }
    }
    client.onEvent = { event in
        writeLine(eventValue(event))
        if case .question(let question) = event {
            lastQuestion = question.id
            sendNext(question.id)
        }
    }
    client.onUndecoded = { undecoded += 1 }
    client.onEnd = { status in
        if afterEnd {
            if answers.isEmpty { client.answer(lastQuestion, .confirm) } else { sendNext(lastQuestion) }
        }
        writeLine(["ended": status, "undecoded": undecoded])
        exit(0)
    }
    do {
        try client.start()
    } catch {
        fail("drive could not start \(words[1]): \(error.localizedDescription)")
    }
    driven = client
    dispatchMain()
}

// MARK: GuidePDF.swift

/// pdf <html> <pdf>: prints the page to a PDF through makePDF, with an NSApplication that never shows itself and its main loop, and
/// prints { pages, width, height }, the first page's size in points. It ends with 1 when the PDF was not made, and with 3 when there
/// is no window server to print with.
func checkPDF(_ args: [String]) -> Never {
    let words = exactly(2, args, "pdf")
    guard CGSessionCopyCurrentDictionary() != nil else {
        FileHandle.standardError.write(Data("no window server\n".utf8))
        exit(3)
    }
    let app = NSApplication.shared
    app.setActivationPolicy(.prohibited)
    let pdf = URL(fileURLWithPath: words[1])
    makePDF(html: URL(fileURLWithPath: words[0]), pdf: pdf) { made in
        guard made else {
            FileHandle.standardError.write(Data("the PDF was not made\n".utf8))
            exit(1)
        }
        guard let document = PDFDocument(url: pdf), let page = document.page(at: 0) else {
            FileHandle.standardError.write(Data("the PDF was made but could not be read\n".utf8))
            exit(1)
        }
        let box = page.bounds(for: .mediaBox)
        emit(["pages": document.pageCount, "width": Double(box.width), "height": Double(box.height)])
    }
    app.run()
    exit(1)
}

// MARK: PageRule.swift and PageView.swift

/// page-rules <folder>: the content rules of a page in that folder.
func checkPageRules(_ args: [String]) -> Never {
    let words = exactly(1, args, "page-rules")
    let rules = pageRules(folder: URL(fileURLWithPath: words[0], isDirectory: true))
    emit(try? JSONSerialization.jsonObject(with: Data(rules.utf8)))
}

/// page-move <folder> <url> <clicked> <new window>: show, cut or refuse.
func checkPageMove(_ args: [String]) -> Never {
    let words = exactly(4, args, "page-move")
    guard let url = URL(string: words[1]) else { fail("\(words[1]) is no URL.") }
    emit(pageMove(to: url, folder: URL(fileURLWithPath: words[0], isDirectory: true), clicked: trueOrFalse(words[2]), newWindow: trueOrFalse(words[3])).rawValue)
}

/// How many pixels of the picture are plainly red, and how many plainly blue.
private func redAndBlue(_ picture: NSImage) -> (Int, Int) {
    guard let data = picture.tiffRepresentation, let map = NSBitmapImageRep(data: data) else { return (0, 0) }
    var red = 0
    var blue = 0
    for y in 0..<map.pixelsHigh {
        for x in 0..<map.pixelsWide {
            guard let colour = map.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { continue }
            if colour.redComponent > 0.8 && colour.greenComponent < 0.3 && colour.blueComponent < 0.3 { red += 1 }
            if colour.blueComponent > 0.8 && colour.redComponent < 0.3 && colour.greenComponent < 0.3 { blue += 1 }
        }
    }
    return (red, blue)
}

private var pageHeld: [Any] = []

/// page-load <folder> <seconds> [plain|click]: the folder's index page held by PageHolder, as the window holds it, in a window that is wholly clear,
/// and looked at after that many seconds: { loaded, title, url, opened, drags, red, blue }. With `plain`, a web view with no rule, no
/// guard and scripts on, to show what the listener and the picture would catch. With `click`, once the page has loaded the link with
/// the id "it" is clicked by the app's own script. It ends with 3 when there is no window server.
func checkPageLoad(_ args: [String]) -> Never {
    let words = atLeast(2, args, "page-load")
    guard CGSessionCopyCurrentDictionary() != nil else {
        FileHandle.standardError.write(Data("no window server\n".utf8))
        exit(3)
    }
    guard let seconds = Double(words[1]) else { fail("page-load takes a number of seconds.") }
    let app = NSApplication.shared
    app.setActivationPolicy(.prohibited)
    // On a Mac at full load macOS starves a program with no window on screen, and WebKit then draws nothing for it: the run says it is
    // at work for the person, and its window is put on screen wholly clear, where it takes no click and no focus.
    pageHeld = [ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "page-load")]
    let folder = URL(fileURLWithPath: words[0], isDirectory: true)
    let file = folder.appendingPathComponent("index.html")
    let frame = NSRect(x: 0, y: 0, width: 800, height: 900)
    let window = NSWindow(contentRect: frame, styleMask: [.titled], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.alphaValue = 0
    window.ignoresMouseEvents = true
    window.orderFrontRegardless()
    var loaded = false
    var opened: [String] = []
    var web: () -> WKWebView? = { nil }
    let clicks = words.count > 2 && words[2] == "click"
    if words.count > 2 && !clicks {
        let view = WKWebView(frame: frame)
        window.contentView = view
        view.loadFileURL(file, allowingReadAccessTo: folder.deletingLastPathComponent())
        web = { view }
        pageHeld += [view]
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds - 0.5) { loaded = !view.isLoading }
    } else {
        let holder = PageHolder(folder: folder, file: file, open: { opened.append($0.absoluteString) }, said: { loaded = $0 })
        holder.frame = frame
        window.contentView = holder
        web = { holder.web }
        pageHeld += [holder]
    }
    var asked = 0
    // A picture that never comes is said, with how far the page got, so that a run does not only time out.
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds + 100) { fail("page-load drew nothing: loaded \(loaded), at \(web()?.url?.lastPathComponent ?? "nothing"), after \(asked) askings") }
    // The page is given `seconds`, and then as long as it needs to have loaded (40 s at most). With `click`, the link is clicked once the
    // page has loaded, and the page is given `seconds` again. WebKit sometimes never answers one asking for a picture of a window that
    // is not on screen, on a Mac at full load, so it is asked again every 4 s until one is answered; the first answer ends the run.
    var clicked = !clicks
    let began = Date()
    var from = began
    func picture() {
        guard let view = web() else { emit(["loaded": false, "title": NSNull(), "url": NSNull(), "opened": opened, "drags": 0, "red": 0, "blue": 0]) }
        asked += 1
        view.takeSnapshot(with: nil) { picture, _ in
            let (red, blue) = picture.map(redAndBlue) ?? (0, 0)
            emit(["loaded": loaded, "title": view.title ?? "", "url": view.url?.absoluteString ?? "", "opened": opened,
                  "drags": view.registeredDraggedTypes.count, "red": red, "blue": blue])
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { picture() }
    }
    func wait() {
        let ready = loaded || Date().timeIntervalSince(began) > 40
        if !clicked && ready {
            clicked = true
            from = Date()
            web()?.evaluateJavaScript("document.getElementById('it').click()")
        } else if clicked && ready && Date().timeIntervalSince(from) >= seconds {
            picture()
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { wait() }
    }
    DispatchQueue.main.async { wait() }
    app.run()
    exit(1)
}

// MARK: Mover.swift

/// move <from> <folder> <a trash folder> [idle | busy:<line>]: moveApp, whose trash moves the item into the trash folder and whose
/// idle says nothing (idle, when not given) or the line after busy:. It prints { said, asked }: the sentence or null, and whether
/// idle was asked.
func checkMove(_ args: [String]) -> Never {
    if args.count != 3 && args.count != 4 { fail("move takes 3 or 4 words, and was given \(args.count).") }
    let words = args
    let busy: String?
    switch words.count == 4 ? words[3] : "idle" {
    case "idle": busy = nil
    case let word where word.hasPrefix("busy:"): busy = String(word.dropFirst("busy:".count))
    case let word: fail("\"\(word)\" is neither idle nor busy:<line>.")
    }
    let trash = { (path: String) -> Bool in
        let into = (words[2] as NSString).appendingPathComponent((path as NSString).lastPathComponent)
        return (try? FileManager.default.moveItem(atPath: path, toPath: into)) != nil
    }
    var asked = false
    let said = moveApp(from: words[0], to: words[1], trash: trash) {
        asked = true
        return busy
    }
    emit(["said": orNull(said), "asked": asked])
}

// MARK: Uninstall.swift

/// The environment Uninstall's programs are given here: the app's childEnvironment, built from the shell's, its home the checker's
/// own HOME.
func uninstallEnvironment(app: String) -> [String: String] {
    let given = ProcessInfo.processInfo.environment
    return childEnvironment(from: given, home: given["HOME"] ?? NSHomeDirectory(), app: app)
}

/// run <program> [<argument>...]: the app's own runToEnd, given the environment uninstallEnvironment gives for an app that is not
/// there: { status, out, err }.
func checkRun(_ args: [String]) -> Never {
    let words = atLeast(1, args, "run")
    let ran = runToEnd(Command(program: words[0], arguments: Array(words.dropFirst())), environment: uninstallEnvironment(app: "/nowhere"))
    emit(["status": Int(ran.status), "out": ran.out, "err": ran.err])
}

/// limited-run <seconds> <program> [<argument>...]: the app's own runToEnd with that limit, given the same environment as run: its
/// status.
func checkLimitedRun(_ args: [String]) -> Never {
    let words = atLeast(2, args, "limited-run")
    let ran = runToEnd(
        Command(program: words[1], arguments: Array(words.dropFirst(2))), environment: uninstallEnvironment(app: "/nowhere"), limit: secondsOf(words[0]))
    emit(Int(ran.status))
}

/// uninstall <app> <fake yes|no>: prints "removed" or { notice }.
func checkUninstall(_ args: [String]) -> Never {
    let words = exactly(2, args, "uninstall")
    switch uninstall(app: words[0], fake: yesNo(words[1]), run: { runToEnd($0, environment: uninstallEnvironment(app: words[0])) }) {
    case .removed: emit("removed")
    case .notice(let line): emit(["notice": line])
    }
}

// MARK: Updates.swift

/// The UpdatePhase that `word` names.
func phaseOf(_ word: String) -> UpdatePhase {
    guard let phase = UpdatePhase(rawValue: word) else { fail("\"\(word)\" is not a phase of a check for updates.") }
    return phase
}

/// The Screen that `word` names.
func screenOf(_ word: String) -> Screen {
    guard let screen = Screen(rawValue: word) else { fail("\"\(word)\" is not a screen.") }
    return screen
}

/// The number of seconds that `word` says.
func secondsOf(_ word: String) -> Double {
    guard let seconds = Double(word) else { fail("\"\(word)\" is not a number of seconds.") }
    return seconds
}

/// gate-next <status> <idle-before yes|no>: stdin is busy.js's stdout. Prints "go", "again", "cannotTell" or { wait }.
func checkGateNext(_ args: [String]) -> Never {
    let words = exactly(2, args, "gate-next")
    guard let status = Int32(words[0]) else { fail("\"\(words[0])\" is not a status.") }
    switch gateNext(status: status, out: String(decoding: readInput(), as: UTF8.self), idleBefore: yesNo(words[1])) {
    case .wait(let line): emit(["wait": line])
    case .again: emit("again")
    case .go: emit("go")
    case .cannotTell: emit("cannotTell")
    }
}

/// idle-after <again|go|wait|cannotTell> <before yes|no>.
func checkIdleAfter(_ args: [String]) -> Never {
    let words = exactly(2, args, "idle-after")
    let next: GateNext
    switch words[0] {
    case "again": next = .again
    case "go": next = .go
    case "wait": next = .wait("Something is at work on this Mac.")
    case "cannotTell": next = .cannotTell
    default: fail("\"\(words[0])\" is not again, go, wait or cannotTell.")
    }
    emit(idleAfter(next, before: yesNo(words[1])))
}

/// ends-check <phase> <failed yes|no>.
func checkEndsCheck(_ args: [String]) -> Never {
    let words = exactly(2, args, "ends-check")
    emit(endsCheck(phase: phaseOf(words[0]), failed: yesNo(words[1])))
}

/// update-quit <phase>.
func checkUpdateQuit(_ args: [String]) -> Never {
    emit(updateQuit(phaseOf(exactly(1, args, "update-quit")[0])).rawValue)
}

/// may-check <screen> <now|cancel|wait> <failure code, or -> <fake yes|no> <phase>. A screen is any Screen's raw value, library
/// among them.
func checkMayCheck(_ args: [String]) -> Never {
    let words = exactly(5, args, "may-check")
    guard let quit = Quit(rawValue: words[1]) else { fail("\"\(words[1])\" is not now, cancel or wait.") }
    let failure = words[2] == "-" ? nil : words[2]
    emit(mayCheckForUpdates(screen: screenOf(words[0]), quit: quit, failure: failure, fake: yesNo(words[3]), phase: phaseOf(words[4])))
}

/// keeps-ask <screen>.
func checkKeepsAsk(_ args: [String]) -> Never {
    emit(keepsUpdatesAsk(screen: screenOf(exactly(1, args, "keeps-ask")[0])))
}

/// mark-due <now> <last marked> <began> <limited yes|no>.
func checkMarkDue(_ args: [String]) -> Never {
    let words = exactly(4, args, "mark-due")
    emit(markDue(now: secondsOf(words[0]), lastMarked: secondsOf(words[1]), began: secondsOf(words[2]), limited: yesNo(words[3])))
}

/// waited-too-long <now> <began>.
func checkWaitedTooLong(_ args: [String]) -> Never {
    let words = exactly(2, args, "waited-too-long")
    emit(waitedTooLong(now: secondsOf(words[0]), began: secondsOf(words[1])))
}

/// channels <word>: the channels a Mac whose status says <word> may take.
func checkChannels(_ args: [String]) -> Never {
    emit(allowedChannels(updates: exactly(1, args, "channels")[0]))
}

/// channels-after <word> <remembered>: { channels, remember } for a status run that ended with <word>, with <remembered> kept. A "-"
/// stands for nil: a run that ended with no status, or nothing kept. A remember of null leaves what is kept as it is.
func checkChannelsAfter(_ args: [String]) -> Never {
    let words = exactly(2, args, "channels-after")
    let after = channelsAfterStatus(word: words[0] == "-" ? nil : words[0], remembered: words[1] == "-" ? nil : words[1])
    emit(["channels": after.channels, "remember": after.remember ?? NSNull()] as [String: Any])
}

/// updating-commands <app>: { begin, end }, or null.
func checkUpdatingCommands(_ args: [String]) -> Never {
    guard let commands = updatingCommands(app: exactly(1, args, "updating-commands")[0]) else { emit(nil) }
    emit(["begin": commandValue(commands.begin), "end": commandValue(commands.end)])
}

// MARK: Upkeep.swift

/// An UpkeepNext as the tests read it: "none", "again" or { update: <word> }.
func upkeepNextValue(_ next: UpkeepNext) -> Any {
    switch next {
    case .none: return "none"
    case .again: return "again"
    case .update(let word): return ["update": word]
    }
}

/// An age in seconds, or nil for "none".
func ageOf(_ word: String) -> Double? { word == "none" ? nil : secondsOf(word) }

/// upkeep-next: stdin is upkeep.js's stdout. Prints its UpkeepNext, or null.
func checkUpkeepNext(_ args: [String]) -> Never {
    _ = exactly(0, args, "upkeep-next")
    guard let next = upkeepNext(String(decoding: readInput(), as: UTF8.self)) else { emit(nil) }
    emit(upkeepNextValue(next))
}

/// upkeep-command <app> [<word>…].
func checkUpkeepCommand(_ args: [String]) -> Never {
    let words = atLeast(1, args, "upkeep-command")
    emit(commandValue(upkeepCommand(app: words[0], words: Array(words.dropFirst()))))
}

/// upkeep-line <app> [<noteAge|none>]: runs the app's upkeep.js with the checker's own environment and prints { next, updates, err },
/// `updates` being the word of an update only. Given the note's age, a line that will not do is answered by noLineNext, as upkeep's run
/// answers it; without it, by nothing.
func checkUpkeepLine(_ args: [String]) -> Never {
    let words = atLeast(1, args, "upkeep-line")
    if words.count > 2 { fail("upkeep-line takes at most 2 words, and was given \(words.count).") }
    let noteAge = words.count == 2 ? ageOf(words[1]) : nil
    let line = upkeepLine(
        app: words[0], run: { runToEnd($0, environment: ProcessInfo.processInfo.environment) },
        unread: { words.count == 2 ? noLineNext(noteAge: noteAge) : UpkeepNext.none })
    let (next, updates): (String, Any)
    switch line.next {
    case .none: (next, updates) = ("none", NSNull())
    case .again: (next, updates) = ("again", NSNull())
    case .update(let word): (next, updates) = ("update", word)
    }
    emit(["next": next, "updates": updates, "err": line.err])
}

/// no-line <noteAge|none>: what comes next when upkeep.js's line cannot be read, as upkeep-next prints it.
func checkNoLine(_ args: [String]) -> Never {
    emit(upkeepNextValue(noLineNext(noteAge: ageOf(exactly(1, args, "no-line")[0]))))
}

/// upkeep-files <home>: { support, note, marker }.
func checkUpkeepFiles(_ args: [String]) -> Never {
    let home = exactly(1, args, "upkeep-files")[0]
    emit(["support": supportFolder(home: home), "note": upkeepNoteFile(home: home), "marker": updatingMarkerFile(home: home)])
}

/// window-waits <noteAge|none> <markerAge|none>.
func checkWindowWaits(_ args: [String]) -> Never {
    let words = exactly(2, args, "window-waits")
    emit(windowWaits(noteAge: ageOf(words[0]), markerAge: ageOf(words[1])))
}

/// slept <last marked> <now>.
func checkSlept(_ args: [String]) -> Never {
    let words = exactly(2, args, "slept")
    emit(slept(lastMarked: secondsOf(words[0]), now: secondsOf(words[1])))
}

/// upkeep-marker-due <last marked|none> <now> <slept yes|no>: whether upkeep writes the marker, both times awake ones.
func checkUpkeepMarkerDue(_ args: [String]) -> Never {
    let words = exactly(3, args, "upkeep-marker-due")
    emit(upkeepMarkerDue(lastMarked: ageOf(words[0]), now: secondsOf(words[1]), slept: yesNo(words[2])))
}

/// idle-gave-up <now> <began>.
func checkIdleGaveUp(_ args: [String]) -> Never {
    let words = exactly(2, args, "idle-gave-up")
    emit(idleGaveUp(now: secondsOf(words[0]), began: secondsOf(words[1])))
}

/// The process number that `word` says.
func pidOf(_ word: String) -> Int32 {
    guard let pid = Int32(word) else { fail("\"\(word)\" is not a process number.") }
    return pid
}

/// other-copies <me> [<pid>…].
func checkOtherCopies(_ args: [String]) -> Never {
    let words = atLeast(1, args, "other-copies")
    emit(otherCopies(words.dropFirst().map(pidOf), me: pidOf(words[0])))
}

/// An UpkeepAct as JSON's { act, code }, `code` null but for an end.
func upkeepActValue(_ act: UpkeepAct) -> [String: Any] {
    switch act {
    case .keepWaiting: return ["act": "keepWaiting", "code": NSNull()]
    case .handOver: return ["act": "handOver", "code": NSNull()]
    case .endInstalling: return ["act": "endInstalling", "code": NSNull()]
    case .end(let code): return ["act": "end", "code": code]
    }
}

/// The UpdaterSaid that `word` names: unpacking, on-quit, installing-now or ended:<noUpdate>:<failed>:<needsPerson>, each yes or no.
func updaterSaidOf(_ word: String) -> UpdaterSaid {
    switch word {
    case "unpacking": return .unpacking
    case "on-quit": return .onQuit
    case "installing-now": return .installingNow
    default:
        let parts = word.split(separator: ":", omittingEmptySubsequences: false).map(String.init)
        guard parts.count == 4, parts[0] == "ended" else { fail("\"\(word)\" is not something the updater says.") }
        return .ended(noUpdate: yesNo(parts[1]), failed: yesNo(parts[2]), needsPerson: yesNo(parts[3]))
    }
}

/// after-updater <said> <handingOver yes|no> [<unpackingBegan yes|no>]: { act, code }. Unpacking has not begun unless it is said.
func checkAfterUpdater(_ args: [String]) -> Never {
    let words = atLeast(2, args, "after-updater")
    if words.count > 3 { fail("after-updater takes at most 3 words, and was given \(words.count).") }
    let unpackingBegan = words.count == 3 ? yesNo(words[2]) : false
    emit(upkeepActValue(afterUpdater(updaterSaidOf(words[0]), handingOver: yesNo(words[1]), unpackingBegan: unpackingBegan)))
}

/// unpacking-after <said> <since|none> <now>: when the unpacking the limit counts from began, or null.
func checkUnpackingAfter(_ args: [String]) -> Never {
    let words = exactly(3, args, "unpacking-after")
    emit(unpackingAfter(updaterSaidOf(words[0]), since: ageOf(words[1]), now: secondsOf(words[2])))
}

/// time-up <now> <began> <unpackingSince|none>: null or { act, code }.
func checkTimeUp(_ args: [String]) -> Never {
    let words = exactly(3, args, "time-up")
    guard let act = timeUp(now: secondsOf(words[0]), began: secondsOf(words[1]), unpackingSince: ageOf(words[2])) else { emit(nil) }
    emit(upkeepActValue(act))
}

/// decide <act>…: whether each act in turn is taken by one UpkeepDecision. An act is keepWaiting, handOver, endInstalling,
/// end:<code>, or handed for the hand-over's own end.
func checkDecide(_ args: [String]) -> Never {
    var decision = UpkeepDecision()
    emit(atLeast(1, args, "decide").map { word -> Bool in
        switch word {
        case "keepWaiting": return decision.take(.keepWaiting)
        case "handOver": return decision.take(.handOver)
        case "endInstalling": return decision.take(.endInstalling)
        case "handed": return decision.takeEnd()
        default:
            guard word.hasPrefix("end:") else { fail("\"\(word)\" is not keepWaiting, handOver, endInstalling, end:<code> or handed.") }
            return decision.take(.end(String(word.dropFirst("end:".count))))
        }
    })
}

/// hand-over <again|go|wait|cannotTell> <other copy yes|no>.
func checkHandOver(_ args: [String]) -> Never {
    let words = exactly(2, args, "hand-over")
    let gate: GateNext
    switch words[0] {
    case "again": gate = .again
    case "go": gate = .go
    case "wait": gate = .wait("Something is at work on this Mac.")
    case "cannotTell": gate = .cannotTell
    default: fail("\"\(words[0])\" is not again, go, wait or cannotTell.")
    }
    emit(handOverGoes(gate, otherCopy: yesNo(words[1])))
}

/// window-may-check <in the background yes|no>.
func checkWindowMayCheck(_ args: [String]) -> Never {
    emit(windowMayCheck(inBackground: yesNo(exactly(1, args, "window-may-check")[0])))
}

/// upkeep-sentences: { notice, limits: [idle, update, unpack, fresh, live, slept] }.
func checkUpkeepSentences(_ args: [String]) -> Never {
    _ = exactly(0, args, "upkeep-sentences")
    emit(["notice": updatingNotice, "limits": [upkeepIdleLimit, upkeepUpdateLimit, upkeepUnpackLimit, upkeepNoteFresh, upkeepMarkerLive, upkeepSleptAfter]])
}

// MARK: TakeOver.swift

/// The number of milliseconds since 1970 that `word` says.
func millisecondsOf(_ word: String) -> Int64 {
    guard let milliseconds = Int64(word) else { fail("\"\(word)\" is not a number of milliseconds.") }
    return milliseconds
}

/// The process numbers that `word` lists, a comma between each: none for an empty word.
func pidListOf(_ word: String) -> [Int32] { word.split(separator: ",").map { pidOf(String($0)) } }

/// take-over-words [<word>…]: { early }, or null.
func checkTakeOverWords(_ args: [String]) -> Never {
    guard let words = takeOverWords(args) else { emit(nil) }
    emit(["early": words.early])
}

/// take-over-phase <phase> <holder> <early yes|no> [<quit> <until>]: the words take-over.js is given for that phase.
func checkTakeOverPhase(_ args: [String]) -> Never {
    if args.count != 3 && args.count != 5 { fail("take-over-phase takes 3 or 5 words, and was given \(args.count).") }
    let words = TakeOverWords(early: yesNo(args[2]))
    if args.count == 5 { emit(takeOverPhase(args[0], words: words, holder: pidOf(args[1]), quit: args[3], until: millisecondsOf(args[4]))) }
    emit(takeOverPhase(args[0], words: words, holder: pidOf(args[1])))
}

/// take-over-command <app> [<word>…].
func checkTakeOverCommand(_ args: [String]) -> Never {
    let words = atLeast(1, args, "take-over-command")
    emit(commandValue(takeOverCommand(app: words[0], arguments: Array(words.dropFirst()))))
}

/// take-over-next: stdin is take-over.js's stdout. Prints "begin", "end" or { swap: <until> }, or null.
func checkTakeOverNext(_ args: [String]) -> Never {
    _ = exactly(0, args, "take-over-next")
    guard let next = takeOverNext(String(decoding: readInput(), as: UTF8.self)) else { emit(nil) }
    switch next {
    case .begin: emit("begin")
    case .swap(let until): emit(["swap": until])
    case .end: emit("end")
    }
}

/// quit-act <others yes|no> <now> <until>: "done", "wait" or "gaveUp".
func checkQuitAct(_ args: [String]) -> Never {
    let words = exactly(3, args, "quit-act")
    switch quitAct(others: yesNo(words[0]), now: millisecondsOf(words[1]), until: millisecondsOf(words[2])) {
    case .done: emit("done")
    case .wait: emit("wait")
    case .gaveUp: emit("gaveUp")
    }
}

/// to-ask <me> <running, a comma between each> <asked, a comma between each>: the process numbers to ask to quit, in order.
func checkToAsk(_ args: [String]) -> Never {
    let words = exactly(3, args, "to-ask")
    emit(toAsk(running: pidListOf(words[1]), me: pidOf(words[0]), asked: Set(pidListOf(words[2]))))
}

/// take-over-mark-due <last marked|none> <now>: whether the wait for the other copies writes the marker, both times on the wall clock.
func checkTakeOverMarkDue(_ args: [String]) -> Never {
    let words = exactly(2, args, "take-over-mark-due")
    emit(takeOverMarkDue(lastMarked: ageOf(words[0]), now: secondsOf(words[1])))
}

/// The weight `font` is drawn at: its 'wght' axis when it is a variable font, else its OS/2 table's weight class, else 0.
func drawnWeight(_ font: CTFont) -> Int {
    if let variation = CTFontCopyVariation(font) as? [NSNumber: NSNumber],
        let weight = variation[NSNumber(value: LibraryType.weightAxis)]
    {
        return Int(weight.doubleValue.rounded())
    }
    guard let table = CTFontCopyTable(font, CTFontTableTag(kCTFontTableOS2), []) as Data?, table.count >= 6 else { return 0 }
    return Int(table[table.startIndex + 4]) << 8 | Int(table[table.startIndex + 5])
}

/// fonts <folder>: registers each TTF in the folder for this process, as Info.plist's ATSApplicationFontsPath has macOS do for the
/// app's Contents/Resources/Fonts, then, for each of the library window's kinds of type, the family, weight and size it resolves to,
/// and whether its font is one from the folder (`fromFolder`), so that a font this Mac has of its own never passes for it.
func checkFonts(_ args: [String]) -> Never {
    let folder = URL(fileURLWithPath: exactly(1, args, "fonts")[0], isDirectory: true).resolvingSymlinksInPath()
    guard let names = try? FileManager.default.contentsOfDirectory(atPath: folder.path) else { fail("fonts could not read the folder.") }
    for name in names.sorted() where name.lowercased().hasSuffix(".ttf") {
        // A second file with the same font (BodoniModa-normal-400.ttf and -600.ttf are one file) is refused as already there, which
        // is no fault: what each kind resolves to is the check.
        _ = CTFontManagerRegisterFontsForURL(folder.appendingPathComponent(name) as CFURL, .process, nil)
    }
    var answer: [String: Any] = [:]
    for (kind, type) in LibraryType.all {
        let font = type.font
        let file = (CTFontCopyAttribute(font, kCTFontURLAttribute) as? URL)?.resolvingSymlinksInPath()
        answer[kind] = [
            "family": CTFontCopyFamilyName(font) as String,
            "weight": drawnWeight(font),
            "size": Int(CTFontGetSize(font).rounded()),
            "fromFolder": file?.deletingLastPathComponent().path == folder.path
        ]
    }
    emit(answer)
}

/// button-width <fonts folder> <words>…: each `words` as a button's, set in the folder's fonts, which are registered for this
/// process as `fonts` registers them: { words, line, least }, the whole points its one line takes (LibraryType.buttonLineWidth) and
/// its widest word takes, the least it can have (LibraryType.buttonLeastWidth).
func checkButtonWidth(_ args: [String]) -> Never {
    let words = atLeast(2, args, "button-width")
    let folder = URL(fileURLWithPath: words[0], isDirectory: true).resolvingSymlinksInPath()
    guard let names = try? FileManager.default.contentsOfDirectory(atPath: folder.path) else { fail("button-width could not read the folder.") }
    for name in names.sorted() where name.lowercased().hasSuffix(".ttf") {
        _ = CTFontManagerRegisterFontsForURL(folder.appendingPathComponent(name) as CFURL, .process, nil)
    }
    emit(words.dropFirst().map { one -> [String: Any] in
        ["words": one, "line": Double(LibraryType.buttonLineWidth(of: one)), "least": Double(LibraryType.buttonLeastWidth(of: one))]
    })
}

/// button-share <room> <name> <line> <least>…: for each four numbers, the width a row's button takes of the room it shares with
/// the row's name (buttonShare).
func checkButtonShare(_ args: [String]) -> Never {
    let numbers = atLeast(4, args, "button-share").map { word -> Double in
        guard let number = Double(word) else { fail("\"\(word)\" is not a number.") }
        return number
    }
    guard numbers.count % 4 == 0 else { fail("button-share takes its numbers in fours, and was given \(numbers.count).") }
    emit(stride(from: 0, to: numbers.count, by: 4).map { at in
        buttonShare(room: numbers[at], name: numbers[at + 1], line: numbers[at + 2], least: numbers[at + 3])
    })
}

// MARK: Library.swift

/// stdin's lines as text, without empty ones.
func inputText() -> [String] { inputLines().map { String(decoding: $0, as: UTF8.self) } }

/// A button as JSON: { label, run }, { label, say } or, for a files job, { label, job, id }.
func actionValue(_ action: LibraryAction?) -> Any? {
    guard let action else { return nil }
    switch action.kind {
    case .run(let run): return ["label": action.label, "run": run]
    case .say(let sentence): return ["label": action.label, "say": sentence]
    case .files(let job, let id): return ["label": action.label, "job": job.rawValue, "id": id]
    }
}

/// The value of `--<name> <value>` among `args`, or nil; every word of `args` must be one of `names`' flags and its value.
func flags(_ args: [String], _ names: [String], _ command: String) -> [String: String] {
    var found: [String: String] = [:]
    var at = 0
    while at < args.count {
        let flag = args[at]
        guard flag.hasPrefix("--"), names.contains(String(flag.dropFirst(2))), at + 1 < args.count else {
            fail("\(command) takes \(names.map { "--\($0) <value>" }.joined(separator: ", ")), and was given \"\(flag)\".")
        }
        found[String(flag.dropFirst(2))] = args[at + 1]
        at += 2
    }
    return found
}

/// A row's details as JSON, or null.
func detailsValue(_ row: LibraryRow?) -> Any {
    guard let row else { return NSNull() }
    let labels = { (actions: [LibraryAction]) in actions.map(\.label) }
    let files: [Any] = row.files.map { file in
        [
            "words": file.words, "where": file.whereWords as Any? ?? NSNull(), "size": sizeWords(file.bytes) as Any? ?? NSNull(), "cloud": file.cloud,
            "actions": labels(file.actions)
        ]
    }
    let projects: [Any] = row.projects.map { ["words": $0.words, "action": $0.action?.label as Any? ?? NSNull()] }
    let ops: Any = row.opsWords.map { ["words": $0, "note": row.opsNote as Any? ?? NSNull()] } ?? NSNull()
    return [
        "name": row.name, "meta": metaLine(row), "next": row.nextText as Any? ?? NSNull(),
        "after": row.nextAfter.flatMap { $0.isEmpty ? nil : $0 } as Any? ?? NSNull(),
        "trail": row.trail.map { ["words": $0.words, "state": $0.state] }, "files": files, "projects": projects, "reelKit": row.reelKit,
        "ops": ops, "actions": labels(row.actions)
    ]
}

/// library [--view <id>] [--choose <key>] [--search <words>] [--move <n>] [--said <words>]: stdin is lines of `edit.js library`, read
/// in turn; `--said` gives the foot a button's words after the first. Prints what the window then shows: { screen, views: [{ id, words,
/// count }], places (the sidebar's Other places, each as its view: { id, words, count }), rows: [{ name, line, button, runs, words, poster }], foot: { left, notice, fault }, drop: { words, offer }, refused, shown,
/// details, showsIn (the view Show it goes to for `--choose`), moved, play }. A row's button is its label; `poster` is yes or no, never a path; `runs` are the commands its buttons run and `words` every word it may draw or
/// copy. `shown` is the list pane of the view (Waiting on you when none is given): { heading, empty, offer, choose, sections: [{ label,
/// rows: [{ name, line, button, style, chosen }] }] }; `details` is the chosen row's, or null; `moved` the key ↑ or ↓ chooses `--move`
/// rows on, or null; `play` the command Space runs, or null when Space is left alone.
func checkLibrary(_ args: [String]) -> Never {
    let given = flags(args, ["view", "choose", "search", "move", "said"], "library")
    var state = LibraryState()
    for (at, line) in inputText().enumerated() {
        state.take(readLibrary(line))
        if at == 0 { state.said(given["said"]) }
    }
    let shown = libraryShown(state.list, view: given["view"] ?? "waiting", search: given["search"] ?? "")
    let chosen = chosenRow(shown, key: given["choose"])
    let sections: [Any] = shown.sections.map { section in
        [
            "label": section.label as Any? ?? NSNull(),
            "rows": section.rows.map { row -> [String: Any] in
                [
                    "name": row.name, "line": row.line, "button": row.button?.label as Any? ?? NSNull(),
                    "style": buttonLook(row, chosen: chosen?.key)?.rawValue as Any? ?? NSNull(), "chosen": row.key == chosen?.key
                ]
            }
        ]
    }
    let list = state.list
    let views: [Any] = (list?.views ?? []).map { ["id": $0.id, "words": $0.words, "count": $0.count as Any? ?? NSNull()] }
    let rows: [Any] = (list?.videos ?? []).map { row in
        ["name": row.name, "line": row.line, "button": row.button?.label as Any? ?? NSNull(), "runs": row.runs, "words": row.words, "poster": row.poster == nil ? "no" : "yes"]
    }
    let box = state.dropBox
    let places: [Any] = otherPlaces(list).map { ["id": $0.id, "words": $0.words, "count": $0.count as Any? ?? NSNull()] }
    emit([
        "screen": state.screen?.rawValue as Any? ?? NSNull(),
        "views": views,
        "places": places,
        "rows": rows,
        "foot": [
            "left": state.footLeft as Any? ?? NSNull(), "notice": state.footNotice as Any? ?? NSNull(), "fault": state.footFault,
            "update": state.footUpdate ? ["words": LibraryWords.updateReady, "button": LibraryWords.restartToUpdate] as Any : NSNull()
        ],
        "drop": ["words": box.words as Any? ?? NSNull(), "offer": box.offers],
        "refused": list?.refused ?? [],
        "shown": [
            "heading": shown.heading, "empty": shown.empty as Any? ?? NSNull(), "offer": shown.offersDrop, "sections": sections,
            "choose": chosen == nil ? LibraryWords.chooseVideo as Any : NSNull()
        ],
        "details": detailsValue(chosen),
        "showsIn": given["choose"].map { viewShowing($0, in: list) } as Any? ?? NSNull(),
        "moved": given["move"].flatMap { Int($0) }.flatMap { movedChoice(shown, from: given["choose"], by: $0) } as Any? ?? NSNull(),
        "play": playOf(shown, key: given["choose"])?.action.run as Any? ?? NSNull()
    ])
}

/// library-reply <key> <label> [--moved]: stdin is a line of `edit.js library`, then, for a button that runs a command, that command's
/// --json line. Prints what follows the button labelled so on the row `key` (its button, its actions, its files' and its projects', in
/// that order): { run, copy, foot }: the command it ran or null, the sentence copied or null, and the foot's notice after it. With
/// --moved, the reply comes after she has chosen another row.
func checkLibraryReply(_ args: [String]) -> Never {
    let moved = args.count == 3 && args[2] == "--moved"
    let words = exactly(2, moved ? Array(args.prefix(2)) : args, "library-reply")
    let lines = inputText()
    guard let first = lines.first else { fail("library-reply needs a line of edit.js library.") }
    var state = LibraryState()
    state.take(readLibrary(first))
    guard let row = state.list?.videos.first(where: { $0.key == words[0] }) else { fail("No row has the key \(words[0]).") }
    guard let action = buttonsOf(row).first(where: { $0.label == words[1] }) else { fail("The row has no button \(words[1]).") }
    let reply = lines.count > 1 ? readReply(lines[1]) : nil
    var copied: String?
    switch followOf(action, row: row, reply: reply, chosen: !moved) {
    case .say(let sentence):
        copied = sentence
        state.said(LibraryWords.copied)
    case .foot(let foot):
        state.said(foot)
    case nil:
        break
    }
    emit(["run": action.run as Any? ?? NSNull(), "copy": copied as Any? ?? NSNull(), "foot": state.footNotice as Any? ?? NSNull()])
}

/// library-space <step>…: one LibraryFocus, given in turn "focus" and "blur" (a button of the window's taking and losing the focus) and
/// "space", "space-repeat" and "space-control" (Space pressed, held, or pressed while a control of AppKit's own has the focus). Prints
/// what each Space does: "control", "held" or "play".
func checkLibrarySpace(_ args: [String]) -> Never {
    var focus = LibraryFocus()
    var answers: [String] = []
    for step in args {
        switch step {
        case "focus": focus.changed(true)
        case "blur": focus.changed(false)
        case "space", "space-repeat", "space-control":
            answers.append(
                spaceKey(repeated: step == "space-repeat", buttonFocused: focus.any, controlFocused: step == "space-control").rawValue)
        default: fail("\"\(step)\" is not a step of library-space.")
        }
    }
    emit(answers)
}

/// run-verb <word>…: how the window's log names that run.
func checkRunVerb(_ args: [String]) -> Never { emit(runVerb(args)) }

/// library-outcome: stdin is one line of `edit.js library`. Prints how the window's log names that look: { outcome, rows }.
func checkLibraryOutcome(_ args: [String]) -> Never {
    _ = exactly(0, args, "library-outcome")
    let made = lookOutcome(readLibrary(inputText().first ?? ""))
    emit(["outcome": made.outcome, "rows": made.rows])
}

/// library-fetch: stdin is a line of `edit.js library`, then steps given to one LibraryFetches in turn: "next <seconds>",
/// "started <key> <seconds>", "ended <key> ok" or "ended <key> failed <words>…", and "lines". Prints { next, runs, lines }: the answer to
/// each `next`, the command each answer would run, and the rows' second lines at the last "lines".
func checkLibraryFetch(_ args: [String]) -> Never {
    _ = exactly(0, args, "library-fetch")
    let lines = inputText()
    guard let first = lines.first, case .list(let list) = readLibrary(first) else { fail("library-fetch needs a list line first.") }
    var fetches = LibraryFetches()
    var next: [Any] = []
    var runs: [[String]] = []
    var shown: [String] = []
    for step in lines.dropFirst() {
        let words = step.split(separator: " ").map(String.init)
        switch (words.first, words.count) {
        case ("next", 2):
            let key = fetches.next(list, now: Double(words[1]) ?? 0)
            next.append(key as Any? ?? NSNull())
            if let key { runs.append(LibraryFetches.command(key)) }
        case ("started", 3): fetches.started(words[1], now: Double(words[2]) ?? 0)
        case ("ended", 3...):
            let ok = words[2] == "ok"
            let said = words.dropFirst(3).joined(separator: " ")
            fetches.ended(words[1], reply: JsonReply(ok: ok, code: ok ? 0 : 1, words: said.isEmpty ? [] : [said], ask: false))
        case ("lines", 1): shown = list.videos.map { fetches.line($0) }
        default: fail("\"\(step)\" is not a step of library-fetch.")
        }
    }
    emit(["next": next, "runs": runs, "lines": shown])
}

/// library-place: stdin is one line of `edit.js library places <id>`. Prints what the window shows of that place: { place, command, items:
/// [{ words, detail, button, run }], refused }: the place, the command the window runs to list it, each item with its second line and its
/// button's label and command (null for none), and the commands it refused. A line that is no place's listing gives no place and no items.
func checkLibraryPlace(_ args: [String]) -> Never {
    _ = exactly(0, args, "library-place")
    guard let list = readPlace(inputText().first ?? "") else {
        emit(["place": NSNull(), "command": NSNull(), "items": [Any](), "refused": [Any]()])
    }
    let items: [Any] = list.items.map { item in
        [
            "words": item.words, "detail": item.detail, "button": item.action?.label as Any? ?? NSNull(),
            "run": item.action?.run as Any? ?? NSNull()
        ]
    }
    emit(["place": list.place, "command": placeCommand(list.place) as Any? ?? NSNull(), "items": items, "refused": list.refused])
}

/// library-place-runs <step>…: steps given to one LibraryPlaces in turn: "choose <view> [count]" (the place's count in the line, none
/// when left out), "looked [count]" (a look ended, its line giving the open place that count), "again" (Look again), "next <seconds>
/// [hidden]" (the window's tick at that time, seen unless hidden) and "ended <place>" (its run ended with an empty listing). Prints the
/// command each "next" runs, null for none; a "next" that runs one starts it.
func checkLibraryPlaceRuns(_ args: [String]) -> Never {
    var places = LibraryPlaces()
    var answers: [Any] = []
    /// A step's count: the number given, or nil when none is.
    func count(_ words: [String]) -> Int? {
        guard words.count > 1 else { return nil }
        guard let made = Int(words[1]) else { fail("\"\(words[1])\" is not a count.") }
        return made
    }
    for step in args {
        let words = step.split(separator: " ").map(String.init)
        switch (words.first, words.count) {
        case ("choose", 2), ("choose", 3): places.choose(words[1], count: words.count == 3 ? count(Array(words.dropFirst())) : nil)
        case ("looked", 1), ("looked", 2): places.looked(count: count(words))
        case ("again", 1): places.again()
        case ("next", 2), ("next", 3):
            guard let now = Double(words[1]), words.count == 2 || words[2] == "hidden" else { fail("\"\(step)\" is not a step of library-place-runs.") }
            if let place = places.due(now: now, visible: words.count == 2), let command = placeCommand(place) {
                places.started(place, now: now)
                answers.append(command)
            } else {
                answers.append(NSNull())
            }
        case ("ended", 2): places.ended(words[1], read: PlaceList(place: words[1], items: [], refused: []))
        default: fail("\"\(step)\" is not a step of library-place-runs.")
        }
    }
    emit(answers)
}

/// library-allowed: every form of command the window may run from a row.
func checkLibraryAllowed(_ args: [String]) -> Never {
    _ = exactly(0, args, "library-allowed")
    emit(allowedForms)
}

/// size-words: what the window says of each size given, a whole number of bytes, or null for one it says nothing of (sizeWords). The
/// tests hold these and Node's kinds.js sizeText to one table of cases, tests/fixtures/size-words.json.
func checkSizeWords(_ args: [String]) -> Never {
    emit(atLeast(1, args, "size-words").map { word -> Any in
        guard let bytes = Int(word) else { fail("\"\(word)\" is not a whole number of bytes.") }
        return sizeWords(bytes) ?? NSNull()
    })
}

/// checkout-of: stdin is what `settings.js show` printed. Prints the checkout its run-from line names, or null.
func checkCheckoutOf(_ args: [String]) -> Never {
    _ = exactly(0, args, "checkout-of")
    emit(checkoutOf(show: String(decoding: readInput(), as: UTF8.self)))
}

/// studio-command <app> <dev|laptop> <checkout|none> <words…>: the command line the window runs `words` with on the development Mac
/// or any other, as { program, arguments }, or null.
func checkStudioCommand(_ args: [String]) -> Never {
    let words = atLeast(4, args, "studio-command")
    guard ["dev", "laptop"].contains(words[1]) else { fail("\"\(words[1])\" is neither dev nor laptop.") }
    emit(commandValue(studioCommand(
        app: words[0], dev: words[1] == "dev", checkout: words[2] == "none" ? nil : words[2], words: Array(words.dropFirst(3)))))
}

/// json-reply: stdin is one command's --json line. Prints { ok, code, words, ask }, or null when it is no reply.
func checkJsonReply(_ args: [String]) -> Never {
    _ = exactly(0, args, "json-reply")
    guard let line = inputText().first, let reply = readReply(line) else { emit(nil) }
    emit(["ok": reply.ok, "code": reply.code, "words": reply.words, "ask": reply.ask])
}

/// library-clock: stdin is steps, each "<event|front|started|finished|due|due-hidden> <seconds>", given to one RefreshClock in turn.
/// Prints the answer to each `due` (the window seen) and `due-hidden` (the window not seen), in order.
func checkLibraryClock(_ args: [String]) -> Never {
    _ = exactly(0, args, "library-clock")
    var clock = RefreshClock()
    var answers: [Bool] = []
    for line in inputText() {
        let words = line.split(separator: " ").map(String.init)
        guard words.count == 2, let now = Double(words[1]) else { fail("\"\(line)\" is not a step and its seconds.") }
        switch words[0] {
        case "event": clock.event(now: now)
        case "front": clock.front(now: now)
        case "started": clock.started(now: now)
        case "finished": clock.finished(now: now)
        case "due": answers.append(clock.due(now: now))
        case "due-hidden": answers.append(clock.due(now: now, visible: false))
        default: fail("\"\(words[0])\" is not a step of the clock.")
        }
    }
    emit(answers)
}

/// window-size <screen>: the window's size on that screen, { width, height, minWidth, minHeight, resizable, autosave }.
func checkWindowSize(_ args: [String]) -> Never {
    let size = windowSize(screen: screenOf(exactly(1, args, "window-size")[0]))
    emit([
        "width": size.width, "height": size.height, "minWidth": size.minWidth, "minHeight": size.minHeight, "resizable": size.resizable,
        "autosave": size.autosave as Any? ?? NSNull()
    ])
}

// MARK: Adding videos (library window design 5.9, plan L2 Task 12)

/// Every `--<name> <value>` among `args`, each name's values in order; every word of `args` must be one of `names`' flags and its value.
func manyFlags(_ args: [String], _ names: [String], _ command: String) -> [String: [String]] {
    var found: [String: [String]] = [:]
    var at = 0
    while at < args.count {
        let flag = args[at]
        guard flag.hasPrefix("--"), names.contains(String(flag.dropFirst(2))), at + 1 < args.count else {
            fail("\(command) takes \(names.map { "--\($0) <value>" }.joined(separator: ", ")), each as often as needed, and was given \"\(flag)\".")
        }
        found[String(flag.dropFirst(2)), default: []].append(args[at + 1])
        at += 2
    }
    return found
}

/// The look on stdin's first line (or `look`, when the caller has read stdin), and the sheet made of it with the choices `args` give: `--path <path>` for each item, in order;
/// `--how <line>=<move|copy>`; `--anyway <line>`; and `--listed <key>`, a row key the library lists. The sheet is nil when the look
/// is not one.
func addSheetOf(_ args: [String], _ command: String, look: String? = nil) -> (read: AddLookRead, sheet: AddSheet?, listed: Set<String>) {
    let given = manyFlags(args, ["path", "how", "anyway", "listed"], command)
    let read = readAddLook(look ?? inputText().first ?? "")
    guard case .look(let look) = read else { return (read, nil, []) }
    var sheet = AddSheet(look: look, paths: given["path"] ?? [])
    for choice in given["how"] ?? [] {
        let parts = choice.split(separator: "=", maxSplits: 1).map(String.init)
        guard parts.count == 2, let line = Int(parts[0]), look.lines.indices.contains(line), let how = AddHow(rawValue: parts[1]) else {
            fail("\"\(choice)\" is not <line>=<move|copy> for a line of this look.")
        }
        sheet.how[line] = how
    }
    for word in given["anyway"] ?? [] {
        guard let line = Int(word), look.lines.indices.contains(line) else { fail("\"\(word)\" is not a line of this look.") }
        sheet.anyway.insert(line)
    }
    return (read, sheet, Set(given["listed"] ?? []))
}

/// add-look [--path <p>]… [--how <line>=<move|copy>]… [--anyway <line>]… [--listed <key>]…: stdin is add.js look's line. Prints what
/// the sheet draws, { screen: "sheet"|"error"|"garbled", title, words, lines: [{ words, detail, note, control, choice, show }], notes,
/// button, enabled }. `words` is an error's words. A line's control is "choice" (Move or Copy), "fixed" (Copy alone), "anyway" (a
/// video already in the library, with Add it anyway) or "none" (turned away); its choice is null where none shows.
func checkAddLook(_ args: [String]) -> Never {
    let (read, made, listed) = addSheetOf(args, "add-look")
    guard let sheet = made else {
        var words: Any = NSNull()
        if case .error(let said) = read { words = said }
        let screen: String
        if case .error = read { screen = "error" } else { screen = "garbled" }
        emit(["screen": screen, "title": NSNull(), "words": words, "lines": [Any](), "notes": [Any](), "button": NSNull(), "enabled": false])
    }
    // Each line's control and choice are the sheet's own (AddSheet.control, shownChoice), which AddViews.swift draws by.
    let lines: [Any] = sheet.look.lines.enumerated().map { at, line in
        [
            "words": line.words, "detail": line.detail, "note": line.note, "control": sheet.control(at).rawValue,
            "choice": sheet.shownChoice(at)?.rawValue as Any? ?? NSNull(), "show": sheet.showable(at, listed: listed) as Any? ?? NSNull()
        ]
    }
    emit([
        "screen": "sheet", "title": sheet.title, "words": NSNull(), "lines": lines, "notes": sheet.notes(), "button": sheet.button,
        "enabled": sheet.count > 0
    ])
}

/// look-outcome [--path <p>]…: stdin is add.js look's line. Prints what the window makes of it for a drop of those paths (lookOutcome):
/// { sheet: true, words: null } for the sheet, or { sheet: false, words } for the foot's words.
func checkLookOutcome(_ args: [String]) -> Never {
    let paths = manyFlags(args, ["path"], "look-outcome")["path"] ?? []
    switch lookOutcome(readAddLook(inputText().first ?? ""), paths: paths) {
    case .sheet: emit(["sheet": true, "words": NSNull()])
    case .say(let words): emit(["sheet": false, "words": words])
    }
}

/// add-request, with add-look's flags: the one line the sheet sends `add.js add`, as a JSON string.
func checkAddRequest(_ args: [String]) -> Never {
    guard let sheet = addSheetOf(args, "add-request").sheet else { fail("add-request was given no look.") }
    emit(sheet.request())
}

/// An AddingRow as JSON's { index, name, words, key, running, addedAt }.
func addingRowValue(_ row: AddingRow) -> Any {
    [
        "index": row.index, "name": row.name, "words": row.words, "key": row.key as Any? ?? NSNull(), "running": row.running,
        "addedAt": row.addedAt as Any? ?? NSNull()
    ]
}

/// adding-rows, with add-look's flags: the rows the sheet's Add makes at once.
func checkAddingRows(_ args: [String]) -> Never {
    guard let sheet = addSheetOf(args, "adding-rows").sheet else { fail("adding-rows was given no look.") }
    emit(addingRows(sheet).map(addingRowValue))
}

/// adding-shown <now> [<at>]: stdin's first line is a JSON list of rows, as adding-rows prints them. Each line after it is taken in
/// turn: one of add.js add's events goes through addingAfter at `at` (`now` when it is not given), and a line that holds an event
/// it cannot read changes nothing; "end" is a run's end (addingEnded); any other is `edit.js library`'s line. Prints the rows shown at
/// `now`.
func checkAddingShown(_ args: [String]) -> Never {
    guard (1...2).contains(args.count) else { fail("adding-shown takes <now> and maybe <at>, and was given \(args.count) words.") }
    guard let now = Double(args[0]) else { fail("\"\(args[0])\" is not a time.") }
    guard let at = args.count == 2 ? Double(args[1]) : now else { fail("\"\(args[1])\" is not a time.") }
    let lines = inputText()
    guard let first = lines.first, let given = (try? JSONSerialization.jsonObject(with: Data(first.utf8))) as? [[String: Any]] else {
        fail("adding-shown's first line is not a list of rows.")
    }
    let rows: [AddingRow] = given.map { object in
        let f = LineFields(object: object)
        guard let index = f.int("index"), let name = f.string("name"), let words = f.string("words"), let running = f.bool("running") else {
            fail("a row is not whole: \(object)")
        }
        return AddingRow(index: index, name: name, words: words, key: f.string("key"), running: running, addedAt: f.double("addedAt"))
    }
    var shown = rows
    var state = LibraryState()
    for line in lines.dropFirst() {
        if line == "end" {
            shown = addingEnded(shown)
        } else if let object = objectOf(line), object["event"] != nil {
            if let event = readAddEvent(line) { shown = addingAfter(shown, event, now: at) }
        } else {
            state.take(readLibrary(line))
        }
    }
    emit(addingShown(shown, list: state.list, now: now).map(addingRowValue))
}

/// adding-count <view> <now> <count|none>: stdin's first line is a JSON list of rows, as adding-rows prints them, and a second, when
/// there is one, is `edit.js library`'s line. Prints { adding, count }: the rows view `view` draws first at `now` (addingCount), and
/// its sidebar count with Node's `count` (sidebarCount).
func checkAddingCount(_ args: [String]) -> Never {
    let words = exactly(3, args, "adding-count")
    guard let now = Double(words[1]) else { fail("\"\(words[1])\" is not a time.") }
    let count: Int?
    if words[2] == "none" {
        count = nil
    } else {
        guard let given = Int(words[2]) else { fail("\"\(words[2])\" is neither a count nor none.") }
        count = given
    }
    let lines = inputText()
    guard let first = lines.first, let given = (try? JSONSerialization.jsonObject(with: Data(first.utf8))) as? [[String: Any]] else {
        fail("adding-count's first line is not a list of rows.")
    }
    let rows: [AddingRow] = given.map { object in
        let f = LineFields(object: object)
        guard let index = f.int("index"), let name = f.string("name"), let said = f.string("words"), let running = f.bool("running") else {
            fail("a row is not whole: \(object)")
        }
        return AddingRow(index: index, name: name, words: said, key: f.string("key"), running: running, addedAt: f.double("addedAt"))
    }
    var state = LibraryState()
    if lines.count > 1 { state.take(readLibrary(lines[1])) }
    let adding = addingCount(view: words[0], rows: rows, list: state.list, now: now)
    emit(["adding": adding, "count": sidebarCount(count, adding: adding) as Any? ?? NSNull()])
}

/// add-run-code: stdin is add.js add's lines. Prints the code the log gives that run (addRunCode), from the lines that are events.
func checkAddRunCode(_ args: [String]) -> Never {
    _ = exactly(0, args, "add-run-code")
    emit(addRunCode(inputText().compactMap(readAddEvent)))
}

/// add-event: stdin is add.js add's lines. Prints each as { event, index, … } with its words (and a failure's code, or null), or null
/// for a line that is no event.
func checkAddEvent(_ args: [String]) -> Never {
    _ = exactly(0, args, "add-event")
    let events: [Any] = inputText().map { line in
        switch readAddEvent(line) {
        case .progress(let index, let words): return ["event": "progress", "index": index, "words": words]
        case .added(let index, let key, let words): return ["event": "added", "index": index, "key": key, "words": words]
        case .failed(let index, let words, let code): return ["event": "failed", "index": index, "code": code as Any? ?? NSNull(), "words": words]
        case .stopped(let index, let words): return ["event": "stopped", "index": index, "words": words]
        case .done(let added, let failed, let stopped): return ["event": "done", "added": added, "failed": failed, "stopped": stopped]
        case nil: return NSNull()
        }
    }
    emit(events)
}

/// add-command <app> <dev|laptop> <checkout|none> <look|add>: add.js's command line, { program, arguments }, or null.
func checkAddCommand(_ args: [String]) -> Never {
    let words = exactly(4, args, "add-command")
    guard ["dev", "laptop"].contains(words[1]) else { fail("\"\(words[1])\" is neither dev nor laptop.") }
    guard let verb = AddVerb(rawValue: words[3]) else { fail("\"\(words[3])\" is neither look nor add.") }
    emit(commandValue(addCommand(app: words[0], dev: words[1] == "dev", checkout: words[2] == "none" ? nil : words[2], verb: verb)))
}

// MARK: Files.swift

/// files-may-start <yes|no> <yes|no> <yes|no>: whether a files job may start while one runs, a look runs and a sheet is up.
func checkFilesMayStart(_ args: [String]) -> Never {
    let words = exactly(3, args, "files-may-start")
    emit(filesMayStart(running: yesNo(words[0]), looking: yesNo(words[1]), sheet: yesNo(words[2])))
}

/// files-limit <job>: the longest that job is waited for, in seconds, or null.
func checkFilesLimit(_ args: [String]) -> Never {
    emit(filesLimit(for: filesJobOf(exactly(1, args, "files-limit")[0])) as Any? ?? NSNull())
}

/// trash-command <app> <dev|laptop> <checkout|none> [job]: the command line of the look of the files job `job`, trash.js look without
/// one, { program, arguments }, or null.
func checkTrashCommand(_ args: [String]) -> Never {
    let words = atLeast(3, args, "trash-command")
    emit(commandValue(filesLookCommand(app: words[0], dev: words[1] == "dev", checkout: words[2] == "none" ? nil : words[2], job: words.count > 3 ? filesJobOf(words[3]) : .trash)))
}

/// trash-look: stdin is the line a look printed (trash.js, dropdelete.js), or nothing when it printed none. Prints { sheet: { title,
/// list, stays, warning, button, keys } } or { say } for the foot.
func checkTrashLook(_ args: [String]) -> Never {
    _ = exactly(0, args, "trash-look")
    switch sheetOutcome(inputText().first) {
    case .sheet(let look):
        emit(["sheet": ["title": look.title, "list": look.list, "stays": look.stays, "warning": look.warning as Any? ?? NSNull(), "button": look.button, "keys": look.keys]])
    case .say(let words):
        emit(["say": words])
    }
}

/// trash-request <id> <key>…: the request line a take after a look is given, or null.
func checkTrashRequest(_ args: [String]) -> Never {
    let words = atLeast(1, args, "trash-request")
    emit(takeRequest(id: words[0], keys: Array(words.dropFirst())))
}

/// files-quit <job>: "wait" when the app's quit waits for that job to end, else "end".
func checkFilesQuit(_ args: [String]) -> Never {
    emit(quitWaits(for: filesJobOf(exactly(1, args, "files-quit")[0])) ? "wait" : "end")
}

/// The FilesJob that `word` names.
func filesJobOf(_ word: String) -> FilesJob {
    guard let job = FilesJob(rawValue: word) else { fail("\"\(word)\" is not a files job.") }
    return job
}

/// files-command <app> <dev|laptop> <checkout|none> <job>: the command line of a files job's script, { program, arguments }, or null.
func checkFilesCommand(_ args: [String]) -> Never {
    let words = exactly(4, args, "files-command")
    guard ["dev", "laptop"].contains(words[1]) else { fail("\"\(words[1])\" is neither dev nor laptop.") }
    emit(commandValue(filesCommand(app: words[0], dev: words[1] == "dev", checkout: words[2] == "none" ? nil : words[2], job: filesJobOf(words[3]))))
}

/// files-request <job> <id> <folder|none>: the request line the job's script is given, or null.
func checkFilesRequest(_ args: [String]) -> Never {
    let words = exactly(3, args, "files-request")
    emit(filesRequest(job: filesJobOf(words[0]), id: words[1], to: words[2] == "none" ? nil : words[2]))
}

/// files-line: stdin is lines a files script printed, empty ones among them. Prints each as { event, words } or { event, ok, code,
/// words }, or null for a line that is neither.
func checkFilesLine(_ args: [String]) -> Never {
    _ = exactly(0, args, "files-line")
    var lines = String(decoding: readInput(), as: UTF8.self).split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
    if lines.last == "" { lines.removeLast() }
    let read: [Any] = lines.map { line in
        switch readFilesLine(line) {
        case .progress(let words): return ["event": "progress", "words": words]
        case .done(let ok, let code, let words): return ["event": "done", "ok": ok, "code": code, "words": words]
        case nil: return NSNull()
        }
    }
    emit(read)
}

/// files-row <key>: stdin is a line of `edit.js library`. Prints what the window took of the row `key`: { button, actions, files:
/// [[button]], projects: [button], words, runs, refused }.
func checkFilesRow(_ args: [String]) -> Never {
    let words = exactly(1, args, "files-row")
    guard let first = inputText().first else { fail("files-row needs a line of edit.js library.") }
    var state = LibraryState()
    state.take(readLibrary(first))
    guard let row = state.list?.videos.first(where: { $0.key == words[0] }) else { fail("No row has the key \(words[0]).") }
    emit([
        "button": actionValue(row.button) as Any? ?? NSNull(),
        "actions": row.actions.map { actionValue($0) as Any },
        "files": row.files.map { file in file.actions.map { actionValue($0) as Any } },
        "projects": row.projects.map { actionValue($0.action) as Any? ?? NSNull() },
        "words": row.words, "runs": row.runs, "refused": state.list?.refused ?? []
    ])
}

/// files-run <job>: stdin is what one files job meets in turn: a line its script printed, or "stop". Prints { words (the foot's, or
/// null), stop (whether Stop is offered), stops (what each "stop" did), end (the foot's words once it ends), code (the log's) }.
func checkFilesRun(_ args: [String]) -> Never {
    var run = FilesRun(job: filesJobOf(exactly(1, args, "files-run")[0]))
    var stops: [Bool] = []
    for line in inputText() {
        if line == "stop" { stops.append(run.stop()) } else { run.took(line) }
    }
    emit(["words": run.progress as Any? ?? NSNull(), "stop": run.offersStop, "stops": stops, "end": run.endWords, "code": run.code])
}

/// files-foot [--said <words>]: stdin is lines of `edit.js library`, `--said` giving the foot a button's words after the first. Prints
/// the foot's notice { idle, working, lines }: with no files job under way, and with one, and the most lines it takes, null for no limit.
func checkFilesFoot(_ args: [String]) -> Never {
    let given = flags(args, ["said"], "files-foot")
    var state = LibraryState()
    for (at, line) in inputText().enumerated() {
        state.take(readLibrary(line))
        if at == 0 { state.said(given["said"]) }
    }
    emit([
        "idle": state.footNotice as Any? ?? NSNull(), "working": state.footNoticeWhileWorking as Any? ?? NSNull(),
        "lines": state.footNoticeLines as Any? ?? NSNull()
    ])
}

/// wrap <width|none> <spacing> <w>…: the lines buttons of widths `w` go onto, each as their indexes (wrappedRows).
func checkWrap(_ args: [String]) -> Never {
    let words = atLeast(2, args, "wrap")
    let numbers = words.dropFirst().map { word -> Double in
        guard let number = Double(word) else { fail("\"\(word)\" is not a number.") }
        return number
    }
    let width = words[0] == "none" ? Double.infinity : Double(words[0]) ?? 0
    emit(wrappedRows(Array(numbers.dropFirst()), spacing: numbers[0], width: width))
}

/// drop-kind [--path <p>]… [--type <t>]… [--promise <t>]…: what a drop holds, { kind: "files"|"promised"|"nothing", paths }. The
/// promise types are AppKit's own, NSFilePromiseReceiver.readableDraggedTypes, unless --promise gives others.
func checkDropKind(_ args: [String]) -> Never {
    let given = manyFlags(args, ["path", "type", "promise"], "drop-kind")
    let promises = given["promise"] ?? NSFilePromiseReceiver.readableDraggedTypes
    switch dropKind(paths: given["path"] ?? [], types: given["type"] ?? [], promiseTypes: promises) {
    case .files(let paths): emit(["kind": "files", "paths": paths])
    case .promised: emit(["kind": "promised", "paths": [String]()])
    case .nothing: emit(["kind": "nothing", "paths": [String]()])
    }
}

/// drop-ready <screen> <dev|laptop> <checkout|none> <sheet|none>: whether the window may look at a drop now.
func checkDropReady(_ args: [String]) -> Never {
    let words = exactly(4, args, "drop-ready")
    guard ["dev", "laptop"].contains(words[1]) else { fail("\"\(words[1])\" is neither dev nor laptop.") }
    guard ["sheet", "none"].contains(words[3]) else { fail("\"\(words[3])\" is neither sheet nor none.") }
    emit(dropReady(screen: screenOf(words[0]), onDevMac: words[1] == "dev", checkout: words[2] == "none" ? nil : words[2], sheetOpen: words[3] == "sheet"))
}

/// adding-queue, with add-look's flags: stdin's first line is the look; the queue of Adds after each line after it in turn: "chose"
/// (Add, on the sheet the look and the flags make), "event <line>" (one of add.js add's lines, taken at 1000), "end [<status>]" (the
/// running run's add.js ended, with 0 when no status is given), "stop" (Stop and quit's stopAll) or "stop <run>" (Stop on a row of
/// that run). Prints { rows: [{ run, index, words, running, stop }], queued: [run], running, started: [run], adding, said: [words] }:
/// a row's `stop` the words of its Stop (stopWords), or null; `started` the runs handed back to start, in order, and `said` the
/// words each end gave the foot.
func checkAddingQueue(_ args: [String]) -> Never {
    let lines = inputText()
    guard let sheet = addSheetOf(args, "adding-queue", look: lines.first ?? "").sheet, let request = sheet.request() else {
        fail("adding-queue was given no look with a path for each item.")
    }
    var queue = AddingQueue()
    var started: [Int] = []
    var said: [String] = []
    for line in lines.dropFirst() {
        if line == "chose" {
            if let start = queue.chose(sheet, request: request) { started.append(start.run) }
        } else if line.hasPrefix("event ") {
            if let event = readAddEvent(String(line.dropFirst(6))) { queue.took(event, now: 1000) }
        } else if line == "end" || line.hasPrefix("end ") {
            guard let status = line == "end" ? 0 : Int32(line.dropFirst(4)) else { fail("\"\(line)\" is not end <status>.") }
            let end = queue.ended(status: status)
            if let words = end.said { said.append(words) }
            if let next = end.next { started.append(next.run) }
        } else if line == "stop" {
            queue.stopAll()
        } else if line.hasPrefix("stop ") {
            guard let run = Int(line.dropFirst(5)) else { fail("\"\(line)\" is not stop <run>.") }
            _ = queue.stop(run: run)
        } else {
            fail("\"\(line)\" is not chose, event <line>, end [<status>], stop or stop <run>.")
        }
    }
    emit([
        "rows": queue.rows.map { row -> [String: Any] in
            ["run": row.run, "index": row.index, "words": row.words, "running": row.running, "stop": queue.stopWords(row) as Any? ?? NSNull()]
        },
        "queued": queue.queued.map(\.run), "running": queue.running as Any? ?? NSNull(), "started": started, "adding": queue.isAdding,
        "said": said
    ])
}

/// drops-flushed [--path <p>]…: the drops that waited, as one drop is made of them (dropsFlushed).
func checkDropsFlushed(_ args: [String]) -> Never {
    emit(dropsFlushed(manyFlags(args, ["path"], "drops-flushed")["path"] ?? []))
}

/// add-look-limit <n>: the longest add.js look at n dropped paths may take, in seconds.
func checkAddLookLimit(_ args: [String]) -> Never {
    guard let paths = Int(exactly(1, args, "add-look-limit")[0]) else { fail("\"\(args[0])\" is not a count of paths.") }
    emit(addLookLimit(paths: paths))
}

/// add-quit <yes|no>: what a quit does while videos are (yes) or are not (no) being added: "go" or "ask".
func checkAddQuit(_ args: [String]) -> Never {
    switch addQuit(adding: yesNo(exactly(1, args, "add-quit")[0])) {
    case .go: emit("go")
    case .ask: emit("ask")
    }
}

// MARK: AddClient.swift

/// The client that add-client runs, kept here for the whole run.
var addClient: AddClient?

/// add-client <program> <arguments…> [--cancel-after <n> | --stop-after <n>]: starts the program through an AddClient with the
/// checker's own environment, and with the checker's stdin, read to its end, as the request. At the n-th line it cancels (closes the
/// child's stdin) or stops (SIGTERM) it. Half a second after the first end it prints { started, lines, code, ends }: the lines in
/// the order they came, the end's status and how many ends came. When the program cannot be started it prints started false, no
/// lines and a null code, half a second on, to show that no end came. The child's stderr is never printed.
func checkAddClient(_ args: [String]) -> Never {
    var words = atLeast(1, args, "add-client")
    var after: (count: Int, stop: Bool)?
    if words.count >= 3, ["--cancel-after", "--stop-after"].contains(words[words.count - 2]) {
        guard let count = Int(words[words.count - 1]), count >= 1 else { fail("\"\(words[words.count - 1])\" is not a count of lines.") }
        after = (count, words[words.count - 2] == "--stop-after")
        words.removeLast(2)
    }
    let request = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    let client = AddClient(command: Command(program: words[0], arguments: Array(words.dropFirst())), environment: ProcessInfo.processInfo.environment)
    var lines: [String] = []
    var code: Int32?
    var ends = 0
    let report = { (started: Bool) in
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            emit(["started": started, "lines": lines, "code": code.map { Int($0) } as Any? ?? NSNull(), "ends": ends])
        }
    }
    client.onLine = { line in
        lines.append(line)
        guard let after, lines.count == after.count else { return }
        if after.stop { client.stop() } else { client.cancel() }
    }
    client.onEnd = { status in
        ends += 1
        code = status
        if ends == 1 { report(true) }
    }
    if client.start(request: request) {
        addClient = client
    } else {
        report(false)
    }
    dispatchMain()
}

// MARK: Chat.swift

/// The Bool that `word` says: true or false.
func trueOrFalse(_ word: String) -> Bool {
    switch word {
    case "true": return true
    case "false": return false
    default: fail("\"\(word)\" is neither true nor false.")
    }
}

/// stdin as a JSON object.
func objectInput() -> [String: Any] {
    guard let object = objectOf(String(decoding: readInput(), as: UTF8.self)) else { fail("stdin is not a JSON object.") }
    return object
}

/// The lines of stdin, each ended by a line feed.
func chatInputLines() -> [String] {
    var lines = String(decoding: readInput(), as: UTF8.self).components(separatedBy: "\n")
    if lines.last == "" { lines.removeLast() }
    return lines
}

func checkChatOffered(_ args: [String]) -> Never {
    let words = exactly(2, args, "chat-offered")
    emit(["offered": chatOffered(shipped: trueOrFalse(words[0]), fake: trueOrFalse(words[1])), "shipped": chatShipped])
}

/// chat-failed <home> <now in ms>: the failure noted in that home, as the app notes a chat that couldn't start.
func checkChatFailed(_ args: [String]) -> Never {
    let words = exactly(2, args, "chat-failed")
    guard let now = Double(words[1]) else { fail("chat-failed takes a home and a time in milliseconds.") }
    emit(["noted": noteChatStartFailed(home: words[0], now: Date(timeIntervalSince1970: now / 1000))])
}

/// chat-failed-command <app> <dev|laptop> <checkout|none>: the host's command when it is run only to note a failure.
func checkChatFailedCommand(_ args: [String]) -> Never {
    let words = exactly(3, args, "chat-failed-command")
    emit(commandValue(chatFailedCommand(app: words[0], dev: words[1] == "dev", checkout: words[2] == "none" ? nil : words[2])))
}

/// page-kind <kind>: the margin beside a page of that kind, and what is said of one that couldn't be shown.
func checkPageKind(_ args: [String]) -> Never {
    let words = exactly(1, args, "page-kind")
    emit(["margin": pageMargin(kind: words[0]), "fault": pageFaultLine(kind: words[0])])
}

func checkChatCommand(_ args: [String]) -> Never {
    let words = exactly(3, args, "chat-command")
    emit(commandValue(chatCommand(app: words[0], dev: words[1] == "dev", checkout: words[2] == "none" ? nil : words[2])))
}

/// Whether each line of stdin is one readChatLine reads: { read }.
func checkChatLines(_ args: [String]) -> Never {
    _ = exactly(0, args, "chat-lines")
    emit(["read": chatInputLines().map { readChatLine($0) != nil }])
}

/// The title and the line under it of each chat of a `chats` line: stdin { line, names }, `zone` the time zone's name.
func checkChatTitles(_ args: [String]) -> Never {
    let words = exactly(1, args, "chat-titles")
    let input = objectInput()
    guard let zone = TimeZone(identifier: words[0]), let line = input["line"] as? String, let names = input["names"] as? [String: String],
          case .chats(let chats)? = readChatLine(line) else { fail("chat-titles takes a zone, and stdin's chats line and names.") }
    emit(chats.map { [chatTitle($0, names: names, zone: zone), chatUnder($0, names: names, zone: zone) as Any? ?? NSNull()] })
}

/// A card's draft after its acts: stdin { questions, acts: [["pick", q, o] | ["type", q, words]] }, printed as { atOnce, answers }.
func checkChatCard(_ args: [String]) -> Never {
    _ = exactly(0, args, "chat-card")
    let input = objectInput()
    let line: [String: Any] = ["chat": 1, "event": "card", "id": "a", "card": "c", "questions": input["questions"] ?? NSNull()]
    guard let data = try? JSONSerialization.data(withJSONObject: line), case .card(_, _, let questions)? = readChatLine(String(decoding: data, as: UTF8.self)),
          let acts = input["acts"] as? [[Any]] else { fail("chat-card takes questions and acts.") }
    var draft = CardDraft(questions)
    for act in acts {
        guard act.count == 3, let what = act[0] as? String, let question = act[1] as? Int else { fail("An act is three words.") }
        if what == "pick", let option = act[2] as? Int {
            draft.pick(question, option)
        } else if what == "type", let words = act[2] as? String {
            draft.typing(question, words)
        } else {
            fail("An act picks or types.")
        }
    }
    emit(["atOnce": draft.atOnce, "answers": draft.answers.map { $0.map(\.object) } as Any? ?? NSNull()])
}

/// The ChatTarget a step's word or object names: "new", { video } or { chat }.
func chatTargetOf(_ value: Any) -> ChatTarget {
    if value as? String == "new" { return .new }
    if let object = value as? [String: String] {
        if let video = object["video"] { return .video(video) }
        if let chat = object["chat"] { return .chat(chat) }
    }
    fail("\(value) is no target.")
}

func chatTargetValue(_ target: ChatTarget) -> Any {
    switch target {
    case .new: return "new"
    case .video(let video): return ["video": video]
    case .chat(let id): return ["chat": id]
    }
}

func chatStateValue(_ state: ChatState) -> [String: Any] {
    let null: Any = NSNull()
    let host: String
    switch state.host {
    case .off: host = "off"
    case .starting: host = "starting"
    case .up: host = "up"
    case .ended: host = "ended"
    }
    let phase: String
    switch state.phase {
    case .none: phase = "none"
    case .opening: phase = "opening"
    case .ready: phase = "ready"
    case .old: phase = "old"
    case .shut: phase = "shut"
    }
    var ask: Any = null
    switch state.ask {
    case .leave(let target, _)?: ask = ["leave", chatTargetValue(target)]
    case .delete(let id)?: ask = ["delete", id]
    case nil: break
    }
    let items: [[Any]] = state.items.map { item in
        switch item.kind {
        case .hers(let words, let waits): return ["hers", words, waits]
        case .claude(let text): return ["claude", text]
        case .card(let card): return ["card", card.card, card.answers.map { $0.map(\.object) } as Any? ?? null, card.gone]
        case .note(let words): return ["note", words]
        }
    }
    return ["host": host, "hostGone": state.hostGone, "failures": state.failures, "entries": state.entries.map(\.id), "shown": state.shown.map(chatTargetValue) ?? null,
            "phase": phase, "ask": ask, "jobs": state.jobs, "quitting": state.quitting, "items": items, "itemIds": state.items.map(\.id),
            "older": state.older, "draft": state.draft, "line": state.line as Any? ?? null, "working": state.working,
            "boxOpen": state.boxOpen, "canSend": state.canSend, "canStop": state.canStop, "canDelete": state.canDelete,
            "answering": state.answering, "openID": state.openID as Any? ?? null, "waitsForOpen": state.waitsForOpen, "shownVideo": state.shownVideo as Any? ?? null,
            "startsAnew": state.startsAnew,
            "page": state.page.map { ["at": $0.at, "kind": $0.kind, "title": $0.title, "folder": $0.folder, "file": $0.file] as [String: Any] } as Any? ?? null,
            "cards": state.items.compactMap { item -> [Any]? in
                guard case .card(let card) = item.kind else { return nil }
                let draft = state.cardDraft(item.id, card.questions)
                return [card.card, draft.typed(0) as Any? ?? null, draft.answers.map { $0.map(\.object) } as Any? ?? null]
            }]
}

/// Steps applied to a new state: stdin a list of ["took", event], ["choose", target, words|null] and each other act by its name with
/// its arguments. Printed as { sent, state }: every request's line without "chat", and the state with what VoiceOver was told.
func checkChatRun(_ args: [String]) -> Never {
    _ = exactly(0, args, "chat-run")
    guard let steps = (try? JSONSerialization.jsonObject(with: readInput())) as? [[Any]] else { fail("chat-run takes a list of steps.") }
    var state = ChatState()
    var sent: [Any] = []
    var says: [String] = []
    for step in steps {
        guard let act = step.first as? String else { fail("A step starts with its name.") }
        let word = { (at: Int) -> String in
            guard step.count > at, let word = step[at] as? String else { fail("\(act) takes a word at \(at).") }
            return word
        }
        let before = state
        var out: [ChatRequest] = []
        switch act {
        case "started": state.started()
        case "hostEnded": state.hostEnded(status: Int32(step[1] as? Int ?? 0))
        case "gaveUp": state.gaveUp()
        case "quitting": state.quitting = true
        case "took":
            guard let data = try? JSONSerialization.data(withJSONObject: step[1]), let event = readChatLine(String(decoding: data, as: UTF8.self)) else { fail("\(step[1]) is no event.") }
            out = state.took(event)
        case "choose": out = state.choose(chatTargetOf(step[1]), words: step.count > 2 ? step[2] as? String : nil)
        case "confirm": out = state.confirm()
        case "cancelAsk": state.cancelAsk()
        case "type": state.type(word(1))
        case "send": out = state.send(message: word(1))
        case "answer":
            guard let answers = step[2] as? [[String: Any]] else { fail("answer takes a card and answers.") }
            out = state.answer(word(1), answers.map { answer in
                if let labels = answer["picked"] as? [String] { return .picked(labels) }
                return .typed(answer["typed"] as? String ?? "")
            })
        case "stop": out = state.stop()
        case "stopJobs": out = state.stopJobs()
        case "askDelete": state.askDelete(word(1))
        case "openAgain": out = state.openAgain()
        case "pickCard": state.pickCard(word(1), step[2] as? Int ?? -1, step[3] as? Int ?? -1)
        case "typeCard": state.typeCard(word(1), step[2] as? Int ?? -1, step[3] as? String ?? "")
        case "suggest": state.suggest(word(1), video: step[2] as? String)
        case "closePage": state.closePage()
        case "pageShown": out = state.pageShown(at: step[1] as? Int ?? -1, shown: step[2] as? Bool ?? false)
        default: fail("chat-run knows no act \"\(act)\".")
        }
        for request in out {
            guard let line = request.line, var object = objectOf(line) else { fail("a request made no line.") }
            object["chat"] = nil
            sent.append(object)
        }
        if let said = chatSays(from: before, to: state) { says.append(said) }
    }
    var value = chatStateValue(state)
    value["says"] = says
    emit(["sent": sent, "state": value])
}

func checkBoxKey(_ args: [String]) -> Never {
    let words = exactly(2, args, "box-key")
    emit(boxKey(command: words[0], shift: words[1] == "true").rawValue)
}

func checkFollowsEnd(_ args: [String]) -> Never {
    let words = exactly(1, args, "follows-end")
    guard let below = Double(words[0]) else { fail("follows-end takes a number.") }
    emit(followsEnd(below: below))
}

// MARK: ChatText.swift

private func chatSpanValue(_ span: ChatSpan) -> Any {
    if span.link { return ["a", span.text] }
    return span.medium ? ["m", span.text] : span.text
}

/// stdin's text as its blocks: ["p",spans], ["h",spans], ["li",depth,mark,spans], ["code",text], ["table",header,rows].
func checkChatText(_ args: [String]) -> Never {
    _ = exactly(0, args, "chat-text")
    let value = { (spans: [ChatSpan]) -> [Any] in spans.map(chatSpanValue) }
    let blocks: [[Any]] = chatBlocks(String(decoding: readInput(), as: UTF8.self)).map { block in
        switch block {
        case .paragraph(let spans): return ["p", value(spans)]
        case .heading(let spans): return ["h", value(spans)]
        case .item(let depth, let mark, let spans): return ["li", depth, mark, value(spans)]
        case .code(let text): return ["code", text]
        case .table(let header, let rows): return ["table", header.map(value), rows.map { $0.map(value) }]
        }
    }
    emit(blocks)
}

func checkChatLink(_ args: [String]) -> Never {
    let words = exactly(1, args, "chat-link")
    emit(chatLink(words[0])?.absoluteString)
}

// MARK: ChatClient.swift

private var chatClient: ChatClient?

/// Runs the program, sends it stdin's lines, ends it and waits for its end, at most 5 s: { started, lines, code, ends }, each line
/// as its JSON.
func checkChatClient(_ args: [String]) -> Never {
    let words = atLeast(1, args, "chat-client")
    let requests = chatInputLines()
    let client = ChatClient(command: Command(program: words[0], arguments: Array(words.dropFirst())), environment: ProcessInfo.processInfo.environment)
    var lines: [Any] = []
    var code: Int32?
    var ends = 0
    let report = { (started: Bool) in
        emit(["started": started, "lines": lines, "code": code.map { Int($0) } as Any? ?? NSNull(), "ends": ends])
    }
    client.onLines = { batch in
        for line in batch { lines.append(objectOf(line) ?? ["unread": line]) }
    }
    client.onEnd = { status in
        ends += 1
        code = status
        // A second end, which there must never be, would be counted here.
        if ends == 1 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { report(true) } }
    }
    if !client.start() { report(false) }
    chatClient = client
    for request in requests { client.send(request) }
    client.end()
    client.send("{\"chat\":1,\"do\":\"list\"}")
    DispatchQueue.main.asyncAfter(deadline: .now() + 5) { report(true) }
    dispatchMain()
}

// MARK: The commands

let arguments = Array(CommandLine.arguments.dropFirst())
guard let command = arguments.first else { fail("studio-check needs a command.") }
let rest = Array(arguments.dropFirst())

switch command {
case "split": checkSplit(rest)
case "engine-command": checkEngineCommand(rest)
case "agent-command": checkAgentCommand(rest)
case "environment": checkEnvironment(rest)
case "launch": checkLaunch(rest)
case "translocated": checkTranslocated(rest)
case "move-target": checkMoveTarget(rest)
case "other-copy": checkOtherCopy(rest)
case "agent-file": checkAgentFile(rest)
case "guide-paths": checkGuidePaths(rest)
case "guide-folder": checkGuideFolder(rest)
case "url": checkURL(rest)
case "names": checkNames(rest)
case "next": checkNext(rest)
case "state": checkState(rest)
case "steps": checkSteps(rest)
case "reply": checkReply(rest)
case "next-from-status": checkNextFromStatus(rest)
case "offers": checkOffers(rest)
case "agent": checkAgent(rest)
case "drive": checkDrive(rest)
case "pdf": checkPDF(rest)
case "move": checkMove(rest)
case "uninstall": checkUninstall(rest)
case "run": checkRun(rest)
case "limited-run": checkLimitedRun(rest)
case "gate-next": checkGateNext(rest)
case "update-quit": checkUpdateQuit(rest)
case "idle-after": checkIdleAfter(rest)
case "ends-check": checkEndsCheck(rest)
case "may-check": checkMayCheck(rest)
case "keeps-ask": checkKeepsAsk(rest)
case "mark-due": checkMarkDue(rest)
case "waited-too-long": checkWaitedTooLong(rest)
case "channels": checkChannels(rest)
case "channels-after": checkChannelsAfter(rest)
case "updating-commands": checkUpdatingCommands(rest)
case "upkeep-next": checkUpkeepNext(rest)
case "upkeep-command": checkUpkeepCommand(rest)
case "upkeep-line": checkUpkeepLine(rest)
case "no-line": checkNoLine(rest)
case "upkeep-files": checkUpkeepFiles(rest)
case "window-waits": checkWindowWaits(rest)
case "slept": checkSlept(rest)
case "upkeep-marker-due": checkUpkeepMarkerDue(rest)
case "idle-gave-up": checkIdleGaveUp(rest)
case "other-copies": checkOtherCopies(rest)
case "after-updater": checkAfterUpdater(rest)
case "unpacking-after": checkUnpackingAfter(rest)
case "time-up": checkTimeUp(rest)
case "decide": checkDecide(rest)
case "hand-over": checkHandOver(rest)
case "window-may-check": checkWindowMayCheck(rest)
case "upkeep-sentences": checkUpkeepSentences(rest)
case "take-over-words": checkTakeOverWords(rest)
case "take-over-phase": checkTakeOverPhase(rest)
case "take-over-command": checkTakeOverCommand(rest)
case "take-over-next": checkTakeOverNext(rest)
case "quit-act": checkQuitAct(rest)
case "to-ask": checkToAsk(rest)
case "take-over-mark-due": checkTakeOverMarkDue(rest)
case "fonts": checkFonts(rest)
case "button-width": checkButtonWidth(rest)
case "button-share": checkButtonShare(rest)
case "library": checkLibrary(rest)
case "library-allowed": checkLibraryAllowed(rest)
case "size-words": checkSizeWords(rest)
case "library-place": checkLibraryPlace(rest)
case "library-place-runs": checkLibraryPlaceRuns(rest)
case "library-reply": checkLibraryReply(rest)
case "library-space": checkLibrarySpace(rest)
case "run-verb": checkRunVerb(rest)
case "library-outcome": checkLibraryOutcome(rest)
case "library-fetch": checkLibraryFetch(rest)
case "json-reply": checkJsonReply(rest)
case "checkout-of": checkCheckoutOf(rest)
case "studio-command": checkStudioCommand(rest)
case "library-clock": checkLibraryClock(rest)
case "window-size": checkWindowSize(rest)
case "add-look": checkAddLook(rest)
case "add-request": checkAddRequest(rest)
case "look-outcome": checkLookOutcome(rest)
case "adding-rows": checkAddingRows(rest)
case "adding-shown": checkAddingShown(rest)
case "adding-count": checkAddingCount(rest)
case "add-run-code": checkAddRunCode(rest)
case "add-event": checkAddEvent(rest)
case "add-command": checkAddCommand(rest)
case "drop-kind": checkDropKind(rest)
case "drop-ready": checkDropReady(rest)
case "add-quit": checkAddQuit(rest)
case "add-look-limit": checkAddLookLimit(rest)
case "adding-queue": checkAddingQueue(rest)
case "drops-flushed": checkDropsFlushed(rest)
case "add-client": checkAddClient(rest)
case "files-command": checkFilesCommand(rest)
case "files-request": checkFilesRequest(rest)
case "files-line": checkFilesLine(rest)
case "files-row": checkFilesRow(rest)
case "files-run": checkFilesRun(rest)
case "files-foot": checkFilesFoot(rest)
case "files-quit": checkFilesQuit(rest)
case "files-may-start": checkFilesMayStart(rest)
case "files-limit": checkFilesLimit(rest)
case "trash-command": checkTrashCommand(rest)
case "trash-look": checkTrashLook(rest)
case "trash-request": checkTrashRequest(rest)
case "wrap": checkWrap(rest)
case "chat-offered": checkChatOffered(rest)
case "chat-command": checkChatCommand(rest)
case "chat-failed": checkChatFailed(rest)
case "chat-failed-command": checkChatFailedCommand(rest)
case "page-kind": checkPageKind(rest)
case "chat-lines": checkChatLines(rest)
case "chat-titles": checkChatTitles(rest)
case "chat-card": checkChatCard(rest)
case "chat-run": checkChatRun(rest)
case "card-settled":
    let at = rest.compactMap(Double.init)
    guard at.count == 2 else { fail("card-settled takes when the card moved and now.") }
    emit(cardSettled(since: at[0], now: at[1]))
case "chat-text": checkChatText(rest)
case "box-key": checkBoxKey(rest)
case "follows-end": checkFollowsEnd(rest)
case "chat-link": checkChatLink(rest)
case "chat-client": checkChatClient(rest)
case "page-rules": checkPageRules(rest)
case "page-move": checkPageMove(rest)
case "page-load": checkPageLoad(rest)
default: fail("studio-check does not know the command \"\(command)\".")
}

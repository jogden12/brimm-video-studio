// The library window's sizes, asked of the app's own code (setContent and shape, LibraryWindow.swift) with the real library and chat
// views, in windows that are never ordered in, so nothing is put on the screen. studio-app-window.test.js compiles every Sources/ file
// but main.swift with this, and reads the one line of JSON it prints. The window frames AppKit saves are held in memory here, so nothing
// reaches this Mac's preferences.

import AppKit
import ObjectiveC
import SwiftUI

/// The saved window frames, by their key in the preferences: AppKit's reads and writes of them are answered from here.
private var frames: [String: Any] = [:]

private func holdFrames() {
    typealias Get = @convention(c) (UserDefaults, Selector, NSString) -> AnyObject?
    typealias Put = @convention(c) (UserDefaults, Selector, AnyObject?, NSString) -> Void
    typealias Remove = @convention(c) (UserDefaults, Selector, NSString) -> Void
    func replace(_ name: String, _ make: (IMP, Selector) -> Any) {
        let selector = NSSelectorFromString(name)
        guard let method = class_getInstanceMethod(UserDefaults.self, selector) else { fatalError("UserDefaults has no \(name)") }
        method_setImplementation(method, imp_implementationWithBlock(make(method_getImplementation(method), selector)))
    }
    let held = { (key: NSString) in (key as String).hasPrefix("NSWindow Frame ") }
    for name in ["objectForKey:", "stringForKey:"] {
        replace(name) { old, selector in
            let block: @convention(block) (UserDefaults, NSString) -> AnyObject? = { defaults, key in
                held(key) ? frames[key as String] as AnyObject? : unsafeBitCast(old, to: Get.self)(defaults, selector, key)
            }
            return block
        }
    }
    replace("setObject:forKey:") { old, selector in
        let block: @convention(block) (UserDefaults, AnyObject?, NSString) -> Void = { defaults, value, key in
            if held(key) { frames[key as String] = value } else { unsafeBitCast(old, to: Put.self)(defaults, selector, value, key) }
        }
        return block
    }
    replace("removeObjectForKey:") { old, selector in
        let block: @convention(block) (UserDefaults, NSString) -> Void = { defaults, key in
            if held(key) { frames[key as String] = nil } else { unsafeBitCast(old, to: Remove.self)(defaults, selector, key) }
        }
        return block
    }
}

/// The name the library's frame is saved under.
private let savedKey = "NSWindow Frame \(windowSize(screen: .library).autosave ?? "")"

/// A window made as applicationWillFinishLaunching makes it, with `content` as the app's SwiftUI, and a title bar of its own.
private struct Made {
    let window: NSWindow
    let bar: LibraryToolbar

    init(_ content: some View, _ model: AppModel) {
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 760, height: 560), styleMask: [.titled, .closable, .miniaturizable], backing: .buffered,
            defer: false)
        window.isReleasedWhenClosed = false
        window.titlebarAppearsTransparent = true
        window.collectionBehavior.insert(.fullScreenNone)
        let hosting = NSHostingView(rootView: content)
        hosting.sizingOptions = []
        setContent(hosting, of: window)
        window.setContentSize(NSSize(width: 760, height: 560))
        window.center()
        bar = LibraryToolbar(model: model)
    }

    /// Shapes the window for `screen`, as screenChanged does, and lays it out, which is when a hosting view writes the window's limits.
    func show(_ screen: Screen) {
        shape(window, as: windowSize(screen: screen), toolbar: bar.toolbar)
        settle()
    }

    /// Lays the window out and lets SwiftUI draw what has changed.
    func settle() {
        window.layoutIfNeeded()
        window.contentView?.layoutSubtreeIfNeeded()
        RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2))
    }

    /// Gives up the name the window saves its frame under, so that the next window can take it.
    func leave() { window.setFrameAutosaveName("") }

    var content: [String: Any] { size(window.contentView?.frame.size ?? .zero) }
    var limits: [String: Any] { ["least": size(window.contentMinSize), "most": size(window.contentMaxSize), "content": content] }
}

/// A size as JSON, with anything beyond any screen ("no limit") given as 100000.
private func size(_ size: NSSize) -> [String: Any] {
    ["width": Int(min(size.width, 100000)), "height": Int(min(size.height, 100000))]
}

private func rect(_ rect: NSRect) -> [String: Any] {
    ["x": Int(rect.minX), "y": Int(rect.minY), "width": Int(rect.width), "height": Int(rect.height)]
}

/// Saves `frame` as the library's frame, the way AppKit saves one a tool has made: the frame of a window with the library's title bar.
private func saveLibraryFrame(_ frame: NSRect, _ model: AppModel) {
    frames = [:]
    let maker = Made(EmptyView(), model)
    maker.show(.library)
    maker.window.contentMinSize = .zero
    maker.window.setFrame(frame, display: true)
    maker.window.saveFrame(usingName: windowSize(screen: .library).autosave ?? "")
    maker.leave()
}

/// The window as the app has it at its next start, shown first at its fixed size and then as the library.
private func opened(_ model: AppModel) -> Made {
    let made = Made(LibraryPage(model: model), model)
    made.show(.checking)
    made.show(.library)
    return made
}

/// What restoring the saved frame `frame` gives: the window's frame, whether it is all on the screen, what is now saved and what would be
/// saved for the window as it stands, and the frame at the start after that.
private func restored(_ frame: NSRect, _ visible: NSRect, _ model: AppModel) -> [String: Any] {
    saveLibraryFrame(frame, model)
    let made = opened(model)
    made.window.saveFrame(usingName: "probe")
    let report: [String: Any] = [
        "frame": rect(made.window.frame), "content": made.content, "onScreen": visible.contains(made.window.frame),
        "saved": frames[savedKey] as? String ?? "", "now": frames["NSWindow Frame probe"] as? String ?? "",
    ]
    made.leave()
    let next = opened(model)
    var all = report
    all["next"] = rect(next.window.frame)
    next.leave()
    return all
}

/// The window's screens as RootView goes through them: what it opens on, then the library.
private final class Screens: ObservableObject { @Published var library = false }

private struct Switching: View {
    @ObservedObject var screens: Screens
    let model: AppModel

    var body: some View {
        Group {
            if screens.library { LibraryPage(model: model) } else { CheckingPage() }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

private func textViews(in view: NSView) -> [NSTextView] { ((view as? NSTextView).map { [$0] } ?? []) + view.subviews.flatMap(textViews) }

/// Whether Shift-Tab and Tab, pressed in the chat's message box, take the keyboard to another control: in a window that comes on screen
/// on the screen it opens on, as the app's does, and only then shows the library and the chat. The keys go to the box as AppKit gives
/// them to it, and no host is started.
private func tabbing() -> [String: Any] {
    frames = [:]
    let model = AppModel()
    let screens = Screens()
    let made = Made(Switching(screens: screens, model: model), model)
    made.show(.checking)
    // AppKit works out the Tab order when a window first comes on the screen, and after that only if the window says to.
    made.window.recalculateKeyViewLoop()
    screens.library = true
    made.show(.library)
    model.show(.chat)
    model.chat.choose(.new)
    made.settle()
    var report: [String: Any] = [:]
    if let box = made.window.contentView.map(textViews)?.first(where: \.isEditable) {
        for (name, key) in [("shiftTab", #selector(NSResponder.insertBacktab(_:))), ("tab", #selector(NSResponder.insertTab(_:)))] {
            made.window.makeFirstResponder(box)
            guard made.window.firstResponder === box else { continue }
            box.doCommand(by: key)
            let now = made.window.firstResponder
            report[name] = now !== box && now !== made.window && (now as? NSView)?.window === made.window
        }
    }
    made.leave()
    return report
}

@main
enum WindowCheck {
    static func main() {
        holdFrames()
        NSApplication.shared.setActivationPolicy(.prohibited)
        guard let visible = NSScreen.main?.visibleFrame else {
            print(#"{"screen":null}"#)
            return
        }
        let model = AppModel()
        var out: [String: Any] = ["screen": rect(visible)]

        // The limits in the library and in the chat, what a frame set from outside (Accessibility) comes to, and a fixed screen again.
        let pages: [(String, AnyView)] = [("library", AnyView(LibraryPage(model: model))), ("chat", AnyView(ChatPage(model: model, chat: model.chat)))]
        for (name, page) in pages {
            frames = [:]
            let made = Made(page, model)
            made.show(.checking)
            made.show(.library)
            var report = made.limits
            made.window.setAccessibilityFrame(NSRect(x: visible.minX + 40, y: visible.minY + 40, width: 700, height: 500))
            made.window.layoutIfNeeded()
            report["outside"] = made.content
            made.show(.checking)
            report["fixed"] = made.limits
            out[name] = report
        }

        // Saved frames: one under the least at the right edge of the screen, one at its bottom, and one that is not under it, part off.
        frames = [:]
        let measure = Made(EmptyView(), model)
        measure.show(.library)
        let least = measure.window.frameRect(forContentRect: NSRect(x: 0, y: 0, width: 980, height: 620)).size
        measure.leave()
        let narrow = least.width - 53
        let low = least.height - 72
        out["right"] = restored(NSRect(x: visible.maxX - narrow, y: visible.minY + 200, width: narrow, height: low), visible, model)
        out["bottom"] = restored(NSRect(x: visible.minX + 100, y: visible.minY, width: narrow, height: low), visible, model)
        let off = NSRect(x: visible.maxX - 400, y: visible.minY + 100, width: least.width + 40, height: least.height)
        out["off"] = restored(off, visible, model)
        out["offSaved"] = rect(off)

        out["tab"] = tabbing()

        let data = try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys])
        print(String(data: data, encoding: .utf8)!)
    }
}

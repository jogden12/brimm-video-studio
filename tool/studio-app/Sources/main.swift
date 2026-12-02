// The app's program. With --agent it is the background job and with --upkeep it is upkeep, and nothing of AppKit is touched; any
// other first word that starts with two dashes ends it at once; otherwise it is the window.
import AppKit

switch launchOf(Array(CommandLine.arguments.dropFirst())) {
case .agent(let rest):
    exit(runAgent(rest: rest, app: Bundle.main.bundlePath))
case .upkeep:
    exit(0)
case .end:
    exit(0)
case .window:
    let application = NSApplication.shared
    let delegate = AppDelegate()
    application.delegate = delegate
    application.setActivationPolicy(.regular)
    // The application holds its delegate weakly, so the delegate is kept for as long as the app runs.
    withExtendedLifetime(delegate) { application.run() }
}

// The app's program, started in three ways. With --agent it is the background job, and with --upkeep it is upkeep, which may update
// the app with no window; neither touches AppKit's application. Any other first word that starts with two dashes ends it at once.
// Otherwise it is the window, unless an update is under way, when macOS's notice says so and the program ends.
import AppKit

switch launchOf(Array(CommandLine.arguments.dropFirst())) {
case .agent(let rest):
    exit(runAgent(rest: rest, app: Bundle.main.bundlePath))
case .upkeep:
    exit(runUpkeep(app: Bundle.main.bundlePath))
case .end:
    exit(0)
case .window:
    if updateUnderWay(home: FileManager.default.homeDirectoryForCurrentUser.path) {
        showUpdatingNotice()
        exit(0)
    }
    let application = NSApplication.shared
    let delegate = AppDelegate()
    application.delegate = delegate
    application.setActivationPolicy(.regular)
    // The application holds its delegate weakly, so the delegate is kept for as long as the app runs.
    withExtendedLifetime(delegate) { application.run() }
}

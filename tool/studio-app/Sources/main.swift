// The app's program, started in four ways. With --agent it is the background job, with --upkeep it is upkeep, which may update the
// app with no window, and with --take-over it is the take-over, which get-studio.sh starts so that this copy takes the place of the
// Mac's older ones; none of the three touches AppKit's application. Any other first word that starts with two dashes ends it at once
// with 0. Otherwise it is the window, unless an update is under way, when macOS's notice says so and the program ends.
import AppKit

switch launchOf(Array(CommandLine.arguments.dropFirst())) {
case .agent(let rest):
    exit(runAgent(rest: rest, app: Bundle.main.bundlePath))
case .upkeep:
    exit(runUpkeep(app: Bundle.main.bundlePath))
case .takeOver(let rest):
    exit(runTakeOver(app: Bundle.main.bundlePath, rest: rest))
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

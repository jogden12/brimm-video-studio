// SparkleUpdater: the one file that names the updater's own framework. It holds two updaters: the window's, SparkleUpdater, and
// upkeep's, SilentUpdater, which shows nothing: it looks in the background, downloads and unpacks by itself, installs only when the
// app quits, never answers Skip or Install, and tells upkeep what the updater said. The window's never looks in the background.
// The window's starts the updater only when a check is first asked for, gives the updater the Info.plist's feed and clears any
// feed kept in the app's preferences, so nothing outside the bundle can move it (upkeep's does the same), takes the channels the
// model sets from the status, hands a check over to the updater's window, and tells the model, through four closures, when an
// update is unpacked, when a check has ended, when an update was skipped and when its install asks to relaunch, which it always
// postpones. Neither decides anything: the model asks Updates.swift, upkeep asks Upkeep.swift. Without the framework, as in a
// typecheck with no -F, each class has the same members and never starts; a real build links the framework, so it can never ship
// those classes.
// The updater's types are main-actor, and every call here is made on the main thread.
#if canImport(Sparkle)
import Foundation
import Sparkle

final class SparkleUpdater: NSObject, SPUUpdaterDelegate {
    /// Called when the updater starts to unpack an update, and when it has unpacked one.
    var onUnpacked: (() -> Void)?
    /// Called when a check, with whatever followed it in the updater's window, has ended, with the error it ended on, or nil.
    var onEnded: ((Error?) -> Void)?
    /// Called when the person chose Skip for an update.
    var onSkipped: (() -> Void)?
    /// Called when an update's install asks to relaunch the app, which is postponed until install() is called.
    var onInstallAsked: (() -> Void)?

    /// The channels this Mac may take besides the default one, set by the model from the status: none until a status says otherwise.
    var channels: [String] = []
    private var controller: SPUStandardUpdaterController?
    /// Whether the updater started, once it has been asked to start: nil until then.
    private var started: Bool?
    /// The updater's block that installs and relaunches, kept from the postponed relaunch until install() calls it.
    private var installKept: (() -> Void)?

    override init() {
        super.init()
    }

    /// Starts the updater the first time, and gives whether that worked, then and every time after.
    func startUpdater() -> Bool {
        if let started { return started }
        let made = SPUStandardUpdaterController(startingUpdater: false, updaterDelegate: self, userDriverDelegate: nil)
        controller = made
        do {
            _ = made.updater.clearFeedURLFromUserDefaults()
            try made.updater.start()
            started = true
        } catch {
            started = false
        }
        return started ?? false
    }

    /// Hands a check over to the updater's own window, which also brings that window to the front while one is open.
    func check() {
        guard started == true, let controller else { return }
        controller.updater.checkForUpdates()
    }

    /// Lets the postponed install go on, once, on the main thread. It does nothing when no install is kept.
    func install() {
        guard let kept = installKept else { return }
        installKept = nil
        if Thread.isMainThread {
            kept()
        } else {
            DispatchQueue.main.async(execute: kept)
        }
    }

    // MARK: The updater's delegate

    func allowedChannels(for updater: SPUUpdater) -> Set<String> { Set(channels) }

    /// The feed is only ever the one in the app's own Info.plist.
    func feedURLString(for updater: SPUUpdater) -> String? { infoPlistFeed() }

    func updater(_ updater: SPUUpdater, willExtractUpdate item: SUAppcastItem) { onUnpacked?() }

    func updater(_ updater: SPUUpdater, didExtractUpdate item: SUAppcastItem) { onUnpacked?() }

    func updater(_ updater: SPUUpdater, userDidMake choice: SPUUserUpdateChoice, forUpdate updateItem: SUAppcastItem, state: SPUUserUpdateState) {
        if choice == .skip { onSkipped?() }
    }

    func updater(_ updater: SPUUpdater, didFinishUpdateCycleFor updateCheck: SPUUpdateCheck, error: Error?) { onEnded?(error) }

    /// The window never looks in the background: that is upkeep's. A check the person asked for goes on.
    func updater(_ updater: SPUUpdater, mayPerform updateCheck: SPUUpdateCheck) throws {
        if !windowMayCheck(inBackground: updateCheck == .updatesInBackground) {
            throw NSError(domain: "com.thebrimm.video-studio", code: 1)
        }
    }

    func updater(_ updater: SPUUpdater, shouldPostponeRelaunchForUpdate item: SUAppcastItem, untilInvokingBlock installHandler: @escaping () -> Void) -> Bool {
        installKept = installHandler
        onInstallAsked?()
        return true
    }
}

/// Upkeep's updater: it looks in the background, downloads and unpacks by itself, installs only when the app quits, and shows
/// nothing. It tells upkeep, through onSaid, what the updater said; upkeep decides what follows.
final class SilentUpdater: NSObject, SPUUpdaterDelegate {
    /// What the updater says, on the main thread.
    var onSaid: ((UpdaterSaid) -> Void)?

    private let channels: [String]
    private let driver = SilentDriver()
    private var updater: SPUUpdater?
    /// Whether the updater started, once it has been asked to start: nil until then.
    private var started: Bool?

    init(channels: [String]) {
        self.channels = channels
        super.init()
    }

    /// Turns automatic updates on, clears a skipped version, and starts the updater once: whether that worked.
    func startUpdater() -> Bool {
        if let started { return started }
        let made = SPUUpdater(hostBundle: .main, applicationBundle: .main, userDriver: driver, delegate: self)
        updater = made
        _ = made.clearFeedURLFromUserDefaults()
        made.automaticallyDownloadsUpdates = true
        for key in ["SUSkippedVersion", "SUSkippedMajorVersion", "SUSkippedMajorSubreleaseVersion"] {
            UserDefaults.standard.removeObject(forKey: key)
        }
        do {
            try made.start()
            started = true
        } catch {
            started = false
        }
        return started ?? false
    }

    /// Asks the updater to look in the background.
    func checkInBackground() {
        guard started == true, let updater else { return }
        updater.checkForUpdatesInBackground()
    }

    /// Cancels a download whose cancel the driver kept; does nothing otherwise.
    func cancelDownload() {
        guard let cancel = driver.cancellation else { return }
        driver.cancellation = nil
        cancel()
    }

    // MARK: The updater's delegate

    func allowedChannels(for updater: SPUUpdater) -> Set<String> { Set(channels) }

    /// The feed is only ever the one in the app's own Info.plist.
    func feedURLString(for updater: SPUUpdater) -> String? { infoPlistFeed() }

    /// Every check is upkeep's to make.
    func updater(_ updater: SPUUpdater, mayPerform updateCheck: SPUUpdateCheck) throws {}

    func updater(_ updater: SPUUpdater, willExtractUpdate item: SUAppcastItem) { onSaid?(.unpacking) }

    /// The update waits for the app to quit. The block that would install it at once is never called and never kept.
    func updater(_ updater: SPUUpdater, willInstallUpdateOnQuit item: SUAppcastItem, immediateInstallationBlock immediateInstallHandler: @escaping () -> Void) -> Bool {
        onSaid?(.onQuit)
        return true
    }

    func updater(_ updater: SPUUpdater, willInstallUpdate item: SUAppcastItem) { onSaid?(.installingNow) }

    /// No update is the updater's own error 1001 (SUNoUpdateError), never a code of that number from some other domain.
    func updater(_ updater: SPUUpdater, didFinishUpdateCycleFor updateCheck: SPUUpdateCheck, error: Error?) {
        let failure = error as NSError?
        onSaid?(.ended(noUpdate: failure?.domain == SUSparkleErrorDomain && failure?.code == 1001, failed: error != nil, needsPerson: driver.needsPerson))
    }
}

/// The feed both updaters take: only ever the one in the app's own Info.plist.
private func infoPlistFeed() -> String? { Bundle.main.object(forInfoDictionaryKey: "SUFeedURL") as? String }

/// Upkeep's user driver: it shows nothing, never answers Skip or Install, and keeps a download's cancel for cancelDownload().
private final class SilentDriver: NSObject, SPUUserDriver {
    /// Whether the updater asked a person to choose, which upkeep never does.
    var needsPerson = false
    /// The cancel of the download under way, kept for cancelDownload().
    var cancellation: (() -> Void)?

    func show(_ request: SPUUpdatePermissionRequest, reply: @escaping (SUUpdatePermissionResponse) -> Void) {
        reply(SUUpdatePermissionResponse(automaticUpdateChecks: false, sendSystemProfile: false))
    }

    func showUserInitiatedUpdateCheck(cancellation: @escaping () -> Void) {}

    func showUpdateFound(with appcastItem: SUAppcastItem, state: SPUUserUpdateState, reply: @escaping (SPUUserUpdateChoice) -> Void) {
        needsPerson = true
        reply(.dismiss)
    }

    func showUpdateReleaseNotes(with downloadData: SPUDownloadData) {}

    func showUpdateReleaseNotesFailedToDownloadWithError(_ error: Error) {}

    func showUpdateNotFoundWithError(_ error: Error, acknowledgement: @escaping () -> Void) { acknowledgement() }

    /// The error reaches upkeep through the cycle's end.
    func showUpdaterError(_ error: Error, acknowledgement: @escaping () -> Void) { acknowledgement() }

    func showDownloadInitiated(cancellation: @escaping () -> Void) { self.cancellation = cancellation }

    func showDownloadDidReceiveExpectedContentLength(_ expectedContentLength: UInt64) {}

    func showDownloadDidReceiveData(ofLength length: UInt64) {}

    func showDownloadDidStartExtractingUpdate() {}

    func showExtractionReceivedProgress(_ progress: Double) {}

    func showReady(toInstallAndRelaunch reply: @escaping (SPUUserUpdateChoice) -> Void) { reply(.dismiss) }

    func showInstallingUpdate(withApplicationTerminated applicationTerminated: Bool, retryTerminatingApplication: @escaping () -> Void) {}

    func showUpdateInstalledAndRelaunched(_ relaunched: Bool, acknowledgement: @escaping () -> Void) { acknowledgement() }

    func dismissUpdateInstallation() {}

    func showUpdateInFocus() {}
}
#else
import Foundation

/// The same members without the framework: it never starts, and checks and installs nothing.
final class SparkleUpdater: NSObject {
    var onUnpacked: (() -> Void)?
    var onEnded: ((Error?) -> Void)?
    var onSkipped: (() -> Void)?
    var onInstallAsked: (() -> Void)?
    var channels: [String] = []

    override init() {
        super.init()
    }

    func startUpdater() -> Bool { false }

    func check() {}

    func install() {}
}

/// Upkeep's updater without the framework: it never starts, and looks for and cancels nothing.
final class SilentUpdater: NSObject {
    /// What the updater says, on the main thread.
    var onSaid: ((UpdaterSaid) -> Void)?

    init(channels: [String]) {
        super.init()
    }

    func startUpdater() -> Bool { false }

    func checkInBackground() {}

    func cancelDownload() {}
}
#endif

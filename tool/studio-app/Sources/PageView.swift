// The web view of the page beside her chat (L5, part 3), made in this one place: no network, no script, nothing kept, and read access
// to the page's folder alone. Read access does not hold a page in its folder (a page read outside it when it was tried), so a content
// rule does (PageRule.swift), and a view is never made without it. PagePane.swift puts it in the window.
import AppKit
import Network
import WebKit

/// Where compiled rules are kept: a folder of the Mac's temp folder, never one of hers.
private let pageRuleFolder = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true).appendingPathComponent("brimm-page-rules", isDirectory: true)

/// A port of this Mac's where nothing listens: the page's network is sent there, and so goes nowhere.
private let nowhere = NWEndpoint.hostPort(host: "127.0.0.1", port: 1)

/// A view of the page: it takes no drop, so that a dropped video goes to the window, and has no right-click menu.
private final class PageWebView: WKWebView {
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) { menu.removeAllItems() }
    override func registerForDraggedTypes(_ newTypes: [NSPasteboard.PasteboardType]) {}
}

/// A view that may read `folder` and nothing else, or nil when its rules could not be made.
func pageWebView(folder: URL, done: @escaping (WKWebView?) -> Void) {
    let rules = pageRules(folder: folder)
    // Named by the rules, so that two folders never share a compiled list.
    let name = "page-" + String(rules.utf8.reduce(UInt64(14_695_981_039_346_656_037)) { ($0 ^ UInt64($1)) &* 1_099_511_628_211 }, radix: 16)
    guard let store = WKContentRuleListStore(url: pageRuleFolder) else { return done(nil) }
    store.compileContentRuleList(forIdentifier: name, encodedContentRuleList: rules) { list, _ in
        guard let list else { return done(nil) }
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(list)
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        let kept = WKWebsiteDataStore.nonPersistent()
        // A link she clicks is refused, but WebKit opens a connection to its host before it asks, past the content rule. macOS 14
        // lets the view's connections be sent somewhere, so they are sent nowhere.
        if #available(macOS 14.0, *) { kept.proxyConfigurations = [ProxyConfiguration(socksv5Proxy: nowhere)] }
        configuration.websiteDataStore = kept
        let view = PageWebView(frame: .zero, configuration: configuration)
        view.allowsLinkPreview = false
        view.unregisterDraggedTypes()
        done(view)
    }
}

/// The view's holder: it loads the page, goes only where pageMove says, and says whether the page is in the window.
final class PageHolder: NSView, WKNavigationDelegate, WKUIDelegate {
    private(set) var web: WKWebView?
    private let folder: URL
    private let file: URL
    private let open: (URL) -> Void
    private let said: (Bool) -> Void
    private var loaded = false
    private var told: Bool?

    /// `open` is given the cut when she clicks it; `said` whether the page is shown, each time that changes.
    init(folder: URL, file: URL, open: @escaping (URL) -> Void, said: @escaping (Bool) -> Void) {
        self.folder = folder
        self.file = file
        self.open = open
        self.said = said
        super.init(frame: .zero)
        pageWebView(folder: folder) { [weak self] view in self?.hold(view) }
    }

    required init?(coder: NSCoder) { nil }

    func stop() { web?.stopLoading() }

    private func hold(_ view: WKWebView?) {
        guard let view else { return tell(false) }
        view.frame = bounds
        view.autoresizingMask = [.width, .height]
        view.navigationDelegate = self
        view.uiDelegate = self
        addSubview(view)
        web = view
        view.loadFileURL(file, allowingReadAccessTo: folder)
    }

    private func tell(_ shown: Bool) {
        guard told != shown else { return }
        told = shown
        said(shown)
    }

    /// A page is shown once it has loaded and its holder is in a window.
    private func look() {
        if loaded && window != nil { tell(true) }
    }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        look()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        let frame = navigationAction.targetFrame
        let move = pageMove(to: url, folder: folder, clicked: navigationAction.navigationType == .linkActivated, newWindow: frame == nil)
        if move == .show && frame?.isMainFrame == true { return decisionHandler(.allow) }
        if move == .cut { open(url) }
        decisionHandler(.cancel)
    }

    /// Nothing is downloaded: a response the view can't show is given up.
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? { nil }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        look()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loaded = false
        tell(false)
    }

    /// A move refused above is no failure of the page, and neither is one after the page is there.
    private func failed(_ error: Error) {
        let e = error as NSError
        if loaded || (e.domain == "WebKitErrorDomain" && e.code == 102) || (e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled) { return }
        tell(false)
    }
}

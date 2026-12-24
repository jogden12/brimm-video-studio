// The rules of the page shown beside her chat (L5, part 3): which page it is, what it may load and where it may go. Foundation only, so
// studio-check asks them as the window does (PageView.swift makes the view that keeps to them).
import Foundation

/// A staged page's own file, and the one other file of its folder that may be opened.
let pageIndex = "index.html"
let pageCut = "cut.mp4"

/// The space left at each side of the page, as wide as the title's: the guide is written for paper and has none of its own on a
/// screen this narrow; a storyboard and a style board have theirs.
func pageMargin(kind: String) -> Double { kind == "guide" ? 20 : 0 }

/// What the pane says of a page that couldn't be shown, with a next step her chat has for that kind.
func pageFaultLine(kind: String) -> String { kind == "style-board" ? LibraryWords.stylePageFault : LibraryWords.pageFault }

/// Whether the host named a page whole: a folder from the root, with no part that is empty, "." or "..", and that folder's own page.
func pageWhole(folder: String, file: String) -> Bool {
    let parts = folder.split(separator: "/", omittingEmptySubsequences: false)
    guard parts.count > 1, parts[0].isEmpty, parts.dropFirst().allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." }) else { return false }
    return file == "\(folder)/\(pageIndex)"
}

/// The content rules of a page in `folder`: everything is blocked, then what is in the folder and what is written in the page itself
/// are let through. The folder is matched by its whole URL, the signs a filter reads as its own escaped.
func pageRules(folder: URL) -> String {
    var own = "^"
    for sign in URL(fileURLWithPath: folder.path, isDirectory: true).absoluteString {
        if "\\^$.|?*+()[]{}".contains(sign) { own.append("\\") }
        own.append(sign)
    }
    let rule = { (filter: String, action: String) -> [String: Any] in
        ["trigger": ["url-filter": filter, "url-filter-is-case-sensitive": true], "action": ["type": action]]
    }
    let rules = [rule(".*", "block"), rule(own, "ignore-previous-rules"), rule("^data:", "ignore-previous-rules")]
    let data = try? JSONSerialization.data(withJSONObject: rules, options: [.sortedKeys, .withoutEscapingSlashes])
    // Nothing to compile makes no view.
    return data.map { String(decoding: $0, as: UTF8.self) } ?? ""
}

/// What becomes of a move the page asks for.
enum PageMove: String {
    case show, cut, refuse
}

/// The page itself and its own places are shown, in its own frame; its folder's cut is opened on a click; nothing else is gone to.
func pageMove(to url: URL, folder: URL, clicked: Bool, newWindow: Bool) -> PageMove {
    guard url.isFileURL, (url.host ?? "").isEmpty, url.query == nil else { return .refuse }
    if url.path == folder.appendingPathComponent(pageIndex).path { return newWindow ? .refuse : .show }
    if clicked && url.path == folder.appendingPathComponent(pageCut).path { return .cut }
    return .refuse
}

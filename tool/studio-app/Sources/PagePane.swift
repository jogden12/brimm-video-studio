// The page beside the thread (L5, part 3): a guide, a storyboard or her style board, its title and Close above it. The page is drawn by
// PageView.swift and keeps its own look. The brand test reads this file: the window's bans hold for every line in it.
import AppKit
import SwiftUI

/// Whether the page could not be shown.
private final class PageFault: ObservableObject {
    @Published var on = false
}

private struct PageView: NSViewRepresentable {
    let page: ChatPageShown
    let said: (Bool) -> Void

    func makeNSView(context: Context) -> PageHolder {
        let folder = URL(fileURLWithPath: page.folder, isDirectory: true)
        return PageHolder(folder: folder, file: folder.appendingPathComponent(pageIndex), open: { NSWorkspace.shared.open($0) }, said: said)
    }

    func updateNSView(_ view: PageHolder, context: Context) {}

    static func dismantleNSView(_ view: PageHolder, coordinator: ()) { view.stop() }
}

/// One asking's page. It is made anew for each, so that each is answered.
struct PagePane: View {
    @ObservedObject var chat: ChatModel
    let page: ChatPageShown
    @StateObject private var fault = PageFault()

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                Text(verbatim: page.title).font(LibraryFont.heading).lineLimit(1).truncationMode(.tail).accessibilityAddTraits(.isHeader).help(Text(verbatim: page.title))
                Spacer(minLength: 0)
                Button(action: { chat.closePage() }) { ButtonWords(words: LibraryWords.close) }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityLabel(LibraryWords.close)
            }
            .padding(20)
            if fault.on {
                Text(verbatim: pageFaultLine(kind: page.kind))
                    .font(LibraryFont.ui)
                    .foregroundColor(Brand.muted)
                    .textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 20)
                Spacer(minLength: 0)
            } else {
                // Said from the run loop: the holder may say it while the view is being made.
                PageView(page: page) { shown in
                    DispatchQueue.main.async {
                        if !shown { fault.on = true }
                        chat.pageShown(at: page.at, shown: shown)
                    }
                }
                // The margin has the guide's own cream ground, in light and dark, as the guide has no other.
                .padding(.horizontal, CGFloat(pageMargin(kind: page.kind)))
                .background(pageMargin(kind: page.kind) > 0 ? Color(nsColor: Brand.cream) : Color.clear)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .foregroundColor(Brand.text)
    }
}

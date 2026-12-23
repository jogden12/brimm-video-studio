// Move to Trash…'s sheet (library window design 5.11, plan L4b Task 12): what of the chosen video would go to the Trash, what stays, and
// for an archived one what editing it again would take. Every line is trash.js's own, and nothing else is said of the video. It takes
// the Add sheet's type, colours and square corners. Return presses neither button.
import SwiftUI

struct TrashSheetView: View {
    @ObservedObject var model: AppModel

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let sheet = model.trashSheet {
                let look = sheet.look
                Text(look.title).font(LibraryFont.name).fixedSize(horizontal: false, vertical: true)
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(look.list.enumerated()), id: \.offset) { _, line in
                        Text(line).fixedSize(horizontal: false, vertical: true)
                    }
                }
                Text(look.stays).fixedSize(horizontal: false, vertical: true)
                if let warning = look.warning {
                    Text(warning).font(LibraryFont.uiMedium).fixedSize(horizontal: false, vertical: true)
                }
                HStack(spacing: 8) {
                    Spacer()
                    SheetButton(words: LibraryWords.cancel) { model.cancelTrash() }
                        .keyboardShortcut(.cancelAction)
                    SheetButton(words: look.button) { model.moveToTrash() }
                        .buttonStyle(MainButtonStyle())
                }
            }
        }
        .padding(24)
        .frame(width: 640, alignment: .leading)
        .font(LibraryFont.ui)
        .buttonStyle(SecondaryButtonStyle())
        .foregroundColor(Brand.text)
        .tint(Brand.primary)
        .background(Brand.background)
        .background(QuitsWithTheApp())
    }
}

/// AppKit holds a quit back while a sheet is up. Nothing is under way while this one is, so the app may quit with it (plan L4b, Task 12).
private struct QuitsWithTheApp: NSViewRepresentable {
    private final class Marker: NSView {
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            window?.preventsApplicationTerminationWhenModal = false
        }
    }

    func makeNSView(context: Context) -> NSView { Marker() }
    func updateNSView(_ view: NSView, context: Context) {}
}

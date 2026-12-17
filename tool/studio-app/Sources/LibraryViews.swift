// The library window's views (library window design, 5.1). The brand test reads this file: the window's bans hold for every line put
// in it.
import SwiftUI

/// The library screen. Its three panes and its foot are drawn in the next step; until then it fills the window and offers what the
/// foot's right side will, "Studio Status…".
struct LibraryPage: View {
    @ObservedObject var model: AppModel

    var body: some View {
        VStack {
            Spacer()
            HStack {
                Spacer()
                Button(action: { model.showStatus() }) {
                    Text(LibraryWords.studioStatus).font(LibraryFont.button).tracking(LibraryType.buttonTracking).textCase(.uppercase)
                }
                .accessibilityLabel(LibraryWords.studioStatus)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

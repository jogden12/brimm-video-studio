// The Add sheet (library window design 5.9, plan L2 Task 15): what add.js look found among the videos dropped, one line per kind of
// place, each with its count, length and size, and what it offers, then the notes under the lines, Cancel and Add. It draws only what
// the sheet gives (Adding.swift): add.js keeps every rule and every word but the window's own, and the sheet never draws a path, a
// file's name or a folder's. Every change goes through the model. The brand test reads this file: the window's bans hold for every
// line put in it.
import SwiftUI

/// The Add sheet: its title in Bodoni, the lines, keyed by their index since one place can have two, the notes, and Cancel and the
/// Add button, which is off while nothing would be added or once the app is quitting. Return runs nothing; Escape is Cancel. A sheet
/// does not take the window's ground, words or buttons, so it sets its own.
struct AddSheetView: View {
    @ObservedObject var model: AppModel

    var body: some View {
        if let sheet = model.addSheet {
            // Show it is offered only for a video the library lists, so that it has a row to go to.
            let listed = Set((model.libraryState.list?.videos ?? []).map(\.key))
            VStack(alignment: .leading, spacing: 16) {
                Text(sheet.title).font(LibraryFont.name).foregroundColor(Brand.text).accessibilityAddTraits(.isHeader)
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(sheet.look.lines.indices), id: \.self) { line in
                        if line > 0 { Rectangle().fill(Brand.line).frame(height: 1) }
                        AddLineView(model: model, sheet: sheet, line: line, show: sheet.showable(line, listed: listed))
                    }
                }
                if !sheet.notes().isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(sheet.notes().enumerated()), id: \.offset) { _, words in
                            Text(words).font(LibraryFont.small).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                HStack(spacing: 8) {
                    Spacer()
                    SheetButton(words: LibraryWords.cancel) { model.cancelSheet() }
                        .keyboardShortcut(.cancelAction)
                    // Off while nothing would be added, and once the app is quitting, when Add would start nothing.
                    SheetButton(words: sheet.button) { model.startAdding() }
                        .buttonStyle(MainButtonStyle())
                        .disabled(sheet.count == 0 || model.quitting)
                }
            }
            .padding(24)
            .frame(width: 640, alignment: .leading)
            .font(LibraryFont.ui)
            .buttonStyle(SecondaryButtonStyle())
            .foregroundColor(Brand.text)
            .tint(Brand.primary)
            .background(Brand.background)
        }
    }
}

/// One line of the sheet: its place's words and its detail, then what it offers (AddSheet.control): Move and Copy; Copy alone, chosen
/// and fixed; on a video already in the library, Show it (only when `show`, its row's key, is given) and Add it anyway, then once that
/// is on, the line's choice as above; or nothing, on a line turned away. Its note, when it has one, is under it.
private struct AddLineView: View {
    let model: AppModel
    let sheet: AddSheet
    let line: Int
    let show: String?

    var body: some View {
        let given = sheet.look.lines[line]
        let control = sheet.control(line)
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(given.words).font(LibraryFont.uiMedium).frame(width: 170, alignment: .leading)
                Text(given.detail).font(LibraryFont.small).foregroundColor(Brand.muted).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                switch control {
                case .choice:
                    HowChoice(model: model, line: line, chosen: sheet.shownChoice(line), fixed: false)
                case .fixed:
                    HowChoice(model: model, line: line, chosen: sheet.shownChoice(line), fixed: true)
                case .anyway:
                    // Its box, and its choice once the box is on, are on the line under its note.
                    EmptyView()
                case .none:
                    // A line turned away offers nothing: its note says why.
                    EmptyView()
                }
            }
            if !given.note.isEmpty {
                Text(given.note).font(LibraryFont.small).foregroundColor(Brand.muted).fixedSize(horizontal: false, vertical: true)
            }
            if control == .anyway {
                let on = sheet.anyway.contains(line)
                HStack(spacing: 14) {
                    Spacer(minLength: 8)
                    if let show {
                        SheetButton(words: LibraryWords.showIt) { model.showIt(show) }
                    }
                    AnywayBox(on: on) { model.setAnyway(line: line, !on) }
                    if let chosen = sheet.shownChoice(line) {
                        HowChoice(model: model, line: line, chosen: chosen, fixed: given.fixed)
                    }
                }
            }
        }
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(given.words)
    }
}

/// A line's Move and Copy, as one square control of two parts (Jason, 18 Dec 2026): side by side with no gap, a 1px rule between
/// them and a 1px square frame round both, in the accent colour, the chosen part filled. On a fixed line, Copy alone, which cannot be
/// changed, drawn unlike a choice.
private struct HowChoice: View {
    let model: AppModel
    let line: Int
    let chosen: AddHow?
    let fixed: Bool

    var body: some View {
        if fixed {
            FixedCopy()
        } else {
            HStack(spacing: 0) {
                HowPart(words: LibraryWords.move, on: chosen == .move, act: { model.setHow(line: line, .move) })
                Rectangle().fill(Brand.primary).frame(width: 1)
                HowPart(words: LibraryWords.copy, on: chosen == .copy, act: { model.setHow(line: line, .copy) })
            }
            .fixedSize()
            .overlay(Rectangle().stroke(Brand.primary, lineWidth: 1))
            .accessibilityElement(children: .contain)
        }
    }
}

/// Copy on a line that is only copied: its word alone, muted, with no box, so that it never looks like a choice she could change.
/// VoiceOver hears Copy, chosen; the line's note says why.
private struct FixedCopy: View {
    var body: some View {
        Text(LibraryWords.copy)
            .font(LibraryFont.small)
            .foregroundColor(Brand.muted)
            .accessibilityLabel(LibraryWords.copy)
            .accessibilityAddTraits(.isSelected)
    }
}

/// One part of the Move and Copy control, as a button: while chosen, its ground is the accent (Evergreen, Lavender in dark) and its
/// words the accent's own (white, Evergreen in dark); else the sheet's ground and words.
private struct HowPart: View {
    let words: String
    let on: Bool
    let act: () -> Void

    var body: some View {
        Button(action: act) {
            Text(words)
                .font(LibraryFont.small)
                .foregroundColor(on ? Brand.onPrimary : Brand.text)
                .padding(.horizontal, 14)
                .padding(.vertical, 5)
                .frame(minWidth: 64)
                .background(on ? Brand.primary : Brand.background)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(words)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Add it anyway: a square box, ticked while on, and its words. It is off until she turns it on.
private struct AnywayBox: View {
    let on: Bool
    let act: () -> Void

    var body: some View {
        Button(action: act) {
            HStack(spacing: 6) {
                SquareMark(on: on)
                Text(LibraryWords.addAnyway).font(LibraryFont.small)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(LibraryWords.addAnyway)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// A square box, 14 × 14, outlined 1px in the strong line colour, with a tick in the accent while on.
private struct SquareMark: View {
    let on: Bool

    var body: some View {
        ZStack {
            Rectangle().stroke(Brand.lineStrong, lineWidth: 1)
            if on {
                Image(systemName: "checkmark").font(LibraryFont.label).foregroundColor(Brand.primary)
            }
        }
        .frame(width: 14, height: 14)
        .accessibilityHidden(true)
    }
}

/// A button of the sheet's: its words in capitals, as the window's are, in whatever style the sheet gives it, and its own words for
/// VoiceOver.
private struct SheetButton: View {
    let words: String
    let act: () -> Void

    var body: some View {
        Button(action: act) { ButtonWords(words: words) }.accessibilityLabel(words)
    }
}

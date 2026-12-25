// The library window's type: which font, weight and size each kind of words takes (library window design, 5.1, "Type"), and how
// wide a button's words are. It is CoreText alone, so that studio-check is compiled with it and asks what each resolves to
// (`studio-check fonts`) and what width a button's words take (`studio-check button-width`); the window's SwiftUI fonts,
// `LibraryFont` in SetupViews.swift, are each made from one of these.
import CoreText
import Foundation

/// One kind of the library window's words: the brand's family at a weight and a size. The fonts are the Google Fonts TTFs the build
/// copies into Contents/Resources/Fonts, which macOS registers from Info.plist's ATSApplicationFontsPath.
struct LibraryType {
    let family: String
    /// The weight, 400, 500 or 600. Nothing is bolder than Medium (500) but the two Bodoni Moda headings, which are Semibold.
    let weight: Int
    let size: CGFloat
    /// The PostScript name of a static font, or nil for Bodoni Moda, which is one variable font (weight 400 to 900). Its named
    /// instances carry no PostScript names of their own, so it is asked for by its family, with the weight axis set.
    let postScriptName: String?

    /// The view's heading: Bodoni Moda Semibold, 28.
    static let heading = LibraryType(family: "Bodoni Moda", weight: 600, size: 28, postScriptName: nil)
    /// The chosen video's name in the details: Bodoni Moda Semibold, 26.
    static let name = LibraryType(family: "Bodoni Moda", weight: 600, size: 26, postScriptName: nil)
    /// Every other word: Josefin Sans, 16.
    static let ui = LibraryType(family: "Josefin Sans", weight: 400, size: 16, postScriptName: "JosefinSans-Regular")
    /// A row's name: Josefin Sans Medium, 16 (design 5.1, "Rows").
    static let uiMedium = LibraryType(family: "Josefin Sans", weight: 500, size: 16, postScriptName: "JosefinSans-Medium")
    /// A row's second line and the quieter words: Josefin Sans, 14.
    static let small = LibraryType(family: "Josefin Sans", weight: 400, size: 14, postScriptName: "JosefinSans-Regular")
    /// The trail's current step, among its neighbours set `small`: Josefin Sans Medium, 14, so it differs by weight, not size.
    static let smallMedium = LibraryType(family: "Josefin Sans", weight: 500, size: 14, postScriptName: "JosefinSans-Medium")
    /// Section labels and table heads: Josefin Sans Medium, 12, set in capitals with 0.20em tracking (`labelTracking`).
    static let label = LibraryType(family: "Josefin Sans", weight: 500, size: 12, postScriptName: "JosefinSans-Medium")
    /// Buttons: Josefin Sans Medium, 14, set in capitals with 0.10em tracking (`buttonTracking`).
    static let button = LibraryType(family: "Josefin Sans", weight: 500, size: 14, postScriptName: "JosefinSans-Medium")

    /// Each kind by its name, as studio-check prints them.
    static let all: [(String, LibraryType)] = [
        ("heading", heading), ("name", name), ("ui", ui), ("uiMedium", uiMedium), ("small", small), ("smallMedium", smallMedium), ("label", label), ("button", button)
    ]

    /// A label's tracking, 0.20em, in points.
    static let labelTracking = label.size * 0.20
    /// A button's tracking, 0.10em, in points.
    static let buttonTracking = button.size * 0.10

    /// The 'wght' axis's identifier, as CoreText keys a font's variation.
    static let weightAxis = 0x7767_6874

    /// The font: a static one by its PostScript name, or the family with its weight axis set.
    var font: CTFont {
        if let postScriptName {
            return CTFontCreateWithName(postScriptName as CFString, size, nil)
        }
        let attributes: [CFString: Any] = [
            kCTFontFamilyNameAttribute: family,
            kCTFontVariationAttribute: [NSNumber(value: LibraryType.weightAxis): NSNumber(value: weight)]
        ]
        return CTFontCreateWithFontDescriptor(CTFontDescriptorCreateWithAttributes(attributes as CFDictionary), size, nil)
    }

    /// The width `words` take on one line in this kind, with `tracking` after each letter: CoreText's own measure, which a view of
    /// them in this font is as wide as, to within the point a view rounds up to.
    func width(of words: String, tracking: CGFloat = 0) -> CGFloat {
        let attributes: [NSAttributedString.Key: Any] = [
            NSAttributedString.Key(kCTFontAttributeName as String): font,
            NSAttributedString.Key(kCTKernAttributeName as String): tracking
        ]
        let line = CTLineCreateWithAttributedString(NSAttributedString(string: words, attributes: attributes))
        return CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
    }

    /// The width a button's words take on one line, in whole points as a view takes them: in capitals and tracked, as a button
    /// sets them.
    static func buttonLineWidth(of words: String) -> CGFloat {
        button.width(of: words.uppercased(), tracking: buttonTracking).rounded(.up)
    }

    /// The least width a button's words can have: their widest word's. Words given less are broken inside a word, as OPEN IN /
    /// HYPERFRA / MES and UNARCHIV / E were in the list at the window's least width (1.8.0); given this much, they go onto another
    /// line whole. A word here ends at a space and nowhere else; a line of text may also end after a hyphen or a slash, and no
    /// button's words have one (a test holds them to that).
    static func buttonLeastWidth(of words: String) -> CGFloat {
        words.split(separator: " ").map { buttonLineWidth(of: String($0)) }.max() ?? 0
    }
}

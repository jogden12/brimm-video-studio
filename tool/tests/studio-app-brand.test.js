// The Mac app's own windows in The BRIMM's design system 2.0 (Jason, 15 Dec 2026: navy is discontinued; DESIGN-2026.md; spec
// docs/superpowers/specs/2026-12-15-brand-2026-mapping.md, "Mac app"). These read the Swift sources as text: the window's colours
// are each a light and a dark value, the brand's square corners hold for the boxes the app draws itself, and errors show with words,
// an icon and weight, since version 2.0 has no red. studio-app-model.test.js typechecks the same sources.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCES = fileURLToPath(new URL("../studio-app/Sources/", import.meta.url));
const source = (name) => readFileSync(join(SOURCES, name), "utf8");
/** `text` without its comments, so that only code is asked. */
const codeOf = (text) =>
  text
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
/** The text of `text` from `start` to the next line that is a brace alone. */
function topLevel(text, start) {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `there is no ${start}`);
  const end = text.indexOf("\n}\n", at);
  return text.slice(at, end < 0 ? undefined : end);
}

// The library window's files are held to the same bans as the rest from the day they are made (library window design, 5.1), the Add
// sheet's among them (5.9).
const VIEWS = ["SetupViews.swift", "StatusViews.swift", "AppDelegate.swift", "LibraryViews.swift", "LibraryWindow.swift", "AddViews.swift", "FilesViews.swift", "PosterImages.swift", "ChatViews.swift", "PagePane.swift", "PageView.swift"];
const setup = source("SetupViews.swift");
const status = source("StatusViews.swift");
const brand = topLevel(setup, "enum Brand");

describe("the app's windows, version 2.0", () => {
  it("has the colours of version 2.0 and none of version 1.0", () => {
    for (const hex of ["0x173B32", "0xF4EFE6", "0x314F45", "0xABBAAE", "0xB9A6D8", "0xE4DCEF", "0xFFFFFF", "0x675A7C"]) {
      assert.ok(brand.includes(hex), `${hex} is not in Brand`);
    }
    for (const name of readdirSync(SOURCES).filter((n) => n.endsWith(".swift"))) {
      const code = codeOf(source(name));
      assert.doesNotMatch(code, /0x1F\s*\/\s*255|1F2D42|E8E3DA|F8F7F5|5C6D7E/i, `${name} has a colour of version 1.0`);
      assert.doesNotMatch(code, /Brand\.(navy|mist|smoke|fog)\b/, `${name} names a colour of version 1.0`);
    }
    assert.doesNotMatch(codeOf(brand), /\b(navy|mist|smoke|fog)\b/i);
    assert.doesNotMatch(brand, /web fonts/);
  });

  it("chooses each colour by the Mac's appearance, light or dark", () => {
    assert.match(brand, /NSColor\(name: nil\)/);
    assert.match(brand, /bestMatch\(from: \[\.aqua, \.darkAqua\]\)/);
    const roles = {
      background: ["cream", "evergreen"],
      text: ["evergreen", "cream"],
      muted: ["pine", "sage"],
      primary: ["evergreen", "lavender"],
      onPrimary: ["white", "evergreen"],
      primaryHover: ["pine", "lilac"],
      lineStrong: ["pine", "sage"],
      field: ["cream", "evergreen"]
    };
    for (const [role, [light, dark]] of Object.entries(roles)) {
      assert.match(brand, new RegExp(`static let ${role}Color = adaptive\\(light: ${light}, dark: ${dark}\\)`), role);
      assert.match(brand, new RegExp(`static let ${role} = Color\\(nsColor: ${role}Color\\)`), role);
    }
    // The side list: Evergreen in both appearances, Cream words, Sage waiting rows, a Pine active row, and a Lavender edge in dark.
    for (const [role, value] of [["sidebar", "evergreen"], ["sidebarText", "cream"], ["sidebarMuted", "sage"], ["sidebarActive", "pine"]]) {
      assert.match(brand, new RegExp(`static let ${role} = Color\\(nsColor: ${value}\\)`), role);
    }
    assert.match(brand, /static let sidebarEdge = Color\(nsColor: adaptive\(light: \.clear, dark: lavender\)\)/);
  });

  it("Plum joins the palette, and the library window's roles are each a light and a dark value, as the design's table gives them", () => {
    assert.match(brand, /static let plum = hex\(0x675A7C\)/);
    // Library window design, 5.1, "Colour": a role's ground and its words, light / dark. The 1px lines are Lavender in both.
    const roles = {
      chosenView: ["lavender", "pine"],
      chosenRow: ["lilac", "pine"],
      sectionLabel: ["plum", "lavender"],
      nextGround: ["evergreen", "cream"],
      nextWords: ["cream", "evergreen"],
      tile: ["lilac", "pine"],
      tileWords: ["evergreen", "cream"],
      chosenTile: ["plum", "lavender"],
      chosenTileWords: ["white", "evergreen"],
      line: ["lavender", "lavender"]
    };
    for (const [role, [light, dark]] of Object.entries(roles)) {
      assert.match(brand, new RegExp(`static let ${role}Color = adaptive\\(light: ${light}, dark: ${dark}\\)`), role);
      assert.match(brand, new RegExp(`static let ${role} = Color\\(nsColor: ${role}Color\\)`), role);
    }
  });

  it("the library window's eight kinds of type are each made from the one font studio-check resolves", () => {
    const fonts = topLevel(setup, "enum LibraryFont");
    for (const kind of ["heading", "name", "ui", "uiMedium", "small", "smallMedium", "label", "button"]) {
      assert.match(fonts, new RegExp(`static let ${kind} = Font\\(LibraryType\\.${kind}\\.font\\)`), kind);
    }
    assert.doesNotMatch(codeOf(fonts), /\.system\(|\.custom\(|italic|bold|semibold/i);
  });

  it("the window, the page and the Uninstall sheet take the brand's ground, words and accent", () => {
    const app = codeOf(source("AppDelegate.swift"));
    assert.match(app, /made\.backgroundColor = Brand\.backgroundColor/);
    assert.doesNotMatch(app, /NSColor\(Brand\./);
    const root = topLevel(status, "struct RootView");
    // RootView's four modifiers stay on every screen, the library's too; only its fixed size moved onto the other screens.
    for (const want of [".background(Brand.background)", ".foregroundColor(Brand.text)", ".tint(Brand.primary)", ".buttonStyle(SecondaryButtonStyle())"]) {
      assert.ok(root.includes(want), want);
    }
    const sheet = topLevel(status, "struct UninstallSheet");
    for (const want of [".background(Brand.background)", ".foregroundColor(Brand.text)", ".tint(Brand.primary)"]) assert.ok(sheet.includes(want), want);
    assert.match(sheet, /\.font\(\.headline\)\.foregroundColor\(Brand\.text\)/);
    assert.match(topLevel(setup, "struct Heading"), /\.foregroundColor\(Brand\.text\)/);
  });

  it("the main button is the primary colour, square, darker when pressed and faint when it may not be used", () => {
    const button = topLevel(setup, "struct MainButtonStyle");
    for (const want of ["@Environment(\\.isEnabled)", "Brand.onPrimary", "Brand.primaryHover", "Brand.primary", "Rectangle()", "0.45"]) {
      assert.ok(button.includes(want), want);
    }
    for (const name of VIEWS) assert.doesNotMatch(codeOf(source(name)), /RoundedRectangle|cornerRadius/, `${name} rounds a box`);
  });

  it("every other button is square, outlined 1px in the strong line colour, and the window and the Uninstall sheet give it to theirs", () => {
    const button = topLevel(setup, "struct SecondaryButtonStyle");
    for (const want of ["@Environment(\\.isEnabled)", "Rectangle().stroke(Brand.lineStrong, lineWidth: 1)", "Brand.text", "0.45"]) {
      assert.ok(button.includes(want), want);
    }
    for (const name of ["struct RootView", "struct UninstallSheet"]) {
      assert.ok(topLevel(status, name).includes(".buttonStyle(SecondaryButtonStyle())"), name);
    }
  });

  it("a field is square: plain, on the field colour, with a 1px strong line, never the system's rounded border", () => {
    for (const name of VIEWS) assert.doesNotMatch(codeOf(source(name)), /\.roundedBorder/, `${name} rounds a field`);
    const field = topLevel(setup, "extension View");
    for (const want of ["func brandField()", ".textFieldStyle(.plain)", ".background(Brand.field)", "Rectangle().stroke(Brand.lineStrong, lineWidth: 1)"]) {
      assert.ok(field.includes(want), want);
    }
    const question = topLevel(setup, "struct QuestionView");
    assert.equal((question.match(/\.brandField\(\)/g) ?? []).length, 2, "both of a question's fields");
  });

  it("the side list is Evergreen with Cream words, Sage for waiting rows and a Pine row for the current step", () => {
    const list = topLevel(setup, "struct StepList");
    for (const want of [
      ".background(Brand.sidebar)",
      "Brand.sidebarText",
      "Brand.sidebarMuted",
      "Brand.sidebarActive",
      "Brand.sidebarEdge"
    ]) assert.ok(list.includes(want), want);
  });

  it("quiet words are muted, the details box is a square field, and no word or mark is red", () => {
    for (const name of VIEWS) assert.doesNotMatch(codeOf(source(name)), /\.red\b|Color\.white/, `${name} uses red or a fixed white`);
    const details = topLevel(setup, "struct DetailsBox");
    for (const want of [".background(Brand.field)", "Rectangle().stroke(Brand.lineStrong, lineWidth: 1)", ".foregroundColor(Brand.text)"]) {
      assert.ok(details.includes(want), want);
    }
    assert.ok(codeOf(setup + status).includes(".foregroundColor(Brand.muted)"));
  });

  it("a failure shows with words, an icon and weight", () => {
    const failure = topLevel(setup, "struct FailureView");
    assert.match(failure, /Label\(failure\.message, systemImage: "exclamationmark\.circle"\)/);
    assert.match(failure, /\.font\(\.body\.weight\(\.semibold\)\)/);
    const question = topLevel(setup, "struct QuestionView");
    assert.match(question, /Label\(fault, systemImage: "exclamationmark\.circle"\)/);
    const bar = topLevel(setup, "struct BarView");
    assert.match(bar, /case "failed": Image\(systemName: "xmark"\)\.font\(\.body\.weight\(\.semibold\)\)\.foregroundColor\(Brand\.text\)/);
  });
});

describe("the library window's type", () => {
  const views = codeOf(source("LibraryViews.swift"));
  const window = codeOf(source("LibraryWindow.swift"));
  const sheet = codeOf(source("AddViews.swift"));
  const trash = codeOf(source("FilesViews.swift"));
  const chat = codeOf(source("ChatViews.swift"));
  const page = codeOf(source("PagePane.swift"));

  it("sets every word in the window's own type, never the system's, never italic and never bolder than Medium", () => {
    for (const [name, code] of [["LibraryViews.swift", views], ["LibraryWindow.swift", window], ["AddViews.swift", sheet], ["FilesViews.swift", trash], ["ChatViews.swift", chat], ["PagePane.swift", page]]) {
      const fonts = [...code.matchAll(/\.font\(([^)]*)/g)].map((m) => m[1]);
      for (const font of fonts) assert.match(font, /^LibraryFont\.(heading|name|ui|uiMedium|small|smallMedium|label|button)$/, `${name} sets .font(${font})`);
      assert.doesNotMatch(code, /\.italic|\.bold\(\)|\.fontWeight|\.weight\(\.semibold|\.weight\(\.bold|\.weight\(\.heavy|\.weight\(\.black/, name);
      assert.doesNotMatch(code, /Bodoni|Josefin|\.custom\(|\.system\(/, `${name} names a font of its own`);
    }
    assert.ok(views.length > 2000, "the panes are drawn");
  });

  it("uses Bodoni Moda only for the view's heading and the chosen video's name", () => {
    const type = codeOf(source("LibraryType.swift"));
    const bodoni = type.split("\n").filter((line) => line.includes('family: "Bodoni Moda"'));
    assert.deepEqual(bodoni.map((line) => line.match(/static let (\w+) =/)?.[1]), ["heading", "name"]);
    assert.equal((views.match(/LibraryFont\.heading\b/g) ?? []).length, 1, "the heading, once");
    assert.equal((views.match(/LibraryFont\.name\b/g) ?? []).length, 1, "the chosen video's name, once");
    // The Add sheet's title is set as a video's name is; nothing else on it is Bodoni.
    assert.equal((sheet.match(/LibraryFont\.heading\b/g) ?? []).length, 0, "the Add sheet has no heading");
    assert.equal((sheet.match(/LibraryFont\.name\b/g) ?? []).length, 1, "the Add sheet's title, once");
    assert.match(sheet, /Text\(sheet\.title\)\.font\(LibraryFont\.name\)/);
    // And the title of the sheet Move to Trash… and Delete from Dropbox… ask with, once, and nothing else.
    assert.equal((trash.match(/LibraryFont\.heading\b/g) ?? []).length, 0, "the files sheet has no heading");
    assert.equal((trash.match(/LibraryFont\.name\b/g) ?? []).length, 1, "the files sheet's title, once");
    assert.match(trash, /Text\(look\.title\)\.font\(LibraryFont\.name\)/);
    // And the chat's title at the head of the thread, once; no name in Bodoni there.
    assert.equal((chat.match(/LibraryFont\.heading\b/g) ?? []).length, 1, "the chat's title, once");
    assert.equal((chat.match(/LibraryFont\.name\b/g) ?? []).length, 0);
    // The title of the page beside it is set as the chat's is.
    assert.equal((page.match(/LibraryFont\.heading\b/g) ?? []).length, 1, "the page's title, once");
    assert.equal((page.match(/LibraryFont\.name\b/g) ?? []).length, 0);
  });

  it("gives the Add sheet the brand's ground, words, accent and buttons, since a sheet does not take the window's", () => {
    const view = sheet.slice(sheet.indexOf("struct AddSheetView"));
    for (const want of [".background(Brand.background)", ".foregroundColor(Brand.text)", ".tint(Brand.primary)", ".buttonStyle(SecondaryButtonStyle())"]) {
      assert.ok(view.includes(want), want);
    }
    assert.ok(view.includes(".buttonStyle(MainButtonStyle())"), "its Add button is the main one");
    const trashView = trash.slice(trash.indexOf("struct FilesSheetView"));
    for (const want of [".background(Brand.background)", ".foregroundColor(Brand.text)", ".tint(Brand.primary)", ".buttonStyle(SecondaryButtonStyle())", ".buttonStyle(MainButtonStyle())"]) {
      assert.ok(trashView.includes(want), `the files sheet: ${want}`);
    }
  });

  it("never gives Return to a button: no default action and no Return shortcut", () => {
    for (const [name, code] of [["LibraryViews.swift", views], ["LibraryWindow.swift", window], ["AddViews.swift", sheet], ["FilesViews.swift", trash], ["ChatViews.swift", chat], ["PagePane.swift", page]]) {
      assert.doesNotMatch(code, /\.keyboardShortcut\(\.defaultAction\)|\.keyboardShortcut\(\.return/, name);
    }
  });
});

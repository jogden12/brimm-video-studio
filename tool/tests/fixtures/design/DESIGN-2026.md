---
name: The BRIMM
description: >-
  Design system for The BRIMM, Sallie Ogden's business strategy for women
  founders. Calm, premium and warm: cream grounds, evergreen words, serif
  headlines, one lavender accent, square edges and generous space. Colors,
  headline type and corners follow growwiththebrimm.com as reviewed on
  December 6, 2026. Everything else carries over from version 1.0 (DESIGN.md),
  which is kept unchanged. Version 2.0, December 2026.
colors:
  # Brand palette (taken from growwiththebrimm.com, December 2026)
  evergreen: "#173B32"
  pine: "#314F45"
  sage: "#ABBAAE"
  cream: "#F4EFE6"
  lilac: "#E4DCEF"
  lavender: "#B9A6D8"
  plum: "#675A7C"
  peach: "#D9A992"
  white: "#FFFFFF"
  # Derived for one hover state (not on the site)
  plum-deep: "#564A68"
  # Semantic, light theme
  background: "#F4EFE6"
  surface: "#F4EFE6"
  surface-soft: "#E4DCEF"
  surface-alt: "#ABBAAE"
  surface-deep: "#314F45"
  surface-inverse: "#173B32"
  text: "#173B32"
  text-muted: "#314F45"
  text-accent: "#675A7C"
  text-inverse: "#F4EFE6"
  primary: "#173B32"
  on-primary: "#FFFFFF"
  primary-hover: "#314F45"
  soft: "#B9A6D8"
  on-soft: "#173B32"
  soft-hover: "#E4DCEF"
  feature: "#675A7C"
  on-feature: "#FFFFFF"
  feature-hover: "#564A68"
  accent: "#B9A6D8"
  line: "#B9A6D8"
  line-strong: "#314F45"
  field: "#F4EFE6"
  focus: "#173B32"
  notice: "#D9A992"
  on-notice: "#173B32"
  # Semantic, dark theme
  background-dark: "#173B32"
  surface-dark: "#173B32"
  surface-soft-dark: "#314F45"
  surface-inverse-dark: "#F4EFE6"
  text-dark: "#F4EFE6"
  text-muted-dark: "#ABBAAE"
  text-accent-dark: "#B9A6D8"
  text-inverse-dark: "#173B32"
  primary-dark: "#B9A6D8"
  on-primary-dark: "#173B32"
  primary-hover-dark: "#E4DCEF"
  soft-dark: "#ABBAAE"
  on-soft-dark: "#173B32"
  soft-hover-dark: "#F4EFE6"
  feature-dark: "#F4EFE6"
  on-feature-dark: "#173B32"
  feature-hover-dark: "#E4DCEF"
  accent-dark: "#B9A6D8"
  line-dark: "#B9A6D8"
  line-strong-dark: "#ABBAAE"
  field-dark: "#173B32"
  focus-dark: "#B9A6D8"
  notice-dark: "#314F45"
  on-notice-dark: "#F4EFE6"
typography:
  display:
    fontFamily: Bodoni Moda
    fontSize: 64px
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: 0em
  headline:
    fontFamily: Bodoni Moda
    fontSize: 44px
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: 0em
  section:
    fontFamily: Bodoni Moda
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0em
  title:
    fontFamily: Josefin Sans
    fontSize: 24px
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: 0em
  subtitle:
    fontFamily: Bodoni Moda
    fontSize: 20px
    fontWeight: 500
    fontStyle: italic
    lineHeight: 1.35
    letterSpacing: 0em
  lead:
    fontFamily: Josefin Sans
    fontSize: 20px
    fontWeight: 300
    lineHeight: 1.35
    letterSpacing: 0em
  body:
    fontFamily: Josefin Sans
    fontSize: 18px
    fontWeight: 300
    lineHeight: 1.6
    letterSpacing: 0em
  ui:
    fontFamily: Josefin Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0em
  small:
    fontFamily: Josefin Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0em
  label:
    fontFamily: Josefin Sans
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0.2em
    textTransform: uppercase
  button:
    fontFamily: Josefin Sans
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1
    letterSpacing: 0.1em
    textTransform: uppercase
  stat:
    fontFamily: Bodoni Moda
    fontSize: 44px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: 0em
  script:
    fontFamily: Allison
    fontSize: 1.5em
    fontWeight: 400
    lineHeight: 1
    letterSpacing: 0em
rounded:
  none: 0px
  arch: 9999px 9999px 0 0
  full: 9999px
spacing:
  3xs: 4px
  2xs: 8px
  xs: 12px
  sm: 16px
  md: 24px
  lg: 32px
  xl: 48px
  2xl: 64px
  3xl: 96px
  4xl: 128px
  gutter: 24px
  gutter-mobile: 16px
  section: 96px
  section-mobile: 64px
  container: 1200px
  reading: 680px
  control-height: 48px
  tag-height: 28px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    height: 48px
    padding: 0 24px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: transparent
    textColor: "{colors.text}"
    borderColor: "{colors.line-strong}"
    borderWidth: 1px
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    height: 48px
    padding: 0 24px
  button-secondary-hover:
    backgroundColor: "{colors.surface-soft}"
  button-soft:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.on-soft}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    height: 48px
    padding: 0 24px
  button-soft-hover:
    backgroundColor: "{colors.soft-hover}"
  button-feature:
    backgroundColor: "{colors.feature}"
    textColor: "{colors.on-feature}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    height: 48px
    padding: 0 24px
  button-feature-hover:
    backgroundColor: "{colors.feature-hover}"
  button-text:
    textColor: "{colors.text}"
    typography: "{typography.button}"
    underlineColor: "{colors.accent}"
    underlineOffset: 6px
  button-icon:
    size: 48px
    rounded: "{rounded.none}"
    borderColor: "{colors.line-strong}"
    borderWidth: 1px
  tag:
    backgroundColor: "{colors.surface-soft}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: 28px
    padding: 0 12px
  tag-inverse:
    backgroundColor: "{colors.surface-inverse}"
    textColor: "{colors.text-inverse}"
  tag-status:
    backgroundColor: "{colors.notice}"
    textColor: "{colors.on-notice}"
  chip:
    backgroundColor: transparent
    textColor: "{colors.text}"
    borderColor: "{colors.line-strong}"
    borderWidth: 1px
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: 48px
    padding: 0 16px
  chip-selected:
    backgroundColor: "{colors.surface-inverse}"
    textColor: "{colors.text-inverse}"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text}"
    placeholderColor: "{colors.text-muted}"
    borderColor: "{colors.line-strong}"
    borderWidth: 1px
    typography: "{typography.ui}"
    rounded: "{rounded.none}"
    height: 48px
    padding: 0 16px
  input-focus:
    outlineColor: "{colors.focus}"
    outlineWidth: 2px
    outlineOffset: 2px
  input-error:
    borderColor: "{colors.text}"
    borderWidth: 2px
  checkbox:
    size: 20px
    rounded: "{rounded.none}"
    borderColor: "{colors.line-strong}"
    checkedColor: "{colors.primary}"
  switch:
    width: 48px
    height: 28px
    rounded: "{rounded.full}"
    onColor: "{colors.primary}"
    offBorderColor: "{colors.line-strong}"
  card:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.line}"
    borderWidth: 1px
    rounded: "{rounded.none}"
    padding: 32px
  card-soft:
    backgroundColor: "{colors.surface-soft}"
    rounded: "{rounded.none}"
    padding: 32px
  photo-frame:
    backgroundColor: "{colors.surface-soft}"
    rounded: "{rounded.none}"
  photo-arch:
    backgroundColor: "{colors.accent}"
    rounded: "{rounded.arch}"
  stat:
    valueTypography: "{typography.stat}"
    valueColor: "{colors.text-accent}"
    labelTypography: "{typography.label}"
  progress:
    trackColor: "{colors.surface-soft}"
    fillColor: "{colors.primary}"
    height: 6px
    rounded: "{rounded.none}"
  table:
    headerTypography: "{typography.label}"
    cellTypography: "{typography.ui}"
    rowBorderColor: "{colors.line}"
    rowHeight: 56px
  nav-link:
    typography: "{typography.label}"
    textColor: "{colors.text}"
    activeUnderlineColor: "{colors.text-accent}"
  tab:
    typography: "{typography.label}"
    textColor: "{colors.text-muted}"
    activeTextColor: "{colors.text}"
    indicatorColor: "{colors.text}"
    indicatorHeight: 2px
  sidebar:
    backgroundColor: "{colors.evergreen}"
    textColor: "{colors.cream}"
    mutedTextColor: "{colors.sage}"
    activeBackgroundColor: "{colors.pine}"
---

# The BRIMM design system

## Overview

The BRIMM is Sallie Ogden's business strategy for women founders: coaching and consultancy for women with established businesses who want to grow sales, improve profit and make the business easier to run.

Everything here should feel **calm, premium and warm**. Cream grounds, evergreen words, serif headlines, one lavender accent, square edges, thin lines and a lot of room. It should never read as a generic tech startup: no gradients, no neon accents, no glassy cards, no emoji, no hype.

**Source of truth.** Version 2.0 takes its colors, headline typeface and corner shape from the live website, growwiththebrimm.com, as reviewed on December 6, 2026. On those three subjects the website wins over The BRIMM brand guide (October 2026). On everything else the brand guide still wins, and this file adds what screens need: a dark theme, interaction states, a type scale, spacing, components and layout rules. Version 1.0 (DESIGN.md, navy and sand) is kept unchanged as the record of the earlier look.

**Principles**

1. **Room to think.** Every screen leaves more space than it fills. One idea leads; everything else steps back.
2. **Evergreen carries the words.** Words are Evergreen on light grounds and Cream or white on green. Lavender is the one accent: a shape, a line, a numeral on green. Color sets the mood; it never carries meaning on its own.
3. **Serif for the statement, sans for the detail.** Bodoni Moda sets headlines, pull quotes and figures. Josefin Sans sets everything else.
4. **Square edges, a few curves.** Boxes, buttons, cards and fields have square corners. Curves are kept for the arch behind a portrait, the circle of the stamp logo, and thin arc outlines.
5. **A signature, not decoration.** Allison is Sallie's hand on the page: a word or two, once per view, on a plain ground.
6. **Quiet signals.** States are shown with words, icons and weight. Nothing flashes, bounces or shouts.

**Name and logos.** The name on screen is **Sallie Ogden**, never "Sallie Holder". Write the company as **The BRIMM**. Use only the four kit logos: wordmark (wide headers, end cards), stacked (narrow or upright spaces), monogram and stamp. The two circle logos, the monogram and the stamp, are used only sparingly: not as an everyday corner mark, and only where nothing else fits. They stay in the kit and are never deleted. Evergreen on light grounds (Cream, Lilac, Sage, Lavender, Peach), white on Evergreen, Pine, Plum or over a photo, one logo per view, clear space on every side at least the height of the wordmark's capitals. Never stretch, rotate, crop, recolor or outline a logo, or give it a shadow or glow. Minimum sizes on screen: wordmark 120px wide, stacked 72px wide, monogram and stamp 32px.

The Evergreen logo files were recolored from the navy set on December 6, 2026. The navy, fog, sand and mist logo files belong to version 1.0.

| Logo | Evergreen file (in the Logo folder) |
| --- | --- |
| Wordmark | `BRIMM Logo/EVERGREEN/evergreen.svg`, `evergreen.png`, `evergreen copy.png` (1920 x 1080, transparent), `evergreen HD white background.png` |
| Stacked | `Alternative Logo/Evergreen/Asset 3 evergreen.svg`, `Asset 3 evergreen@3x.png` |
| Monogram | `Alternative Logo/Evergreen/Asset 4 evergreen.svg`, `Asset 4 evergreen@3x.png`, `Asset 4 evergreen@3x cream background.png` |
| Stamp | `Alternative Logo/Evergreen/Asset 2 evergreen.svg`, `Asset 2 evergreen@3x.png` |

White versions are unchanged: `BRIMM Logo/WHITE` and `Alternative Logo/White`.

**Voice in one line.** Sallie across the table: direct, warm and unhurried, with real numbers and one clear next move. No hustle language.

## Colors

### Brand palette

| Name | Hex | Role |
| --- | --- | --- |
| Evergreen | `#173B32` | Primary, words, primary buttons, announcement bar, title cards, sidebar |
| Pine | `#314F45` | Dark sections inside a light page; secondary words on Cream and Lilac; form control borders |
| Sage | `#ABBAAE` | Alternate section ground; secondary words and control borders on Evergreen |
| Cream | `#F4EFE6` | Page background, cards, fields; words on green |
| Lilac | `#E4DCEF` | Soft surfaces, feature blocks, tags |
| Lavender | `#B9A6D8` | The accent: arch shapes, thin lines, card outlines, soft buttons, words on Evergreen |
| Plum | `#675A7C` | Feature button; accent words and figures on Cream and Lilac |
| Peach | `#D9A992` | Status tags such as "Now enrolling". Small areas only |
| White | `#FFFFFF` | Button labels and logos on Evergreen, Pine and Plum, or over photos. Not a background |

**One derived shade.** Plum deep `#564A68` is used only as the hover fill of the feature button. It is not on the website.

**Dark theme.** The dark theme uses the same greens the website already uses for its dark sections: Evergreen for the page ground and Pine for raised and selected surfaces. No extra dark shades are needed.

**Photographs only.** Blush, rose and moss from the 2022 guide's secondary palette still belong to photographs. Never use them for words, backgrounds, shapes or lines.

### Semantic tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | Cream `#F4EFE6` | Evergreen `#173B32` | Page ground |
| `surface` | Cream `#F4EFE6` | Evergreen `#173B32` | Cards (with a `line` outline) |
| `surface-soft` | Lilac `#E4DCEF` | Pine `#314F45` | Feature blocks, tags, hover and selected fills |
| `surface-alt` | Sage `#ABBAAE` | n/a | Alternate section ground (light theme only) |
| `surface-deep` | Pine `#314F45` | n/a | A dark section inside a light page |
| `surface-inverse` | Evergreen `#173B32` | Cream `#F4EFE6` | Title cards, announcement bar, inverse tags |
| `text` | Evergreen `#173B32` | Cream `#F4EFE6` | All primary words |
| `text-muted` | Pine `#314F45` | Sage `#ABBAAE` | Secondary words, help text, meta |
| `text-accent` | Plum `#675A7C` | Lavender `#B9A6D8` | Eyebrows, stat figures, step numerals |
| `text-inverse` | Cream `#F4EFE6` | Evergreen `#173B32` | Words on `surface-inverse` and `surface-deep` |
| `primary` / `on-primary` | Evergreen / White | Lavender / Evergreen | Primary button |
| `primary-hover` | Pine `#314F45` | Lilac `#E4DCEF` | Primary button hover |
| `soft` / `on-soft` | Lavender / Evergreen | Sage / Evergreen | Soft button |
| `soft-hover` | Lilac `#E4DCEF` | Cream `#F4EFE6` | Soft button hover |
| `feature` / `on-feature` | Plum / White | Cream / Evergreen | Feature button, for one highlighted offer |
| `feature-hover` | Plum deep `#564A68` | Lilac `#E4DCEF` | Feature button hover |
| `accent` | Lavender `#B9A6D8` | Lavender `#B9A6D8` | Arch shapes, link underlines, small marks. Shapes and lines, not words on light grounds |
| `line` | Lavender `#B9A6D8` | Lavender `#B9A6D8` | Dividers and card outlines (decorative) |
| `line-strong` | Pine `#314F45` | Sage `#ABBAAE` | Form control borders (3:1 or more) |
| `field` | Cream `#F4EFE6` | Evergreen `#173B32` | Input fill |
| `focus` | Evergreen `#173B32` | Lavender `#B9A6D8` | 2px focus outline, 2px offset |
| `notice` / `on-notice` | Peach / Evergreen | Pine / Cream | Status tags and notices |

**Dark sections inside a light page.** The website alternates Cream sections with Pine ones. A Pine section uses `surface-deep` with `text-inverse` (Cream) words. Its primary button is Lavender with an Evergreen label, and its secondary button is a 1px Cream outline with a Cream label.

### Words on color (WCAG contrast)

Small words need at least 4.5:1. Every pair below passes.

| Pair | Ratio |
| --- | --- |
| Evergreen on Cream | 10.7:1 |
| Evergreen on Lilac | 9.2:1 |
| Evergreen on Sage | 6.1:1 |
| Evergreen on Peach | 5.9:1 |
| Evergreen on Lavender | 5.6:1 |
| Pine on Cream (secondary words) | 7.9:1 |
| Pine on Lilac (secondary words) | 6.8:1 |
| Plum on Cream (accent words) | 5.5:1 |
| Plum on Lilac (accent words) | 4.7:1 |
| White on Evergreen | 12.3:1 |
| White on Pine | 9.0:1 |
| White on Plum | 6.3:1 |
| White on Plum deep | 8.2:1 |
| Cream on Evergreen | 10.7:1 |
| Cream on Pine | 7.9:1 |
| Cream on Plum | 5.5:1 |
| Lilac on Evergreen | 9.2:1 |
| Lilac on Pine | 6.8:1 |
| Sage on Evergreen | 6.1:1 |
| Peach on Evergreen | 5.9:1 |
| Lavender on Evergreen | 5.6:1 |

**Large words only (24px and up, or 19px and up in a bold weight):** Sage on Pine (4.4:1), Peach on Pine (4.3:1), Lavender on Pine (4.1:1).

**Never:**

- Lavender, Peach or Sage words on Cream or Lilac (all under 2:1). For an accent word on a light ground use Plum.
- White or Cream words on Lavender, Peach or Sage (about 2:1). Use Evergreen.
- Plum words on Sage, Lavender or Peach (about 3:1), or on either green (under 2:1).
- Pine words on Sage (4.4:1). Use Evergreen.
- Lavender, Peach, Sage or Plum words over a photo.

In the light theme, `text-muted` (Pine) goes only on Cream and Lilac. In the dark theme, `text-muted` (Sage) goes only on Evergreen: on Pine surfaces use `text`.

## Typography

Three typefaces, all from Google Fonts under the SIL Open Font License:

- **Bodoni Moda** for headlines, pull quotes and figures, in Regular 400, Medium 500, Semibold 600, and Italic 400 and 500. Nothing bolder than Semibold.
- **Josefin Sans** for all other words, in Light 300, Regular 400 and Medium 500. Nothing bolder than Medium.
- **Allison** for a script accent only.

Font stacks: `'Bodoni Moda', 'Bodoni 72', 'Didot', Georgia, serif`, `'Josefin Sans', 'Futura', 'Avenir Next', 'Century Gothic', sans-serif` and `'Allison', 'Snell Roundhand', cursive`.

Load: `https://fonts.googleapis.com/css2?family=Allison&family=Bodoni+Moda:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Josefin+Sans:wght@300;400;500&display=swap`.

### Scale

| Style | Typeface | Size (desktop) | Size (under 768px) | Weight | Line height | Tracking | Case | Use |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Display | Bodoni Moda | 64px / 4rem | 40px / 2.5rem | Regular 400 | 1.1 | 0 | Sentence | Hero headline, one per page |
| Headline | Bodoni Moda | 44px / 2.75rem | 32px / 2rem | Medium 500 | 1.1 | 0 | Sentence | Page titles, names |
| Section | Bodoni Moda | 32px / 2rem | 26px / 1.625rem | Semibold 600 | 1.2 | 0 | Sentence | Section titles |
| Title | Josefin Sans | 24px / 1.5rem | 24px | Regular 400 | 1.25 | 0 | Sentence | Card and block titles |
| Subtitle | Bodoni Moda | 20px / 1.25rem | 20px | Medium Italic 500 | 1.35 | 0 | Sentence | A line under a headline, a pull quote |
| Lead | Josefin Sans | 20px / 1.25rem | 20px | Light 300 | 1.35 | 0 | Sentence | Short statements, intros |
| Body | Josefin Sans | 18px / 1.125rem | 18px | Light 300 | 1.6 | 0 | Sentence | Paragraphs |
| UI | Josefin Sans | 16px / 1rem | 16px | Regular 400 | 1.4 | 0 | Sentence | Inputs, table cells, menus |
| Small | Josefin Sans | 14px / 0.875rem | 14px | Regular 400 | 1.4 | 0 | Sentence | Help text, meta, captions |
| Label | Josefin Sans | 12px / 0.75rem | 12px | Medium 500 | 1.4 | 0.20em | Capitals | Eyebrows, tags, nav links, table heads |
| Button | Josefin Sans | 14px / 0.875rem | 14px | Medium 500 | 1 | 0.10em | Capitals | Button labels |
| Stat | Bodoni Moda | 44px / 2.75rem | 44px | Semibold 600 | 1.1 | 0 | n/a | Figures in stat tiles, step numerals |
| Script | Allison | 1.5em of the headline | same | Regular 400 | 1 | 0 | Lower case | Accent beside a headline |

Write source text in sentence case and let the style set capitals, so screen readers read words, not letters.

### Rules

- Headlines: Bodoni Moda, sentence case, no added tracking. The weight goes up as the size comes down (400 at Display, 500 at Headline, 600 at Section), because Bodoni's thin strokes fade at smaller sizes.
- Bodoni Moda is never set below 20px and never used for paragraphs, labels, buttons, inputs or tables.
- Italic belongs to Bodoni Moda: the Subtitle style and pull quotes. Never italic for headlines, labels, buttons or captions. Josefin Sans is never italic.
- Capitals belong to Josefin Sans: Label (Medium, 0.20em) and Button (Medium, 0.10em).
- Paragraphs: Josefin Sans Light 300, 18px, line height 1.6, measure no wider than 680px. The brand guide's 1.35 line height is kept for short statements (Lead, Subtitle).
- Stat figures and step numerals: Plum on Cream and Lilac, Lavender on Evergreen and Pine.
- **Allison:** a word or two beside a headline, at least as large as the headline (set at 1.5em of it), never in capitals, never a sentence, at most once per view, always on a plain ground (Cream, Lilac, Sage, Evergreen or Pine), never over a photo, never below 40px.

## Layout

### Spacing

A 4px base with a scale that leans generous.

| Token | Value |
| --- | --- |
| `3xs` | 4px |
| `2xs` | 8px |
| `xs` | 12px |
| `sm` | 16px |
| `md` | 24px |
| `lg` | 32px |
| `xl` | 48px |
| `2xl` | 64px |
| `3xl` | 96px |
| `4xl` | 128px |

- Container: 1200px max, centered. Reading width: 680px max.
- Gutter: 24px (16px under 768px). Grid: 12 columns from 1024px, 6 from 768px, 4 below.
- Section rhythm: 96px between sections (64px under 768px). Inside a block, 24px between related items and 48px between groups.
- Controls are 48px tall (touch targets never under 44px). Tags are 28px tall.

### Shape

Boxes are square. Buttons, inputs, tags, cards, panels, swatches, checkboxes, progress bars and rectangular photo frames all have 0px corners, as on the website.

| Token | Value | Use |
| --- | --- | --- |
| `none` | 0px | Every box: buttons, inputs, tags, chips, cards, panels, photo frames, checkboxes, icon buttons |
| `arch` | 9999px 9999px 0 0 | The arch behind a portrait, and arch outlines |
| `full` | 9999px | Circles: avatars, the stamp logo's seal, radio buttons, switches |

Curves appear in three places only: an arch behind a cut-out portrait (Lavender on a light ground), a full circle, and a thin arc outline that runs off the edge of a section. Lines are 1px, at most three in a graphic: Lavender on Cream, Evergreen or Pine; Evergreen on Lilac; Cream on Pine.

## Elevation

Depth comes from fills and thin lines first. Shadows are kept for things that float.

| Level | Treatment | Use |
| --- | --- | --- |
| 0 | Flat, no line | Page sections, soft blocks |
| 1 | 1px `line` outline | Cards, tables, fields |
| 2 | `0 8px 24px rgba(23, 59, 50, 0.08)`; dark `0 8px 24px rgba(0, 0, 0, 0.32)` | Menus, popovers, toasts |
| 3 | `0 24px 48px rgba(23, 59, 50, 0.12)`; dark `0 24px 48px rgba(0, 0, 0, 0.44)` | Dialogs, with a scrim of `rgba(23, 59, 50, 0.6)` |

- Words over a photo: white with `text-shadow: 0 1px 12px rgba(23, 59, 50, 0.45)`, or Evergreen on a square Cream box.
- No glows, no inner shadows, no shadows on logos.

## Components

All components exist in light and dark. Controls are 48px tall with square corners, and every interactive element shows a 2px `focus` outline with a 2px offset on keyboard focus.

- **Buttons.** Primary (Evergreen fill, white label; Lavender fill, Evergreen label in dark and on Pine sections), Secondary (1px `line-strong` outline), Soft (Lavender fill, Evergreen label; Sage in dark), Feature (Plum fill, white label; Cream fill, Evergreen label in dark), Text (label with an `accent` underline, 6px offset). The Feature button marks one highlighted offer on a page, such as the program that is enrolling now. Labels use the Button style, verb first: "Book your session", "Find your next step". One primary button per view. Icon-only buttons are 48px squares with an `aria-label`. Disabled: 45% opacity, no hover.
- **Tags.** 28px tall, square, Label style. Default on `surface-soft`; inverse on `surface-inverse`; status tags on `notice` (Peach, Evergreen label) with a word and, where it helps, an icon ("Now enrolling", "Booked", "Waitlist", "Complete"). Filter chips are 48px square-cornered buttons with a `line-strong` outline; selection shows a check icon and a `surface-inverse` fill.
- **Inputs.** Label above (Label style), field 48px with a 1px `line-strong` border on `field`, help text below in Small `text-muted`. Error: 2px border in `text`, an info icon and a sentence that says how to fix it. Textareas share the field style with 12px vertical padding. Checkboxes 20px squares; radios 20px circles; switches 48 x 28px.
- **Cards.** `surface` with a 1px `line` outline (Lavender), square corners, 32px padding. Soft cards use `surface-soft` and no outline; use one to lift the middle card of three. Photo frames are square-cornered rectangles; a cut-out portrait may sit on a Lavender arch. Card titles use the Title style; one action per card.
- **Data.** Stat tiles: Stat figure in `text-accent`, Label below, Small comparison line. Progress: 6px square-ended track on `surface-soft` with a `primary` fill and the count in words ("6 of 14 actions"). Tables: Label-style headers, UI-style cells, 56px rows divided by `line`, numbers right-aligned, wrapped in a horizontal scroll box on small screens. Charts use Evergreen for the current series and Plum for comparison, with direct labels.
- **Navigation.** Announcement bar: Evergreen with white Label-style words. Top bar: wordmark left, Label-style links, one primary action ("Let's talk"). Active link has a 1px `text-accent` underline. Tabs: Label style with a 2px `text` indicator. Breadcrumbs: Small style separated by a slash. Steppers: "Step one of three" in words plus numbered squares. Pagination: 48px targets. App sidebar: Evergreen with Cream words, Sage for secondary words, Pine for the active item.

### Motion

Calm and brief. Things ease in, settle and stop.

| Token | Value | Use |
| --- | --- | --- |
| `duration-fast` | 120ms | Hover, press, color changes |
| `duration-base` | 200ms | Switches, tabs, small reveals |
| `duration-slow` | 320ms | Panels, menus, dialogs |
| `duration-gentle` | 600ms | A page's first reveal, once |
| `ease-out` | cubic-bezier(0.33, 1, 0.68, 1) | Entering |
| `ease-in-out` | cubic-bezier(0.65, 0, 0.35, 1) | Moving and resizing |
| `ease-in` | cubic-bezier(0.32, 0, 0.67, 0) | Leaving |

Enter with a fade and an 8px rise. Never bounce, spin, shake or loop. No autoplaying carousels or parallax. With `prefers-reduced-motion: reduce`, keep only opacity changes at 120ms.

## Imagery

**Placeholder.** No reference images have been attached yet, so no numbered image styles are locked. When reference photos are added, each becomes "Style 01", "Style 02" and so on, with a rules table and a copy-paste prompt (one subject sentence plus a fixed style block).

Standing rules from the brand guide:

- Neutral backgrounds, with clothing close to the brand's colors.
- Blush, rose and moss live only inside photographs.
- Words over a photo are white with a soft shadow, or Evergreen on a square Cream box. Allison never sits over a photo.
- On upright frames (1080 x 1920: a Reel, an upright main video or explainer), nothing to read above 15% down or below 82%, or within 8% of either side; from 60% down, nothing right of 82% across, where the app's buttons sit.
- Captions sit in the band 70% to 82% down: the caption box's bottom edge at 81% (1555 px), growing upward, never above 70%, never over her chin, at most 690 px wide.
- Graphics, titles and card content sit 15% to 68% down, never over her face. Logos go in a top corner only.
- If a Reel is ever boosted as an ad, Meta's ad rule (keep the bottom 35% clear) applies again.

Seen on the website in December 2026 (observations, not yet locked styles):

- Portraits of Sallie are cut out and set on a Lavender arch or a Lavender curve.
- Olive branches appear as a botanical accent at the edge of Pine sections.
- Product images, such as the workbook cover, sit on a Lilac panel.
- Thin arc outlines run off the edge of a section: Evergreen on Lilac, Lavender on Pine.

## Responsive Behavior

| Breakpoint | Min width |
| --- | --- |
| `sm` | 640px |
| `md` | 768px |
| `lg` | 1024px |
| `xl` | 1280px |

- Under 768px: Display, Headline and Section step down (40px, 32px, 26px); gutters drop to 16px; section spacing to 64px.
- Sidebars sit above the content on narrow screens and their links wrap; they are never fixed to the viewport height.
- Card grids go 3 to 2 to 1 column using a 280px minimum track.
- Forms become a single column; buttons stay 48px tall and may go full width.
- Tables scroll horizontally inside their own box; the page never scrolls sideways.
- Portrait arches keep their shape and shrink to the column width.

## Changes from version 1.0

| Subject | Version 1.0 (DESIGN.md) | Version 2.0 (this file) |
| --- | --- | --- |
| Page ground | Smoke `#F8F7F5` | Cream `#F4EFE6` |
| Words and primary | Navy `#1F2D42` | Evergreen `#173B32` |
| Soft surface | Mist `#E8E3DA` | Lilac `#E4DCEF` |
| Secondary words | Fog `#5C6D7E` | Pine `#314F45` |
| Accent | Sand `#C1AD97` (lines only) | Lavender `#B9A6D8` (shapes and lines), Plum `#675A7C` (words on light grounds) |
| Dividers and outlines | Dune `#CEBEAC` | Lavender `#B9A6D8` |
| Status tags | Dew `#CED3D6` | Peach `#D9A992` |
| Dark theme | Night `#141C2A`, Dusk `#2C3A4E` | Evergreen `#173B32`, Pine `#314F45` |
| New roles | none | Pine dark sections, Sage alternate ground, Plum feature button |
| Retired colors | n/a | Navy, Fog, Light gray, Dew, Sand, Dune, Mist, Smoke, Night, Dusk |
| Headlines, pull quotes, figures | Josefin Sans, capitals, 0.10em | Bodoni Moda, sentence case, no tracking |
| Body, labels, buttons | Josefin Sans | Josefin Sans (unchanged) |
| Script | Allison | Allison (unchanged) |
| Corners | 4px to 24px, rounded | 0px, square |
| Logos | Navy and white | Evergreen and white |
| Spacing, breakpoints, motion | n/a | Unchanged |

## Known Gaps

1. **No status colors.** The palette has no red, amber or green alert color, so errors and success use icons, words and a heavier border. Peach is a tag color, not a warning. If a payment or deletion flow ever needs an alert color, add it to the brand guide first.
2. **The website and this guide differ on body type, on purpose.** The website sets body text in Montserrat and also uses Andale Mono (small labels), Formetor (script names), Poppins and Lato (footer) and Ibarra Real Nova (mobile menu). Those were convenience choices and are not adopted here. Until the website moves to Josefin Sans and Allison, the two will not match outside the headlines.
3. **Website color drift to clean up.** Four different purples on buttons (`#675A7C`, `#917DB0`, `#8D7EA5`, `#8473A0`); stat numerals in `#AA96CA` and `#A68DCE`, which should be one color; old navy `#00214D` on the "More Proof." heading and the footer links; thin blue rules in `#0D6098`; a second off-white `#FFFBF5` on the About page.
4. **Website contrast failures.** Lavender words on Cream ("As featured in", the stat numerals) at 1.9:1; white on Lavender ("Start here") at 2.2:1; white on Peach ("Now enrolling") at 2.1:1; Cream on `#917DB0` ("Join the Founder Forum") at 3.2:1. The rules in this guide fix each of these.
5. **Values decided here, not taken from the website.** Plum deep `#564A68`; the dark-theme button, tag and field mapping; which Bodoni Moda weight goes with which size; the type sizes, which are carried over from version 1.0.
6. **Review scope.** The website review covered the Home, About and What We Do pages at desktop width. Mobile layouts and other pages were not checked.
7. **The 2022 secondary palette was not compared.** The website's greens may or may not match the 2022 guide's "forest" and "sage" values. This guide uses the website's values.
8. **Version 1.0 materials.** Work built on version 1.0 still shows navy, sand and rounded corners: the design system reference website, the design guide explainer video and the launch kit graphics.
9. **No locked image styles.** Imagery holds rules and observations only until reference photos are attached.
10. **The brand guide is written for video.** Web-only values here (body line height 1.6, 48px controls, the type scale and breakpoints) are this system's decisions.
11. **No icon set chosen.** Use simple 1.5px line icons with round ends until a full set is picked and documented.
12. **Code samples use the system monospace.** It is a documentation tool, never a brand typeface.
13. **Website copy clean-up.** Version 1.0 recorded page titles and meta descriptions that still said "Sallie Holder". The three pages reviewed for this version now say "Sallie Ogden"; other pages were not rechecked, and the Privacy Policy link still points to a sholder.kartra.com address. The home page has two typos: "inquire about private advis0ry" (a zero) and "lonleyness". The logo folder also holds retired "with Sallie Holder" lockups, which were not recolored, and a BRIMM Board app icon that is not in the brand guide.
14. **Prices.** Program prices are not published, so sample screens use [YOUR PRICE].

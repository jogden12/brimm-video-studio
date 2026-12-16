# The BRIMM's brand

For every video and graphic made in this project. It is The BRIMM's design system, version 2.0 (DESIGN-2026, December 2026), made for video: Bodoni Moda for headlines, Josefin Sans in place of the brand guide's Sweet Sans Pro for every other word, and Allison in place of its script, Sinthya. Navy is discontinued as a primary colour (Jason, 15 Dec 2026): version 1.0's navy and sand are retired, and nothing new uses them. Where the two differ, this file wins.

## The brand

- **The BRIMM** is Sallie Ogden's business strategy for women founders.
- **The name on screen is Sallie Ogden.** Never "Sallie Holder", and never a logo that says it.
- **The company's name is The BRIMM,** with BRIMM in capitals, in titles, captions and every word on screen. Whatever a transcript says, "Brim" or "brim" is BRIMM.
- **The look:** calm, premium and warm: Cream grounds, serif headlines, one Lavender accent, square edges, thin lines and a lot of room. Evergreen carries the words. No gradients, neon, glass, glows or emoji.

## Colours

| Name | Hex | What it is for |
|---|---|---|
| Evergreen | `#173B32` | The brand's colour: words on light grounds, headlines, logos on light grounds, a solid title card |
| Pine | `#314F45` | A dark section; secondary words on Cream or Lilac |
| Sage | `#ABBAAE` | A background; secondary words on Evergreen |
| Cream | `#F4EFE6` | The usual background, and the box behind words over the picture; words on Evergreen or Pine |
| Lilac | `#E4DCEF` | A soft background: panels, blocks that hold words |
| Lavender | `#B9A6D8` | The one accent: shapes, thin lines, outlines, an arch behind a portrait. As words, only on Evergreen or Pine |
| Plum | `#675A7C` | Accent words and figures on Cream or Lilac |
| Peach | `#D9A992` | A small status tag ("Now enrolling"). Small areas only |
| White | `#FFFFFF` | Words and logos on Evergreen, Pine or Plum, or over the picture. Not a background |

The secondary palette of the 2022 guide (blush, rose and moss) belongs to photographs: clothes, props, flowers. Never use it for words, backgrounds, shapes or lines.

### Words on colour

Small words need a contrast of at least 4.5 to 1 (the WCAG formula). Colour never carries meaning on its own: pair it with a word or a sign.

- **Yes:** Evergreen on Cream (10.7), Lilac (9.2), Sage (6.1), Peach (5.9) or Lavender (5.6). Pine on Cream (7.9) or Lilac (6.8), for secondary words. Plum on Cream (5.5) or Lilac (4.7), for an accent word or a figure. White on Evergreen (12.3), Pine (9.0) or Plum (6.3). Cream on Evergreen (10.7) or Pine (7.9). Lilac (9.2), Sage (6.1), Peach (5.9) or Lavender on Evergreen (5.6).
- **Large words only** (a headline, never a caption): Sage, Peach or Lavender on Pine (4.1 to 4.4).
- **Never:** Lavender, Peach or Sage words on Cream or Lilac (all under 2); White or Cream words on Lavender, Peach or Sage (about 2); Plum words on Sage, Lavender, Peach or either green; Pine words on Sage.
- **Over the picture:** white words with a soft shadow (`rgba(23, 59, 50, 0.45)`), or Evergreen words on a square Cream box. Never Lavender, Peach, Sage or Plum words over the picture.

## Typefaces: Bodoni Moda, Josefin Sans and Allison

All three are Google Fonts typefaces, under the SIL Open Font License, and in this project's `assets/fonts/`: Bodoni Moda and Allison as Google Fonts' own TTF files, Josefin Sans as the @fontsource/josefin-sans 5.3.0 package's WOFF2 files of the same typeface. `index.html` already declares them.

| Face | CSS | File |
|---|---|---|
| Bodoni Moda Regular | `font-family: "Bodoni Moda"; font-weight: 400` | `BodoniModa-normal-400.ttf` |
| Bodoni Moda Medium | `font-family: "Bodoni Moda"; font-weight: 500` | `BodoniModa-normal-500.ttf` |
| Bodoni Moda Semibold | `font-family: "Bodoni Moda"; font-weight: 600` | `BodoniModa-normal-600.ttf` |
| Josefin Sans Light | `font-family: "Josefin Sans"; font-weight: 300` | `josefin-sans-latin-300-normal.woff2` |
| Josefin Sans Regular | `font-family: "Josefin Sans"; font-weight: 400` | `josefin-sans-latin-400-normal.woff2` |
| Josefin Sans Medium | `font-family: "Josefin Sans"; font-weight: 500` | `josefin-sans-latin-500-normal.woff2` |
| Allison | `font-family: "Allison"; font-weight: 400` | `Allison-Regular.ttf` |

- **Serif for the statement, sans for the detail.** Bodoni Moda sets headlines, titles, names and figures, in sentence case with no added letter spacing, and is never below 20px (on a 1080 frame it is always far larger) and never used for sentences, labels or captions. Its weight goes up as its size comes down: Regular for the biggest line, Medium for a headline, Semibold for a section title or a figure. Josefin Sans sets every other word. Allison is a script accent, used sparingly. No other typeface, and none from the network.
- **Josefin Sans is never italic, and nothing is bolder than Semibold** (Josefin Sans: nothing bolder than Medium). The italic belongs to Bodoni Moda (the brand's Subtitle style, and pull quotes), and this project has no Bodoni Moda italic file yet: until it has, use the Line style instead, and never slant a face.
- **Capitals belong to Josefin Sans:** the Label style only.

### Text styles

| Style | Face | Case | Letter spacing | For |
|---|---|---|---|---|
| Display | Bodoni Moda Regular 400 | Sentence case | None | The one biggest line: a hook, a thesis |
| Headline | Bodoni Moda Medium 500 | Sentence case | None | Titles, title cards, a name in a lower third |
| Section | Bodoni Moda Semibold 600 | Sentence case | None | A smaller title, a chapter card |
| Stat | Bodoni Moda Semibold 600 | As written | None | A figure: Plum on Cream or Lilac, Lavender on Evergreen or Pine |
| Label | Josefin Sans Medium | Small capitals | 0.20 em | A step number, a word above a headline, a tag |
| Line | Josefin Sans Regular | As written | None | A single line: a lower third's second line, a short statement, a line under a headline |
| Sentence | Josefin Sans Light | As written | None | Sentences and short paragraphs, with a line height of 1.35 |
| Caption | Josefin Sans Medium | As spoken | None | Captions on Reels |
| Accent | Allison | Lower case | None | A word or two beside a headline, at 1.5em of the headline |

A lower third: Sallie Ogden in Bodoni Moda (the Headline style, sentence case), with a line under it in Josefin Sans Regular (the Line style). Allison is set at 1.5em of the headline beside it, never below 40px, never in capitals and never a sentence, at most once in a frame, and only on a plain ground (Cream, Lilac, Sage, Evergreen or Pine), never straight over the picture.

## Logos

The logos chosen for this project are in `assets/logos/`, where it has them; their names say which mark and which colour. The marks are the wordmark (THE BRIMM on one line, the primary logo), the stacked wordmark (THE above BRIMM), the monogram (a B inside a ring of THE BRIMM) and the stamp (a ring of THE BRIMM around plain circles).

- Evergreen on light grounds (Cream, Lilac, Sage, Lavender or Peach); white on Evergreen, Pine or Plum, or over the picture.
- The wordmark for wide frames and end cards; the stacked logo for upright frames. These two carry the brand.
- The circle logos, the monogram and the stamp, are used only sparingly (Jason, 15 Dec 2026): not as the everyday corner mark, and at most once in a video, where nothing else fits. They stay in the kit and are never deleted.
- One logo in a frame, with clear space around it. Never stretch, squash, rotate, crop, recolour or outline a logo, and never give it a shadow or a glow.
- Never a logo that says "with Sallie Holder", and never a logo from outside this project.

## Shapes, lines and backgrounds

- **Shapes:** square corners (0px) for every box: photo frames, panels, cards, boxes that hold words, tags and buttons. Curves only in three places: an arch behind a cut-out portrait (Lavender on a light ground), a full circle, and a thin arc outline that runs off the edge.
- **A box that holds words:** square, with padding of about one and a half capital heights.
- **Lines:** 1px, and at most three in a graphic: Lavender on Cream, Evergreen or Pine; Evergreen on Lilac; Cream on Pine.
- **Backgrounds:** Cream, Lilac or Sage; Evergreen for a title card; Pine for a dark section. A subtle texture is fine; a busy pattern is not.
- **End cards:** An end card starts after the last words are said, never over them, and it never cuts the recording: the video runs to its end, and the card follows it.
- **Upright frames** (1080 by 1920: a Reel, an upright main video, an upright explainer, a Reel Kit edit). These places replace HyperFrames' own for a portrait frame.
  - Nothing to read above 15% down (288 px) or below 82% (1574 px), or nearer either side than 8% (86 px).
  - From 60% down (1152 px), nothing right of 82% across (885 px): the buttons of Instagram and the other apps are there.
  - Captions go in the band from 70% to 82% down (1344 px to 1574 px). The caption box's bottom edge is at 81% (1555 px, CSS `bottom: 365px`), and the box grows upward: never above 70%, and always clear of her chin. A caption is centred and at most 690 px wide (64%, x 195 to 885), or set left from x 86 to 885.
  - Graphics, titles, the hook, type behind her head and a full-screen card's content go from 15% to 68% down (288 px to 1306 px), never over her face. A card's background may fill the frame, and captions keep their band over it.
  - A graphic that carries the words being said may take the caption band in place of the caption.
  - Logos go in a top corner only.
  - If a Reel is ever boosted as an ad, Meta's ad rule, which keeps the bottom 35% clear, applies again.

# The BRIMM's rules for video

Studio's own rules for every video and graphic made in this project. The BRIMM's design system is `design.md`, beside this file: the colours, the typefaces, the logos and the look all come from it. Its sizes and its type scale are a web page's. Where the two meet, for video, these rules win: captions are never `design.md`'s Small style, nothing is loaded from Google Fonts or anywhere else on the network, and the upright frame is laid out as it is here.

Colours are named here by their jobs, the names `design.md` gives them in its front matter (`background`, `text`, `accent` and the rest); a name ending in `-dark` is the same job on a dark ground. `design.md` says which colour does each job.

## The name

- **The BRIMM** is Sallie Ogden's business strategy for women founders.
- **The name on screen is Sallie Ogden.** Never "Sallie Holder", and never a logo that says it.
- **The company's name is The BRIMM,** with BRIMM in capitals, in titles, captions and every word on screen. Whatever a transcript says, "Brim" or "brim" is BRIMM.

## Words on colour

Small words need a contrast of at least 4.5 to 1 (the WCAG formula); `design.md`'s list of words on colour gives each pair's measure. Colour never carries meaning on its own: pair it with a word or a sign.

- **Yes:** `text` words on `background`, `surface-soft`, `accent` or `notice`. `text-muted` on `background` or `surface-soft`, for secondary words. `text-accent` on `background` or `surface-soft`, for an accent word or a figure. `on-primary`, `background` or `surface-soft` words on `primary`. On `background-dark`: `text-dark`, `text-muted-dark` for secondary words, and `text-accent-dark` for an accent word or a figure.
- **Large words only** (a headline, never a caption): `text-muted-dark`, `notice` or `accent` words on `surface-soft-dark`.
- **Never:** `accent`, `notice`, `line` or `text-muted-dark` words on `background` or `surface-soft`; `background`, `on-primary` or `text-dark` words on `accent` or `notice`; `text-accent` words on `accent`, `notice`, `primary` or `background-dark`.
- **Over the picture:** white words with a soft shadow (`text-shadow: 0 1px 12px {{shadow}}`, the `text` colour at 45%), or `text` words on a square box of `background`. Never `accent`, `notice`, `text-muted-dark` or `text-accent` words over the picture.

## Type on video

- **Typefaces come only from `assets/fonts/`,** which `index.html` already declares: never from Google Fonts or anywhere else on the network, and never an `@import` or a `<link>` to fetch one. Studio carries Bodoni Moda (Regular, Medium and Semibold), Josefin Sans (Light, Regular and Medium) and Allison, all Google Fonts typefaces under the SIL Open Font License: Bodoni Moda and Allison as Google Fonts' own TTF files, Josefin Sans as the @fontsource/josefin-sans 5.3.0 package's WOFF2 files of the same typeface. A project holds those its design uses. A typeface `design.md` names that Studio does not carry falls back as this project's notes say.
- **Sizes are the frame's.** `design.md`'s sizes are for a web page: on a video frame, 1080 across or more, type is set far larger.
- **Bodoni Moda is never set below 20px** (on a 1080 frame it is always far larger), and never for sentences, labels or captions. Its weight goes up as its size comes down: Regular for the biggest line, Medium for a headline, Semibold for a section title or a figure. Nothing is bolder than Semibold (Josefin Sans: nothing bolder than Medium).
- **No Bodoni Moda italic.** Studio carries no italic file, so a style `design.md` sets in italic (its subtitle, a pull quote) is set upright in Josefin Sans Regular instead. Never slant a face: Josefin Sans is never italic.
- **Capitals belong to Josefin Sans:** the label style only, in Medium.
- **Allison** is a script accent: a word or two beside a headline, at 1.5em of the headline, never below 40px, never in capitals and never a sentence, at most once in a frame, and only on a plain ground, never straight over the picture.
- **A lower third:** Sallie Ogden in the headline style, with a line under it in Josefin Sans Regular.

## Captions

- A wide main video has no captions drawn on it. Reels have captions. A session clip keeps the rule for captions its own notes give.
- **Captions that are drawn** show one word at a time, each word as it is said, in Josefin Sans Medium, as spoken, with BRIMM in capitals: never `design.md`'s Small style or its size. Over the picture they are white with the soft shadow above, or `text` on a square box of `background`. Words in `accent` go only on `primary`.
- On an upright frame, captions go in the band the upright frame gives them, below.

## Upright frames

1080 by 1920: a Reel, an upright main video, an upright explainer, a Reel Kit edit. These places replace HyperFrames' own for a portrait frame.

- Nothing to read above 15% down (288 px) or below 82% (1574 px), or nearer either side than 8% (86 px).
- From 60% down (1152 px), nothing right of 82% across (885 px): the buttons of Instagram and the other apps are there.
- Captions go in the band from 70% to 82% down (1344 px to 1574 px). The caption box's bottom edge is at 81% (1555 px, CSS `bottom: 365px`), and the box grows upward: never above 70%, and always clear of her chin. A caption is centred and at most 690 px wide (64%, x 195 to 885), or set left from x 86 to 885.
- Graphics, titles, the hook, type behind her head and a full-screen card's content go from 15% to 68% down (288 px to 1306 px), never over her face. A card's background may fill the frame, and captions keep their band over it.
- A graphic that carries the words being said may take the caption band in place of the caption.
- Logos go in a top corner only.
- If a Reel is ever boosted as an ad, Meta's ad rule, which keeps the bottom 35% clear, applies again.

## Logos

The logos chosen for this project are in `assets/logos/`, where it has them; their names say which mark and which colour. Never a logo from anywhere else. The marks are the wordmark (THE BRIMM on one line, the primary logo), the stacked wordmark (THE above BRIMM), the monogram (a B inside a ring of THE BRIMM) and the stamp (a ring of THE BRIMM around plain circles). Which colour of logo goes on which ground is as `design.md` says.

- The wordmark for wide frames and end cards; the stacked logo for upright frames. These two carry the brand.
- The circle logos, the monogram and the stamp, are used only sparingly (Jason, 15 Dec 2026): not as the everyday corner mark, and at most once in a video, where nothing else fits. They stay in the kit and are never deleted.
- One logo in a frame, with clear space around it. Never stretch, squash, rotate, crop, recolour or outline a logo, and never give it a shadow or a glow.
- Never a logo that says "with Sallie Holder".

## Shapes, graphics and end cards

- **Graphics** show things and words, never people.
- **Boxes are square:** every box, frame, panel, card and tag has square corners, as `design.md` says, with curves only where it allows them.
- **End cards:** An end card starts after the last words are said, never over them, and it never cuts the recording: the video runs to its end, and the card follows it.

## HeyGen and AI

- No AI avatar, no lip-sync, and no AI-generated Sallie, her face or her voice: The BRIMM doesn't use them for now.
- An AI-generated voice only for a video where Sallie is not on screen (an explainer, a tutorial), or a stock HeyGen voice. Every AI-generated voice carries YouTube's altered or synthetic label.
- A session clip never uses HeyGen's features.
- Nothing is rendered in the cloud.

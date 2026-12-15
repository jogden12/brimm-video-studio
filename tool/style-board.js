// The BRIMM's design system 2.0 (DESIGN-2026.md; Jason, 15 Dec 2026) on a Reel Kit style board, as Sallie sees it in her side panel.
// Reel Kit's onboarding/board.py writes every board from its own template, KIT untouched: rounded chips and pictures (6px), its h1
// tracked -0.02em, bold words in Josefin Sans 600, and in dark a chip ground (--sheet) mixed 12% toward Cream, on which its Sage
// captions read 4.3:1, under the 4.5:1 small words need. Version 2.0 has square corners, no added tracking on Bodoni Moda, Josefin
// Sans no bolder than Medium 500, and Sage words only on Evergreen. reel-kit-style.js withHerBoard gives her pack's board these rules
// after the kit's own as "Show my style" stages it, so they win and every colour of her pack is kept; the shipped board stays as
// board.py made it. (A change's new board, staged from the worker's own copy before her yes, is not given them: that path is the
// lock's storyboard-opening.js, left alone.) The kit's showcase picture is its own sample, drawn without her footage: the word NEVER,
// in capitals (board.py's split_word), so the board says so.

/** The first line of the rules, by which a board already given them is known. */
const MARK = "/* The BRIMM 2.0, from BRIMM Video Studio:";

/** The rules added after the kit's own, in its <style>. In dark the chips sit on Evergreen itself, outlined in Lavender. */
export const BOARD_RULES = `${MARK} square corners, Bodoni Moda with no added tracking, Josefin Sans no bolder than Medium, Sage only on Evergreen. */
.chip, figure img { border-radius: 0; }
h1 { letter-spacing: 0; }
.t, .chip b, figcaption b { font-weight: 500; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --sheet: var(--paper); } }
:root[data-theme="dark"] { --sheet: var(--paper); }
`;

/** What the showcase picture's caption adds: its word is the kit's, and how hers is written. */
export const SHOWCASE_NOTE =
  "The word in this picture is Reel Kit's own sample, drawn without your footage. In your videos the big word is in sentence case, white over the picture, or Evergreen on a pale wall.";

/** `html`, a style board, with The BRIMM's rules after the kit's own (before its first </style>) and the note under its showcase picture.
    A page with no <style> is given back as it is, and so is one already given them. */
export function brandBoard(html) {
  if (typeof html !== "string" || html.includes(MARK)) return html;
  const end = html.indexOf("</style>");
  if (end < 0) return html;
  let page = `${html.slice(0, end)}${BOARD_RULES}${html.slice(end)}`;
  const picture = page.indexOf('src="img/showcase.jpg"');
  const caption = picture < 0 ? -1 : page.indexOf("</figcaption>", picture);
  if (caption >= 0 && caption < page.indexOf("</figure>", picture)) {
    page = `${page.slice(0, caption)} <span class="kit-sample">${SHOWCASE_NOTE}</span>${page.slice(caption)}`;
  }
  return page;
}

# Caption and graphic placement on upright video (short design)

Approved by Jason in chat, 14 Dec 2026 ("Yes, build it", to the proposal below).

## Why

Jason: the rules put captions and graphics too high. His two posted samples, both upright main projects made by the HyperFrames app's
agent: captions centred about 85% down (slightly too low, on Instagram's username row) and about 67% down (too high, on her chest).
Today's rule, "keep the top 14% and the bottom 35% clear", is Meta's guidance for ads (room for a call-to-action and long caption). On an
ordinary Reel, Instagram's bottom rows start about 84% down; its buttons run down the right side, at 85-93% across, from 61% down; a tall
phone crops about 5% off each side. The rule also reaches only Reel projects: upright main videos and upright explainers get none.

## The rule (every upright 1080x1920 frame: a Reel, an upright main video, an upright explainer, a Reel Kit edit)

| What | Rule |
|---|---|
| Top margin, anything read | 15% (288 px) or lower |
| Floor, anything read | 82% (1574 px) or higher |
| Sides | at least 8% (86 px) in from each edge |
| Right-hand buttons | from 60% (1152 px) down, nothing right of 82% across (885 px) |
| Caption band | 70-82% (1344-1574 px) |
| Caption box | bottom edge at 81% (1555 px, CSS `bottom: 365px`) by default; it grows upward; never below 82%, never above 70%, and clear of her chin |
| Caption width | centred: at most 64% (690 px, x 195-885); set left: x 86-885 |
| Graphics, titles, hook, type behind the head, full-screen card content | 15-68% (288-1306 px), never over her face; a card's background may fill the frame; captions keep their band over cards |
| A graphic that carries the words being said | may take the caption band in place of the caption |
| Logos | a top corner only |

The notes say this replaces HyperFrames' own portrait caption numbers. If a Reel is ever boosted as an ad, Meta's 35% applies again.

## Reel Kit (Studio's style pack only)

`captions.hifi.y` 1320 to 1430, `captions.lofi.y` 1318 to 1420 (the kit hangs a caption from its top, so these leave room for the tallest
style), `modes.lofi.max_chars` 22 to 20. STYLE.md says the same rule and that it overrides the kit's own safe zones.

## Approaches

1. Change the numbers in the existing Reel-only lines. Rejected: both of Jason's samples were upright main projects, which get no line.
2. One rule for every upright frame, said once and used by each kind (chosen).
3. Also enforce it with HyperFrames' caption-zone check at hand-off. Left as a follow-up: the check is opt-in and the agent already
   silenced it in sample 1.

## Calls made here

- Wide main videos keep "no captions drawn". A session clip's caption line stays as it was (its test says so).
- Default 81% rather than 82%: one test Reel watched on both phones can settle it later.

## Not in this change

- The HyperFrames app's brand kit "The BRIMM" and the 2026 Brand Guide PDF, which still say 14%/35%: by-hand steps for Jason.
- Reel Kit's own code (hook at 226 px, text boxes at 236 px, its safe-zone overlay): a change to the kit.
- Existing projects keep their notes. Her Dropbox style pack updates through the existing carry step, on her yes.

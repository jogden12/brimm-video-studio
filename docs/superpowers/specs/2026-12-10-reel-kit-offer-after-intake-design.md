# Reel Kit offered after intake: design (short)

2026-12-10. A small change, ahead of the larger prompt-guide design (Studio's own guide, its flowchart and prompt cards), which it becomes the first case of.

## Why

Jason dropped five iPhone clips and took them through intake in a Studio chat. Once each spellings card was answered, the only ways offered were "open it in HyperFrames" and "hand it off as it is". Reel Kit was never suggested, though a phone clip is what its lo-fi mode is for. Today Reel Kit starts only when she already knows to say "make a Reel Kit edit" (`tool/guide.js` `clipStep`, `tool/edit.js` `clipNext`, her skill's "A Reel Kit edit").

## What (Jason, 10 Dec)

- An iPhone clip and a raw episode are offered a Reel Kit edit first, once intake is done. A raw episode counts as on camera: Studio has no check for that, and `modeLeans` already takes a raw video as a sit-down take. For one that isn't, she picks HyperFrames.
- The offer is a card, one video at a time, as the "What is this video?" card is asked:

  **What next for <label>?**
  - Make a Reel Kit edit: "Lo-fi suits an iPhone clip." (a raw episode: "Hi-fi suits a sit-down take.")
  - Open it in HyperFrames
  - Hand it off as it is (an iPhone clip only, on a Mac that hands off version 2)
  - Not now

- Make a Reel Kit edit goes on to today's card, where she picks hi-fi, lo-fi or showcase. Studio never picks the mode.
- "What's next?" names Reel Kit too, so the offer is still there after Not now:
  - clip: `Say "make a Reel Kit edit" for Reel Kit (lo-fi suits an iPhone clip). Or open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Or say "hand it off" to hand it off as it is.`
  - raw: `Say "make a Reel Kit edit" for Reel Kit (hi-fi suits a sit-down take), or "open it in HyperFrames" to edit it there.`

## When it is offered

All of these hold, else today's words stand unchanged:

- Reel Kit is set up on this Mac (`reelKitReady`).
- The video is an iPhone clip or a raw episode, with its spellings answered and no hand-off written.
- Its main video has no Reel Kit edit, and its HyperFrames project has not been opened.
- The gate does not hold it as a session, and it is not open on the other Mac.
- The import saw it upright (added after the final review): Reel Kit refuses any other as a main video, so a wide raw take gets today's words. A clip keeps its file's name, which it needs no other for; a raw episode is asked its name first.

Never for a session, a finished video or an explainer. A script's footage once joined is a raw episode or a short video, so it is included.

## Approaches

1. **Studio prints the card** (picked). `spell … offers` and `guide` print a `Next card: {…}` line, and her skill asks it word for word, as it does the planned card. The words live in one place and the tests hold them.
2. A rule in her skill that has Claude build the card from the step's words. Quicker, but Claude words the card, and that drifts.
3. Change only the guide's step words, with no card. She would still have to type the phrase.

## Contract with BRIMM Ops

The changed lines are Studio's `open-app` and `clip-next` steps. The BRIMM Ops guide paraphrases the clip's path and does not quote these lines (checked 10 Dec), and it mentions no Reel Kit. Nothing there changes now. Its Studio sections move to Studio's own guide in the prompt-guide project.

## Builder's calls

- The card's line name (`Next card:`), and its JSON shape, which follow the planned card's.
- Tests first: the guide's step for each case above and each case where it does not apply; the card printed by `spell … offers` and `guide`; the skill's rule.
- It ships in the next release. Her folder's skill changes, so `behind` says her folder is out of date until it is rewritten.

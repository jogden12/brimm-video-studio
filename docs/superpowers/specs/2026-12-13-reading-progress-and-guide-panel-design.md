# Reading progress in her chat, and the guide in the side panel (short design)

Approved by Jason in chat, 2026-12-13 ("Approve it").

## Why

Sallie dropped a video and waited with no word of how long Claude's reading would take: the guide says only "Claude is reading it",
and her chat's background wait (`guide "<video>" tell`) speaks once, at the end, up to an hour later. The prompt guide helps, but it
opens in her browser, away from her chat.

## Goals

- While Claude reads a video, the guide gives the time left, from when the reading began and this Mac's measured speed.
- While anything is on its way for a video (import, the check before reading, the reading, the video for HyperFrames), her chat says
  one line about every 5 minutes in the chat window, until it is ready, and says so when a step runs well past its estimate.
- "Show me the guide" (and a how-to question) shows the guide in her side panel, not her browser, on the same page each time.

## Non-goals

- No new timing of the import or the copy: they already give times. No change to the Mac's notices.
- No updates once her chat is closed: the Mac's notice still comes.
- The guide's words, steps and prompts do not change; only where it is shown.

## Anti-goals

- No guessed time: with no measured speed on this Mac, no time is given, rather than a made-up one.
- The guide page is never shared, and holds nothing of a video or a session (as today).
- An update never asks her anything and never stops her: one line, then the wait goes on.

## Approaches

1. **(Picked) Build on what Studio has.** The reading's start is when its Claude call began, which the reading
   records in a marker (`read.asking.json`, ruled 13 Dec, so a wait for the late check is not counted); its speed, which the reading now
   measures and keeps (only from a video of 5 minutes or more, ruled 13 Dec), is `rates.json`'s "Asking Claude" and "Making the rough cut" (guide.js `READING_STEPS`,
   `roughIn`). `guide tell` gains an interval: it ends after about 5 minutes with a progress line when the video is still on its way,
   and her skill has her chat say it and run `tell` again. The guide page is staged and published to the side panel the way her Reel
   Kit storyboard is (`reel-kit-commands.js` `publishLine`, `storyboard-opening.js` `publishInput`): a `For Claude:` line her chat
   publishes with the Artifact tool, private, never shared, to the same page each time; the browser stays as the fallback.
2. A scheduled or looping check in her chat (Monitor, a loop): rejected, her skill forbids Monitor for these waits, and it would speak
   when nothing has changed in a way she can't stop.
3. A guide artifact Jason publishes and shares with her: rejected, it falls behind her Mac's version and needs a republish at every
   release (the reason option 1 was chosen on 2026-12-10).

## Decided

- Two pull requests, progress first (she is dropping videos now), then the guide in the side panel.
- Interval: 5 minutes (Jason asked for 5 to 10).
- A how-to question's page puts that step's section first, since a side-panel page can't open partway down (Claude's call).
- Every new line she reads goes to Jason for approval word for word before merge.

## Left to the builder

- How `tell`'s interval is passed (a word or a flag) and the progress line's exact wording (for Jason's approval).
- What "well past its estimate" means: the estimate plus 2 minutes or a quarter of it, whichever is longer (ruled 13 Dec, Jason agreed).
- Where the staged guide page lives and how its page is remembered so it is updated, following the storyboard's way.

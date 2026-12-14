# A main video and its Reels as one group, worked in its cascade

Date: 2026-12-14. Status: draft for Jason's approval. Repos: brimm-operations (most of the work) and Studio (the guide's words).

## Why

Jason, 14 Dec: "in the hand off to brimm operations, a main video and all of its Reels should be grouped together. Brimm Ops would
run the full content work and cascade on the main video and also have the associated reels grouped with it in the sidebar. those
additional reels are, essentially, part of the content cascade". What goes wrong today, in his words: "Sallie loses track of which
Reels go with which episode". He picked approach 2, "Reels in cascade".

## How it works today (main 0ef7a11f; brimm-operations origin/main 26a1040)

- Studio already sends a finished or raw video's Reels inside the main video's version 2 hand-off (`reels`, same `video.id`, each
  with `inMain` and `fromSuggestion`): HyperFrames Reels and Reel Kit "reel <n>" edits alike. A raw video's Reels go with it at
  "Hand it off". A finished video's hand-off is written at the spellings card, and its Reels come later as the next revision
  ("Hand off the Reels"). An iPhone clip is a short video's hand-off of its own, tied to nothing.
- BRIMM Ops keeps the Reels on the hand-off's transcript record (`records.js` `makeHandoffTranscript`). The episode page's
  "Reels" card lists them; "Write its post text" makes a separate short-video project for one Reel (`app.js` `makeShort`):
  format `short`, one part `short_post` (hook options, Instagram caption, YouTube Short, LinkedIn post), linked by
  `video.parentId` and `video.reel`.
- The sidebar nests those short videos under the episode (`mac/projects.js` `groupsOf`), but a Reel shows there only after
  "Write its post text". Each has its own done dot; the episode's Done (`isDone`) ignores its Reels.
- The cascade (newsletter, graphics, new reels to film, LinkedIn posts) does not use the finished Reels.

## Goals

1. Every Reel a hand-off brings shows under its episode, in the sidebar and on the episode's page, the moment the hand-off is
   taken. Nothing has to be pressed for a Reel to appear.
2. Each Reel's post text is written as part of the episode's cascade and approved on the episode's page, under "Spreading it".
3. The episode is Done only when its Reels are done too.
4. Reels that come later (a finished video's) and Reels already given a short video of their own are both handled.

## Non-goals

- No change to the hand-off file, its fixtures, `madeBy` or `contract.test.js`. Studio already ties each Reel to its episode.
- iPhone clips stay their own short videos, tied to nothing (approach 3, not picked).
- Short videos made from a clip's words in BRIMM Ops ("New short video from a clip") stay as they are, under the episode, and do
  not count toward its Done (as today).
- Nothing posts. The scheduler hand-over, when it comes, takes approved pieces as it would any other.
- Studio's own Reel naming (the "ask for the name" session: "<main name> Reel <n>") never reaches BRIMM Ops, so it does not touch
  this work; BRIMM Ops keeps calling a Reel "Reel <n>" with its on-screen title.

## Anti-goals (a failure even if it works)

- A Reel listed twice, once as an in-episode Reel and once as a short video.
- An older BRIMM Ops build on another Mac rewriting the episode's counts without the Reels' pieces, so Done flips back and forth.
- A Reel's post text lost or rewritten without her asking, when a newer revision is taken.

## Approaches (Jason picked 2)

1. Keep each Reel a short video of its own, made automatically and always nested; Done waits on them. Smallest; the Reels are
   still separate pieces of work, not the cascade.
2. **The Reels' post text is part of the episode's cascade** (picked: "2: Reels in cascade"). Bigger BRIMM Ops change; no hand-off
   change.
3. Approach 2 plus a field that ties an iPhone clip to an episode. A contract change, worth it only if she films clips for a
   particular episode. Not picked.

## The design

### Where a Reel's post text lives (Claude's call)

As pieces of the episode itself, in the `cascade` part, with four new kinds that mirror the short video's four: `reel_hooks`,
`reel_instagram`, `reel_youtube`, `reel_linkedin` (labels "Hook options", "Instagram caption", "YouTube Short", "LinkedIn post";
same fields, readers and target lengths as `short_hooks` … `short_linkedin`). As today (`rules.js` `kindsFor`, decision L7), a Reel
with words on its picture gets no hook options: three pieces; a Reel with none (a Reel Kit edit may have none) gets all four. A
Reel's piece takes the Reel's number as its slot:
Reel 2's caption is `reel_instagram-2`. Pieces are records of their own (`episodes/<id>/pieces/<pid>`), so the episode record does
not grow, and approving, setting aside, versions and copying work as for every other piece.

Considered and not chosen: keeping a short-video record per Reel and showing its pieces on the episode's page. It reuses more, but
a piece approved on one page would live on another project's record, and the Reel would still be a project of its own.

Because the kinds are in `cascade`, the cascade's counts include the Reels' pieces, and "Spreading it 5 of 12" counts them.

### The episode record keeps a list of its Reels

So the sidebar can list them without reading transcripts, the episode record gains `reels`: the Reels of the revision it holds,
each `{ n, title, seconds }`, written whenever a hand-off is taken or its revision changes, and filled in the first time an
episode taken before this change is opened (its transcripts are read then anyway; one write). Per-Reel counts for the sidebar's
lines are worked out from the cascade's pieces when the episode is open, and kept on the episode as `reelCounts`
(`{ "2": { total, approved, light, rejected } }`) when its pieces are counted, as `counts` is kept today. Field names are the
builder's to settle. `LAYOUT_VERSION` stays 1: new fields and kinds, no record changes shape, as when the short video came in.

### Writing it

- Each Reel's post text is its own request to Claude, built like today's short-video request (the Reel's own words from the
  transcript record, its on-screen title, the episode's title as the one it sends viewers to, the episode's brief), and read
  into the Reel's slot. One request per Reel keeps each answer as short as today's, with today's target lengths, and a Reel that
  fails is written again alone. (Claude's call: putting all of it in the cascade's one request would make one long answer.)
- "Write what's next", when the cascade is next, writes the cascade's pieces as today and then each Reel's post text, one Reel
  after another, with the usual progress line. A Reel with too few words is written with a warning; one with no words is not
  (as `makeShort` does today).
- Reels with no post text yet, once the cascade is written (a finished video's late Reels, or one that failed), get a button under
  "Spreading it": "Write the Reels' post text", which writes only those. "Write what's next" offers it too when it is all that is
  left of the cascade. Redo and "write one again" work per piece as today.
- "Write this part again" and "Write the missing kinds" on "Spreading it" cover the cascade's own pieces only, never the Reels'
  (the part's kinds less the four `reel_*` kinds), so an approved Reel caption is never replaced by a part rewrite. The Reels'
  missing pieces are what "Write the Reels' post text" writes. If the part's confirm sentence must change to stay true, its new
  words go to Jason.
- The cascade stays "for after the episode is posted", and can still be written early, Reels and all.

### On the episode's page

- "Spreading it" ends with "Reels from BRIMM Video Studio": a block per Reel, in number order, headed
  `Reel 2 · 0:19 · “Stop discounting your best work”` (today's line), with its pieces (three or four), or "No post text yet." and the
  button above.
- The "Reels" card stays where it is, listing what came from Studio and the clips' short videos; each Reel's line jumps to its
  block under "Spreading it" instead of "Write its post text". Its intro line changes (words below).
- A Reel that already has a short video of its own (made before this change) keeps it: its block says "Its post text is in its own
  short video." with "Open its short video", and no new pieces are written for it.
- A Reel a newer revision no longer has keeps its block and pieces, marked "Reel 4 is not in revision 3. Its post text is kept."
  Its pieces still count; she sets them aside to settle them, as with any piece.
- When a newer revision changes a Reel's words, its pieces are marked as written from older words, as the episode's own pieces
  are when its transcript changes (`changedSince`). Nothing is rewritten unless she asks.
- "Write its post text" is no longer offered: no new short video is made from a Reel.

### In the sidebar

- Under every episode (open or not), its Reels, in number order, one line each: "Reel 2 · Stop discounting your best work", with
  a dot (done when every piece of that Reel is approved or set aside, still to do otherwise) and a line ("2 of 4", or
  "No post text yet"). A press opens the episode and brings that Reel's block to the top, as the section menu does
  (`data-mac="jump"`).
- A Reel that has its own short video is listed once, as that short video, in its number's place.
- A Reel a newer revision dropped stays in the episode's `reels` list (marked gone, with the title it had) while it has pieces, so
  it keeps a sidebar line: "Reel 4 · <its title>", line "Not in revision 3". It still counts toward Done until its pieces are
  approved or set aside. A dropped Reel with no pieces leaves the list.
- Clips' short videos stay listed as today, after the Reels.
- The open episode's section list is unchanged ("Spreading it" now counts the Reels' pieces).

### Done

An episode is Done when it is posted, each of its three parts is settled, every Reel in its list has its post text (pieces, or a
short video of its own), and each such Reel short video is itself done. `isDone` takes the episodes it needs for the last part
(`groupsOf` has them). A Reel counts as settled, and never holds the episode back, when:
- it has no words (it is never written; its block says so);
- its own short video is archived;
- it came with a hand-off taken before this build (see below).

**Episodes already Done stay Done** (Claude's call, for Jason to confirm): many posted episodes have Reels that never got a short
video, since one was made only on "Write its post text". A Reels list filled on first open after this build marks those Reels as
from before (`before: true`, name the builder's), and they do not count toward Done; they still show, with "No post text yet." and
the button, so she can write them if she wants. Only Reels from hand-offs taken on the new build count.

### Older builds

Sallie's laptop and the Mac Studio must both be on the new build before she writes a Reel's post text: an older build counts the
cascade without the new kinds and would rewrite `counts.cascade`. The build's release notes and the By-Hand list say so; the
build goes to every Mac together.

### The guide, in step on both sides

- brimm-operations `docs/guide/brimm-ops-guide.html`: the "Reels later" step (line ~344) ends "Then press **Write the Reels' post
  text** under **Spreading it**." in place of the "Write its post text" sentence; the table rows keep "each Reel's post text";
  the sidebar paragraph adds that an episode's Reels are listed under it. Republished only on Jason's yes.
- Studio `tool/guide.js`: `LATE_REELS` and the cascade step's last sentence change to the same words, with their tests; the
  comments at lines ~110 and ~137 change to match. Nothing else in Studio changes.

### Words she will read (each needs Jason's approval as written)

1. Under "Spreading it": "Reels from BRIMM Video Studio" (today's heading).
2. A Reel's block with nothing yet: "No post text yet."
3. The button: "Write the Reels' post text".
4. The Reels card's intro: "The Reels finished in BRIMM Video Studio. Their post text is written with the cascade, under Spreading it."
5. A Reel with its own short video: "Its post text is in its own short video." and "Open its short video" (today's button).
6. A Reel gone from the revision: "Reel 4 is not in revision 3. Its post text is kept."
7. Sidebar line: "Reel 2 · <its on-screen title>", with "2 of 4" or "No post text yet".
7a. Sidebar line for a dropped Reel: "Not in revision 3".
7b. A Reel with no words: "Reel 3 has no words, so it gets no post text."
8. `NEXT_WORDS.cascade` becomes "the cascade and its Reels' post text" when the episode has Reels.
9. The guide sentences above.

## Testing

Test first, in brimm-operations' own runner: the four kinds' readers; slots by Reel number; the request per Reel; `isDone` with
Reels (none, written, missing, gone, own short video); `groupsOf`/sidebar with Reels, no doubles; the episode's `reels` list
written on taking a hand-off and filled on first open; a late revision's Reels and the button; a Reel's words changed between
revisions. Studio: `guide.js`'s tests for the new words. No hand-off fixture changes, and `contract.test.js` must still pass
unchanged. A self-check of the built app on made-up records only (brimm-operations is public: no client or session details).

## Delivery

Two PRs, merged in step on Jason's yes: brimm-operations (the app and its guide; a copy of this design under its
`docs/superpowers/specs/`, which holds nothing private) and Studio (`guide.js` and this design). Then a BRIMM Ops build on every
Mac, the guide republished, and Studio's live checkout pulled, each on his yes.

## Left to the builder

Field names; how the per-Reel progress line reads while several Reels are written; the exact CSS; whether the per-Reel request
reuses the `short` step's builder or a twin of it.

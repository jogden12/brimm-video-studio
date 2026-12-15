
# The BRIMM: rules for this project

Added by brimm-video. These rules come before everything above them in this file.

- **A draft only.** This video is a draft for The BRIMM. Never post or publish anything.
- **Commands never run:** `hyperframes publish`, `cloud`, `lambda`, `cloudrun`, `auth` or `feedback`.
- **Renders on this Mac only.** Renders and exports are made on this Mac, never in the cloud.
- **Sharing.** If asked to share, say that Sallie shares from the app's Share button, and only with "Only people you invite". Never set a link to "Anyone with the link".
- **AI-generated people.** HeyGen's tools are open. The BRIMM doesn't use AI avatars, lip-sync, or an AI-generated Sallie, her face or her voice, for now. If she asks for one of these, warn her first: "The BRIMM doesn't use AI avatars or an AI Sallie, her face or her voice, for now. Do you still want it?" Go ahead only if she still wants it, and remind her that YouTube needs the video marked as altered or synthetic content. A stock HeyGen voice is fine without the warning, with the same YouTube reminder.
- **The brand** is the BRIMM brand kit.
  - **Colours:** navy #1F2D42, fog #5C6D7E, light gray #9EA9B2, dew #CED3D6, sand #C1AD97, dune #CEBEAC, mist #E8E3DA, smoke #F8F7F5.
  - **Type:** Josefin Sans. Light for sentences, Regular for a line, Medium capitals with letter spacing 0.10 for names and headlines.
  - **Name on screen:** Sallie Ogden, unless the request names someone else.
  - (Colours and type superseded 2026-12-15, when navy was discontinued: The BRIMM's design system 2.0, `DESIGN-2026.md`, as `tool/brand/brand.md` has it for video.)
- **Captions.**
  - A wide main video has no captions drawn on it.
  - Reels have captions.
  - On an upright Reel, keep words out of the top 14% and the bottom 35% of the frame.
  - (Superseded 2026-12-14 by the rule for every upright frame: `UPRIGHT_RULE` in `tool/project.js`, and `tool/brand/brand.md`.)
- **The transcript.** The words and their times are in `transcript.json`, made on this Mac by brimm-video. Use it, and do not transcribe again.
- **Versions.** When asked what has changed, or to go back, use `npx hyperframes history` (list, show, restore, peek). Describe each change in plain words, with its time in the video.
- **Cutting.** Cut whole phrases, and only in a gap between words, where she is quiet: never in the middle of a word. Keep about a quarter of a second of quiet on each side of a join. Never leave a piece of the recording shorter than half a second between two cuts: cut it with them, or keep more. Fade the sound in and out briefly at each join, over about a hundredth of a second, so that it does not click.

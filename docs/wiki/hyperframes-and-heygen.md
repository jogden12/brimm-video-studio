# HyperFrames and HeyGen

The background to `CLAUDE.md`'s rules for the HyperFrames app and HeyGen: who decided what, when, and what the checks found. Moved here and filled in on 2026-11-10.

## Decisions behind the rules

- **HeyGen's tools are open, and nothing blocks them on either Mac** (Jason, 2026-11-04, after A1). Each project's notes warn before an AI avatar, lip-sync, or an AI-generated Sallie, her face or her voice, which The BRIMM doesn't use for now. A session clip's notes keep the old line: no session clip uses HeyGen's features. **AI-generated voices are allowed for videos where Sallie is not on screen** (Jason, 2026-11-18): explainers, tutorials, and similar types. A stock HeyGen voice is fine too. All AI-generated voices carry YouTube's altered or synthetic label. Never propose a settings block for generated content again: it would not hold in the app.
- **The app starts its agent with only the user's own settings** (A1, 2026-11-04). It runs `claude --print … --permission-mode auto --setting-sources user --settings {its own} --allowedTools mcp__hf_media --mcp-config {hf_media} --add-dir <project>`, so a project's `.claude/settings.json` has no effect in the app (A1 check 55: two denies in it were both ignored). Only the project's notes, the app's own `--disallowedTools` and the user's `~/.claude/settings.json` apply. The notes are what guide the agent there.
- **The app's agent has its own HeyGen tools**: an MCP server, `hf_media`, with about 30 tools (voiceover, voice cloning, avatar video, lip-sync, video and image generation, music, render, upload, stock voices). The agent uses these in place of the command line; a stock voice lands in `assets/` as `HeyGen voice <id>.wav`.
- **Projects Studio makes live in `~/BRIMM Video Work`**; the app's own projects folder is in Dropbox (Jason, 2026-11-05; see `macs.md`).
- **The handover into the app stays off** (`appHandover`): in A0, handed over from a Claude Code session, the agent listed the brand kit's rules and not the project's notes; opened from a new chat, it read the notes and refused a cloud render and a public link, quoting them.
- **Session clips**: no session clip uses HeyGen's features (the Script panel, Share, the cloud) until HeyGen confirms the training opt-out, which Jason is asking for. Plan PRs 12 to 14 (session videos) wait on it.

- **Placement on an upright frame replaces HyperFrames' own** (Jason, 2026-12-14). HyperFrames' captions guide puts portrait captions 600-700 px from the bottom and every word above 1330 px, which with Studio's old "bottom 35% clear" put captions on her chest. Each episode project's notes now carry the rule for an upright frame from `tool/project.js` (`uprightRule`), which says it replaces those numbers: captions in the band 70-82% down, the box's bottom at 81% (`bottom: 365px` on 1080x1920), `fitTextFontSize` with `maxWidth: 690`. An upright main video's page that is not 1080x1920 gets the same rule in its own pixels; a wide one gets it as a condition for an upright version; a Reel Kit edit's notes carry the 1080x1920 line (`UPRIGHT_RULE`). Not done: HyperFrames' opt-in caption-zone check at hand-off (the agent can silence it with `data-layout-allow-caption-zone`); the app's brand kit "The BRIMM" and the 2026 Brand Guide PDF still say 14%/35% (by-hand steps for Jason); `DESIGN-2026.md` (version 2.0) holds the 70-82% band now.
- **The brand is The BRIMM's design system 2.0** (Jason, 2026-12-15: navy is discontinued as a primary colour; "All of 2.0", "Everything at once"). Every new project's `brimm/brand.md`, fonts, pages and notes carry it: Evergreen words on Cream grounds, Lavender the one accent, Plum for accent words on light grounds, square corners and 1px Lavender lines, Bodoni Moda headlines in sentence case (Google Fonts TTFs in `assets/fonts/`, never fontsource woff2s, which A0 found read as "Thin" in the app), Josefin Sans for every other word and never italic, Allison unchanged, captions still Josefin Sans in the 70-82% band. A project made before keeps its v1 notes and `brimm/brand.md`; nothing Studio writes changes a project that may be open. Not done, and outside the repo: the app's own brand kit "The BRIMM" (made in `~/BRIMM Video Work/A0 app test`) still holds navy, sand, mist and Josefin Sans alone, and moving it to v2 (the Bodoni Moda TTF for headlines) is a by-hand step for Jason, in an artifact.

## What A0 found (2026-10-28)

Results: `~/BRIMM Video Work/A0 app test/results.md` (outside the repo).

- **The app transcribes every video it opens, in the cloud**: its transcripts in `.hyperframes/transcripts/` record ElevenLabs' `scribe-v2`, even when `transcript.json` is there. Fine for videos meant for posting; a session clip must not be opened in the app.
- **Exports** go to `~/Downloads` by default (a Dropbox link on the Mac Studio); the Export dialog has a folder dropdown. Each export leaves `renders/<project>_<date>_<time>.meta.json` with `exportedTo` and a fingerprint.
- **Reels** made in the app are their own projects, with a copy of the whole original video.
- **History**: without a handover the app still writes `.hyperframes/app-history.jsonl`; `catch-up` and `history` work while the app has the project open. The agent writes its own cut proposals into `brimm/cut-suggestions.json`.
- **HeyGen sign-in**: the command line takes a key only from `HEYGEN_API_KEY`, `HYPERFRAMES_API_KEY`, `HEYGEN_ACCESS_TOKEN` or `~/.heygen/credentials`; it never reads the app's sign-in. Studio's projects blank the three variables.
- Still untested: `history begin` while the app is open (item 13).

## What the by-hand checks of 2026-10-30 showed

- **Storyboard first**: the agent can put a change on its Storyboard and leave `index.html` alone until "Build the video".
- **The recording moves**: adding a title card, the agent set the a-roll to `data-start="3"`. Studio reads the placement from `index.html`.
- **Chips**: an attached ability is stored in `asked` as U+E000 + encodeURIComponent(JSON `{t, id, name}`) + U+E001; Studio shows it as `#<name>`.
- **Going back** may be a new forward change, so `history --json` marks nothing undone; the project's rules point the agent to `hyperframes history undo --who claude`.

## How the app names a project (read 2026-12-14, app 0.1.0 b1722, CLI 0.10.41)

- The app shows the base name of the project's entry in its projects folder, a link named after Studio's folder (`main/folderImport.mjs`). It reads no name from `meta.json` or `package.json`.
- A name already there (NFC, case ignored) becomes "<name> 2" without a word. Renaming in the app renames only the link.
- Exports are named "<link name> YYYY-MM-DD HH.MM.mp4", with `renders/<name>_<date>_<time>.meta.json`. Studio finds exports by the project's name, so names are kept unique.
- ":", "/" and "\\" are refused in a name.
- So Studio asks her what to call the video before the first project, offers "<name> Reel <n>" for a Reel, and refuses a name already taken (spec 2026-12-14-project-names-design).

## Updates

The app updates itself about six times a day (`~/Library/Logs/HyperFrames/update.log`); its "Automatic updates" switch (`auto-update.json`, absent means off) gates installing while away. Studio pins the command line it runs itself (`tool/hyperframes.pin.json`).

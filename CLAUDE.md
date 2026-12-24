# BRIMM Video Studio

Video for The BRIMM, run through Claude Code or Claude chat, apart from BRIMM Ops. Jason Ogden owns the repo. The HyperFrames Mac app does the editing. Studio does everything around it: it takes a video in, reads it, makes the app's project, takes the exports back, and writes BRIMM Ops its hand-off file, all for a person to check. It began as brimm-video, and its code is still brimm-video's, changed step by step. What it must do: `docs/requirements.md`; Jason's preferences there win over Sallie's comments.

## Stack

Plain JavaScript in `tool/` (Node 22 or later, no npm packages), a few Swift helpers and zsh scripts. It runs ffmpeg, whisper-cli, the `claude` program and the pinned HyperFrames command line, and is started on each Mac by the launch agent `com.thebrimm.unedited`. A Mac app, BRIMM Video Studio.app, installs it on every Mac but the Mac Studio, and gives each such Mac a second launch agent, `com.thebrimm.upkeep`, which finishes updates, runs Studio Check and takes a new build while the Mac is quiet.

## Run and test

```
cd tool && node --test                       # every test. Needs Node 22 or later, no packages
cd tool && ./install.sh --print "<folder>"   # what the installer would do. It changes nothing
zsh tool/studio-app/ship.sh --version <v> --print   # what a release would do. It changes nothing
node tool/studio-app/fleet.js                # how each installed Mac stands, from its status file
node tool/kit-check.js                       # whether this Mac's HyperFrames brand kit is behind the design file. It writes nothing
```

- The installer is only ever run with `--print`, by a test or by hand, unless Jason has said yes in chat.
- A release is one command, `tool/studio-app/ship.sh`, run by Claude on the Mac Studio on Jason's yes for that release; `--print` says what it would do. Before it, Claude pulls the live checkout to `origin/main`, since ship.sh refuses a copy whose `ship.js` differs. Claude runs it in the background, since its whole run can take more than an hour, reads its output when it ends, and never stops it while it runs (a stopped task is killed before its traps can finish). A run that failed, timed out or was interrupted puts the releases folder back itself; one that stopped otherwise is run again with the same command, and step 4 says what to put right or prints the command that records the release. At the start of a session on the Mac Studio, Claude runs `fleet.js` and `node tool/kit-check.js`, and says one line if a Mac is unhealthy, behind or quiet, a build is ready to promote or Jason's Dropbox check is due, or HyperFrames' brand kit is behind the design file.
- No test calls the real `claude` program, the HyperFrames app or HeyGen: a stand-in says what each would print.
- How the tool works today and how it is set up: `README.md`, "Unedited video". How the app is released, updated and checked: `docs/setup/studio-app.md`.

## Rules that are never broken

- The tools draft, and post only what Sallie has approved. Studio itself never posts, sends or publishes anything. BRIMM Ops may hand an episode's approved set to her scheduler, through a connector in her own Claude, each piece at its planned time. Nothing goes out that she hasn't approved, and a post drawn from a session carries only approved principles, with no client names. HyperFrames still never publishes or renders in the cloud. Publishing a release of the app to its update host, on Jason's yes, and a notification to Jason that names a Mac and a code at most, are not posting: neither carries anything of a video, a session or a client.
- Never read a `.env` file. The project's one secret is a read-only deploy key on Sallie's laptop, kept only in her `~/.ssh` (never in the repo or Dropbox); Jason revokes it in the repo's GitHub settings when it is no longer needed.
- Nothing is installed on a Mac, and no launch agent is added or changed, without Jason's yes in chat first. Jason's yes to a release is his yes to that version installing itself on each laptop. A release that adds or changes a launch agent says so when it asks.
- Write a failing test first, then the code.
- The Mac Studio's launch agent runs from Studio's main checkout, `~/Claude Code/brimm-video-studio`. That checkout stays on `main`: work in git worktrees.
- Experiments never write into a Mac's drop folder: a new file there starts the tool (and `~/Movies` on the Mac Studio is a link into Dropbox).
- Every by-hand step for Jason goes into an artifact: what to do on a Mac, the commands to run, and a place for his results, which the session reads back. A pull request or a chat message links to it and never holds the steps alone. A by-hand step is written only for what needs a person's eyes or click. What a Mac can say about itself comes from its status file.

## The contract with BRIMM Ops (never broken)

BRIMM Ops takes Studio's hand-off file. These carry over exactly. Change any of them only together with brimm-operations, in step.

- The hand-off file: `tool/handoff-v2.js` (version 2) and `tool/handoff.js` (version 1, still read by BRIMM Ops), and their fixtures in `tool/tests/fixtures/`, which brimm-operations keeps copies of. Their tests and fixtures are the contract: change neither without changing both. `tool/tests/contract.test.js` pins the fixtures' hashes.
- The tool's name inside the hand-off stays `brimm-video <commit>` (`madeBy`): the contract names it. Renaming it is a contract change, so this project's new name appears in documents and package names, not there.
- The copies from brimm-operations, each named in its first line and kept in step by hand: `tool/shared/`, `tool/lib.js` and `tool/run.js`.
- The guide (`tool/guide.js`, `tool/guide-note.js`): Sallie's next step for each video, as far as BRIMM Ops' steps. BRIMM Ops is a Mac app since 2026-11-14: the steps and button words are brimm-operations' guide (`docs/guide/brimm-ops-guide.html` there), which also quotes what the guide here says, so change either only with the other.
- What goes in a hand-off: the final transcript (`.srt`), made on the Mac; the kind; each Reel's words and its on-screen title; a session's approved principles, with no client names, and never its transcript. BRIMM Ops writes the post text from these, and posts only the set she approves, through her scheduler.

## Sessions (clients and groups)

- A Zoom download is a session at the drop. Sallie can correct one.
- A session's recording goes into its episode's `Original files` in Dropbox at import, like every video's, under Jason's 90-day Dropbox check, and stays there until Sallie deletes it from the library window (Delete from Dropbox…); its transcript, who was who and who agreed stay on the Mac.
- Claude reads a session only on an account whose training setting is off, under the training gate. It reads the whole transcript with the other speakers renamed. No client permission is needed for teachings.
- Her folder turns off `/feedback` and the transcript-share survey (`DISABLE_FEEDBACK_COMMAND=1`, `CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY=1`).
- Nothing of a session goes to HyperFrames by default. A clip goes only after Sallie confirms the client's "use" consent, or confirms that the clip is her alone, with the client's identity taken out where possible. The full recording goes only with that consent and on her explicit ask.
- No session clip uses HeyGen's features (the Script panel, Share, the cloud) until HeyGen confirms the training opt-out, which Jason is asking for.
- Higgsfield never gets a session.

## HeyGen and the HyperFrames app

- HeyGen is on its lowest paid tier. The Script panel may transcribe videos meant for posting. Share is for invited people only. Never render in the cloud.
- HeyGen's tools are open, and nothing blocks them on either Mac. Each project's notes warn before an AI avatar, lip-sync, or an AI-generated Sallie, her face or her voice, which The BRIMM doesn't use for now. A session clip's notes keep the old line: no session clip uses HeyGen's features. AI-generated voices are allowed for videos where Sallie is not on screen (explainers, tutorials, and similar types); a stock HeyGen voice is fine too. All AI-generated voices carry YouTube's altered or synthetic label.
- The app's agent is Claude Code with Auto access, never Full.
- Projects Studio makes live in `~/BRIMM Video Work`, never in Dropbox or a watched folder. The app's own projects folder is in Dropbox and is not watched.
- HyperFrames telemetry is off. Never `publish`, `cloud`, `lambda` or `cloudrun`.
- Each project carries BRIMM's rules for the agent (`docs/phase-a0/brief.md`, `settings.json`). The app starts its agent with only the user's own settings, so a project's `.claude/settings.json` has no effect in the app: the notes are what guide the agent there.

## The front door

Sallie talks to Claude in the app's Chat, and in her folder in the Claude app until its two weeks are over.

A session in Studio accepts any input: a full script, an idea with or without notes, or a recording. Determine what the user gave you, ask what you need, and create the right plan.

- **A script** (shot markers like `SHOT 1:`, graphic annotations like `[GRAPHIC: …]` or `[ON SCREEN: …]`, voiceover markers, or several paragraphs of spoken words): parse the cues, shots and lines from it and create the plan in one step with `plan new "<title>" --cue "kind | seconds | words | show" --shot "kind | what" --line "paragraph"`. An explainer script has no shots (`--explainer`).
- **An idea with notes** (a topic with bullet points or structured notes): ask what kind of video (a script she'll film, or an explainer), then guide her to flesh it out into a script or into cues and lines. Create the plan once she's ready.
- **A bare idea** (a short thought): ask what kind of video, what it covers, and who it's for, then guide as above.
- **A recording** (a file dropped in): this is the existing path; `kind` determines the route.
- **Reel Kit**: a recording with Sallie on camera can go to Reel Kit after its card, beside the HyperFrames project: `reelkit start "<episode>" main|reel <n> --mode hifi|lofi|showcase`, the mode always asked (her skill's "A Reel Kit edit").
- Cue string format: `"<kind> | <seconds> | <words> | <show>"` where kind is graphic, words, b-roll or screen. Shot string format: `"<kind> | <what>"` where kind is talking, screen or b-roll. Lines are plain paragraphs.
- The classifier and parser are in `tool/front-door.js` (classifyText, parseScript, toCueString, toShotString) for reference and tests. A session uses its own reasoning to classify and parse, then calls `plan new` with the right flags.

## The brand and media

- The style comes from one file, The BRIMM's design system (`DESIGN-2026.md`, in Dropbox at `The BRIMM DB/BRIMM Marketing Assets/2026 BRIMM design/`, unless the `designFile` setting names another; Jason, 15 Dec 2026). Studio checks it and copies it into each new HyperFrames project; a project made before takes a newer one only when she or Jason asks (`restyle`); Reel Kit's starting style is held to it at each release (`design-sync.js`); the HyperFrames app's brand kit is changed by hand; and the Mac app and her guide keep their colours in code. Today it is version 2.0, in videos, the Mac app and her guide; navy is discontinued (Jason, 15 Dec 2026). Evergreen `#173B32` carries the words on Cream `#F4EFE6` grounds, Lavender `#B9A6D8` is the one accent, Plum `#675A7C` the accent word on light grounds, and every corner is square. Headlines, names and figures are Bodoni Moda, in sentence case and never below 20px; Josefin Sans, in place of Sweet Sans Pro, sets every other word and is never italic. Fonts come only from Google Fonts. The script is Allison (Google Fonts) in place of Sinthya (`tool/brand/brand.md`). The circle logos are used sparingly. The name on screen is Sallie Ogden.
- Versions are the app's history (`npx hyperframes history`). Music comes from a library, with Sallie picking. Generated media is labelled for YouTube's disclosure. OpenRouter is for pictures only. Higgsfield waits until A0.

## Wiki and memory

- `docs/wiki/architecture.md`: how Studio is put together: entry points, the pipeline, the module map, tests, the Mac app.
- `docs/wiki/data-model.md`: every file and record Studio reads and writes, the hand-off's shape among them.
- `docs/wiki/macs.md`: both Macs, the live checkout, drop and exports folders, Sallie's laptop, the By-Hand Checks page and her guide.
- `docs/wiki/hyperframes-and-heygen.md`: the decisions and findings behind the rules for the app and HeyGen.
- `docs/wiki/documents.md`: where the requirements, specs, plans and handoffs are, and where Studio came from.
- `docs/memory/`: decisions (choices and why), gotchas (mistakes not to repeat), progress (done, in progress, next). Read `progress.md` and `gotchas.md` at the start of a session; update them before ending one.

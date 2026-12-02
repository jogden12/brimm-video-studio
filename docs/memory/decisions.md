# Decisions

Choices made for Studio, newest first within each heading, with who decided and why. A decision here is settled: reopen it only with Jason. The rules every session must follow are in `CLAUDE.md`; this file says where they came from. Seeded on 2026-11-10 from Jason's project memory and the old `CLAUDE.md`.

## What Studio is for

- **Studio drafts; BRIMM Ops may post what Sallie approves** (Jason, 2026-11-05, review questionnaire Q1: "I want to develop this into a system that will post for the user"). Studio itself never posts, sends or publishes. BRIMM Ops may hand an episode's approved set to her scheduler (Buffer or Later) through a connector in her own Claude, each piece at its planned time; she approves an episode's set once; YouTube, Instagram and Facebook first; the posting track runs beside Studio's work. Why: posting by hand is where her work stalls. Any test that actually posts needs Jason's yes each time.
- **The HyperFrames Mac app does the editing; Studio does everything around it** (design accepted 2026-10-27, `docs/superpowers/specs/2026-10-27-brimm-video-with-the-hyperframes-app.md`). Why: the app edits with an agent, and Studio keeps the import, the readings and the hand-off it already had as brimm-video.
- **Final Cut retired from Studio** (Jason, 2026-11-06: "Retire it now"). Final Cut can still open HyperFrames' MOV export by hand.
- **OpusClip is no longer used** (Jason, 2026-11-02). Reels are made in Studio, in the HyperFrames app, and handed off. Studio never sends Sallie to OpusClip; its posting tools stay in `tool/studio/never.json`. Done in #29, in step with BRIMM Ops (its page's version 10, before it became a Mac app).
- **Studio runs every HyperFrames call of the Reel Kit worker** (Jason, 2026-11-24, option 1 of RK21; and 2026-12-01, "A: Studio runs every call"). HyperFrames' Chrome can't run in the worker's Claude Code sandbox, and that sandbox is never widened or stepped out of for it: the worker's npx asks, and Studio runs the call under its own `sandbox-exec` profile, judged by the guard's table. The known cost: a model-written composition reaches this Mac's loopback services (no internet, no file outside the project). Source: the Reel Kit build ledger, "RK21, first run" and "RK21, option 1 built".
- **The hand-off keeps the name `brimm-video <commit>`** in `madeBy`: the contract names it, so the new name appears only in documents and package names.

## Where files live (Phase 3, the local working folder, merged #47 on 2026-11-07)

- **Only records, the hand-off from `final/` and `Original files` go through Dropbox** (Jason, 2026-11-05: "the working folder is local, and the export folder is on dropbox. the video file does not hit dropbox until it is edited and ready to post"). Why: every copy into Dropbox carried a 15-minute late check, which held up each edit.
- **Edits are never handed between Macs**: each video is edited start to finish on the Mac that took it in (`release` is gone).
- **Each Mac picks its own drop folder and exports folder.** A drop folder may be anywhere, with a warning (never a refusal) for a cloud folder; an exports folder may be anywhere, cloud fine. Default drop folder: `~/BRIMM Video Work/Drop`.
- **After the hand-off every recording moves right away into the episode's `Original files` in Dropbox**, and the Mac's copy is deleted only once Dropbox says it is uploaded. A footage part's recording goes into its own episode's folder. Parts that show a client move too; only sessions stay out of Dropbox.
- **Episodes filed before the switch keep the old Dropbox way**, waits included, until each is handed off. The old Dropbox-wait code can go once neither Mac has such an episode (the Mac Studio had none from 2026-11-09).
- **A kept video opens in HyperFrames by itself only once its spellings card is answered** (marker `opens-after-spellings.json`).
- **Projects Studio makes stay in `~/BRIMM Video Work`; the app's own projects folder is in Dropbox** (Jason, 2026-11-05; #37). Opening a Studio project in the app puts a link in the app's folder; the files stay local.

## HyperFrames and HeyGen

- **Warn, never block, generated content** (Jason, 2026-11-04, after A1). HeyGen's tools stay open on both Macs; each project's notes warn before an AI avatar, lip-sync, or an AI-generated Sallie (face or voice). A stock HeyGen voice is fine, with YouTube's altered or synthetic label. Why: the app never loads a project's settings, so a settings block would not hold anyway, and Jason wants the tools left for later. Never propose a settings block for generated content again.
- **Rules that must hold in the app go in the project's notes**, since the app starts its agent with `--setting-sources user` (A1, 2026-11-04).
- **The handover from a Claude Code session into the app stays off**: handed over, the agent read the brand kit's rules and not the project's notes (A0, 2026-10-28).
- **Session clips stay out of HyperFrames by default**, since the app transcribes every video it opens in the cloud (A0, 2026-10-28). Plan PRs 12 to 14 (session videos) wait on this.

## Pictures and the brand

- **HDR goes through VideoToolbox** (`scale_vt`, Jason's choice; #9, 2026-10-29), since the Mac Studio's ffmpeg has no `zscale`. The look is "Mild (Q1)" (Jason, 2026-11-02; #25): an 8-bit `lutyuv` S-curve and colour gain, contrast 0.30, colour 1.12, then `limiter`s. Why: Apple's own HLG→SDR curve looked washed out in a bright room.
- **Josefin Sans replaces Sweet Sans Pro**, which never became active on the Mac Studio; **Allison replaces the script Sinthya** (Jason, 2026-10-28: "use allison to replace sinthya"). Fonts come only from Adobe Fonts or Google Fonts. The brand kit takes the Google Fonts TTFs.

## Naming in the code

- **A cue is a "graphic cue"** in code, since `cuts.js` already uses "cue" for a spoken start-over (HyperFrames-led path, #35, 2026-11-05).
- **A video with no sound takes no kind; a silent talking part is never joined; a failed join's result names no part** (#35).
- **Teleprompter changes come through `plan … set` in her chat**, never by editing the file; a client's agreement stands when footage is taken back; a left-alone video may be footage (Jason, 2026-11-05; `docs/superpowers/notes/2026-11-05-h7-findings.md`).
- **Studio's own folders follow `BRIMM_VIDEO_HOME`, while Claude Code's own files are read from the real HOME**, since macOS keeps the sign-in in the real home's keychain.

## Her folder

- **Her folder turns off `/feedback` and the transcript-share survey** (#38, 2026-11-05) in the strict lock's settings. The open lock writes no `env` on purpose (its `openBroken` takes any `env` as a change); adding the two variables there is a design call for Jason before an open lock is named.

## The Mac app (design and plan approved 2026-11-09)

- **BRIMM Video Studio.app replaces Move to Studio.app**: no Terminal, any Mac, Sparkle updates, a Getting Started PDF. One PR per phase (Jason, 2026-11-09).
- **Updates come from `updates.thebrimminsights.com`** (an R2 bucket, `brimm-studio-updates`), chosen over growwiththebrimm.com, whose DNS is elsewhere. Jason makes and backs up the Sparkle signing key himself; its private half is never in chat or the repo.
- **Notarizing sends the app to Apple**, so it stays out of the repo's scripts; Jason says yes to each build, notarize and staple.

## How the work is done

- **Every by-hand step goes on the Studio By-Hand Checks page** (Jason, 2026-10-28), and **Claude runs every Terminal step it can reach** (Jason, 2026-11-02, after placeholders broke nearly every step). Jason is asked only for what needs a person, one plain instruction at a time, with nothing to edit or paste. Why: he follows the steps at the Mac, away from the chat.
- **Delete test footage as we go** (Jason, 2026-11-07): once no check needs a test video, move its episode folder, work folder and HyperFrames link to the Trash; save the raw original first in `~/BRIMM Video Work/Saved test recordings` (local, never Dropbox or a drop folder). Sallie's real videos are never test footage.
- **Agents and sessions run on the cheapest model that fits** (Jason, 2026-11-10: "I will select the model for the main chat; delegate to cheaper models for appropriate sub tasks and sessions"). Haiku for mechanical one-file work, Sonnet for builders, fixers, writing and task reviews, Opus for integration-heavy builds and whole-branch reviews; Fable only when Jason asks. Never fork for work a cheaper fresh agent can do.
- **One coordinating session; Jason's yes gates every merge, push, change on a Mac and BRIMM Ops guide line**, each time. Merge one PR at a time, with a merge commit, CI green. A blanket yes covers only the batch it was given for.
- **Jason uses Studio once the by-hand checks pass; final touches follow from what they find** (2026-10-29).

## Decisions the reviews led to (harvested 2026-11-10)

- **Editing became its own app, run through Claude** (14 Oct, after the reel-editor review): Studio did not adopt that tool's cutter or its upload-the-video review page; each video gets its own record, kept and never deleted. Source: `docs/research/2026-10-13-claude-reel-editor/review.md`.
- **The lock's design was revised after K0** (2026-10-26): check the parent process with `ps` and key held chats on message uuids, not session ids or environment marks; add three narrow `allowRead` entries; Bash `find`/`grep` are what search, so Glob/Grep deny rules don't count. Source: `docs/superpowers/notes/2026-10-26-lock-k0-findings.md`.
- **Studio makes Reels; the app's agent never does**, and Studio writes Reels upright from the face track (Jason, 2026-11-02, reversing "the app's job"). Source: build-plan ledger.
- **Don't make her wait on a safety check** (Jason, 2026-11-02: "Don't make me wait"): the hand-off is written first and the late check runs behind it, with a ready-by time and a notification. Source: build-plan ledger; team review.
- **The 5 Nov team review's answers** (questionnaire): one screen name, "BRIMM Video Studio" (Q10; `madeBy` unchanged); trust the notes, warn never block, for the app (Q12); one yes at the hand-off and one press on the page (Q8, Q9); a one-page first-week card (Q19); a backup of BRIMM Ops before every publish, in a second place (Q2); withdrawn words cleared by hand from Dropbox's history too (Q30); build R1d too (Q29). Built as #40 (Studio) and the Ops round. Source: team review `CHANGE-LIST.md`, review-changes plan and ledger.
- **Her script is read from a copy; changes come only through `plan … set`** (Jason, 2026-11-05). Source: H7 findings.
- **Full cutaway is fine for b-roll** when no rule says otherwise (Jason, 2026-11-05). Source: HyperFrames-led path ledger.
- **#35 merged before Sallie's laptop moved** (Jason waived ruling 35: "get it up and running on this Mac Studio first"). Source: HyperFrames-led path ledger.
- **Deferred minors are parked in the ledger and cleared in a named round** (ruling 10), not fixed in passing. Source: H7 findings, review-changes plan.
- **Mac app review findings went in their own small PR from main** (Jason: "Own small PR"; #58); the macOS CI job (finding 5) is left out as his cost call. Source: Mac app review ledgers.
- **`install.sh` keeps exit 75 when busy, as the fail-safe**; the setup engine caps retries. Source: Phase 4 ledger, Phase 5 plan review.
- **Parallel builders in separate worktrees, merged one at a time with the whole suite after each**, with a fresh read-only reviewer per task and a fix pass test-first. Source: every ledger.
- **Studio goes into a Reel Kit project by pinning the folder** (`process.chdir`, then the folder's own names), the coordinating session's pick of two sound ways (the other: write nothing into a project while sandboxed code can run). Node has no way to open a file by a folder's handle; this is the same thing, and one helper covers every site. Source: RK21 branch review, A1, 2026-12-01.
- **Only an empty `.claude/.cc-writes` is Claude Code's own and taken away by the look** anything else under the name is set aside, never deleted, and fails the run. One case is excused: a `.claude` that holds nothing but a `.cc-writes` with only plain files in it is a write Claude Code left half done, and it is set aside and said without failing a run that was stopped (her usage, its time limit, a signal) or stopping the next job from starting; after a run that ended by itself it still fails `own`. Source: RK21 branch review, A6, and the fix wave's checks, 2026-12-01 and 02.
- **A group is killed after a grace only while its leader is still that process, or no process has its number.** With no listing to go by, nothing is signalled but the runner's own child that has not ended. Source: RK21 branch review, A2, 2026-12-01.
- **The worker names the folder of every HyperFrames call (`--in`) and never changes folder** (2026-12-02, RK21's second run; the coordinating session's design, which answers decision 3 by a third way). Claude Code makes `.claude/.cc-writes` in any folder a command is run in, Reel Kit's `fxsandbox.py` and `fxclip.py` link every entry of `public/`, the worker's sandbox refuses a link under that name, and a helper agent loses its `cd` between commands. With the folder named in the command, the worker's shell stays in the project's folder, Claude Code's folder is made there alone, and a helper's call works. Chosen over a rule in the look for such links (none can be made) and over clearing Claude Code's folder before a script (both were built first and taken out). The hook admits `--in` only for the folders the old `cd` rule let the worker into, so nothing became reachable that was not.
- **The worker's tools are named at its launch (`--tools`)** (2026-12-02). Claude Code 2.1.318 offers a headless run no Glob and no Grep unless the launch names them, and offers tools the worker never needs. `--tools` says what exists; it allows nothing, so the rule "the allow rules live only in the settings file" stands. `--allowedTools` would also bring Glob and Grep back and is still never used.
- **The worker reads her own library** (2026-12-02, Jason: "Let the worker read them"). Read, Glob and Grep may look in `REEL_KIT_HOME/cards` and `REEL_KIT_HOME/fx`, and the job names `REEL_KIT_HOME` as `HOME`, so Reel Kit's briefs find `HOME/cards/LIBRARY.md` and `HOME/fx/LIBRARY.md`. Chosen over leaving her libraries unused. Read only, those two folders only: the rest of `REEL_KIT_HOME` (its trials/ holds a key) stays out of the Read tool, as it is out of the sandbox.
- **The six RK21 questions, decided** (2026-12-02, Jason, relayed by the coordinating session). The cutout: Studio installs `u2net_human_seg.onnx` and `onnxruntime-node`, pinned by hash, and serves `remove-background` under its own profile, in its own PR after this branch merges. Effects' own scripts: the offline ones run in the worker's sandbox, in their own PR after merge; the three that start a browser and the two that need the web stay out. Style boards: still served. The ten-minute cap: kept while RK7 records each step's time. Loopback: accepted, with market-workbench (8787) and the BRIMM Social Media Tools backend (8000) read before the first real edit. C11: a small PR later. The ledger's "For Jason to decide" has each.
- **The final render is switched off until its Python has no network** (2026-12-02, Jason: "Close it before any real render"). `render.py` imports the worker-written `edit.py` under a profile that reaches this Mac's loopback, where the BRIMM Social Media Tools backend (8000) takes local requests with no login and can schedule posts. `reel-kit-render.js` `FINAL_RENDER_OFF` refuses every real render before anything starts; the follow-up PR (no network for the render's Python, its HyperFrames calls through Studio's broker) takes the const away. Studio never posts: a path that could is closed first. **Closed by the follow-up** (2026-12-02, its own PR after #76): the render's Python has no network, its HyperFrames calls are Studio's, under the loopback profile, and only `check` and the final render's own `render -q delivery` are admitted for it (`finalWhy`, keyed on `final`, which only the render's broker gives).


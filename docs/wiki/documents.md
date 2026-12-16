# Documents and history

Where Studio's documents are, and where Studio came from. Moved here from `CLAUDE.md` on 2026-11-10.

## Where Studio came from

Studio began as brimm-video: its history up to c666508, which is the tag `brimm-video-v1` (42a39a3, what ran on the Mac Studio on 2026-10-27) and the late-check groundwork merged after it. brimm-video itself kept running for Sallie until Jason switched each Mac (the Mac Studio on 2026-11-03, the laptops on 2026-11-08). The code here is still brimm-video's, changed step by step, which is why the hand-off says `brimm-video <commit>`.

## The documents

- **What it must do:** `docs/requirements.md`. Jason's preferences there win over Sallie's comments. Its "Decisions" section holds the posting rule of 5 November 2026.
- **The design, accepted on 2026-10-27:** `docs/superpowers/specs/2026-10-27-brimm-video-with-the-hyperframes-app.md`.
- **The architecture and the workflows:** `docs/superpowers/specs/2026-10-27-brimm-video-studio-architecture.md` (older than the code in places: `architecture.md` says where).
- **The build plan:** `docs/superpowers/plans/2026-10-27-brimm-video-studio-build-plan.md`. Later plans and specs (the HyperFrames-led path, the local working folder, the import access notice, the Mac app) are beside it in `docs/superpowers/plans/` and `docs/superpowers/specs/`; findings and rulings in `docs/superpowers/notes/`.
- **The handoffs:** `docs/handoffs/`.
- **How the tool works today and how it is set up:** `README.md`, "Unedited video" (and its "Episodes", "Finishing an episode" sections).
- **Checklists and the rules a project carries:** `docs/phase-a0/` (`brief.md`, `settings.json`, the A0 checklist), `docs/phase-0/`, `docs/phase-4/`, `docs/phase-h0/`.
- **The brand:** The BRIMM's design system, version 2.0, `DESIGN-2026.md` (December 2026), in Dropbox at `The BRIMM DB/BRIMM Marketing Assets/2026 BRIMM design/`, is the source, and since 15 Dec 2026 Studio reads it from there itself (the settings' `designFile` can name another), checks it and copies it into each new project, with a copy built in (`tool/brand/design-builtin.md`) for a Mac that cannot read it: `docs/superpowers/specs/2026-12-15-style-from-design-file-design.md`. `tool/brand/brand.md` is Studio's rules for video beside it, by the colours' jobs, and wins where the two differ for a video. Version 1.0 (`DESIGN.md`, navy and sand) is kept beside it as the record of the earlier look, and navy is discontinued (Jason, 15 Dec 2026). The mapping from v1 to v2 that Studio's change followed: `docs/superpowers/specs/2026-12-15-brand-2026-mapping.md`. Dated specs, plans, research and reviews from before 15 Dec 2026 still name navy and sand: they record what was built then.
- **Setting up a Mac:** `docs/setup/sallies-laptop.md`, `docs/setup/move-to-studio-app.md`.
- **Research:** `docs/research/`.
- **This wiki:** `docs/wiki/`. **Project memory:** `docs/memory/` (decisions, gotchas, progress).

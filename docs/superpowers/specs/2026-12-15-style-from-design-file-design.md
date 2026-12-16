# The style from one file: DESIGN-2026.md

Status: for Jason's approval, 15 Dec 2026 (builder check done; his answers folded in). Builds on `claude/brand-2026` (Studio moved to The BRIMM's design system 2.0).

## Why

Jason, 15 Dec: "style should be easier to update or change". Today the style is written into Studio's code (`tool/brand/brand.md`, Reel Kit's starting style, strings in `tool/project.js`), copied into each HyperFrames project when it is made, and kept a second time in the HyperFrames app's brand kit by hand. A change of colour or type needs a pull request, a release, and a by-hand swap in the app, and never reaches a project already made.

## What Jason decided

1. **One file is the style: DESIGN-2026.md** in Dropbox (`The BRIMM DB/BRIMM Marketing Assets/2026 BRIMM design/`). Jason or the designer edits it; nobody edits a copy.
2. **Studio reads and checks it** each time it makes a HyperFrames project, and writes what the project needs from it (option 1 of three; see Approaches).
3. **Existing projects change only on request.** New projects get the current style. A project already made is brought up to the new style when Jason or Sallie asks ("bring this project up to the new style"), never by itself.
4. **The HyperFrames app's brand kit "The BRIMM" stays as it is**, edited by hand in the app. But Studio notices by itself when the kit's copy of the design file differs from DESIGN-2026.md, and says so without being asked: in the next Studio chat on that Mac, and in that Mac's status file.
5. Claude's calls, which Jason saw and did not object to:
   - A Studio setting names the design file; changing it (say to a DESIGN-2027.md) needs no release.
   - A file that cannot be read or fails the check never reaches a project: Studio keeps that Mac's last good copy and says so in one line.
   - Studio never downloads anything while it works. A font family the file names that Studio does not carry falls back to the file's own fallback stack, with a one-line note, until a release adds it.
   - Sallie's Reel Kit style pack stays hers. It takes the new colours and type only through her "Carry my style over".
   - The Mac app's own windows and her setup guide keep their colours in code (they change with a release, as built on `claude/brand-2026`).
6. **Every Mac is told about a stale kit, and every Mac can update it** (Jason, after the builder check). Sallie's laptop says the line too, and she may fix the kit there.
7. **"Bring this project up to the new style" also works on projects made before this change** (Jason, after the builder check), including the navy-era ones.
8. Claude's calls after the builder check:
   - Reel Kit's shipped starting style follows the design file **at each release**, not between releases: its `brand.css`, board pictures and `STYLE.md` are made by Reel Kit's own tools, and a starting style built separately on each Mac would fingerprint differently and make "Carry my style over" come and go. Changed in the build, 15-16 Dec (decisions.md, "The style from one file"): the release regenerates nothing. It checks the starting style against the design file and stops when it is out of step: each colour with a job in the file, and the typefaces (`design-sync.js check`, `ship.sh` step 1; only Jason's word passes it, with `--without-design-check`). A pull request brings it into step by hand (`design-sync.js patch`, then Reel Kit's own tools).
   - The check and Studio's own rules go by the colours' **jobs** (the semantic keys: background, text, accent and the rest), never by the palette's names, so a file that renames its colours still passes. Names appear only as the file gives them.
   - Studio's video-only rules stay in `brimm/brand.md` (video type sizes, contrast pairs, Bodoni Moda never below 20px, no Bodoni italic until Studio carries the file), and any value worked out from a colour (the shadow over a picture, the caption box) is worked out from the file each time.

## Goals

- Changing a colour, a font or a rule in DESIGN-2026.md reaches every new project on every Mac with no pull request and no release.
- A bad edit (a typo in a colour, a half-synced file) cannot spoil a video.
- Nobody has to remember to update the HyperFrames app's kit: Studio says when it is out of step.
- An existing project can be brought up to date in one sentence, without touching her edit.

## Non-goals

- Studio does not write into the HyperFrames app's brand kit, its folders or HeyGen's servers. The kit lives on HeyGen's server; the app keeps only caches (`~/Library/Application Support/HyperFrames/brand-kits/<id>/` and `brand-kit-context/doc-rules-v1/<id>/<revision>/`). Studio only reads them.
- No live link from a project to the Dropbox file (rejected: a project would change mid-edit, the app's agent may not follow it, and Dropbox may hold it online only).
- The Mac app's windows and Sallie's setup guide do not read the file.
- Nothing about the hand-off to BRIMM Ops changes. The contract files (`handoff*.js`, their fixtures, `shared/`, `lib.js`, `run.js`, `guide.js`, `guide-note.js`) are untouched.

## Anti-goals (a failure even if it works)

- A project's look changing without anyone asking.
- Studio stalling or refusing to make a project because the design file is missing or wrong.
- A false "your kit is out of date" every chat, so the line gets ignored.
- A failed kit check blocking a release's promotion.

## Approaches considered

1. **Copy and check (chosen).** Studio reads DESIGN-2026.md, checks it, and writes into the project the file itself plus what the project needs from it. A Mac's last good copy stands in when the file is bad. Chosen because it keeps one file to edit and still stops a bad edit at the door.
2. **Copy as it is, no check.** Simpler, but the starting pages and Reel Kit need exact colour values, so the file must be read anyway, and a typo would reach videos.
3. **Link projects to the file.** Always current, but against "on request", and fragile in the app and in Dropbox.

## How it works

### The design file and its reader

- **Setting:** `designFile` in `settings.json`, an absolute path. Default: the root's parent folder joined with `BRIMM Marketing Assets/2026 BRIMM design/DESIGN-2026.md` (the root is `…/The BRIMM DB/BRIMM Video` on every Mac, so the default works on each Mac whose Dropbox sees The BRIMM DB). Set with `settings.js set --design-file <path>`, shown by `settings.js show`, like `--exports-folder`. Made exact in the build, 16 Dec: `show` names the design file in use every time, marked "(the default)" when the setting is not set.
- **Reader:** a small strict reader of the YAML front matter, no packages. DESIGN-2026.md's front matter uses only: `---` fences, `key:` maps at 2-space steps (at most 3 levels), double-quoted strings without escapes, plain scalars, whole-line `#` comments, and one `>-` folded block. Anything else (tabs, lists, anchors, flow collections, single quotes, tags, duplicate keys, deeper indents) is a refusal, not a guess. The prose after the front matter is kept as text.
- **The check** (a file passes only if all hold):
  - `colors` holds the semantic keys Studio uses (background, text, text-muted, accent, text-accent, line, notice, surface-soft, primary, on-primary, and their `-dark` forms), each `#RRGGBB`. Palette names are not required; whatever names the file gives are listed to the agent as they are.
  - `typography` holds display, headline, section, title, lead, body, ui, label, stat and script, each with a fontFamily and a whole-number fontWeight.
  - The file is whole: it reads to the end and the front matter closes (a half-synced file fails here).
  - A family or (family, weight) Studio holds no file for is **not** a failure: it is noted and falls back (see Fonts).
- **Last good copy:** each Mac keeps the last file that passed, with its sha256, in `~/Library/Application Support/BRIMM Video/design/`. If there is none yet, the copy built into Studio (the 2.0 values from `claude/brand-2026`) stands in. When the current file fails or cannot be reached, Studio uses the last good copy and says one plain line naming the file and the reason, never a stack trace.

### What a new project gets

`projectFiles` (tool/project.js) writes, from the design file that passed (or the last good copy):

- `brimm/design.md`: the design file, byte for byte.
- `brimm/brand.md`: Studio's own video rules only, kept in the repo (changes with a release): the BRIMM spelling, drawn captions (one word at a time, Josefin Sans Medium, the 70–82% band), clip captions, end cards, the exact upright layout, no fonts from the network, where logos come from, graphic cues (things and words, never people), and the HeyGen and AI warnings. It names `design.md` for colours, type, logos and everything else, and says which wins where they meet: for video, brand.md's rules win (for example, captions are not DESIGN's 14px Small style, and no Google Fonts `@import`).
- Fonts in `assets/fonts/`: for each (family, weight) the design file's typography uses that Studio holds a file for. The page's `@font-face` rules and its ground colour (`background`) and heading font (`headline`) come from the file, not from constants.
- The notes (`CLAUDE.md`/`AGENTS.md`) point to both files, and say the style is the one current when the project was made, with its short hash.

Reel Kit's starting style (`tool/brand/reel-kit/`) takes its brand colours (`BRAND_KEYS`) and its display and text families from the same reading, so a new Reel Kit pack starts from the current file. Sallie's own pack changes only through "Carry my style over".

### Bringing a project up to the new style (on request)

- A new Studio command, run by the skill when Jason or Sallie asks in a Studio chat: it names the video (as Studio's other commands do), and on a yes rewrites only Studio's style files in that project: `brimm/design.md`, `brimm/brand.md`, the font files, and a new `brimm/style-change.md` listing what changed (colours by name, old and new value; fonts added or dropped).
- It never rewrites `index.html`, the compositions or anything the app's agent made. Its one-line answer tells her what changed and to ask the app's agent to "apply the new style from brimm/style-change.md".
- It refuses, in one line, if the project already has the current style (its `brimm/design.md` has the current bytes), or if the design file fails the check (it will not use a last good copy to "update" a project).
- **Projects made before this change** (no `brimm/design.md`; an old combined `brimm/brand.md` naming Navy, Sand and Mist; no Bodoni Moda faces in `index.html`) are brought up too. Studio keeps the old `brimm/brand.md` as `brimm/brand-before.md`, writes the new pair and the fonts, and `style-change.md` maps old to new **by job**, from a fixed table of the 1.0 brand's colours and their jobs (navy was the main colour and words, now `primary`/`text`; mist the ground, now `background`; sand the accent, now `accent`; and so on), plus the fonts to declare (with the `@font-face` lines to add, since Studio does not touch `index.html`). Its answer says this is a bigger change and the app's agent will redo more.
- For a Reel Kit edit, the same request points her to "Carry my style over".

### Noticing a stale HyperFrames brand kit

- **The test (read-only):** the kit is "out of step" when the app's caches on this Mac hold a file of the design file's name (`DESIGN-2026.md`, from the setting) in the newest revision folder under `brand-kit-context/doc-rules-v1/<id>/`, whose bytes differ from the current file, **and** no `.md` in `brand-kits/<id>/` has the current file's bytes. The second half matters: the context folder is rebuilt only when the app next runs its agent, so today (15 Dec) revision 37 holds the old file while the app's media cache already holds the new one. Kits are found by scanning every kit folder; Studio does not need the kit's name. No kit cache on the Mac, or no file of that name, is "unknown", which says nothing.
- **Limits, accepted:** each Mac sees only what its own app last fetched, so after the kit is fixed on one Mac another Mac goes quiet only once its app fetches the kit again (opening the kit or running the agent). The media cache keeps old files, so a kit that holds both the old and the new file reads as in step. The line therefore says to remove the old file first, so a second Mac acting on a late line does not add a duplicate.
- **The chat:** on every Mac, Sallie's laptop included (Jason's decision 6), `behind` (edit.js), which the skill runs first in every chat, says one line when the kit is out of step: what to do in the app (open the brand kit "The BRIMM", remove the old DESIGN-2026.md, add the current one). The skill passes it on as said. To keep it from nagging, it is said once per Mac per design-file change (Studio notes the hash it last told about) and again after seven days if still out of step.
- **The status file:** a new check `designKit` with codes `ok`, `fail:kit-behind`, `skipped:unknown`, plus a check for the design file itself (`fail:design-unread`, `fail:design-bad`). Changed in the build, 15-16 Dec (decisions.md): the two checks are named `design` (`ok`, `fail:unread`, `fail:bad`) and `kit` (`ok`, `fail:behind`, `skipped:unknown`). Both are **advisory**: fleet.js tells Jason (a Mac and a code, as for any check) but `proves` and the canary ignore them, so they never block a promotion. fleet.js reads a status file with or without these checks, so a Mac on an older build still reads as healthy.
- On the Mac Studio (a checkout, which writes no status file) the chat line is the only signal, and Claude's start-of-session fleet check on the Mac Studio runs the same test there. Built on 16 Dec as `node tool/kit-check.js`, run beside `fleet.js` (CLAUDE.md).

### Fonts

Studio carries Josefin Sans (300, 400, 500), Allison (400) and Bodoni Moda (400, 500, 600, from `claude/brand-2026`), all from Google Fonts. A (family, weight) the file names without a file in Studio falls back to the nearest held weight of that family, or to the file's own fallback stack for a family Studio lacks, with one line in the project's notes and in the chat. Adding a family is a release.

## Where it reaches the Macs

- The reader, the check, the new command, the kit test and the new checks ship in a release. The skill's new rules (the kit line, the "bring up to the new style" request) are in `tool/studio/`, so her folder is re-written on each Mac at that release.
- **To check before building:** that Sallie's laptop sees `BRIMM Marketing Assets/2026 BRIMM design/`. From the Mac Studio it cannot be told (her status file names no paths). The first build ships the `design-unread` code first in a small form, or Claude checks by hand on her laptop's next Studio chat; if her Dropbox does not see it, the fix is Jason sharing that folder with her (or setting `designFile` to a copy under the shared `BRIMM Video` folder on her laptop).

## Tests (written first)

- The reader on DESIGN-2026.md's own front matter (a copy as a fixture) and on each refused form.
- The check: each missing key, a bad hex, an unclosed front matter, an unknown family (noted, not refused).
- Last good copy: a bad file uses it and says one line; a good file replaces it; none at all uses the built-in copy.
- `projectFiles`: a project made from a changed fixture carries its colours, fonts and both brimm files; nothing is downloaded.
- The request: only style files change; a project already current is refused; the change list is right.
- The kit test against fixture cache trees: in step, out of step, context stale but media cache current (in step), nothing cached (unknown); the once-per-change rule.
- Status and fleet: the new checks round-trip; an old status without them reads healthy; a failing advisory check does not stop `proves`.
- The contract tests still pass and the contract files are unchanged.

## Left to the builder

- The command's name and words (in Studio's plain style), the exact `style-change.md` layout, and where in `behind` the kit line sits among the other lines.
- Whether the strict reader keeps numbers as text or numbers (it must read `fontWeight: 400` as 400 for the check).
- How the status schema change is staged so a fleet.js and a status file of different builds both read.

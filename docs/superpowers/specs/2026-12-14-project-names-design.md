# Project names Sallie gives — design (short)

Approved by Jason 14 Dec 2026, through the coordinating session ("approve the naming session's four lines").

## Why

Studio names a HyperFrames project "<file-safe episode name> <part> <short id>", as "IMG_1234 main 3fa9c1", so Sallie renames projects in the app. Jason: "brimm video studio should ask what the name is before sending so that it does not have to be renamed in hyperframes … when Reels suggestions are sent, the session suggests naming them the long video name plus whichever number Reel suggestion it is. The original file name is no longer needed at that point."

## What the app does (read from HyperFrames.app 0.1.0 b1722, CLI 0.10.41)

- The app shows the base name of the project's entry in its projects folder. For a folder Studio opens, that is a link named after Studio's folder (`main/folderImport.mjs`). It never reads meta.json's or package.json's name.
- If that name is already taken in its projects folder (compared NFC, case-blind), it quietly names the link "<name> 2". Exports then carry "<name> 2", and Studio's Downloads match (by project name) misses them.
- Renaming in the app renames only its link. Studio's folder keeps its name. Later exports carry the new name, and Studio still finds them through `renders/*.meta.json` in the project.
- ":" "/" "\" are refused in a name. Studio's `fileSafe` already turns those (and `* ? " < > |`, which Dropbox refuses; the app's links live in Dropbox) into "-".
- The projects folder is `current` in `~/Library/Application Support/HyperFrames/projects-folder.json`, else `~/.hyperframes-studio`.

## Approaches

1. **Ask in her chat before Studio makes the project; name the folder exactly that** (picked). No "main", no short id.
2. Name automatically from the episode's name with no question: fails "asks", and a file's name would still reach the app.
3. Rename the app's link afterwards: Studio would be editing the app's own folder, which it never does.

## Design

- **Main video.** A new main project is named `fileSafe(<episode name>)`; a later main project of the same episode (after a kind correction kept the first) is "<name> 2", "<name> 3". A main project the record has whose folder is gone is made again under its own recorded name.
- **The question.** `app "<episode>"` with no main project in the record and the episode's name still its file's (episode.js `filesName`) makes, claims and asks for nothing, and says line 1. Her chat asks it, then runs `name "<episode>" "<her words>"` and `app "<episode>"` again. The name she gives is the episode's name too, as "Call it" already does: no contract field changes.
- **Her name is hers even when it is the file's.** `name` marks the name it records `chosen: true`, and an episode so named is never asked again, though "Pricing talk" is also Pricing talk.mp4's name (found in the build: without it, `app` asked again forever).
- **Claude's call, for Jason to check:** when the episode already has her name (a planned video, an explainer, "Call it" earlier), Studio uses it with no question.
- **Reels.** `app "<episode>" reel <n>` for a Reel with no project prints `Next card: {…}` with line 2, suggesting "<name> Reel <n>"; nothing is claimed or made. Yes runs `app "<episode>" reel <n> --name "<suggestion>"`; Another name: her chat asks line 1 and runs it with her words. An episode whose name is still its file's gets line 1 first, as for the main video.
- **Taken names.** A name already used by a folder in any episode's work folder of `~/BRIMM Video Work` (but the project's own), or by an entry of the app's projects folder (but a link to the project's own folder), is refused with line 3. Nothing is made.
- **Changed characters.** When `fileSafe` changes a character of her name, line 4 is said as the project is made.
- **Explainers** (`plan`): named `fileSafe(<title>)`, with the same taken check.
- **Reel Kit folders:** "<name> Reel Kit v<n>" and "<name> Reel <n> Reel Kit v<n>".
- **Unchanged:** session clips ("Session clip 2 3fa9c1", never a name); projects made before this change keep their names; the hand-off, its fixtures and `madeBy`; the guide (`guide.js`, `guide-note.js`); nothing is ever renamed.

## Sallie's words (approved verbatim)

1. "What do you want to call this video? HyperFrames shows that name."
2. Card: "Call Reel 2 “Pricing talk Reel 2” in HyperFrames?", answers "Yes" and "Another name".
3. "There is a HyperFrames project called “Pricing talk” already. Say another name."
4. "HyperFrames can't show “:”, so it is called “Pricing- what to charge?”"

Claude's calls on these, for Jason to check in the PR: the quotes are curly, as Studio's other lines have them; line 4 names every character it changed, joined by " or " ("can't show “:” or “?”"), and ends with a full stop; the approved example "Pricing- what to charge?" is in fact "Pricing- what to charge-", since `?` changes too.

## Left to the builder

The exact For Claude/skill wording around the lines, and the tests.

## Known limits

- A Reel Kit edit started before she names the video still takes the file's name (Reel Kit starts from its own card, with no name question).
- A Reel made with another name and re-asked without `--name` after a crash between making and recording is made again under the suggestion.

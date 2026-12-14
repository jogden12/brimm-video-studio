// The guide in her Claude folder (spec 2026-10-25): where a video has got, from her drop folder to BRIMM Ops' cascade,
// and the one next step for it, in her own words. brimm-video cannot see BRIMM Ops, so her note on this Mac keeps the
// steps she has done there, by the hand-off's id.
// Everything here is pure but dropWords, which says a folder in Finder's words through settings.js folderWords (it looks at the folder's real
// path); the export step's folder words are a fact edit.js computes (project.exportsWords). edit.js gives it all else it read.
import { spokenMac } from "./kinds.js";
import { aboutLeft } from "./progress.js";
import { folderWords, isLocal } from "./settings.js";

/** The BRIMM Ops app, which `guide ops` opens. BRIMM Ops is a Mac app since 2026-11-14; its old claude.ai page is kept read-only and
    cannot save, so nothing here sends her to it. What it shows is brimm-operations' own guide (docs/guide/brimm-ops-guide.html). */
export const OPS_APP = "BRIMM Ops";

/** All that every form of `guide` says, and does, on a Mac still on the old import. There Claude reads every video as it lands,
    a session's whole words too, so the guide never sends her to that drop folder. */
export const NOT_SET_UP = "This Mac isn't set up for the guide yet: ask Jason.";

/** A folder as she finds it in Finder: each folder on the way to it, after the one it is in. */
const finderWords = (...folders) => folders.join(" › ");

/** This Mac's drop folder in Finder words, from its settings and the Mac's name: on a Mac with a drop folder of its own (settings.js
    isLocal), the picked folder's words, "BRIMM Video Work › Drop, in your home folder" (`home` is that Mac's home folder); else, from
    the drop folder its settings name (settings.drop), "Dropbox › The BRIMM DB › BRIMM Video › Drop › Sallie's laptop". On a Mac
    whose settings name none, it is still the old folder, Unedited Video. */
export const dropWords = (settings, machine, home) => (isLocal(settings)
  ? folderWords(settings.dropPath, home)
  : finderWords("Dropbox", "The BRIMM DB", "BRIMM Video", settings?.drop || "Unedited Video", machine));

/** What the guide and `episodes` say, right under the drop folder's line, when this Mac does not let BRIMM Video Studio look in the drop
    folder (macOS's refusal, EPERM, which System Settings can lift): `words` is the folder in Finder words (dropWords). No app is named. */
export const dropUnreadable = (words) => `This Mac does not let BRIMM Video Studio look in your drop folder, ${words}. Allow it in System Settings, under Privacy & Security, Files and Folders, then ask again.`;

/** Where a Zoom download goes, in Finder words: Zoom Video Transfer, in BRIMM VIDEO Transfer, beside BRIMM Video. */
export const ZOOM_WORDS = finderWords("Dropbox", "The BRIMM DB", "BRIMM VIDEO Transfer", "Zoom Video Transfer");

/** BRIMM Ops' steps, in order, by what the hand-off is: a finished or raw episode, an iPhone clip (a short video), or a
    session. The withdrawal is the one step of a video that was a session after all: its empty session revision dropped on
    Principles, to withdraw the words BRIMM Ops had, then the old backups deleted. It comes before the session's own steps, and
    its list is here so that a step her note holds can be checked against it. */
export const OPS = {
  episode: ["taken", "kit", "posted", "live", "cascade"],
  "short video": ["taken", "posttext", "posted"],
  session: ["taken", "checked"],
  withdrawal: ["withdrawn"]
};

/** What her note keeps a hand-off as, which picks its steps: "episode" for a finished or a raw one, and otherwise its own kind,
    "short video" or "session". */
export const noteKindOf = (kind) => (kind === "finished" || kind === "raw" ? "episode" : kind);

/** A hand-off, as edit.js reads it for the guide: { id, revision, kind, emptyAt, at, file }. `id` is the id it goes out under,
    `revision` its number, and `kind` "finished", "raw", "short video" or "session". `emptyAt` is, for a session, the revision
    that was its empty one (session.emptyRevision), and null for anything else. `at` is when it was written (ms), and `file` its
    main video's file (main.file), "" for a session.
    Her note on it: { kind, step, revision, at }. `kind` is what the note keeps it as (noteKindOf), `step` the furthest step she
    has done, `revision` the revision she last took, and `at` when she said so (localStamp). */

/** Whether the withdrawal of a session after all is noted: by a session's note that holds the withdrawal at or after the empty
    revision, or that is for a revision after it, which a note can only come to through the withdrawal. */
const withdrawn = (handoff, note) =>
  Boolean(note) && note.kind === "session" && ((note.step === "withdrawn" && note.revision >= handoff.emptyAt) || note.revision > handoff.emptyAt);

/** The step her note holds, as the hand-off's steps count it, or null when the note does not count. It counts only for the same
    kind of hand-off, with one of that kind's steps. A noted withdrawal counts as the session taken at its revision: BRIMM Ops'
    "Withdraw the words and take the session" takes the session it was dropped with. */
function notedStep(handoff, note) {
  const family = noteKindOf(handoff.kind);
  if (!note || note.kind !== family) return null;
  if (OPS[family].includes(note.step)) return note.step;
  return family === "session" && note.step === "withdrawn" ? "taken" : null;
}

/** BRIMM Ops' next step for a hand-off, from her note on it: { step, again }, `again` when it is taken again for a
    newer revision. Null when every step is noted.
    A session after all has its withdrawal first, whatever is noted and whatever revision the hand-off is at, until it is noted;
    at its empty revision itself there is nothing more for BRIMM Ops, as the session's own steps are brimm-video's until its own
    hand-off is written. Otherwise a note that does not count (none, or one of another kind of hand-off) starts the steps again at
    the first; a revision newer than the one noted brings back "taken", again; and after that comes the step after the one
    noted. With the note at an episode's last step, the cascade, none comes after "taken", again: its words (opsText) say what
    the cascade would of the Reels that come with a newer revision. */
export function opsNext(handoff, note) {
  if (Number.isInteger(handoff.emptyAt)) {
    if (!withdrawn(handoff, note)) return { step: "withdrawn", again: false };
    if (handoff.revision === handoff.emptyAt) return null;
  }
  const steps = OPS[noteKindOf(handoff.kind)];
  const done = notedStep(handoff, note);
  if (done === null) return { step: steps[0], again: false };
  if (handoff.revision > note.revision) return { step: "taken", again: true };
  const after = steps[steps.indexOf(done) + 1];
  return after ? { step: after, again: false } : null;
}

/** Her note once she has done `step` for a hand-off, at `at` (localStamp). The withdrawal is noted at the hand-off's revision.
    "taken" again keeps the further step of a note that counts, at the new revision, so that the steps after it stay as noted (a
    noted withdrawal, which counts as taken, is written as taken). Any other step is noted at the revision of a note that counts,
    or the hand-off's when there is none. */
export function noteAfter(handoff, note, step, at) {
  if (step === "withdrawn") return { kind: "session", step, revision: handoff.revision, at };
  const kind = noteKindOf(handoff.kind);
  const done = notedStep(handoff, note);
  if (step === "taken") return { kind, step: done ?? step, revision: handoff.revision, at };
  return { kind, step, revision: done === null ? handoff.revision : note.revision, at };
}

/** What follows taking a raw episode: freeing the space its folder takes on this Mac. */
const ONLINE_ONLY = ' Once Dropbox shows the episode\'s folder is up to date, Control-click it in Finder and choose "Make online-only".';

/** What follows taking a newer revision of an episode whose note is already at the cascade, the last step. The Reels of a video her
    editor finished usually come later, through "Hand off the Reels", which writes a newer revision of the hand-off. BRIMM Ops writes
    each Reel's post text with the cascade, under "Spreading it", where a Reel still owed it says "No post text yet." and one button,
    "Write the Reels’ post text", writes them (brimm-operations, 2026-12-14). The cascade step says where they are, but she has done it,
    and no step comes after "taken" to say it again. With the note before the
    cascade that step is still to come, and it says it. A short video's page has no "Reels" card, and a session's words are the
    session form's. */
const LATE_REELS = ' Then press "Write the Reels’ post text" under "Spreading it".';

/** Each step in BRIMM Ops' own words, by what the hand-off is (noteKindOf) where it matters. The labels are BRIMM Ops' own
    buttons and cards. A step is given whether it is taken `again` for a newer revision, the hand-off's `revision`, and `note`, her
    note on it: the revision the note holds is the one BRIMM Ops holds, which BRIMM Ops' button for a newer revision names beside the
    hand-off's, and the step it holds is how far she has got (an episode's, at the cascade, is sent on to the Reels' post text:
    LATE_REELS). A first take reads no note. A hand-off dropped on Episodes opens the episode that holds its video; when none does,
    BRIMM Ops says it is a new episode and has one button, "Add the episode and take the hand-off" (a hand-off with no name keeps
    "Add it as a new episode"); the file goes into that episode's transcript. A session's form has one button, "Take the session", for a new revision and a newer one. */
const SAYS = {
  taken: (family, again, revision, note) =>
    family === "session"
      ? `Find the ${again ? "new revision" : "session"} under "Waiting from Studio", press "Open it in the Principles library", then "Take the session".`
      : again
        ? `Find the video under "Waiting from Studio" and press "Take revision ${revision} in place of revision ${note.revision}".${family === "episode" && note.step === "cascade" ? LATE_REELS : ""}`
        : 'Find the video under "Waiting from Studio" and press its button, such as "Add the episode and take the hand-off". For a video BRIMM Ops already holds, it is "Take the hand-off" or "Take revision N in place of revision M". Dropping the hand-off onto Episodes still works.',
  kit: () => 'Press "Write what’s next" and read the "Brief". In "Before posting", pick a title, a thumbnail idea and a subject line. Approve and copy each piece.',
  posted: (family) =>
    family === "short video"
      ? "Post it on Instagram, and as a YouTube Short."
      : 'Upload it to YouTube Studio with the title, description and chapters. Then tick "Not posted yet" so it says "Posted".',
  live: () => 'Correct the form to what is live, then press "This is what is live".',
  // BRIMM Ops writes the post text of the Reels BRIMM Video Studio handed off with the cascade ("Write what’s next" writes the cascade,
  // then each Reel), under "Spreading it" (brimm-operations, 2026-12-14).
  // The step names no "Clip to cut": BRIMM Ops (since its page's version 10) stops writing them. OpusClip is no longer used (Jason, 2 November 2026).
  cascade: () =>
    'Press "Write what’s next". Approve and copy the newsletter section, then the Instagram pieces, then the LinkedIn posts. The ideas for YouTube are suggestions for YouTube Studio. Its Reels\' post text is written with the cascade: approve it under "Spreading it".',
  posttext: () => 'Press "Write what’s next", and pick the hook and the YouTube Short title. Approve and copy the caption, the Short\'s title and description, and the LinkedIn post.',
  checked: () => 'Check each principle marked "Check it", then press "Use in drafts".',
  // "the hand-off", not "the empty session revision": once the session's own hand-off is written, final/ holds that one in its place.
  withdrawn: () => 'Find the session under "Waiting from Studio", press "Open it in the Principles library", then "Withdraw the words and take the session". Then delete every backup you saved from "About" before now, and tell Jason.'
};

/** A BRIMM Ops step for a hand-off, in BRIMM Ops' own words: `again` when it is taken again for a newer revision, and then `note`,
    her note on it, which says the revision she last took in BRIMM Ops and how far she got with it (a first take reads no note). It
    is the note that counts, as opsNext has it: the same kind of hand-off, with one of its steps. Taking an episode again when her
    note is at the cascade, the last step, ends by sending her on to the Reels' post text (LATE_REELS). Taking a raw episode ends with
    freeing its space in Dropbox, after that: for an episode filed before the Mac's switch, whose recording is in Dropbox. An episode kept on
    its Mac (`local`; Phase 3, L8) has no recording in Dropbox to free, so its words stop at BRIMM Ops'. */
export function opsText(handoff, step, again, note, local = false) {
  const family = noteKindOf(handoff.kind);
  const text = SAYS[step](family, again, handoff.revision, note);
  return step === "taken" && handoff.kind === "raw" && !local ? text + ONLINE_ONLY : text;
}

/** What edit.js reads of a video for the guide (VideoFacts):
    - `name`, as the lists name it; `id`, its record's id ("" for a file in a drop folder); `aliases`, the other words that find
      it (its label, its id, its short id); `at`, when it came (ms); and `mac`, the other Mac's name, where it is held or open
      there ("" otherwise).
    - `drop`, for a file in a drop folder, and null for anything else: { here, state, step, left, total, readyAt }. `here` is true
      for this Mac's drop folder. `state` is "arriving", "importing", "retry" (its import did not finish), "blocked" (the import cannot take it: `blocked` is the import's step line, edit.js accessFinding) or "zoom" (a Zoom
      download held there). `step` is the panel's step, and `left` and `total` the seconds left of it and in all, null when not
      known. `readyAt` is the time it should be Ready, as this Mac's clock says it ("15:06"), "" when not known.
    - `conflicted`, when Dropbox kept two copies of a change to it; `kind`, "finished", "raw", "short video", "session", or null
      before she has answered; `waiting`, for her answer; `heldAsSession`, when one of its other versions is a session after all;
      `elsewhere`, when it is open, or being answered, on the other Mac; `keeperFirst`, when it is kept on another Mac (`onOtherMac`) that has
      a conflict or a session to settle first, so that its step stays that Mac's even once a hand-off is written; `readingsOff`, when this Mac reads none;
      `local`, when its record keeps its files on a Mac (`local`, Phase 3), so that its hand-off's "taken" step has no "Make online-only" after it (opsText).
    - `reading`: "done", "running", "failed", "later" (at `readsAt`, once the import has checked its copies) or "none". `roughAt`
      is, for a raw video whose reading waits (`later`), the time its rough cut should be ready, "" when not known. While it is
      "running", for a video that is not a session: `readingLeft`, the seconds left of Claude's reading (readingIn, counted from when its
      run first asked Claude: reading.js askedAt), null when not known or once it is `readingOver`; and `readingOver`, once the reading has
      run past its usual time by more than 2 minutes or a quarter of that time, whichever is more (readingLeftOf), when it is said to be
      taking longer than usual.
      `offersAnswered`, once the spellings card is answered; `v2`, when this Mac hands off version 2; `app`, when this Mac's settings turn
      the app (HyperFrames) on.
    - For a raw video: `placeholder`, while its name is still to be given; `editedInFinalCut`, when a part of it was shown in Final Cut
      once (an episode from the Final Cut days: its record lists a push); and `finishRunning` (an iPhone clip's too).
    - `checking`, for a video in Dropbox whose finish has written its hand-off and shown it and now only waits for its late check (finish-check.js; null for a video kept on a Mac, whose check is made behind by the launch agent, Phase 3, L5),
      and is otherwise `finishRunning`: { due, took, at }, `due` the time the check is made (ms), `at` the same as this Mac's clock says
      it ("15:20") and `took` the places the finish took originals from ("Downloads"); null for any other. She need not
      wait for the check, so a raw video, an iPhone clip or a finished video is not at its finish running then: the stage is the one it
      is once the finish has ended, for a finished video's Reels exported meanwhile the Reels' (said for after the check, which
      `finish … reels` is stopped until). What Studio is still to do is said in a line edit.js adds of its own (Item `also`).
    - `lateProblem`, when the late check of the video's last finish found a problem after its hand-off was written and a later finish has
      not ended well since (finish-check.js flagProblem): every answer for it then leads with the problem (nextFor).
    - `finishFailed`, when the finish her last yes started has ended without writing a hand-off (finish-ended.js): its run ended and did
      not end well, and the hand-off on file is older than her yes. `guide … tell` says so at its first look (told), in place of the step
      from before the finish; no other answer of the guide does.
    - `gated`, when the gate holds a video as a session whose mark is not cleared, though its kind is not a session's (a record of
      another kind with a mark, as a Dropbox conflict or a hand edit leaves one): it is told how to clear the mark, and nothing of
      HyperFrames or Final Cut (plan PR 10, review I2).
    - For a raw video and an iPhone clip (plan PR 10): `way`, how `finish` goes for it (edit.js finishWay): "hyperframes" (a main project
      in use), "unopened" (a raw video with no main project in use, whether or not it was ever in Final Cut), "clip" (an iPhone clip the
      app has not opened) or "finished"; a raw video is on the HyperFrames way whichever of the first two it is. `copy`, while this Mac's run makes
      the video for HyperFrames, and null otherwise: { left, usual }, the seconds left as the panel's run says (null when it says none)
      and the seconds it usually takes by the speed this Mac measured (copyIn; null while not known). `project`, the main project in use
      when its folder is here and no hand-off is written yet, and null otherwise: { opened, last, exported, exportsWords }, whether the record says
      the app opened it, the time of the last turn in the app's history in words ("today at 3:41 pm"; "" when there is none),
      whether it has an export that began after its last change, and the exports folder this Mac picked in Finder's words when it is not
      Downloads ("" otherwise), which the in-app step names.
    - For a finished video whose hand-off is written (plan PR 16): `reelsExported`, the numbers of its Reels, in order, that were exported from
      HyperFrames and are not in that hand-off, as `finish … reels` would take them (edit.js guideReels); [] when there are none, when that
      command would go no further, or when she has said the video is finished, which is read for nothing of its Reels. It is said ahead of the
      BRIMM Ops' steps, and below her note that the video is finished.
    - `planned`, for a planned episode (PR H4) and absent for anything else: { route, voice, footage, joining, joinFailed }. `route` is "script" or
      "explainer", `voice` an explainer's: "sallie", "heygen" or null, and `footage` (PR H5a), for a script, the parts it has counted in words ("2
      talking parts, 1 screen recording and 2 b-roll clips"), "" while it has none. Its one step is `film` while no footage has come, and `footage`
      once some has; both come before the reading's branch of videoNext and before every step of BRIMM Ops, and change none of them. A
      script whose footage is being made into one video (PR H5b) has `joining`, true while the run that does it (join.js) is at work, and its
      step is `joining`; and `joinFailed`, true when that run's last end was a failure and the plan is still a plan, and its step is `join-failed`.
      Once the run has made the plan its video, it is no planned episode: it has the stages of a raw or a short video.
    - `reelKit` (plan Task 20), its Reel Kit edits as reelKitEdits reads them, [] or absent when it has none: [{ key, state, step, usage, qa }],
      `key` "main" or "reel <n>", `state` one of REEL_KIT_STATES. A raw video's or an iPhone clip's are said before its hand-off (kitBeforeHandOff:
      the main video first, then its Reels, then "hand it off"); a finished video's Reels after its hand-off, ahead of the page's steps, and a
      rendered one that is not in the hand-off yet is said among `reelsExported` as rendered. A finished video's main video is not edited here.
    - `session`, for a session, and null for anything else: { choice, teachingsOn, undecided, emptyOwed }. `choice` is null until
      she chooses, then "asked" (its teachings) or "transcript only"; `teachingsOn`, when this Mac can read teachings;
      `undecided`, how many of its items she has still to keep, drop or change; `emptyOwed`, when it was a session after all and
      its empty revision is still to be written.
    - `handoff`, its newest hand-off (as opsNext reads it), or null.
    - `source`, what `guide tell` follows it by, and never said: { mac, file, bytes }, the Mac whose drop folder it is or was in,
      and its file's name and size; or null when they are not known.
    Her notes on this Mac (Notes): { version: 1, handoffs, finished }: her note on each hand-off, by the hand-off's id, and when
    she said each video was finished (localStamp), by its record's id.
    The next step (Next): { done: true }, or { done: false, stage, text, step, after }. `stage` names where it has got, `text` is
    the step in her words, `step` the BRIMM Ops step's word ("" for any other), and `after` what comes once that step is noted
    ("" when nothing does).
    A video in the guide's lists (Item): { facts, next, folder, record, also }, its folder and record as edit.js read them, or null; and
    `also`, the lines edit.js adds of its own to say after the guide's, or none (what Studio is still to do for it, which she need not
    wait for). */

/** How long a hand-off stays under way while its BRIMM Ops steps are not all noted: 60 days after it was written. */
export const OLD_DAYS = 60;
const DAY_MS = 86400000;

/** What the overview says with no video under way. */
export const NOTHING_UNDER_WAY = "Nothing is under way. To start, put the video in your drop folder.";
/** What the overview adds, on a Mac with a drop folder of its own and nothing under way, for a clip from her iPhone: AirDrop puts it in
    Downloads (on the Mac Studio, a link into Dropbox), and Studio touches it only once it is in the drop folder (Phase 3, D7). */
export const AIRDROP = "A clip from your iPhone? Send it to this Mac with AirDrop. It lands in Downloads: drag it from there into your drop folder.";
/** What the guide says when no video fits what she said. It never says her words again: they may hold a client's name. */
export const NO_FIT = 'No video under way fits that. Say "what\'s next?" to see the ones that are.';

/** Steps said at more than one stage. */
const READING_FAILED = 'Claude\'s reading of it did not finish. Say "how far is it?" to see why.';
const SESSION_MARK = 'It is held as a client or group session. If it is not one, say "clear the session mark".';
const WAITS_V2 = "Its hand-off is written once this Mac hands off version 2: ask Jason.";
const FINISH_RUNNING = "Its finish is running. The panel shows how far it is.";
/** What `guide tell` says of a finish that ended with no hand-off written: why is in the status, which is what she is told to say. */
const FINISH_FAILED = 'Its finish did not write a hand-off. Say "how far is it?" to see why.';
/** What every answer for a video leads with, ahead of its step, once the late check of its last finish found a problem after she had
    been told she could go on (facts.lateProblem): why is in the status, which is what she is told to say. */
const LATE_PROBLEM = 'The check of its copies in Dropbox found a problem. Say "how far is it?" to see what.';
const TEACHINGS_OFF = "Its teachings cannot be read on this Mac now: ask Jason, or choose the transcript only.";

/** The steps of the import whose speeds (progress.js RATES) a raw reading's time is made of: its Claude call and its rough cut. The
    rough cut stays among them: the reading still makes it, though not a Final Cut file (Jason, 6 November 2026). */
export const READING_STEPS = ["Asking Claude", "Making the rough cut"];

/** Seconds until an import on this Mac is Ready, from its run in the panel (progress.js): the time left in all, or on its last
    step, where the panel gives none, the time left of that step. Null when it is not known. */
export function readyIn({ left, total, n, of }) {
  if (Number.isFinite(total)) return total;
  return Number.isFinite(left) && Number.isInteger(n) && n > 0 && n === of ? left : null;
}

/** Seconds from the start of Claude's reading of a raw video `seconds` long to its rough cut, by the speeds this Mac measured
    (`rates`, progress.js readRates), rounded. Null while either speed, or the video's length, is not known. */
export function roughIn(rates, seconds) {
  const speeds = READING_STEPS.map((step) => rates[step]);
  if (!(seconds > 0) || !speeds.every((s) => Number.isFinite(s) && s > 0)) return null;
  return Math.round(speeds.reduce((sum, s) => sum + s * seconds, 0));
}

/** Seconds Claude's reading of a video `seconds` long takes, by what it is (`kind`, as the record keeps it) and the speeds this Mac
    measured (`rates`, progress.js readRates), rounded: a raw video's runs to its rough cut (roughIn); a finished video's and an iPhone
    clip's ("short video") is its Claude call alone, since neither makes a rough cut. Null for a session, whose reading is of its
    teachings and is not timed, for a kind not known, and while a speed it needs, or the video's length, is not known. */
export function readingIn(rates, seconds, kind) {
  if (kind === "raw") return roughIn(rates, seconds);
  if (kind !== "finished" && kind !== "short video") return null;
  const speed = rates[READING_STEPS[0]];
  return seconds > 0 && Number.isFinite(speed) && speed > 0 ? Math.round(speed * seconds) : null;
}

/** How far past its usual time a reading may run, at the least, before it is said to be taking longer than usual (readingLeftOf): 2 minutes,
    or a quarter of its usual time when that is more. */
export const READING_GRACE_S = 2 * 60;

/** How far Claude's reading of a video has got, for the guide (VideoFacts): { readingLeft, readingOver }, from the seconds such a reading takes
    on this Mac (`usual`, readingIn's) and the seconds since its run first asked Claude (`elapsed`). `readingLeft` is the seconds left of that
    time, never fewer than none, so that from its end until it is over less than a minute is said to be left (Jason accepted this, 13 December
    2026). `readingOver` once the reading has run past that time by more than READING_GRACE_S or a quarter of that time, whichever is more:
    then no time is left to say (`readingLeft` null). No time (null, false) while either is not known, or when `elapsed` is less than none (this
    Mac's clock was set back since Claude was asked). */
export function readingLeftOf(usual, elapsed) {
  if (!Number.isFinite(usual) || usual < 0 || !Number.isFinite(elapsed) || elapsed < 0) return { readingLeft: null, readingOver: false };
  const over = elapsed > usual + Math.max(READING_GRACE_S, usual / 4);
  return { readingLeft: over ? null : Math.max(0, Math.round(usual - elapsed)), readingOver: over };
}

/** The step of the working copy's run whose speed progress.js learns, as it learns the reading's (workcopy.js WORK_COPY_STEP, which a
    test holds this to): the seconds it takes for each second of video. */
export const COPY_STEP = "Making the video for HyperFrames";

/** Seconds the video for HyperFrames takes to make for a recording `seconds` long, by the speed this Mac measured (`rates`,
    progress.js readRates), rounded. Null while the speed, or the recording's length, is not known. */
export function copyIn(rates, seconds) {
  const speed = rates[COPY_STEP];
  return seconds > 0 && Number.isFinite(speed) && speed > 0 ? Math.round(speed * seconds) : null;
}

/** What `app` says on a Mac whose settings have the app off (app.js NOT_SET_UP, which a test holds this to), and what the guide says in its place
    where it would send her to open a video there: nothing on such a Mac opens a project (plan PR 17; the review of PR 10, M2). */
export const APP_NOT_SET_UP = "This Mac isn't set up for HyperFrames yet: ask Jason.";

/** A step that is brimm-video's, or hers, and not BRIMM Ops'. */
const toDo = (stage, text) => ({ done: false, stage, text, step: "", after: "" });

/** A step as the panel says it ("Writing the transcript"), put in the middle of a sentence: its first letter in lower case, unless
    it opens with Claude's name or a quoted word, as unedited.js clause() keeps them. */
export const midSentence = (step) => (/^(Claude|Dropbox|")/.test(step) ? step : step[0].toLowerCase() + step.slice(1));

/** The step for a file in a drop folder. One in the other Mac's waits on that Mac: its "Ready" notice, or its "try it again". */
function dropNext(drop, mac) {
  const on = drop.here ? "" : ` on ${spokenMac(mac)}`;
  const there = drop.here ? "" : " on that Mac";
  const ready = `Wait for the "Ready" notice${there}.`;
  if (drop.state === "arriving") return toDo("arriving", `${drop.here ? "It is coming into your drop folder." : `It is in the drop folder of ${spokenMac(mac)}.`} ${ready}`);
  if (drop.state === "importing") {
    const left = drop.total != null ? `${aboutLeft(drop.total)} left in all` : drop.left != null ? `${aboutLeft(drop.left)} left of this step` : "";
    const readyAt = drop.readyAt ? ` Ready about ${drop.readyAt}.` : "";
    return toDo("importing", `It is being imported${on}${drop.step ? `, at ${midSentence(drop.step)}` : ""}${left ? `, ${left}` : ""}.${readyAt} ${ready}`);
  }
  if (drop.state === "blocked") return toDo("blocked", drop.blocked);
  if (drop.state === "retry") return toDo("retry", `Its import did not finish${on}. Say "try it again"${there}.`);
  // A Zoom download. On the other Mac the place it goes is a sentence of its own, to keep each under 25 words.
  return toDo("zoom", drop.here ? `It is a Zoom download, and those go in ${ZOOM_WORDS}. Move it there in Finder.` : `It is a Zoom download${on}. Those go in ${ZOOM_WORDS}. Move it there in Finder${there}.`);
}

/** BRIMM Ops' next step for a video's hand-off, in BRIMM Ops' words, with what comes once it is noted. Null when every
    step is noted. Done when the hand-off was written more than OLD_DAYS ago, except for a withdrawal, which stays under way until
    it is noted: until then BRIMM Ops keeps a session's words. Once the withdrawal is noted at the empty revision, what comes is
    the session's own next step, which is brimm-video's. */
function opsStep(facts, notes, now) {
  const handoff = facts.handoff;
  const note = notes.handoffs[handoff.id];
  const next = opsNext(handoff, note);
  if (!next) return null;
  if (next.step !== "withdrawn" && now - handoff.at > OLD_DAYS * DAY_MS) return { done: true };
  const noted = { ...notes, handoffs: { ...notes.handoffs, [handoff.id]: noteAfter(handoff, note, next.step, "") } };
  const then = opsNext(handoff, noted.handoffs[handoff.id]);
  const own = !then && handoff.revision === handoff.emptyAt ? nextFor(facts, noted, now) : null;
  // Only a hand-off taken again reads her note (opsText), and that is one for a revision newer than the note's.
  const after = then ? opsText(handoff, then.step, then.again, noted.handoffs[handoff.id], facts.local === true) : own && !own.done ? own.text : "";
  return { done: false, stage: "ops", text: `In BRIMM Ops: ${opsText(handoff, next.step, next.again, note, facts.local === true)}`, step: next.step, after };
}

/** The next step for a session. Its hand-off's BRIMM Ops steps come first, so that the withdrawal of a session after all comes
    before anything else of it, transcript only included. At its empty revision, once the withdrawal is noted, its own steps
    follow, until its own hand-off is written. A session kept on another Mac (`onOtherMac`, Phase 3 L2) is on that Mac for every step
    of its own, its empty revision included: only its hand-off's steps in BRIMM Ops, and transcript only, are said here as they are, but for a session with a conflict or held
    beside a session (`keeperFirst`), whose step stays that Mac's even after a hand-off. */
function sessionNext(facts, notes, now) {
  const session = facts.session;
  const there = facts.onOtherMac ? toDo("on-other-mac", `It is on ${spokenMac(facts.mac)}. Carry on there.`) : null;
  if (there && facts.keeperFirst) return there;
  if (session.emptyOwed) return there || toDo("session-empty-owed", 'Say "it was a session after all" again: its empty revision for BRIMM Ops is still to be written.');
  if (facts.handoff) {
    const ops = opsStep(facts, notes, now);
    if (ops) return ops;
    if (facts.handoff.revision !== facts.handoff.emptyAt) return { done: true };
  }
  if (session.choice === "transcript only") return { done: true };
  if (there) return there;
  if (session.choice === null) return session.teachingsOn ? toDo("session-choice", "Choose what you want from it: its teachings, or the transcript only.") : toDo("session-off", TEACHINGS_OFF);
  if (facts.elsewhere) return toDo("open-elsewhere", `It is open on ${spokenMac(facts.mac)}. Carry on there.`);
  const reading = toDo("session-reading", 'Claude is reading its teachings. A notice comes when it is done; then say "what did Claude find?".');
  if (facts.reading === "running") return reading;
  if (facts.reading !== "done") return !session.teachingsOn ? toDo("session-off", TEACHINGS_OFF) : facts.reading === "failed" ? toDo("reading-failed", READING_FAILED) : reading;
  if (session.undecided > 0) return toDo("session-decide", 'Keep, drop or change each of its principles and Reel ideas. Say "show me the principles".');
  if (!facts.v2) return toDo("waits-v2", WAITS_V2);
  return toDo("session-done", 'Every item is decided. Say "done" to write its hand-off.');
}

/** What is said of a video for HyperFrames that must wait for Dropbox's late check (plan R1a; late-wait.js waitFacts), by its `checkAt`, `readyAt`
    and `inSeconds`, the same in the guide's step and in `app`: when it will be ready, after the check, or only when the check is made while no
    speed of making it is known. */
export function waitWords({ checkAt, readyAt, inSeconds }) {
  if (!readyAt || inSeconds == null) return `Dropbox checks its copies at ${checkAt} first.`;
  return `It is ready about ${readyAt}, in ${aboutLeft(inSeconds).replace(/^about /, "")}, after Dropbox has checked its copies at ${checkAt}.`;
}

/** The video for HyperFrames being made, and what to say when it is done: how long is left when the panel's run says, else how long it
    usually takes, by the speed this Mac measured, else no time. */
function copyStep({ left, usual, wait, opening }, local = false) {
  // The copy is made and `app --when-ready` is about to open it: nothing is left for her to say.
  if (opening) return toDo("making-copy", "It opens in HyperFrames by itself in a moment.");
  // A video kept on this Mac opens by itself once its video is made (Phase 3, L7), and waits for no check of Dropbox's.
  const say = local ? 'Say "open it in HyperFrames": it opens by itself when it is ready.' : 'Say "open it in HyperFrames" when it is done.';
  // Waiting for Dropbox's late check (plan R1a): when it will be ready with the wait in it, else when the check is made.
  if (left == null && wait && !local) return toDo("making-copy", `The video for HyperFrames is being made. ${waitWords(wait)} ${say}`);
  const time = left != null ? `, ${aboutLeft(left)} left` : "";
  const often = left == null && usual != null ? ` It usually takes ${aboutLeft(usual)}.` : "";
  return toDo("making-copy", `The video for HyperFrames is being made${time}.${often} ${say}`);
}

/** The one line her words keep of Final Cut: for an episode edited there before. */
const FROM_FINAL_CUT = 'It was edited in Final Cut before. Studio doesn\'t use Final Cut now: say "open it in HyperFrames" to edit it there, from the recording.';

/** The next step of a video on the HyperFrames way (plan PR 10): its main project, if one is here, says where it is. Exported, it waits
    for its hand-off; opened and not exported, she edits it, and the time of her last request there is said when the app's history
    has one; made and never opened, or not made yet, she opens it, unless the video for it is still being made. On a Mac whose settings
    have the app off nothing opens a project: `app` says this Mac isn't set up, whether the project's folder is here or not, so the
    guide says that where it would say to open it, or that its video is being made, which she could not open either (plan PR 17; the
    review of PR 10, M2). A project here that the app opened is still in HyperFrames, and one with an export is still exported: she may
    have it open by hand, and `finish` needs no setting. */
function appStep(facts) {
  const project = facts.project;
  if (project && project.exported) return toDo("exported", 'You have exported it. Say "hand it off" and I will check what you exported.');
  // When this Mac picked an exports folder that is not Downloads (project.exportsWords, in Finder's words), she is told where to export.
  if (project && project.opened) {
    const last = project.last ? ` Your last request there was ${project.last}.` : "";
    const into = project.exportsWords ? `, into ${project.exportsWords}` : "";
    return toDo("in-app", `Edit it in HyperFrames.${last} When you are done, export it on This Mac, as MP4${into}, then say "hand it off".`);
  }
  if (!facts.app) return toDo("app-off", APP_NOT_SET_UP);
  if (!project && facts.copy) return copyStep(facts.copy, facts.local === true);
  // An episode from the Final Cut days: its Final Cut edits are not carried over, and it is made from the recording.
  if (facts.editedInFinalCut && facts.way === "unopened") return toDo("open-app", FROM_FINAL_CUT);
  return toDo("open-app", 'Say "open it in HyperFrames" to edit it there.');
}

/** The Reels of a finished video that were exported from HyperFrames and are not in its hand-off yet (plan PR 16): their numbers, from the fact
    `reelsExported`, or none. Only a finished video has them, and not one the gate holds as a session (nothing of its projects is read for it:
    plan PR 10, review I2) or one the other Mac has open, which `finish … reels` refuses. */
const reelsWaiting = (facts) => (facts.kind === "finished" && !facts.gated && !facts.elsewhere && Array.isArray(facts.reelsExported) ? facts.reelsExported.filter(Number.isInteger) : []);

/** The step for the Reels exported and not in the hand-off (plan PR 16): which they are, and what she says to add them to it. While the
    finish that handed off the Reels before them only waits for its late check (`checking`), that command is stopped until the check is
    made (edit.js stoppedWords), so she is told to say it after the time Studio checks Dropbox's copies (`checking.at`). */
function reelsStep(reels, checking, rendered = new Set()) {
  const after = checking ? ` after ${checking.at}` : "";
  // A Reel whose Reel Kit edit is rendered (plan Task 20) is rendered, not exported from HyperFrames; one opened in the app and exported there is exported.
  const named = (numbers) => listed(numbers.map((n) => `Reel ${n}`));
  const fromApp = reels.filter((n) => !rendered.has(n));
  const made = reels.filter((n) => rendered.has(n));
  const exported = fromApp.length ? `You have exported ${named(fromApp)} from HyperFrames` : "";
  const madeWords = made.length ? `${named(made)} ${made.length === 1 ? "is" : "are"} rendered` : "";
  const said = exported && madeWords ? `${exported}, and ${madeWords}` : exported || madeWords;
  return toDo("reels-exported", `${said}. Say "hand off the Reels"${after} to add ${reels.length === 1 ? "it" : "them"} to the hand-off.`);
}

// --- A Reel Kit edit (plan Task 20) ---

/** The states of a Reel Kit edit as the guide reads them (reelKitEdits): the worker's (reel-kit-worker.js statusOf: queued, working, stopped,
    storyboard, ready, failed), Studio's render (`rendering` while it runs, `rendered` once done, and of a ready one `refused` where the render's own
    check refuses it, reel-kit-render.js renderWhy, and `render-failed` where its last render kept nothing, but for one stopped from outside or
    that gave up waiting for the Mac, which is ready again, RENDER_AGAIN), `opened` once the app has opened it (Task 17), and `unread` where none
    can be read. */
export const REEL_KIT_STATES = Object.freeze(["queued", "working", "rendering", "stopped", "storyboard", "ready", "opened", "refused", "render-failed", "rendered", "failed", "unread"]);
/** What the record's list of projects says of a Reel Kit edit, and of one kept for an earlier kind: reel-kit-project.js MAKER and app.js KEPT,
    which a test holds these to. They are said here, not imported, so that guide.js, which app.js imports, imports neither app.js nor Reel Kit's
    modules (an import cycle). */
const REEL_KIT_MAKER = "reel-kit";
const KEPT_FOR_KIND = "kept for an earlier kind";
/** What `finish` sets an entry it took to (the record's own word). */
const FINISHED = "finished";
/** A finished video's Reel Kit Reel's states that are hers to act on: after its hand-off only these come before BRIMM Ops' steps,
    so that one Jason must look at (failed, refused, a render that failed, unread) never holds the page's "done" back. */
const ACTS_AFTER = new Set(["queued", "working", "rendering", "stopped", "storyboard", "ready", "opened"]);
const PART_KEY = /^(?:main|reel [1-9]\d*)$/;
/** The worker's own states that are the guide's as they are. */
const AS_THEY_ARE = new Set(["queued", "working", "storyboard", "rendered", "failed", "opened"]);
/** A part's order: the main video first, then the Reels by number. */
const partOrder = (key) => (key === "main" ? 0 : Number(key.slice(5)));

/** One edit as the guide reads it: its part, its state, and for a stopped one its step and whether her Claude usage ran out (`usage`), for a
    render that failed whether Reel Kit's own checks failed it (`qa`). */
const kitFact = (key, state, more = {}) => ({ key, state, step: "", usage: false, qa: false, ...more });

/** The ends of a last render that leave an edit ready to render again (reel-kit-render.js: "stopped" by a signal, "waited" for the Mac too long).
    Its other ends of a ready edit ("qa", "time", "error", "planted", "odd", "record") are render-failed; "own" fails the edit itself. */
const RENDER_AGAIN = new Set(["stopped", "waited"]);

/** The state of the edit `entry` (its record's entry) from what was seen of it (`seen`: { status, state, rendering, refused, opened }, the worker's
    statusOf of its folder, its studio.json as read, whether a run renders it now, reel-kit-render.js renderingBy, for a ready one why a render
    would refuse it, renderWhy, "" when it would not, and whether Studio's own mark says it opened the project in the app, reel-kit-worker.js
    wasOpened). An edit opened in the app (its entry's state, or a time it opened, or Studio's mark) is `opened` from ready on, but a render done
    is rendered. */
function kitState(key, entry, seen) {
  const status = seen && typeof seen === "object" ? seen.status : null;
  if (seen && seen.rendering === true) return kitFact(key, "rendering");
  if (!status || typeof status !== "object" || typeof status.state !== "string") return kitFact(key, "unread");
  const opened = entry.state === "opened" || (Array.isArray(entry.opened) && entry.opened.length > 0) || seen.opened === true;
  if (status.state === "stopped") return kitFact(key, "stopped", { step: typeof status.step === "string" ? status.step : "", usage: status.why === "usage" });
  if (status.state === "ready") {
    if (opened) return kitFact(key, "opened");
    if (typeof seen.refused === "string" && seen.refused !== "") return kitFact(key, "refused");
    const last = seen.state && typeof seen.state === "object" ? seen.state.lastRender : null;
    // A render stopped from outside, or one that gave up waiting for the Mac, is only to be said again, as `reelkit status` says (R3-3).
    if (last && typeof last === "object" && typeof last.why === "string" && last.why !== "" && !RENDER_AGAIN.has(last.why)) return kitFact(key, "render-failed", { qa: last.qa === "failed" });
    return kitFact(key, "ready");
  }
  // Rendered, then changed in the app (edit.js gives why a render would refuse it, as for a ready one): the app's, to export there.
  if (status.state === "rendered" && typeof seen.refused === "string" && seen.refused !== "") return kitFact(key, "opened");
  return AS_THEY_ARE.has(status.state) ? kitFact(key, status.state) : kitFact(key, "unread");
}

/** A video's Reel Kit edits as the guide reads them (VideoFacts `reelKit`), from its `record` and `look`, which edit.js gives: `look(entry)` is
    what was seen of an edit's folder on this Mac ({ status, state, rendering, refused, opened }: kitState). For each part ("main", "reel <n>") the newest
    version of its edits that is not kept for an earlier kind nor finished (taken by `finish`), of a part she has not dropped (a Reel whose
    record's status is "dropped"); and for each part in `queued` (the keys of the jobs in the queue whose projects are
    not made yet, reel-kit-worker.js queuedOf) a queued edit in its place. In the parts' order: the main video, then the Reels by number. */
export function reelKitEdits(record, look, queued = []) {
  const projects = record && typeof record === "object" && record.app && Array.isArray(record.app.projects) ? record.app.projects : [];
  // A Reel she dropped from the list (its record's status) has no step of hers, nor has an edit finish took (its entry finished).
  const reels = record && typeof record === "object" && Array.isArray(record.reels) ? record.reels : [];
  const dropped = new Set(reels.filter((r) => r && typeof r === "object" && r.status === "dropped" && Number.isInteger(r.n)).map((r) => `reel ${r.n}`));
  const newest = new Map();
  for (const p of projects) {
    if (!p || typeof p !== "object" || p.maker !== REEL_KIT_MAKER || p.state === KEPT_FOR_KIND || p.state === FINISHED || typeof p.key !== "string" || !PART_KEY.test(p.key) || dropped.has(p.key)) continue;
    const version = Number.isInteger(p.version) ? p.version : 0;
    const had = newest.get(p.key);
    if (!had || version > (Number.isInteger(had.version) ? had.version : 0)) newest.set(p.key, p);
  }
  const edits = new Map([...newest].map(([key, entry]) => [key, kitState(key, entry, look(entry))]));
  for (const key of Array.isArray(queued) ? queued : []) if (typeof key === "string" && PART_KEY.test(key) && !dropped.has(key)) edits.set(key, kitFact(key, "queued"));
  return [...edits.values()].sort((a, b) => partOrder(a.key) - partOrder(b.key));
}

/** The facts' Reel Kit edits that the guide can say: of a part, in one of the states. A state it cannot tell is unread. */
const kitEditsOf = (facts) =>
  (Array.isArray(facts.reelKit) ? facts.reelKit : [])
    .filter((e) => e && typeof e === "object" && typeof e.key === "string" && PART_KEY.test(e.key))
    .map((e) => (REEL_KIT_STATES.includes(e.state) ? e : { ...e, state: "unread" }));

/** The phrase she says to follow her Reel Kit edits (reel-kit-commands.js FOLLOW, said of one). */
const FOLLOW_EDIT = 'Say "how are the Reel Kit edits going?" to follow it.';

/** Her one next step for a Reel Kit edit, by its state: `handOff` is what she says to hand it off ("hand it off" for a raw video and an iPhone
    clip, "hand off the Reels" for a finished video's Reels), and `app` whether this Mac's settings have the app on (nothing opens a project on one
    that has it off). Being made or rendered, she asks how it is going; stopped, she carries it on; at its storyboard, she leaves notes in the side
    panel (her "show me the storyboard" puts it there) and says to make the changes or to render it; built, she renders it or opens it in HyperFrames; open there, she exports it from the app
    and hands it off; rendered, she hands it off. Where nothing is hers to try, as Studio's status says, she asks Jason. */
function kitStep(edit, handOff, app) {
  const its = edit.key === "main" ? "Its" : `Reel ${edit.key.slice(5)}'s`;
  const name = `${its} Reel Kit edit`;
  const lower = `${edit.key === "main" ? "its" : its} Reel Kit edit`;
  const stage = `reel-kit-${edit.state}`;
  const at = typeof edit.step === "string" && edit.step !== "" ? ` at ${edit.step}` : "";
  switch (edit.state) {
    case "queued": return toDo(stage, `${name} is in the queue to be made. ${FOLLOW_EDIT}`);
    case "working": return toDo(stage, `${name} is being made. ${FOLLOW_EDIT}`);
    case "rendering": return toDo(stage, `${name} is being rendered. ${FOLLOW_EDIT}`);
    case "stopped":
      return toDo(stage, edit.usage === true
        ? `Your Claude usage ran out, so ${lower} stopped${at}. Once it's back, say "carry on with the edit".`
        : `${name} stopped${at} before it was done. Say "carry on with the edit".`);
    case "storyboard": return toDo(stage, `${its} Reel Kit storyboard is ready. Say "show me the storyboard" to see it in the side panel and leave your notes there, then "make the changes", or "looks good, render it" if it is right.`);
    case "ready": return toDo(stage, app ? `${name} is built. Say "render it", or "open it in HyperFrames" to change it there.` : `${name} is built. Say "render it".`);
    case "opened": return toDo(stage, `${name} is open in HyperFrames. When you are done there, export it on This Mac, as MP4, then say "${handOff}".`);
    case "refused": return toDo(stage, `${name} isn't as Reel Kit left it, so it can't be rendered: ask Jason.`);
    case "render-failed": return toDo(stage, `${name} is built, but its last render ${edit.qa === true ? "didn't pass Reel Kit's own checks" : "didn't finish"}, so nothing was kept: ask Jason.`);
    case "rendered": return toDo(stage, `${name} is rendered. Say "${handOff}" and I will check it.`);
    case "failed": return toDo(stage, `${name} couldn't be made: ask Jason.`);
    default: return toDo("reel-kit-unread", `I can't read how ${lower} is doing on this Mac: ask Jason.`);
  }
}

/** The step of a raw video or an iPhone clip with a Reel Kit edit, before its hand-off, or null when it has none. `own` is the step its main video
    has without Reel Kit (HyperFrames', or the clip's offer). Its main video first: its Reel Kit edit's step until it is rendered, or, with none, its
    own step until it is exported. Then its Reel Kit Reels, each settled before the hand-off, which takes the Reels with the main video (`finish`).
    Then the hand-off: the main video's rendered edit, or its export. On a Mac that hands off version 1 only, a rendered edit's hand-off
    waits for version 2 (WAITS_V2), as an iPhone clip's hand-off as it is waits there (clipStep). */
function kitBeforeHandOff(facts, own) {
  const edits = kitEditsOf(facts);
  if (!edits.length) return null;
  const main = edits.find((e) => e.key === "main");
  if (main && main.state !== "rendered") return kitStep(main, "hand it off", facts.app);
  const mine = main ? null : own();
  if (mine && mine.stage !== "exported") return mine;
  const reel = edits.find((e) => e.key !== "main" && e.state !== "rendered");
  if (reel) return kitStep(reel, "hand it off", facts.app);
  if (!main) return mine;
  return facts.v2 ? kitStep(main, "hand it off", facts.app) : toDo("waits-v2", WAITS_V2);
}

/** What is said of a plan whose footage is being made into one video (PR H5b), and of one whose run to do it ended in a failure. */
const JOINING = "Its footage is being made into one video. A notice comes when it is ready.";
const JOIN_FAILED = 'Its footage could not be made into one video. Say "how far is it?" to see why.';
/** The same, for an explainer, whose voice is taken in (PR H6), and what a HeyGen explainer is told before and after its project is made. */
const VOICE_JOINING = "Its voice is being taken in. A notice comes when it is ready.";
const VOICE_JOIN_FAILED = 'Its voice could not be taken in. Say "how far is it?" to see why.';
const HEYGEN_OPEN = 'Say "open it in HyperFrames" to make it there. Then ask there for a HeyGen voice to read the teleprompter script.';
const HEYGEN_VOICE = 'In HyperFrames, have a HeyGen voice read the teleprompter script. Then say "the HeyGen voice is done".';

/** The step of a planned episode (PR H4), whose footage is still to come: `film`; and, once a script has some (PR H5a), `footage`, which says
    what it has and that she says when it is all in; and (PR H5b), once she has said so, `joining` while the run that makes its video is at
    work and `join-failed` when that run's last end was a failure. They come before the reading's branch of videoNext, and before every step on
    BRIMM Ops (opsStep), none of which they change: a planned episode has no video, no reading and no hand-off.
    A script is filmed to its shot list, and its files dropped in the drop folder. An explainer's voice is hers, recorded from the teleprompter
    script and dropped as sound alone, unless it is a HeyGen voice, which she chooses in HyperFrames (a voice chosen is dropped as sound too,
    PR H6 builds the rest of that route). With no voice chosen yet it is hers: a voice made from hers is never the default. */
function filmStep({ route, voice, footage = "", joining = false, joinFailed = false, set = false, project = false }) {
  // Her "that's all the footage" has started the run that makes the video (PR H5b): it is at work, or its last end was a failure and the plan
  // is a plan still. The run at work comes first: a failure before it is the run's before, not this one's.
  // An explainer's run (PR H6) takes its voice in, and says so.
  if (joining) return toDo("joining", route === "script" ? JOINING : VOICE_JOINING);
  if (joinFailed) return toDo("join-failed", route === "script" ? JOIN_FAILED : VOICE_JOIN_FAILED);
  // A script with footage in (PR H5a) is told what it has: `footage` is the parts counted in words ("2 talking parts, 1 screen recording and 2
  // b-roll clips"), and "" while no part has come, when the step is the one before.
  if (route === "script" && footage) return toDo("footage", `Its footage so far: ${footage}. When it is all in, say "that's all the footage".`);
  if (route === "script") return toDo("film", "Film it to its shot list, then drop the files in your drop folder. To read the teleprompter script, say 'show me the script': it opens as a copy to read, and changes come through the chat.");
  // A HeyGen explainer (PR H6): its project is made in HyperFrames first, and the voice there; she says when the voice is done.
  if (voice === "heygen" && project) return toDo("heygen-voice", HEYGEN_VOICE);
  if (voice === "heygen" && set) return toDo("heygen-open", HEYGEN_OPEN);
  if (voice === "heygen") return toDo("film", "When the HyperFrames part is ready, you'll choose the HeyGen voice there.");
  return toDo("film", "Record the voiceover from the teleprompter script, then drop the sound file in your drop folder.");
}

/** The next step for a finished episode, a raw one or a short video: Claude's reading, the spellings, a raw video's edit and
    finish, then its hand-off's BRIMM Ops steps. A raw video and an iPhone clip are edited in HyperFrames (appStep). A planned episode
    is told to film (filmStep) before anything else. A video or a plan kept on another Mac (`onOtherMac`, Phase 3 L2) is changed only there:
    until its hand-off is written its step is on that Mac, before anything else; its hand-off's steps in BRIMM Ops are hers on any Mac,
    but not while it has a conflict or is held beside a session (`keeperFirst`): then it stays "Carry on there." after a hand-off too.
    `onOtherMac` is the fact edit.js gives when its record says it is kept on another Mac (its `local`), with that Mac in `mac`, and is absent or
    false otherwise; edit.js says such a video is waiting for her answer, in a conflict or held as a session on that Mac alone. sessionNext
    takes the same fact. */
function videoNext(facts, notes, now) {
  if (facts.onOtherMac && (!facts.handoff || facts.keeperFirst)) return toDo("on-other-mac", `It is on ${spokenMac(facts.mac)}. Carry on there.`);
  if (facts.planned) return filmStep(facts.planned);
  const raw = facts.kind === "raw";
  const clip = facts.kind === "short video";
  if (facts.elsewhere && !facts.handoff) return toDo("open-elsewhere", `It is open on ${spokenMac(facts.mac)}. Carry on there.`);
  // A finish that has written its hand-off and only waits for its late check (`checking`) is not at work as far as she is concerned: the
  // hand-off is ready, and BRIMM Ops' step is hers to do.
  if ((raw || clip) && facts.finishRunning && !facts.checking) return toDo("finish-running", FINISH_RUNNING);
  if (facts.handoff) {
    // A finished video's Reels exported from HyperFrames and not in its hand-off (plan PR 16) come ahead of BRIMM Ops' steps. Her note that the video is
    // finished (nextFor) is above them: her word stands. While a finish copies, `finish … reels` refuses another, so the stage is that finish's. Once it
    // only waits for its late check (`checking`) it is no finish at work as far as she is concerned: the stage is the Reels', said for after the check,
    // which that command is stopped until.
    const reels = reelsWaiting(facts);
    const kit = reelsOfKit(facts);
    if (reels.length) return facts.finishRunning && !facts.checking ? toDo("finish-running", FINISH_RUNNING) : reelsStep(reels, facts.checking, new Set(kit.filter((e) => e.state === "rendered").map((e) => Number(e.key.slice(5)))));
    // A finished video's Reel in Reel Kit (plan Task 20), not rendered yet and in a state she can act on: its step, ahead of the page's, and
    // handed off as its other Reels are. One for Jason (failed, refused, unread) does not hold the page's steps back.
    const reel = kit.find((e) => ACTS_AFTER.has(e.state));
    if (reel) return kitStep(reel, "hand off the Reels", facts.app);
    return opsStep(facts, notes, now) || { done: true };
  }
  // The gate holds it as a session whose mark is not cleared, though its kind is another (a Dropbox conflict or a hand edit leaves one): `app`
  // and `finish` refuse it, so it is sent to HyperFrames no more than `finish` takes it, and nothing of it is read (plan PR 10, review I2).
  if (facts.gated) return toDo("session-mark", SESSION_MARK);
  if (facts.reading !== "done") {
    if (facts.readingsOff) return toDo("readings-off", "Readings are off on this Mac: ask Jason.");
    if (facts.reading === "later") return toDo("reading-later", `Claude starts reading it about ${facts.readsAt}, once the import has checked its copies.${facts.roughAt ? ` Its rough cut is ready about ${facts.roughAt}.` : ""} A notice comes when it is done.`);
    if (facts.reading === "failed") return toDo("reading-failed", READING_FAILED);
    // While Claude is at it: the time left, or, well past its usual time, that it is taking longer than usual; no time while it is not known.
    const howFar = facts.reading !== "running" ? "" : facts.readingOver === true ? ", and it is taking longer than usual" : Number.isFinite(facts.readingLeft) ? `, ${aboutLeft(facts.readingLeft)} left` : "";
    return toDo("reading", `Claude is reading it${howFar}. A notice comes when it is done; then say "what did Claude find?".`);
  }
  if (!facts.offersAnswered) return toDo("spellings", 'Claude has read it. Say "what did Claude find?", then answer the spellings card.');
  if (raw && facts.placeholder) return toDo("name", 'It needs its name before it is finished. Say "call it", then the name.');
  // A raw video or an iPhone clip with a Reel Kit edit (plan Task 20): its edits' steps, around its main video's own, before the hand-off. A Reel Kit
  // part is never sent to HyperFrames' steps, which `app` refuses for it.
  if (raw || clip) {
    // Reel Kit offered first, its intake done and nothing picked yet (spec 2026-12-10).
    const offer = kitOfferStep(facts);
    if (offer) return offer;
    const kit = kitBeforeHandOff(facts, () => mainStep(facts, raw));
    if (kit) return kit;
    return mainStep(facts, raw);
  }
  if (!facts.v2) return toDo("waits-v2", WAITS_V2);
  return toDo("handoff-owed", 'Its hand-off is not written yet. Say "show me the spellings" and answer them again.');
}

/** The step of a raw video's or an iPhone clip's main video, its spellings answered and no hand-off yet, as HyperFrames has it.
    An explainer (PR H6) is made in HyperFrames and never handed off as it is: after its spellings its step is the app's. A raw video is edited in
    HyperFrames (appStep). An iPhone clip's hand-off is not written by the spellings card: she opens it in HyperFrames and exports it, or hands it
    off as it is. Once the app has opened its project it is edited there; before, the video for the app is made first, on a Mac set up for the app,
    while no project is here: a video at work beside a project is not the main video's (a Reel's holds the same lock), as for a raw video (appStep;
    plan PR 17, the review of PR 10, M3). */
function mainStep(facts, raw) {
  if (raw || facts.explainer) return appStep(facts);
  return facts.way === "hyperframes" ? appStep(facts) : facts.app && facts.copy && !facts.project ? copyStep(facts.copy, facts.local === true) : clipStep(facts);
}

/** A finished video's Reels in Reel Kit (plan Task 20), after its hand-off: none where the gate holds it or the other Mac has it open, as for its
    Reels exported (reelsWaiting). A finished video's main video is not edited here, so an edit of it is none. */
const reelsOfKit = (facts) => (facts.kind === "finished" && !facts.gated && !facts.elsewhere ? kitEditsOf(facts).filter((e) => e.key !== "main") : []);

/** The next step for an iPhone clip, its spellings answered and no hand-off yet (plan PR 7, F5; review, minor 2). A clip she opens in
    HyperFrames and exports is handed off in either version of the hand-off, so on a Mac that hands off version 1 only handing it off as it is
    waits for version 2. The offer of HyperFrames is left out where this Mac's settings have the app off (`facts.app`); with nothing else to
    offer on a Mac that hands off version 1, the step is only the wait. */
function clipStep(facts) {
  const edit = 'Open it in HyperFrames to edit it, then export it on this Mac and say "hand it off".';
  if (facts.app) return toDo("clip-next", facts.v2 ? `${edit} Or say "hand it off" to hand it off as it is.` : `${edit} Handing it off as it is waits until this Mac hands off version 2: ask Jason.`);
  return facts.v2 ? toDo("clip-next", 'Say "hand it off" to hand it off as it is.') : toDo("waits-v2", WAITS_V2);
}

/** Whether an iPhone clip or a raw episode is offered a Reel Kit edit first, its intake done (spec 2026-12-10, reel-kit-offer-after-intake): "clip",
    "raw", or null. Only on a Mac whose Reel Kit is set up (`kitReady`, edit.js reads reel-kit-install.js reelKitReady) and that hands off version 2,
    where a rendered edit can be handed off (kitBeforeHandOff). A raw episode counts as on camera: Studio has no check for it, and reel-kit-project.js
    modeLeans takes a raw video as a sit-down take. Not once a Reel Kit edit of it is asked for, its project opened or exported in HyperFrames, or its
    video for HyperFrames being made (she has picked HyperFrames); nor while its name is still to come, or anything holds it up. A fact that is
    absent reads as false. */
export function kitOffer(facts) {
  const raw = facts.kind === "raw";
  const clip = facts.kind === "short video";
  // Only a video the import saw upright: Reel Kit refuses any other as a main video (reel-kit-project.js startWhy), and a clip keeps its
  // file's name, which it needs no other for (a raw episode is asked its name first).
  if (facts.kitReady !== true || facts.v2 !== true || !(raw || clip) || facts.explainer || facts.upright !== true) return null;
  if (!facts.offersAnswered || facts.handoff || (raw && facts.placeholder) || kitEditsOf(facts).length) return null;
  if ((facts.project && (facts.project.opened || facts.project.exported)) || facts.copy) return null;
  if (facts.gated || facts.elsewhere || facts.onOtherMac || facts.finishRunning || facts.checking || facts.lateProblem === true) return null;
  return raw ? "raw" : "clip";
}

/** What the offer says, as its hint, by what the video is: the mode the kind of video leans to (modeLeans), said and never chosen. */
const KIT_LEAN = { clip: "lo-fi suits an iPhone clip", raw: "hi-fi suits a sit-down take" };

/** The step of a video offered a Reel Kit edit first (kitOffer), or null: Reel Kit, then HyperFrames where this Mac's settings have the app on,
    then, for a clip, handing it off as it is. */
function kitOfferStep(facts) {
  const which = kitOffer(facts);
  if (!which) return null;
  const kit = `Say "make a Reel Kit edit" for Reel Kit (${KIT_LEAN[which]})`;
  if (which === "raw") return toDo("kit-offer", facts.app ? `${kit}, or "open it in HyperFrames" to edit it there.` : `${kit}.`);
  return toDo("kit-offer", facts.app ? `${kit}. Or open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Or say "hand it off" to hand it off as it is.` : `${kit}, or "hand it off" to hand it off as it is.`);
}

/** The line her chat asks as it is, on one card: what the guide prints, then the card as JSON. */
export const NEXT_CARD = "Next card: ";

/** The card for a video offered a Reel Kit edit first (kitOffer), as AskUserQuestion's questions, or null: "What next for <name>?", answered by
    Make a Reel Kit edit (with the mode its kind leans to beside it), Open it in HyperFrames where the app is on, Hand it off as it is for a clip, and
    Not now. Her skill asks it word for word. */
export function kitOfferCard(facts) {
  const which = kitOffer(facts);
  if (!which) return null;
  const lean = KIT_LEAN[which];
  const options = [
    { label: "Make a Reel Kit edit", description: `${lean[0].toUpperCase()}${lean.slice(1)}.` },
    ...(facts.app ? [{ label: "Open it in HyperFrames", description: "" }] : []),
    ...(which === "clip" ? [{ label: "Hand it off as it is", description: "" }] : []),
    { label: "Not now", description: "" }
  ];
  return { questions: [{ question: `What next for ${facts.name}?`, header: "Next", multiSelect: false, options }] };
}

/** The card line under a video at the Reel Kit offer, or none. */
const cardLines = (facts, next) => (!next.done && next.stage === "kit-offer" ? [`${NEXT_CARD}${JSON.stringify(kitOfferCard(facts))}`] : []);

/** Whether a session after all still owes BRIMM Ops its withdrawal: its empty revision is still to be written, or its
    hand-off's next step is the withdrawal. Until then BRIMM Ops keeps the session's words. */
const withdrawalOwed = (facts, notes) => {
  if (facts.session && facts.session.emptyOwed) return true;
  const handoff = facts.handoff;
  if (!handoff || !Number.isInteger(handoff.emptyAt)) return false;
  const next = opsNext(handoff, notes.handoffs[handoff.id]);
  return Boolean(next) && next.step === "withdrawn";
};

/** The one next step for a video, from what edit.js read of it, her notes on this Mac, and the time now (ms): stepFor's, led by the
    problem the late check of its last finish found (`lateProblem`), when it found one that a later finish has not put right. That is
    said of a video with a hand-off written that is not a session and is not done, and not while a finish runs: a later finish is
    what puts it right, and it is at work. The stage, the step and what comes after it are the step's own. */
export function nextFor(facts, notes, now) {
  const next = stepFor(facts, notes, now);
  const leads = facts.lateProblem === true && Boolean(facts.handoff) && facts.kind !== "session" && !facts.finishRunning && !next.done;
  return leads ? { ...next, text: `${LATE_PROBLEM} ${next.text}` } : next;
}

/** The step for a video, without what it may be led with. A file in a drop folder first; then what holds any video up (a conflict,
    her answer, a version that was a session after all); then a video she said was finished, which is done, unless it is a session
    after all whose withdrawal is still owed, which nothing noted can skip; then a session's steps, or any other video's. */
function stepFor(facts, notes, now) {
  if (facts.drop) return dropNext(facts.drop, facts.mac);
  if (facts.conflicted) return toDo("conflicted", 'Dropbox kept two copies of a change to it. Say "sort out the conflict".');
  if (facts.waiting) return facts.elsewhere ? toDo("answering-elsewhere", `It is being answered on ${spokenMac(facts.mac)}. Carry on there.`) : toDo("waiting", 'It is waiting for your answer. Say "what\'s waiting?" to see its card.');
  if (facts.heldAsSession) return toDo("held-session", 'One of its other versions is a client or group session. Say "it was a session after all" for this one too.');
  if (notes.finished[facts.id] && !withdrawalOwed(facts, notes)) return { done: true };
  return facts.kind === "session" ? sessionNext(facts, notes, now) : videoNext(facts, notes, now);
}

/** The names of the videos in the drop folders, told apart. A video with no label yet (no `aliases`) is named by what it is and
    its size, and two of one size would share that name: each of those is said with when it came (`clock(at)`, "14:58"), and two
    that came in the same minute with a number too, in the order they came. A file's name is never part of it. */
export function apart(videos, clock) {
  const shared = (list) => {
    const count = new Map();
    for (const v of list) if (!v.aliases.length) count.set(v.name, (count.get(v.name) || 0) + 1);
    return (v) => !v.aliases.length && count.get(v.name) > 1;
  };
  const once = shared(videos);
  const timed = videos.map((v) => (once(v) ? { ...v, name: `${v.name} that came at ${clock(v.at)}` } : v));
  const still = shared(timed);
  const nth = new Map();
  const counts = new Map();
  for (const v of [...timed].filter(still).sort((a, b) => a.at - b.at)) {
    counts.set(v.name, (counts.get(v.name) || 0) + 1);
    nth.set(v, counts.get(v.name));
  }
  return timed.map((v) => (nth.has(v) ? { ...v, name: `${v.name} (${nth.get(v)})` } : v));
}

/** The videos in the order the guide says them: one waiting for her answer first, as only she can answer it; then the newest
    first, and by name when two came at the same moment. */
export const ordered = (items) =>
  [...items].sort((a, b) => Number(b.next.stage === "waiting") - Number(a.next.stage === "waiting") || b.facts.at - a.facts.at || a.facts.name.localeCompare(b.facts.name));

/** A name, or what she said, as they are compared: whatever its case and spacing, and however its accents are written, as edit.js
    compares a label. */
const spaced = (text) => String(text || "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** Some things as they are said in a row: "a", "a and b", "a, b and c". */
const listed = (things) => (things.length < 2 ? things.join("") : `${things.slice(0, -1).join(", ")} and ${things[things.length - 1]}`);

/** The video she means, by its name, its label or its id: { item }, or { why } when none fits, or more than one does. */
export function findIn(items, said) {
  const want = spaced(said);
  const fits = items.filter(({ facts }) => [facts.name, ...facts.aliases].some((name) => spaced(name) === want));
  if (fits.length === 1) return { item: fits[0] };
  if (fits.length > 1) return { why: `More than one video fits that: ${listed(fits.map(({ facts }) => facts.name))}. Say which.` };
  return { why: NO_FIT };
}

/** The overview's lines: this Mac's drop folder in Finder words, when this Mac does not let it look in that folder (`unreadable`) the
    line that says so (dropUnreadable), each video under way with its next step, and the lines edit.js adds of its own for it (`also`)
    under that, and, when there are any, how many videos from before the switch it does not guide. With `unreadable` and none under way
    it does not say that nothing is: "put the video in your drop folder" would have her drop it again. On a Mac with a drop folder of its own
    (`local`), with none under way, it also says how a clip from her iPhone gets there (AIRDROP). With `access`, the import's line (edit.js
    accessFinding: the import cannot look), it comes after that one, and no line tells her to put a video in either: NOTHING_UNDER_WAY and AIRDROP are left out. */
export function overviewLines({ drop, items, old, unreadable = false, local = false, access = "" }) {
  const under = ordered(items.filter(({ next }) => !next.done));
  return [
    `Your drop folder: ${drop}`,
    ...(unreadable ? [dropUnreadable(drop)] : []),
    ...(access ? [access] : []),
    ...(under.length ? ["Under way:", ...under.flatMap(({ facts, next, also = [] }) => [`  ${facts.name}: ${next.text}`, ...[...cardLines(facts, next), ...also].map((line) => `    ${line}`)])] : unreadable || access ? [] : local ? [NOTHING_UNDER_WAY, AIRDROP] : [NOTHING_UNDER_WAY]),
    ...(old > 0 ? [`${old} ${old === 1 ? "video" : "videos"} from before the switch ${old === 1 ? "is" : "are"} not guided.`] : [])
  ];
}

/** One video's lines: its next step, and for a BRIMM Ops step the one after it and the step's word, which she notes it by; then the
    lines edit.js adds of its own for the video (`also`), none for one that is done. */
export function videoLines({ facts, next, also = [] }) {
  if (next.done) return [`${facts.name} is done: nothing is left to do for it.`];
  const lines = [`${facts.name}: ${next.text}`];
  return [...(next.stage === "ops" ? [...lines, `Then: ${next.after || "that is the last step."}`, `Step: ${next.step}`] : lines), ...cardLines(facts, next), ...also];
}

/** How long `guide wait` waits at most for a change in what the guide says, under the Code tab's two minutes, and how often it
    looks again in that time. */
export const WAIT_MS = 90000;
export const POLL_MS = 5000;

/** The stages at which something is on its way that needs nothing of hers: a video coming into a drop folder or being imported,
    Claude's reading, the video for HyperFrames being made, and (PR H5b) a plan's footage being made into one video. `guide wait` and
    `guide tell` wait only while a video is at one. A running finish is not among them, for `guide wait`: that answers at once, and
    cannot tell a finish that failed from one not begun. `guide tell` waits for a finish it was asked about while it ran (told), and
    knows how it ended by the hand-off. */
export const COMING = ["arriving", "importing", "reading-later", "reading", "session-reading", "making-copy", "joining"];

/** What `guide wait` compares to see a change: of each video under way, its id, where it has got, and its import's step. A video
    come or gone, a stage passed or an import's next step changes it; a name, which holds the size of a file still coming in, and
    the time left do not. Each is kept as JSON and the list sorted, so the order the videos were read in is no change. */
export const signatureOf = (items) =>
  JSON.stringify(items.filter(({ next }) => !next.done).map(({ facts, next }) => JSON.stringify([facts.id, next.stage, facts.drop ? facts.drop.step : ""])).sort());

/** How long one round of `guide tell` waits at most for a video's next point, in the background, and how many rounds her chat runs at
    most: the round is the number its command ends with (`tell <n>`). A round that ends with the video still on its way says so
    (progressLine), and gives her chat the command for the next round (AGAIN) when the video's name can be quoted as her guards take
    it, so that she hears how it is getting on every 5 minutes; the last says instead that it is still on its way after all of them
    (stillLine). A round goes on past UPDATE_MS while the video is known only by the name its size gives it (namedBySize), up to
    TELL_MS. */
export const UPDATE_MS = 5 * 60 * 1000;
export const TELL_ROUNDS = 12;

/** How long the rounds of `guide tell` wait in all, at most, which the last one says it waited (stillLine): TELL_ROUNDS of UPDATE_MS,
    as a test holds it, and as long as a round waits for a file in a drop folder to have a label (namedBySize); and how often a round
    looks again. */
export const TELL_MS = 60 * 60 * 1000;
export const TELL_POLL_MS = 15000;

/** What a line for her chat starts with, which her skill never says to her: Reel Kit's (reel-kit-commands.js FOR_CLAUDE, which a test
    holds this to). It is not imported from there: that module leads back to this one (through app.js), and would bring all of Reel
    Kit's commands into the guide. */
export const FOR_CLAUDE = "For Claude: ";

/** What `guide tell` follows a video by (Trail), from what is read of it (`facts.source`, never said): the Mac whose drop folder
    it is or was in, and its file's name and size; and its record's id once it has one. In a drop folder, also whether the file
    was still coming in (`growing`), and when it came (`came`, ms). */
export const trailOf = (facts) =>
  facts.id
    ? { id: facts.id, ...(facts.source || {}) }
    : { mac: facts.source.mac, file: facts.source.file, bytes: facts.source.bytes, growing: facts.drop.state === "arriving" || facts.drop.state === "blocked", came: facts.at };

/** The video `trail` follows, found again among `items`: { item, trail }, with the trail as it is now, or null when none is. By
    its id once it has one, unless the import of its file, at its size, did not finish: that is said of the file in its drop
    folder, which the import shows again, and is where it ends. In a drop folder, by its Mac and file, whose size grows while it
    comes in. Once it has left the drop folder, by the newest answered video holding a file of that name and size, as the import
    files it (filing.js holdingEpisode); or, when the file was still coming in when last seen, a larger one, imported since it
    came, as it may have grown and been filed between two looks. From then on by that one's id. */
export function follow(trail, items) {
  if (trail.id) {
    const failed = trail.file && items.find(({ facts }) => facts.drop && facts.drop.state === "retry" && facts.source.mac === trail.mac && facts.source.file === trail.file && facts.source.bytes === trail.bytes);
    if (failed) return { item: failed, trail };
    const item = items.find(({ facts }) => facts.id === trail.id);
    return item ? { item, trail } : null;
  }
  const dropped = items.find(({ facts }) => facts.drop && facts.source.mac === trail.mac && facts.source.file === trail.file);
  if (dropped) return { item: dropped, trail: trailOf(dropped.facts) };
  const fits = ({ source, at }) => source.bytes === trail.bytes || (trail.growing && source.bytes > trail.bytes && at >= trail.came);
  const filed = items.filter(({ facts }) => !facts.drop && facts.source && facts.source.file === trail.file && fits(facts)).sort((a, b) => b.facts.at - a.facts.at)[0];
  return filed ? { item: filed, trail: { id: filed.facts.id, mac: trail.mac, file: trail.file, bytes: filed.facts.source.bytes } } : null;
}

const READ_IT = "Claude has read it.";

/** What `guide tell` says once its video has reached its next point, or null while it is still on its way. `was` is the video
    when the wait began, `seen` as it was last found, and `now` as it is found now, or null when it is not under way any more.
    It is on its way while it is at the stage it was at (COMING): in a drop folder, coming in or being imported; or Claude's
    reading; or its finish copying, which `guide wait` does not wait for. Then: it is ready, once it has left the drop folder for
    Episodes; Claude has read it, once its reading is in; its hand-off is ready, as soon as its finish has written it (the
    finish then only waits for its late check, which she need not wait for) or has ended with one, and that the finish wrote
    none, saying how to see why, when it has ended without; and otherwise its next step, as the guide says it, which says when an
    import or a reading did not finish. At the start (all three the same) a video with nothing on its way gets its next step at
    once, unless the finish her last yes started has ended without a hand-off already (`finishFailed`): that is said instead, as it
    is said of a finish waited for. Its file's name is never said. */
export function told(was, seen, now) {
  if (!now) return `${seen.facts.name} is not under way any more. Say "what's next?" to see the ones that are.`;
  if (now.next.done) return videoLines(now)[0];
  const on = (item) => (item.next.stage === "finish-running" ? "finish" : !COMING.includes(item.next.stage) ? "" : item.facts.drop ? "import" : item.next.stage === "making-copy" ? "copy" : item.next.stage === "joining" ? "join" : "reading");
  if (on(now) && on(now) === on(was)) return null;
  const { facts, next } = now;
  if (was.facts.drop && !facts.drop) return `${facts.name}: It is ready. ${next.text}`;
  if (on(was) === "reading" && facts.reading === "done") return `${facts.name}: ${next.text.startsWith(READ_IT) ? next.text : `${READ_IT} ${next.text}`}`;
  if (on(was) === "finish") {
    // A finish that wrote its hand-off has left its marker, while it waits for its late check (`checking`), or has changed the video's
    // hand-off, once it has ended: its first, or another revision of it.
    const wrote = Boolean(facts.checking) || (Boolean(facts.handoff) && (!was.facts.handoff || ["id", "revision", "at"].some((key) => facts.handoff[key] !== was.facts.handoff[key])));
    return `${facts.name}: ${wrote ? `Its hand-off is ready. ${next.text}` : FINISH_FAILED}`;
  }
  // A video with nothing on its way, whose finish ended without a hand-off before this look (a run that began and ended at once): that is
  // said in place of the step from before the finish, which would send her to say yes again as if nothing had been tried.
  if (!on(was) && facts.finishFailed === true) return `${facts.name}: ${FINISH_FAILED}`;
  return `${facts.name}: ${next.text}`;
}

/** What `guide tell` says of a video still on its way after TELL_MS: at the end of its last round (TELL_ROUNDS), or of a round that
    waited that long for a file in a drop folder to have a label (namedBySize). So, and its next step. It may have moved on meanwhile,
    from coming in to being imported, or from waiting for its reading to being read. */
export const stillLine = ({ facts, next }) => `${facts.name}: It is still on its way after ${TELL_MS / 60000} minutes. ${next.text}`;

/** What a round of `guide tell` before the last says of a video still on its way at its end: so, and its next step as the guide says it
    then, with the time left it gives (an import's, a reading's, the video for HyperFrames'), or that a reading is taking longer than
    usual. AGAIN comes after it. */
export const progressLine = ({ facts, next }) => `${facts.name}: Still on its way. ${next.text}`;

/** Whether `guide tell` knows a video only by the name its size gives it: a file in a drop folder with no label yet (no `aliases`, as
    apart reads them), still coming in, or in but not yet taken by the import. That name changes as the file grows, and once the
    import labels it, so no later round could find the video by it: a round goes on until the video has a label or an id. */
export const namedBySize = ({ facts }) => Boolean(facts.drop) && !facts.aliases.length;

/** The line for her chat after progressLine, at the end of round `round`: the command it runs next, in the background, as the next
    round. It names the video as the round last saw it (`seen`) by words the next round finds it by, whatever words found it in this
    one: its id, or in a drop folder its label, which stays one of its aliases in Episodes. Her chat runs the line as it is, and a
    label is the import's, read from a file, so the name is one word as her guards take one (studio.js WORD), which a shell reads back
    as it is, with nothing in it read as a command: in double quotes when it holds no ", $, backtick, backslash or line break, as
    every id and label Studio makes can be, those of Sallie's laptop too; else in single quotes when it holds no ' and no line break.
    A name that neither can hold gets no line (null): the round ends with progressLine alone, which her skill answers as a line with
    no For Claude line after it. */
export const AGAIN = (seen, round) => {
  const name = seen.facts.id || seen.facts.name;
  const word = !/["$`\\\r\n]/.test(name) ? `"${name}"` : !/['\r\n]/.test(name) ? `'${name}'` : null;
  return word === null ? null : `${FOR_CLAUDE}still on its way. Run this in the background next: guide ${word} tell ${round + 1}`;
};

// The guide's steps in BRIMM Ops, her note's rules for them, and the Finder words it says; then each video's one next
// step in her words, and the guide's lists. None of it needs a disk, a program or BRIMM Ops.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { OPS, OPS_APP, NOT_SET_UP, ZOOM_WORDS, dropWords, dropUnreadable, noteKindOf, opsNext, noteAfter, opsText } from "../guide.js";
import { AIRDROP, nextFor, ordered, findIn, overviewLines, videoLines, NOTHING_UNDER_WAY, NO_FIT, signatureOf, WAIT_MS, POLL_MS } from "../guide.js";
import { readyIn, roughIn, readingIn, readingLeftOf, READING_GRACE_S, READING_STEPS, apart, COMING } from "../guide.js";
import { APP_NOT_SET_UP, COPY_STEP, copyIn } from "../guide.js";
import { NOT_SET_UP as APP_SAYS } from "../app.js";
import { TELL_MS, TELL_POLL_MS, trailOf, follow, told, stillLine } from "../guide.js";
import { UPDATE_MS, TELL_ROUNDS, progressLine, AGAIN, FOR_CLAUDE, namedBySize } from "../guide.js";
import { WORK_COPY_STEP } from "../workcopy.js";
import { FOR_CLAUDE as KIT_FOR_CLAUDE } from "../reel-kit-commands.js";
import { guardDecision } from "../studio.js";
import { CHECKOUT, EDIT, NODE } from "./guard-cases.js";

const AT = "2026-10-25T12:00:00-05:00";
const LATER = "2026-10-26T09:00:00-05:00";
const HANDOFF = (over = {}) => ({ id: "e-20261020-3fa9c1", revision: 1, kind: "finished", emptyAt: null, at: Date.parse("2026-10-20T13:00:00-05:00"), file: "Talk.mp4", ...over });
const NOTE = (over = {}) => ({ kind: "episode", step: "taken", revision: 1, at: AT, ...over });
const OPS_TEXTS = {
  // The first take: the video waits in BRIMM Ops under "Waiting from Studio", with one button for what it needs (BRIMM Ops guide, "Taking it in BRIMM Ops").
  taken: 'Find the video under "Waiting from Studio" and press its button, such as "Add the episode and take the hand-off". For a video BRIMM Ops already holds, it is "Take the hand-off" or "Take revision N in place of revision M". Dropping the hand-off onto Episodes still works.',
  // A newer revision: BRIMM Ops' button names the revision of the hand-off and the one BRIMM Ops holds, which is the one her note holds.
  takenAgain: (revision, have) => `Find the video under "Waiting from Studio" and press "Take revision ${revision} in place of revision ${have}".`,
  // A newer revision of an episode whose note is already at the cascade, the last step: the Reels of a video her editor finished come later, as a newer
  // revision ("Hand off the Reels"), and no step is left to send her to BRIMM Ops' "Reels" card for them. Revision 2 in place of revision 1, in full.
  takenAgainLate: 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1". Then, on the "Reels" card, press "Write its post text" beside any Reel that has it.',
  online: ' Once Dropbox shows the episode\'s folder is up to date, Control-click it in Finder and choose "Make online-only".',
  sessionTaken: 'Find the session under "Waiting from Studio", press "Open it in the Principles library", then "Take the session".',
  sessionAgain: 'Find the new revision under "Waiting from Studio", press "Open it in the Principles library", then "Take the session".',
  kit: 'Press "Write what’s next" and read the "Brief". In "Before posting", pick a title, a thumbnail idea and a subject line. Approve and copy each piece.',
  posted: 'Upload it to YouTube Studio with the title, description and chapters. Then tick "Not posted yet" so it says "Posted".',
  live: 'Correct the form to what is live, then press "This is what is live".',
  // BRIMM Ops' Reels card lists the Reels BRIMM Video Studio handed off ("Reels from BRIMM Video Studio"), each with "Write its post text". OpusClip is no longer used
  // (Jason, 2 November 2026), and BRIMM Ops (since its page's version 10) stops writing "Clip to cut": the step sends her to neither.
  cascade: 'Press "Write what’s next". Approve and copy the newsletter section, then the Instagram pieces, then the LinkedIn posts. The ideas for YouTube are suggestions for YouTube Studio. If the "Reels" card lists "Reels from BRIMM Video Studio", press "Write its post text" beside each.',
  posttext: 'Press "Write what’s next", and pick the hook and the YouTube Short title. Approve and copy the caption, the Short\'s title and description, and the LinkedIn post.',
  postedShort: "Post it on Instagram, and as a YouTube Short.",
  checked: 'Check each principle marked "Check it", then press "Use in drafts".',
  // "the hand-off", not "the empty session revision": once the session's own hand-off is written, final/ holds that one in its place.
  withdrawn: 'Find the session under "Waiting from Studio", press "Open it in the Principles library", then "Withdraw the words and take the session". Then delete every backup you saved from "About" before now, and tell Jason.'
};

describe("the guide's constants and Finder words", () => {
  it("are the design's", () => {
    assert.equal(OPS_APP, "BRIMM Ops");
    assert.equal(NOT_SET_UP, "This Mac isn't set up for the guide yet: ask Jason.");
    assert.equal(dropWords({ drop: "Drop" }, "Sallie's laptop", "/Users/s"), "Dropbox › The BRIMM DB › BRIMM Video › Drop › Sallie's laptop");
    assert.equal(dropWords({}, "Sallie's laptop", "/Users/s"), "Dropbox › The BRIMM DB › BRIMM Video › Unedited Video › Sallie's laptop");
    // A Mac with a drop folder of its own says it in Finder's words (Phase 3, L1).
    assert.equal(dropWords({ drop: "Drop", dropPath: "/Users/s/BRIMM Video Work/Drop" }, "Mac Studio", "/Users/s"), "BRIMM Video Work › Drop, in your home folder");
    assert.equal(dropWords({ dropPath: "/Users/s/Library/CloudStorage/Dropbox-X/The BRIMM DB/In" }, "Mac Studio", "/Users/s"), "Dropbox › The BRIMM DB › In");
    assert.equal(ZOOM_WORDS, "Dropbox › The BRIMM DB › BRIMM VIDEO Transfer › Zoom Video Transfer");
  });
});

describe("BRIMM Ops' steps", () => {
  it("are the design's, by what the hand-off is", () => {
    assert.deepEqual(OPS, { episode: ["taken", "kit", "posted", "live", "cascade"], "short video": ["taken", "posttext", "posted"], session: ["taken", "checked"], withdrawal: ["withdrawn"] });
    assert.deepEqual(["finished", "raw", "short video", "session"].map(noteKindOf), ["episode", "episode", "short video", "session"]);
  });
  it("come next from her note: the first with none, the one after the step noted, taken again for a higher revision, none at the end", () => {
    const next = (step, again = false) => ({ step, again });
    for (const [handoff, note, want] of [
      [HANDOFF(), undefined, next("taken")],
      [HANDOFF({ kind: "short video" }), undefined, next("taken")],
      [HANDOFF({ kind: "session" }), undefined, next("taken")],
      [HANDOFF({ kind: "session", emptyAt: 1 }), undefined, next("withdrawn")],
      [HANDOFF(), NOTE({ step: "kit" }), next("posted")],
      [HANDOFF(), NOTE({ step: "cascade" }), null],
      [HANDOFF({ kind: "short video" }), NOTE({ kind: "short video", step: "posted" }), null],
      [HANDOFF({ kind: "session" }), NOTE({ kind: "session", step: "checked" }), null],
      [HANDOFF({ revision: 2 }), NOTE({ step: "kit" }), next("taken", true)],
      // Its kind changed: the note is set aside, and the steps start again for the new kind.
      [HANDOFF({ kind: "session" }), NOTE({ step: "cascade" }), next("taken")],
      [HANDOFF({ revision: 3 }), NOTE({ kind: "session", step: "checked", revision: 2 }), next("taken")],
      // A session after all: the withdrawal, whatever was noted, until it is noted at or after its empty revision.
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 2 }), NOTE({ step: "cascade" }), next("withdrawn")],
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 2 }), NOTE({ kind: "session", step: "checked", revision: 2 }), next("withdrawn")],
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 2 }), NOTE({ kind: "session", step: "withdrawn", revision: 2 }), null],
      [HANDOFF({ kind: "session", emptyAt: 3, revision: 3 }), NOTE({ kind: "session", step: "withdrawn", revision: 2 }), next("withdrawn")],
      // Its own hand-off (revision 3) written before the withdrawal was noted: still the withdrawal first.
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 3 }), NOTE({ step: "cascade" }), next("withdrawn")],
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 3 }), undefined, next("withdrawn")],
      // After the withdrawal, its own hand-off's steps. The page's withdrawal takes the session it was dropped with, so a noted
      // withdrawal counts as taken at its revision: the empty one's brings the new hand-off back as taken, again; its own, checked.
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 3 }), NOTE({ kind: "session", step: "withdrawn", revision: 2 }), next("taken", true)],
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 3 }), NOTE({ kind: "session", step: "withdrawn", revision: 3 }), next("checked")],
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 3 }), NOTE({ kind: "session", step: "checked", revision: 3 }), null]
    ]) assert.deepEqual(opsNext(handoff, note), want, JSON.stringify([handoff, note]));
  });
  it("notes a step: taken again keeps the steps after it as noted, at the new revision", () => {
    assert.deepEqual(noteAfter(HANDOFF(), undefined, "taken", AT), NOTE());
    assert.deepEqual(noteAfter(HANDOFF(), NOTE(), "kit", LATER), NOTE({ step: "kit", at: LATER }));
    assert.deepEqual(noteAfter(HANDOFF({ revision: 2 }), NOTE({ step: "kit" }), "taken", LATER), NOTE({ step: "kit", revision: 2, at: LATER }));
    assert.deepEqual(opsNext(HANDOFF({ revision: 2 }), noteAfter(HANDOFF({ revision: 2 }), NOTE({ step: "kit" }), "taken", LATER)), { step: "posted", again: false });
    assert.deepEqual(noteAfter(HANDOFF({ kind: "session" }), NOTE({ step: "cascade" }), "taken", LATER), { kind: "session", step: "taken", revision: 1, at: LATER });
    assert.deepEqual(noteAfter(HANDOFF({ kind: "session", emptyAt: 2, revision: 2 }), NOTE({ step: "cascade" }), "withdrawn", LATER), { kind: "session", step: "withdrawn", revision: 2, at: LATER });
    assert.deepEqual(noteAfter(HANDOFF({ kind: "session", emptyAt: 2, revision: 3 }), NOTE({ step: "cascade" }), "withdrawn", LATER), { kind: "session", step: "withdrawn", revision: 3, at: LATER });
    const own = HANDOFF({ kind: "session", emptyAt: 2, revision: 3 });
    const taken = noteAfter(own, NOTE({ kind: "session", step: "withdrawn", revision: 2 }), "taken", LATER);
    assert.deepEqual(taken, { kind: "session", step: "taken", revision: 3, at: LATER });
    assert.deepEqual(opsNext(own, taken), { step: "checked", again: false });
  });
  it("says each step in BRIMM Ops' own words", () => {
    const T = OPS_TEXTS;
    // `note` is her note on the hand-off. A hand-off taken again names the revision it holds beside its own: "Take revision 2 in place of revision 1";
    // and an episode whose note is already at the cascade, the last step, is sent on to BRIMM Ops' "Reels" card (below). A first take reads no note.
    for (const [handoff, step, again, want, note] of [
      [HANDOFF(), "taken", false, T.taken],
      [HANDOFF({ kind: "short video" }), "taken", false, T.taken],
      [HANDOFF({ kind: "raw" }), "taken", false, T.taken + T.online],
      // A first take is told nothing of a revision, though a note is given: one that does not count (it is for another kind of hand-off) holds one.
      [HANDOFF({ revision: 2 }), "taken", false, T.taken, NOTE({ kind: "session", step: "checked" })],
      [HANDOFF({ kind: "raw", revision: 2 }), "taken", false, T.taken + T.online, NOTE({ kind: "session", step: "checked" })],
      [HANDOFF({ revision: 2 }), "taken", true, T.takenAgain(2, 1), NOTE({ step: "kit" })],
      [HANDOFF({ revision: 4 }), "taken", true, T.takenAgain(4, 2), NOTE({ step: "posted", revision: 2 })],
      [HANDOFF({ kind: "short video", revision: 3 }), "taken", true, T.takenAgain(3, 1), NOTE({ kind: "short video", step: "posttext" })],
      [HANDOFF({ kind: "raw", revision: 2 }), "taken", true, T.takenAgain(2, 1) + T.online, NOTE({ step: "kit" })],
      [HANDOFF({ kind: "session" }), "taken", false, T.sessionTaken],
      // A session's words are the session form's, which is the same button for a new revision and a newer one: they name no revision.
      [HANDOFF({ kind: "session", revision: 2 }), "taken", true, T.sessionAgain, NOTE({ kind: "session", step: "checked" })],
      // A newer revision of an episode whose note is already at the cascade, the last step: the Reels of a video her editor finished come later, as a newer
      // revision, and no step is left to send her to BRIMM Ops' "Reels" card for them. The take sentence is followed by one for the card, and a raw
      // episode's online-only sentence still comes last.
      [HANDOFF({ revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1". Then, on the "Reels" card, press "Write its post text" beside any Reel that has it.', NOTE({ step: "cascade" })],
      [HANDOFF({ revision: 4 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 4 in place of revision 3". Then, on the "Reels" card, press "Write its post text" beside any Reel that has it.', NOTE({ step: "cascade", revision: 3 })],
      [HANDOFF({ kind: "raw", revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1". Then, on the "Reels" card, press "Write its post text" beside any Reel that has it. Once Dropbox shows the episode\'s folder is up to date, Control-click it in Finder and choose "Make online-only".', NOTE({ step: "cascade" })],
      // With her note before the cascade nothing changes: the cascade step, still to come, says it.
      [HANDOFF({ revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1".', NOTE({ step: "taken" })],
      [HANDOFF({ revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1".', NOTE({ step: "kit" })],
      [HANDOFF({ revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1".', NOTE({ step: "posted" })],
      [HANDOFF({ revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1".', NOTE({ step: "live" })],
      [HANDOFF({ kind: "raw", revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1". Once Dropbox shows the episode\'s folder is up to date, Control-click it in Finder and choose "Make online-only".', NOTE({ step: "live" })],
      // A short video and a session never have the sentence, whatever step the note holds; nor does a first take.
      [HANDOFF({ kind: "short video", revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1".', NOTE({ kind: "short video", step: "posted" })],
      [HANDOFF({ kind: "short video", revision: 2 }), "taken", true, 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1".', NOTE({ kind: "short video", step: "cascade" })],
      [HANDOFF({ kind: "session", revision: 2 }), "taken", true, 'Find the new revision under "Waiting from Studio", press "Open it in the Principles library", then "Take the session".', NOTE({ kind: "session", step: "checked" })],
      [HANDOFF({ kind: "session", revision: 2 }), "taken", true, 'Find the new revision under "Waiting from Studio", press "Open it in the Principles library", then "Take the session".', NOTE({ kind: "session", step: "cascade" })],
      [HANDOFF({ revision: 2 }), "taken", false, T.taken, NOTE({ step: "cascade" })],
      [HANDOFF(), "kit", false, T.kit],
      [HANDOFF(), "posted", false, T.posted],
      [HANDOFF(), "live", false, T.live],
      [HANDOFF(), "cascade", false, T.cascade],
      [HANDOFF({ kind: "short video" }), "posttext", false, T.posttext],
      [HANDOFF({ kind: "short video" }), "posted", false, T.postedShort],
      [HANDOFF({ kind: "session" }), "checked", false, T.checked],
      [HANDOFF({ kind: "session", emptyAt: 1 }), "withdrawn", false, T.withdrawn],
      [HANDOFF({ kind: "session", emptyAt: 2, revision: 3 }), "withdrawn", false, T.withdrawn]
    ]) assert.equal(opsText(handoff, step, again, note), want, `${handoff.kind} ${step} ${again} ${note && `${note.kind} ${note.step} ${note.revision}`}`);
  });
  it("sends her to OpusClip in no step, and to no \"Clip to cut\" or \"New short video from a clip\": Reels are made in HyperFrames and handed off (Jason, 2 November 2026)", () => {
    for (const [handoff, steps] of [[HANDOFF(), OPS.episode], [HANDOFF({ kind: "raw" }), OPS.episode], [HANDOFF({ kind: "short video" }), OPS["short video"]], [HANDOFF({ kind: "session" }), OPS.session], [HANDOFF({ kind: "session", emptyAt: 1 }), OPS.withdrawal]]) {
      for (const step of steps) for (const again of [false, true]) assert.doesNotMatch(opsText(handoff, step, again, NOTE({ step: "cascade" })), /OpusClip|Clip to cut|from a clip/i, `${handoff.kind} ${step} ${again}`);
    }
  });
});

const BASE = { name: "Pricing talk (3fa9c1)", id: "e-20261020-3fa9c1", aliases: [], at: 0, mac: "", drop: null, conflicted: false, kind: "finished", waiting: false, heldAsSession: false, elsewhere: false, readingsOff: false, reading: "done", readsAt: "", roughAt: "", offersAnswered: true, v2: true, app: true, placeholder: false, editedInFinalCut: false, finishRunning: false, session: null, handoff: null, source: null };
const NONE = { version: 1, handoffs: {}, finished: {} };
const NOW = Date.parse("2026-10-25T12:00:00-05:00");
const DROP = (over) => ({ kind: null, drop: { here: true, state: "arriving", step: "", left: null, total: null, readyAt: "", ...over } });
const SESSION = (over) => ({ kind: "session", session: { choice: "asked", teachingsOn: true, undecided: 0, emptyOwed: false, ...over } });
const RAW = (over) => ({ kind: "raw", ...over });
/** A raw video on the HyperFrames way (plan PR 10): the record picks the way, as finish's does (edit.js finishWay). Its way is "unopened" until
    a project is in use here, then "hyperframes". A raw video with no `way`, or on the Final Cut way, keeps the Final Cut stages. */
const APP = (over) => ({ kind: "raw", way: "unopened", ...over });
/** The main project in use, here: whether the app opened it, the time of the last turn in the app's history in words, and whether it
    has an export that began after its last change. */
const PROJECT = (over) => ({ opened: true, last: "", exported: false, ...over });
const CLIP = (over) => ({ kind: "short video", way: "clip", ...over });
const shown = (n) => (n.done ? { done: true } : { stage: n.stage, text: n.text });
const OFF = "Its teachings cannot be read on this Mac now: ask Jason, or choose the transcript only.";
/** What `app` says on a Mac whose settings have the app off, which the guide says in its place (plan PR 17). */
const APP_OFF = "This Mac isn't set up for HyperFrames yet: ask Jason.";
/** The one line her words keep of Final Cut: for an episode edited there before (allow-listed, F8). */
const FROM_FINAL_CUT = 'It was edited in Final Cut before. Studio doesn\'t use Final Cut now: say "open it in HyperFrames" to edit it there, from the recording.';
const V1 = "Its hand-off is written once this Mac hands off version 2: ask Jason.";
/** What a video says that the gate holds as a session, though its kind is a raw video's, a clip's or a finished video's (a Dropbox conflict or a
    hand edit leaves one): how to clear the mark (plan PR 10, review I2). */
const MARK = 'It is held as a client or group session. If it is not one, say "clear the session mark".';
const STAGE_ROWS = [
  [DROP(), "arriving", 'It is coming into your drop folder. Wait for the "Ready" notice.'],
  [{ ...DROP({ here: false }), mac: "Mac Studio" }, "arriving", 'It is in the drop folder of the Mac Studio. Wait for the "Ready" notice on that Mac.'],
  [DROP({ state: "importing", step: "Writing the transcript", left: 180, total: 360 }), "importing", 'It is being imported, at writing the transcript, about 6 minutes left in all. Wait for the "Ready" notice.'],
  [DROP({ state: "importing", step: "Writing the transcript", left: 180 }), "importing", 'It is being imported, at writing the transcript, about 3 minutes left of this step. Wait for the "Ready" notice.'],
  [{ ...DROP({ here: false, state: "importing", step: "Writing the transcript" }), mac: "Mac Studio" }, "importing", 'It is being imported on the Mac Studio, at writing the transcript. Wait for the "Ready" notice on that Mac.'],
  [DROP({ state: "importing", step: "Writing the transcript", left: 180, total: 360, readyAt: "15:06" }), "importing", 'It is being imported, at writing the transcript, about 6 minutes left in all. Ready about 15:06. Wait for the "Ready" notice.'],
  [DROP({ state: "importing", step: "Filing", left: 120, readyAt: "15:02" }), "importing", 'It is being imported, at filing, about 2 minutes left of this step. Ready about 15:02. Wait for the "Ready" notice.'],
  [DROP({ state: "retry" }), "retry", 'Its import did not finish. Say "try it again".'],
  [{ ...DROP({ here: false, state: "retry" }), mac: "Sallie's laptop" }, "retry", "Its import did not finish on Sallie's laptop. Say \"try it again\" on that Mac."],
  [DROP({ state: "zoom" }), "zoom", "It is a Zoom download, and those go in Dropbox › The BRIMM DB › BRIMM VIDEO Transfer › Zoom Video Transfer. Move it there in Finder."],
  // Not in the plan's rows: a Zoom download in the other Mac's drop folder, and an import whose step is not known yet.
  [{ ...DROP({ here: false, state: "zoom" }), mac: "Mac Studio" }, "zoom", "It is a Zoom download on the Mac Studio. Those go in Dropbox › The BRIMM DB › BRIMM VIDEO Transfer › Zoom Video Transfer. Move it there in Finder on that Mac."],
  [DROP({ state: "importing" }), "importing", 'It is being imported. Wait for the "Ready" notice.'],
  // A step that opens with Claude's name keeps its capital mid-sentence, as unedited.js clause() keeps it.
  [DROP({ state: "importing", step: "Claude's notes" }), "importing", 'It is being imported, at Claude\'s notes. Wait for the "Ready" notice.'],
  [{ conflicted: true }, "conflicted", 'Dropbox kept two copies of a change to it. Say "sort out the conflict".'],
  [{ kind: null, waiting: true }, "waiting", 'It is waiting for your answer. Say "what\'s waiting?" to see its card.'],
  [{ kind: null, waiting: true, elsewhere: true, mac: "Mac Studio" }, "answering-elsewhere", "It is being answered on the Mac Studio. Carry on there."],
  [{ heldAsSession: true }, "held-session", 'One of its other versions is a client or group session. Say "it was a session after all" for this one too.'],
  [{ elsewhere: true, mac: "Mac Studio", reading: "running" }, "open-elsewhere", "It is open on the Mac Studio. Carry on there."],
  // Phase 3, L2: a video kept on another Mac (its record's `local`) is changed only there.
  [{ onOtherMac: true, mac: "Mac Studio", reading: "running" }, "on-other-mac", "It is on the Mac Studio. Carry on there."],
  [{ readingsOff: true, reading: "none" }, "readings-off", "Readings are off on this Mac: ask Jason."],
  [{ reading: "running" }, "reading", 'Claude is reading it. A notice comes when it is done; then say "what did Claude find?".'],
  [{ reading: "none" }, "reading", 'Claude is reading it. A notice comes when it is done; then say "what did Claude find?".'],
  // While Claude reads it (edit.js guideReading): the time left, from when its run first asked Claude (reading.js askedAt) and this Mac's speed;
  // once it is well past its usual time, that it is taking longer than usual; and no time while either is not known.
  [{ reading: "running", readingLeft: 180, readingOver: false }, "reading", 'Claude is reading it, about 3 minutes left. A notice comes when it is done; then say "what did Claude find?".'],
  [{ reading: "running", readingLeft: 20, readingOver: false }, "reading", 'Claude is reading it, less than a minute left. A notice comes when it is done; then say "what did Claude find?".'],
  [RAW({ reading: "running", readingLeft: 252, readingOver: false }), "reading", 'Claude is reading it, about 4 minutes left. A notice comes when it is done; then say "what did Claude find?".'],
  [{ reading: "running", readingLeft: null, readingOver: true }, "reading", 'Claude is reading it, and it is taking longer than usual. A notice comes when it is done; then say "what did Claude find?".'],
  [{ reading: "running", readingLeft: null, readingOver: false }, "reading", 'Claude is reading it. A notice comes when it is done; then say "what did Claude find?".'],
  [RAW({ reading: "later", readsAt: "10:58" }), "reading-later", "Claude starts reading it about 10:58, once the import has checked its copies. A notice comes when it is done."],
  [RAW({ reading: "later", readsAt: "10:58", roughAt: "11:15" }), "reading-later", "Claude starts reading it about 10:58, once the import has checked its copies. Its rough cut is ready about 11:15. A notice comes when it is done."],
  [{ reading: "failed" }, "reading-failed", 'Claude\'s reading of it did not finish. Say "how far is it?" to see why.'],
  [{ offersAnswered: false }, "spellings", 'Claude has read it. Say "what did Claude find?", then answer the spellings card.'],
  [{ v2: false }, "waits-v2", V1],
  // A finished video's hand-off is written when its spellings are answered; an iPhone clip's is not (plan PR 7, F5): it is edited in
  // HyperFrames and exported, or handed off as it is, and on a Mac that hands off version 1 it waits for version 2.
  [{ kind: "finished" }, "handoff-owed", 'Its hand-off is not written yet. Say "show me the spellings" and answer them again.'],
  [{ kind: "short video" }, "clip-next", 'Open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Or say "hand it off" to hand it off as it is.'],
  // Review, minor 2: a clip opened in HyperFrames and exported is handed off in version 1 too, so only handing it off as it is waits for
  // version 2 on a Mac that hands off version 1; and the offer of HyperFrames is left out where this Mac's settings have the app off.
  [{ kind: "short video", v2: false }, "clip-next", 'Open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Handing it off as it is waits until this Mac hands off version 2: ask Jason.'],
  [{ kind: "short video", app: false }, "clip-next", 'Say "hand it off" to hand it off as it is.'],
  [{ kind: "short video", app: false, v2: false }, "waits-v2", V1],
  [RAW({ finishRunning: true, placeholder: true }), "finish-running", "Its finish is running. The panel shows how far it is."],
  [RAW({ placeholder: true }), "name", 'It needs its name before it is finished. Say "call it", then the name.'],
  [RAW(), "open-app", 'Say "open it in HyperFrames" to edit it there.'],
  [APP({ editedInFinalCut: true }), "open-app", FROM_FINAL_CUT],
  [APP({ editedInFinalCut: true, way: "hyperframes" }), "open-app", 'Say "open it in HyperFrames" to edit it there.'],
  [SESSION({ choice: null }), "session-choice", "Choose what you want from it: its teachings, or the transcript only."],
  [SESSION({ choice: null, teachingsOn: false }), "session-off", OFF],
  [SESSION({ emptyOwed: true }), "session-empty-owed", 'Say "it was a session after all" again: its empty revision for BRIMM Ops is still to be written.'],
  [{ ...SESSION(), elsewhere: true, mac: "Mac Studio" }, "open-elsewhere", "It is open on the Mac Studio. Carry on there."],
  [{ ...SESSION({ choice: null }), onOtherMac: true, mac: "Mac Studio" }, "on-other-mac", "It is on the Mac Studio. Carry on there."],
  [{ ...SESSION(), reading: "running" }, "session-reading", 'Claude is reading its teachings. A notice comes when it is done; then say "what did Claude find?".'],
  // A session's reading is not timed: its words stay as they are, whatever time is given.
  [{ ...SESSION(), reading: "running", readingLeft: 180, readingOver: false }, "session-reading", 'Claude is reading its teachings. A notice comes when it is done; then say "what did Claude find?".'],
  [{ ...SESSION({ teachingsOn: false }), reading: "none" }, "session-off", OFF],
  [{ ...SESSION(), reading: "failed" }, "reading-failed", 'Claude\'s reading of it did not finish. Say "how far is it?" to see why.'],
  [SESSION({ undecided: 3 }), "session-decide", 'Keep, drop or change each of its principles and Reel ideas. Say "show me the principles".'],
  [SESSION(), "session-done", 'Every item is decided. Say "done" to write its hand-off.'],
  [{ ...SESSION(), v2: false }, "waits-v2", V1],
  // The HyperFrames way (plan PR 10). What comes first is as it was: the reading, the spellings, the name.
  [APP({ reading: "running", copy: { left: 90, usual: null } }), "reading", 'Claude is reading it. A notice comes when it is done; then say "what did Claude find?".'],
  [APP({ offersAnswered: false, copy: { left: 90, usual: null } }), "spellings", 'Claude has read it. Say "what did Claude find?", then answer the spellings card.'],
  [APP({ placeholder: true, copy: { left: 90, usual: null } }), "name", 'It needs its name before it is finished. Say "call it", then the name.'],
  // The video for HyperFrames being made: how long is left when the panel says, else how long it usually takes, else no time.
  [APP({ copy: { left: 180, usual: 240 } }), "making-copy", 'The video for HyperFrames is being made, about 3 minutes left. Say "open it in HyperFrames" when it is done.'],
  [APP({ copy: { left: 20, usual: null } }), "making-copy", 'The video for HyperFrames is being made, less than a minute left. Say "open it in HyperFrames" when it is done.'],
  [APP({ copy: { left: null, usual: 240 } }), "making-copy", 'The video for HyperFrames is being made. It usually takes about 4 minutes. Say "open it in HyperFrames" when it is done.'],
  [APP({ copy: { left: null, usual: null } }), "making-copy", 'The video for HyperFrames is being made. Say "open it in HyperFrames" when it is done.'],
  // While it waits for Dropbox's late check (plan R1a): when it will be ready, with the wait in it; or only when the check is made, while no speed is known.
  [APP({ copy: { left: null, usual: null, wait: { checkAt: "17:15", readyAt: "17:26", inSeconds: 660 } } }), "making-copy", 'The video for HyperFrames is being made. It is ready about 17:26, in 11 minutes, after Dropbox has checked its copies at 17:15. Say "open it in HyperFrames" when it is done.'],
  [CLIP({ copy: { left: null, usual: 240, wait: { checkAt: "17:15", readyAt: "17:26", inSeconds: 660 } } }), "making-copy", 'The video for HyperFrames is being made. It is ready about 17:26, in 11 minutes, after Dropbox has checked its copies at 17:15. Say "open it in HyperFrames" when it is done.'],
  [APP({ copy: { left: null, usual: null, wait: { checkAt: "17:15", readyAt: "", inSeconds: null } } }), "making-copy", 'The video for HyperFrames is being made. Dropbox checks its copies at 17:15 first. Say "open it in HyperFrames" when it is done.'],
  [APP({ copy: { left: 90, usual: null, wait: { checkAt: "17:15", readyAt: "17:26", inSeconds: 660 } } }), "making-copy", 'The video for HyperFrames is being made, about 2 minutes left. Say "open it in HyperFrames" when it is done.'],
  [CLIP({ copy: { left: 120, usual: null } }), "making-copy", 'The video for HyperFrames is being made, about 2 minutes left. Say "open it in HyperFrames" when it is done.'],
  // Phase 3, L7: a video kept on this Mac opens by itself once its video is made, so the step says so; one from before the switch is told as it was.
  [APP({ local: true, copy: { left: 180, usual: 240 } }), "making-copy", 'The video for HyperFrames is being made, about 3 minutes left. Say "open it in HyperFrames": it opens by itself when it is ready.'],
  [APP({ local: true, copy: { left: null, usual: 240 } }), "making-copy", 'The video for HyperFrames is being made. It usually takes about 4 minutes. Say "open it in HyperFrames": it opens by itself when it is ready.'],
  [APP({ local: true, copy: { left: null, usual: null } }), "making-copy", 'The video for HyperFrames is being made. Say "open it in HyperFrames": it opens by itself when it is ready.'],
  [APP({ local: true, copy: { left: null, usual: null, opening: true } }), "making-copy", "It opens in HyperFrames by itself in a moment."],
  [CLIP({ local: true, copy: { left: 120, usual: null } }), "making-copy", 'The video for HyperFrames is being made, about 2 minutes left. Say "open it in HyperFrames": it opens by itself when it is ready.'],
  [APP({ local: false, copy: { left: 180, usual: 240 } }), "making-copy", 'The video for HyperFrames is being made, about 3 minutes left. Say "open it in HyperFrames" when it is done.'],
  // On a Mac whose settings have the app off nothing opens a project, so a clip is not told to open one.
  [CLIP({ copy: { left: null, usual: null }, app: false, v2: false }), "waits-v2", V1],
  [APP({ way: "hyperframes", project: PROJECT(), elsewhere: true, mac: "Mac Studio" }), "open-elsewhere", "It is open on the Mac Studio. Carry on there."],
  // Open it: no project and no copy at work, or a project the app never opened.
  [APP(), "open-app", 'Say "open it in HyperFrames" to edit it there.'],
  [APP({ way: "hyperframes" }), "open-app", 'Say "open it in HyperFrames" to edit it there.'],
  [APP({ way: "hyperframes", project: PROJECT({ opened: false }) }), "open-app", 'Say "open it in HyperFrames" to edit it there.'],
  [APP({ way: "hyperframes", project: PROJECT({ opened: false }), copy: { left: 30, usual: null } }), "open-app", 'Say "open it in HyperFrames" to edit it there.'],
  // On a Mac whose settings have the app off nothing opens a project: `app` says this Mac isn't set up, whatever state the project is in, so the guide says
  // that where it would say to open it, or that its video is being made (plan PR 17; the review of PR 10, M2). The reading, the spellings, the name, the other
  // Mac's claim and a finish at work come first, as they did; a project here that the app opened is in HyperFrames, and an export is an export.
  [APP({ app: false }), "app-off", APP_OFF],
  [APP({ way: "hyperframes", app: false }), "app-off", APP_OFF],
  [APP({ way: "hyperframes", app: false, project: PROJECT({ opened: false }) }), "app-off", APP_OFF],
  [APP({ way: "hyperframes", app: false, copy: { left: 180, usual: 240 } }), "app-off", APP_OFF],
  [CLIP({ way: "hyperframes", app: false }), "app-off", APP_OFF],
  [APP({ app: false, reading: "running" }), "reading", 'Claude is reading it. A notice comes when it is done; then say "what did Claude find?".'],
  [APP({ app: false, offersAnswered: false }), "spellings", 'Claude has read it. Say "what did Claude find?", then answer the spellings card.'],
  [APP({ app: false, placeholder: true }), "name", 'It needs its name before it is finished. Say "call it", then the name.'],
  [APP({ way: "hyperframes", app: false, elsewhere: true, mac: "Mac Studio" }), "open-elsewhere", "It is open on the Mac Studio. Carry on there."],
  [APP({ way: "hyperframes", app: false, finishRunning: true }), "finish-running", "Its finish is running. The panel shows how far it is."],
  [APP({ way: "hyperframes", app: false, project: PROJECT({ last: "today at 3:41 pm" }) }), "in-app", 'Edit it in HyperFrames. Your last request there was today at 3:41 pm. When you are done, export it on This Mac, as MP4, then say "hand it off".'],
  [APP({ way: "hyperframes", app: false, project: PROJECT({ exported: true }) }), "exported", 'You have exported it. Say "hand it off" and I will check what you exported.'],
  // In HyperFrames: the time of the last turn in the app's history when there is one.
  [APP({ way: "hyperframes", project: PROJECT({ last: "today at 3:41 pm" }) }), "in-app", 'Edit it in HyperFrames. Your last request there was today at 3:41 pm. When you are done, export it on This Mac, as MP4, then say "hand it off".'],
  [APP({ way: "hyperframes", project: PROJECT({ last: "yesterday at 3:41 pm" }) }), "in-app", 'Edit it in HyperFrames. Your last request there was yesterday at 3:41 pm. When you are done, export it on This Mac, as MP4, then say "hand it off".'],
  [APP({ way: "hyperframes", project: PROJECT({ last: "on Tuesday 13 October at 3:41 pm" }) }), "in-app", 'Edit it in HyperFrames. Your last request there was on Tuesday 13 October at 3:41 pm. When you are done, export it on This Mac, as MP4, then say "hand it off".'],
  [APP({ way: "hyperframes", project: PROJECT() }), "in-app", 'Edit it in HyperFrames. When you are done, export it on This Mac, as MP4, then say "hand it off".'],
  [APP({ way: "hyperframes", project: PROJECT(), copy: { left: 30, usual: null } }), "in-app", 'Edit it in HyperFrames. When you are done, export it on This Mac, as MP4, then say "hand it off".'],
  // Exported: before in-app, whether or not the record lists a time the app opened it.
  [APP({ way: "hyperframes", project: PROJECT({ exported: true, last: "today at 3:41 pm" }) }), "exported", 'You have exported it. Say "hand it off" and I will check what you exported.'],
  [APP({ way: "hyperframes", project: PROJECT({ opened: false, exported: true }) }), "exported", 'You have exported it. Say "hand it off" and I will check what you exported.'],
  // An iPhone clip: in HyperFrames only once the app has opened its project; before, the offer of PR 7's F5 stands.
  [CLIP({ way: "hyperframes", project: PROJECT({ last: "today at 3:41 pm" }) }), "in-app", 'Edit it in HyperFrames. Your last request there was today at 3:41 pm. When you are done, export it on This Mac, as MP4, then say "hand it off".'],
  [CLIP({ way: "hyperframes", project: PROJECT({ exported: true }) }), "exported", 'You have exported it. Say "hand it off" and I will check what you exported.'],
  [CLIP({ project: PROJECT({ opened: false }) }), "clip-next", 'Open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Or say "hand it off" to hand it off as it is.'],
  // With its video being made again beside the project (a video at work beside a project here is not the main video's: a Reel's holds the same lock), it is offered
  // the same, as a raw video in the same state is told to open it, and not that its video is being made (plan PR 17; the review of PR 10, M3).
  [CLIP({ project: PROJECT({ opened: false }), copy: { left: 120, usual: null } }), "clip-next", 'Open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Or say "hand it off" to hand it off as it is.'],
  [CLIP({ project: PROJECT({ opened: false }), copy: { left: null, usual: 240 }, v2: false }), "clip-next", 'Open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Handing it off as it is waits until this Mac hands off version 2: ask Jason.'],
  [CLIP({ v2: false }), "clip-next", 'Open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Handing it off as it is waits until this Mac hands off version 2: ask Jason.'],
  [CLIP({ app: false, v2: false }), "waits-v2", V1],
  // A finish at work is said of an iPhone clip too, since it is finished from its export now.
  [CLIP({ finishRunning: true }), "finish-running", "Its finish is running. The panel shows how far it is."],
  [CLIP({ way: "hyperframes", project: PROJECT({ exported: true }), finishRunning: true }), "finish-running", "Its finish is running. The panel shows how far it is."],
  [APP({ way: "hyperframes", project: PROJECT({ exported: true }), finishRunning: true }), "finish-running", "Its finish is running. The panel shows how far it is."],
  // A video the gate holds as a session, though its kind is not one: it is told how to clear the mark, and nothing of HyperFrames or Final Cut,
  // whatever else the facts hold (plan PR 10, review I2).
  [RAW({ gated: true }), "session-mark", MARK],
  [CLIP({ gated: true }), "session-mark", MARK],
  [{ kind: "finished", gated: true }, "session-mark", MARK],
  [{ kind: "finished", gated: true, v2: false }, "session-mark", MARK],
  [RAW({ gated: true, editedInFinalCut: true }), "session-mark", MARK],
  [APP({ gated: true }), "session-mark", MARK],
  [APP({ gated: true, way: "hyperframes", project: PROJECT({ exported: true, last: "today at 3:41 pm" }) }), "session-mark", MARK],
  [APP({ gated: true, copy: { left: 90, usual: 120 } }), "session-mark", MARK],
  [CLIP({ gated: true, way: "hyperframes", project: PROJECT() }), "session-mark", MARK],
  [RAW({ gated: true, reading: "running" }), "session-mark", MARK],
  [RAW({ gated: true, reading: "failed" }), "session-mark", MARK],
  [RAW({ gated: true, offersAnswered: false }), "session-mark", MARK],
  [RAW({ gated: true, placeholder: true }), "session-mark", MARK],
  // A finished video whose hand-off is written, with a Reel exported from HyperFrames that the hand-off does not hold (plan PR 16): it comes ahead
  // of BRIMM Ops' steps, names the Reels together, and is a finish at work's when one runs.
  [{ handoff: HANDOFF(), reelsExported: [2] }, "reels-exported", 'You have exported Reel 2 from HyperFrames. Say "hand off the Reels" to add it to the hand-off.'],
  [{ handoff: HANDOFF(), reelsExported: [1, 3] }, "reels-exported", 'You have exported Reel 1 and Reel 3 from HyperFrames. Say "hand off the Reels" to add them to the hand-off.'],
  [{ handoff: HANDOFF(), reelsExported: [1, 2, 3] }, "reels-exported", 'You have exported Reel 1, Reel 2 and Reel 3 from HyperFrames. Say "hand off the Reels" to add them to the hand-off.'],
  [{ handoff: HANDOFF(), reelsExported: [2], finishRunning: true }, "finish-running", "Its finish is running. The panel shows how far it is."],
];
const OPS_HANDOFF = { id: "e-20261020-3fa9c1", revision: 1, kind: "finished", emptyAt: null, at: Date.parse("2026-10-20T13:00:00-05:00"), file: "Talk.mp4" };

describe("the next step for a video", () => {
  it("is the one its stage gives, in her words", () => {
    for (const [over, stage, text] of STAGE_ROWS) assert.deepEqual(shown(nextFor({ ...BASE, ...over }, NONE, NOW)), { stage, text }, JSON.stringify(over));
  });
  it("is a BRIMM Ops step once its hand-off is written, with the step after it", () => {
    const n = nextFor({ ...BASE, handoff: OPS_HANDOFF }, NONE, NOW);
    assert.deepEqual(n, { done: false, stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.taken}`, step: "taken", after: OPS_TEXTS.kit });
    const last = nextFor({ ...BASE, handoff: OPS_HANDOFF }, { ...NONE, handoffs: { [OPS_HANDOFF.id]: { kind: "episode", step: "live", revision: 1, at: "2026-10-24T09:00:00-05:00" } } }, NOW);
    assert.deepEqual([last.step, last.after], ["cascade", ""]);
    // Not in the plan's test: the page's step is hers on this Mac too, while the video is open on the other one.
    assert.equal(nextFor({ ...BASE, elsewhere: true, mac: "Mac Studio", handoff: OPS_HANDOFF }, NONE, NOW).stage, "ops");
  });
  it("is, for a newer revision than her note holds, the page's button for it, which names both revisions", () => {
    const held = (kind, revision) => ({ ...NONE, handoffs: { [OPS_HANDOFF.id]: { kind, step: "kit", revision, at: "2026-10-24T09:00:00-05:00" } } });
    const n = nextFor({ ...BASE, handoff: { ...OPS_HANDOFF, revision: 3 } }, held("episode", 2), NOW);
    assert.deepEqual(n, { done: false, stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.takenAgain(3, 2)}`, step: "taken", after: OPS_TEXTS.posted });
    // A note for another kind of hand-off does not count: it is a first take, whatever revision that note holds.
    const first = nextFor({ ...BASE, handoff: { ...OPS_HANDOFF, revision: 3 } }, held("short video", 2), NOW);
    assert.deepEqual([first.step, first.text], ["taken", `In BRIMM Ops: ${OPS_TEXTS.taken}`]);
  });
  it("is, for a newer revision of an episode whose note is at the cascade, the page's button for it and a sentence for the \"Reels\" card, and leaves nothing under way once it is noted", () => {
    const held = (step, revision, kind = "episode") => ({ ...NONE, handoffs: { [OPS_HANDOFF.id]: { kind, step, revision, at: "2026-10-24T09:00:00-05:00" } } });
    const newer = { ...OPS_HANDOFF, revision: 2 };
    const LATE = 'Find the video under "Waiting from Studio" and press "Take revision 2 in place of revision 1". Then, on the "Reels" card, press "Write its post text" beside any Reel that has it.';
    // The Reels of a video her editor finished come later, as a newer revision, once every step is noted: the words of the take go on to the card.
    const late = nextFor({ ...BASE, handoff: newer }, held("cascade", 1), NOW);
    assert.deepEqual(late, { done: false, stage: "ops", text: `In BRIMM Ops: ${LATE}`, step: "taken", after: "" });
    assert.equal(LATE, OPS_TEXTS.takenAgainLate);
    assert.deepEqual(videoLines({ facts: BASE, next: late }), [`${BASE.name}: ${late.text}`, "Then: that is the last step.", "Step: taken"]);
    // Noted as `guide … done taken` notes it, the take is the last step: the note stays at the cascade, at revision 2, and nothing is left under way.
    const taken = { ...NONE, handoffs: { [newer.id]: noteAfter(newer, held("cascade", 1).handoffs[newer.id], "taken", LATER) } };
    assert.deepEqual(taken.handoffs[newer.id], { kind: "episode", step: "cascade", revision: 2, at: LATER });
    assert.deepEqual(nextFor({ ...BASE, handoff: newer }, taken, NOW), { done: true });
    const listed = (notes) => ({ facts: { ...BASE, handoff: newer }, next: nextFor({ ...BASE, handoff: newer }, notes, NOW), folder: null, record: null });
    assert.deepEqual(overviewLines({ drop: "D", items: [listed(held("cascade", 1))], old: 0 }), ["Your drop folder: D", "Under way:", `  ${BASE.name}: ${late.text}`]);
    assert.deepEqual(overviewLines({ drop: "D", items: [listed(taken)], old: 0 }), ["Your drop folder: D", NOTHING_UNDER_WAY]);
    // A raw episode's online-only words still come last.
    const raw = nextFor({ ...BASE, ...RAW(), handoff: { ...newer, kind: "raw" } }, held("cascade", 1), NOW);
    assert.deepEqual(raw, { done: false, stage: "ops", text: `In BRIMM Ops: ${LATE}${OPS_TEXTS.online}`, step: "taken", after: "" });
    // With her note before the cascade it is the page's button alone: the cascade step, still to come, says what to do with the Reels.
    for (const [step, after] of [["taken", OPS_TEXTS.kit], ["kit", OPS_TEXTS.posted], ["posted", OPS_TEXTS.live], ["live", OPS_TEXTS.cascade]]) {
      assert.deepEqual(nextFor({ ...BASE, handoff: newer }, held(step, 1), NOW), { done: false, stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.takenAgain(2, 1)}`, step: "taken", after }, step);
    }
    assert.ok(OPS_TEXTS.cascade.endsWith('If the "Reels" card lists "Reels from BRIMM Video Studio", press "Write its post text" beside each.'));
    // A short video's and a session's newer revision never has it, though their notes are at their own last step.
    const clip = nextFor({ ...BASE, ...CLIP(), handoff: { ...newer, kind: "short video" } }, held("posted", 1, "short video"), NOW);
    assert.deepEqual([clip.step, clip.text, clip.after], ["taken", `In BRIMM Ops: ${OPS_TEXTS.takenAgain(2, 1)}`, ""]);
    const session = nextFor({ ...BASE, ...SESSION(), handoff: { ...newer, kind: "session" } }, held("checked", 1, "session"), NOW);
    assert.deepEqual([session.step, session.text, session.after], ["taken", `In BRIMM Ops: ${OPS_TEXTS.sessionAgain}`, ""]);
  });
  it("is none for a video that is done: transcript only, finished by her word, every step noted, or a hand-off 60 days old", () => {
    const sixty = OPS_HANDOFF.at + 60 * 86400000;
    for (const [over, notes, now] of [
      [SESSION({ choice: "transcript only" }), NONE, NOW],
      [{ offersAnswered: false }, { ...NONE, finished: { [BASE.id]: "2026-10-24T09:00:00-05:00" } }, NOW],
      [{ handoff: OPS_HANDOFF }, { ...NONE, handoffs: { [OPS_HANDOFF.id]: { kind: "episode", step: "cascade", revision: 1, at: "2026-10-24T09:00:00-05:00" } } }, NOW],
      [{ handoff: OPS_HANDOFF }, NONE, sixty + 1]
    ]) assert.deepEqual(nextFor({ ...BASE, ...over }, notes, now), { done: true }, JSON.stringify(over));
    assert.equal(nextFor({ ...BASE, handoff: OPS_HANDOFF }, NONE, sixty).done, false);
  });
  it("is a step that nothing noted can skip, though she said the video was finished: a conflict, her answer, a version held as a session, a session's empty revision, its withdrawal", () => {
    const FINISHED = { ...NONE, finished: { [BASE.id]: "2026-10-24T09:00:00-05:00" } };
    const EMPTY = { ...OPS_HANDOFF, revision: 2, kind: "session", emptyAt: 2, file: "" };
    const WITHDRAW = { stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.withdrawn}` };
    for (const [over, want] of [
      [{ conflicted: true }, { stage: "conflicted", text: 'Dropbox kept two copies of a change to it. Say "sort out the conflict".' }],
      [{ kind: null, waiting: true }, { stage: "waiting", text: 'It is waiting for your answer. Say "what\'s waiting?" to see its card.' }],
      [{ kind: null, waiting: true, elsewhere: true, mac: "Mac Studio" }, { stage: "answering-elsewhere", text: "It is being answered on the Mac Studio. Carry on there." }],
      [{ heldAsSession: true }, { stage: "held-session", text: 'One of its other versions is a client or group session. Say "it was a session after all" for this one too.' }],
      [SESSION({ emptyOwed: true }), { stage: "session-empty-owed", text: 'Say "it was a session after all" again: its empty revision for BRIMM Ops is still to be written.' }],
      [{ ...SESSION(), handoff: EMPTY }, WITHDRAW],
      [{ ...SESSION({ choice: "transcript only" }), handoff: { ...EMPTY, revision: 3 } }, WITHDRAW]
    ]) assert.deepEqual(shown(nextFor({ ...BASE, ...over }, FINISHED, NOW)), want, JSON.stringify(over));
    // Once the withdrawal is noted, her word that the video is finished holds again, as it does for any other step.
    const withdrawn = { ...FINISHED, handoffs: { [EMPTY.id]: { kind: "session", step: "withdrawn", revision: 2, at: "2026-10-24T10:00:00-05:00" } } };
    assert.deepEqual(nextFor({ ...BASE, ...SESSION({ choice: null }), handoff: EMPTY }, withdrawn, NOW), { done: true });
    assert.deepEqual(nextFor({ ...BASE, ...SESSION(), handoff: { ...EMPTY, revision: 3 } }, withdrawn, NOW), { done: true });
  });
  it("for a session after all: the withdrawal first, whatever was noted or chosen and however old; then its own steps; then its own hand-off's", () => {
    const EMPTY = { id: "e-20261020-3fa9c1", revision: 2, kind: "session", emptyAt: 2, at: Date.parse("2026-10-20T13:00:00-05:00"), file: "" };
    const OWN = { ...EMPTY, revision: 3 };
    const noted = (step, revision = 2) => ({ ...NONE, handoffs: { [EMPTY.id]: { kind: "session", step, revision, at: "2026-10-21T09:00:00-05:00" } } });
    const episodeNote = { ...NONE, handoffs: { [EMPTY.id]: { kind: "episode", step: "cascade", revision: 1, at: "2026-10-19T09:00:00-05:00" } } };
    const WITHDRAW = { stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.withdrawn}` };
    const CHOOSE = "Choose what you want from it: its teachings, or the transcript only.";
    const sixty = EMPTY.at + 60 * 86400000;
    for (const [over, notes, now, want] of [
      [{ ...SESSION(), handoff: EMPTY }, NONE, NOW, WITHDRAW],
      [{ ...SESSION({ choice: "transcript only" }), handoff: EMPTY }, NONE, NOW, WITHDRAW],
      [{ ...SESSION(), handoff: EMPTY }, episodeNote, NOW, WITHDRAW],
      [{ ...SESSION(), handoff: EMPTY }, NONE, sixty + 1, WITHDRAW],
      [{ ...SESSION({ choice: null }), handoff: EMPTY }, noted("withdrawn"), NOW, { stage: "session-choice", text: CHOOSE }],
      [{ ...SESSION({ undecided: 2 }), handoff: EMPTY }, noted("withdrawn"), NOW, { stage: "session-decide", text: 'Keep, drop or change each of its principles and Reel ideas. Say "show me the principles".' }],
      [{ ...SESSION({ choice: "transcript only" }), handoff: EMPTY }, noted("withdrawn"), NOW, { done: true }],
      [{ ...SESSION(), handoff: OWN }, episodeNote, NOW, WITHDRAW],
      [{ ...SESSION(), handoff: OWN }, noted("withdrawn"), NOW, { stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.sessionAgain}` }],
      [{ ...SESSION(), handoff: OWN }, noted("withdrawn", 3), NOW, { stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.checked}` }]
    ]) assert.deepEqual(shown(nextFor({ ...BASE, ...over }, notes, now)), want, JSON.stringify([over, notes, now]));
    // What comes once the withdrawal is noted is the session's own next step, not "the last step".
    assert.equal(nextFor({ ...BASE, ...SESSION({ choice: null }), handoff: EMPTY }, NONE, NOW).after, CHOOSE);
  });
  it("says every text in sentences under 25 words, with no path or flag", () => {
    const texts = [...STAGE_ROWS.map(([, , text]) => text), ...Object.values(OPS_TEXTS).filter((text) => typeof text === "string"), OPS_TEXTS.takenAgain(2, 1), OPS_TEXTS.takenAgainLate + OPS_TEXTS.online];
    for (const text of texts) {
      assert.doesNotMatch(text, /\/|\\|--|\.js\b/, text);
      for (const sentence of text.split(/(?<=[.;])\s+/)) assert.ok(sentence.split(/\s+/).length < 25, sentence);
    }
  });
});

describe("the next step on the HyperFrames way (plan PR 10)", () => {
  const handoffOf = (kind) => ({ ...OPS_HANDOFF, kind });
  it("names Final Cut for no episode but one edited there before: no stage of any other says it, and the old stages show, finish and finish-again are gone", () => {
    for (const over of [
      APP(), RAW(), APP({ copy: { left: 90, usual: 120 } }), APP({ way: "hyperframes" }), APP({ way: "hyperframes", project: PROJECT() }), APP({ way: "hyperframes", project: PROJECT({ exported: true }) }),
      APP({ placeholder: true }), APP({ app: false }), APP({ way: "hyperframes", handoff: handoffOf("raw") }), APP({ editedInFinalCut: true, way: "hyperframes", project: PROJECT() }),
      APP({ editedInFinalCut: true, handoff: handoffOf("raw") }), CLIP(), CLIP({ way: "hyperframes", project: PROJECT() }), { kind: "finished", way: "finished" }
    ]) {
      const n = nextFor({ ...BASE, ...over }, NONE, NOW);
      assert.doesNotMatch(n.text, /Final Cut|Share|Export XML/, JSON.stringify(over));
      assert.ok(!["show", "finish", "finish-again"].includes(n.stage), `${n.stage}: ${JSON.stringify(over)}`);
    }
  });
  it("tells an episode edited in Final Cut before, with no project in use, that Studio does not use Final Cut now and to open it in HyperFrames from the recording", () => {
    for (const over of [APP({ editedInFinalCut: true })]) {
      const n = nextFor({ ...BASE, ...over }, NONE, NOW);
      assert.deepEqual([n.stage, n.text], ["open-app", FROM_FINAL_CUT], JSON.stringify(over));
    }
    // It is said once the video has its name, and the video for HyperFrames being made, a Mac not set up, a project in use or an export come first, as they do for any raw video.
    assert.equal(nextFor({ ...BASE, ...APP({ editedInFinalCut: true, placeholder: true }) }, NONE, NOW).stage, "name");
    assert.equal(nextFor({ ...BASE, ...APP({ editedInFinalCut: true, copy: { left: 90, usual: 120 } }) }, NONE, NOW).stage, "making-copy");
    assert.equal(nextFor({ ...BASE, ...APP({ editedInFinalCut: true, app: false }) }, NONE, NOW).stage, "app-off");
    assert.equal(nextFor({ ...BASE, ...APP({ editedInFinalCut: true, way: "hyperframes", project: PROJECT() }) }, NONE, NOW).stage, "in-app");
  });
  it("names the exports folder in the export step when it is not Downloads (L1b), and says the old words otherwise", () => {
    const words = "Movies › Exports, in your home folder";
    const n = nextFor({ ...BASE, ...APP({ way: "hyperframes", project: PROJECT({ last: "today at 3:41 pm", exportsWords: words }) }) }, NONE, NOW);
    assert.equal(n.stage, "in-app");
    assert.equal(n.text, `Edit it in HyperFrames. Your last request there was today at 3:41 pm. When you are done, export it on This Mac, as MP4, into ${words}, then say "hand it off".`);
    for (const exportsWords of [undefined, ""]) {
      assert.equal(nextFor({ ...BASE, ...APP({ way: "hyperframes", project: PROJECT({ exportsWords }) }) }, NONE, NOW).text, 'Edit it in HyperFrames. When you are done, export it on This Mac, as MP4, then say "hand it off".');
    }
  });
  it("shows none of the new stages once a hand-off is written: BRIMM Ops' step comes, as it did", () => {
    for (const [over, kind] of [
      [APP({ way: "hyperframes", project: PROJECT({ exported: true }) }), "raw"], [APP({ way: "hyperframes", project: PROJECT() }), "raw"], [APP({ copy: { left: 5, usual: null } }), "raw"],
      [CLIP({ way: "hyperframes", project: PROJECT({ exported: true }) }), "short video"], [CLIP({ copy: { left: 5, usual: null } }), "short video"]
    ]) {
      const n = nextFor({ ...BASE, ...over, handoff: handoffOf(kind) }, NONE, NOW);
      assert.deepEqual([n.stage, n.step], ["ops", "taken"], JSON.stringify(over));
    }
  });
  it("tells an iPhone clip and a raw video the same of a video at work: it is being made only while no project is here, and beside a project the next step stands (plan PR 17; the review of PR 10, M3)", () => {
    const copy = { left: 120, usual: null };
    for (const [project, clip, raw] of [[null, "making-copy", "making-copy"], [PROJECT({ opened: false }), "clip-next", "open-app"]]) {
      const forClip = nextFor({ ...BASE, ...CLIP({ project, copy }) }, NONE, NOW);
      const forRaw = nextFor({ ...BASE, ...APP({ way: "hyperframes", project, copy }) }, NONE, NOW);
      assert.deepEqual([forClip.stage, forRaw.stage], [clip, raw], JSON.stringify(project));
    }
    // Where the app is off neither is told it is being made, with a project here or not: the clip is offered what it is offered, the raw video told this Mac is not set up.
    for (const project of [null, PROJECT({ opened: false })]) {
      assert.equal(nextFor({ ...BASE, ...CLIP({ project, copy }), app: false }, NONE, NOW).stage, "clip-next", "a clip, with the app off");
      assert.equal(nextFor({ ...BASE, ...APP({ way: "hyperframes", project, copy }), app: false }, NONE, NOW).stage, "app-off", "a raw video, with the app off");
    }
  });
  it("says on a Mac whose settings have the app off what `app` says there, in the words `app` has, and that is no stage to wait for (plan PR 17; the review of PR 10, M2)", () => {
    assert.equal(APP_NOT_SET_UP, APP_SAYS);
    assert.equal(APP_NOT_SET_UP, APP_OFF);
    assert.ok(!COMING.includes("app-off"));
    // A video of the HyperFrames way is told to open it where this Mac is set up for the app, and where it is not that it is not.
    for (const over of [APP(), APP({ way: "hyperframes" }), APP({ way: "hyperframes", project: PROJECT({ opened: false }) }), APP({ copy: { left: 90, usual: null } }), CLIP({ way: "hyperframes" })]) {
      const on = nextFor({ ...BASE, ...over, app: true }, NONE, NOW);
      const off = nextFor({ ...BASE, ...over, app: false }, NONE, NOW);
      assert.ok(["making-copy", "open-app"].includes(on.stage), `${on.stage}: ${JSON.stringify(over)}`);
      assert.deepEqual([off.stage, off.text], ["app-off", APP_OFF], JSON.stringify(over));
      assert.doesNotMatch(off.text, /open it in HyperFrames/);
    }
    // A hand-off written is BRIMM Ops' step on either Mac: the page needs no app.
    const written = nextFor({ ...BASE, ...APP({ way: "hyperframes", app: false }), handoff: handoffOf("raw") }, NONE, NOW);
    assert.deepEqual([written.stage, written.step], ["ops", "taken"]);
  });
  it("puts the reading, the spellings and a raw video's name before the new stages, and a conflict, her answer and the other Mac's claim before them all", () => {
    const copying = { copy: { left: 90, usual: null }, project: null };
    const stages = (over) => nextFor({ ...BASE, ...APP({ ...copying, ...over }) }, NONE, NOW).stage;
    assert.equal(stages({}), "making-copy");
    assert.equal(stages({ placeholder: true }), "name");
    assert.equal(stages({ offersAnswered: false }), "spellings");
    assert.equal(stages({ reading: "failed" }), "reading-failed");
    assert.equal(stages({ reading: "running" }), "reading");
    assert.equal(stages({ elsewhere: true, mac: "Mac Studio" }), "open-elsewhere");
    assert.equal(stages({ conflicted: true }), "conflicted");
    assert.equal(stages({ finishRunning: true }), "finish-running");
  });
  it("tells a video the gate holds as a session how to clear the mark, with nothing of HyperFrames or Final Cut, after a written hand-off's steps and before the reading's", () => {
    for (const over of [RAW({ gated: true }), CLIP({ gated: true }), { kind: "finished", gated: true }, APP({ gated: true, way: "hyperframes", project: PROJECT({ exported: true }) }), RAW({ gated: true, editedInFinalCut: true })]) {
      const n = nextFor({ ...BASE, ...over }, NONE, NOW);
      assert.deepEqual([n.stage, n.text], ["session-mark", MARK], JSON.stringify(over));
      assert.doesNotMatch(n.text, /HyperFrames|Final Cut/);
    }
    // A conflict, her answer, the other Mac's claim and a finish at work come first, as they do for every video.
    assert.equal(nextFor({ ...BASE, ...RAW({ gated: true, conflicted: true }) }, NONE, NOW).stage, "conflicted");
    assert.equal(nextFor({ ...BASE, ...RAW({ gated: true, elsewhere: true, mac: "Mac Studio" }) }, NONE, NOW).stage, "open-elsewhere");
    assert.equal(nextFor({ ...BASE, ...RAW({ gated: true, finishRunning: true }) }, NONE, NOW).stage, "finish-running");
    // A hand-off written is BRIMM Ops' step, as it was.
    const written = nextFor({ ...BASE, ...RAW({ gated: true }), handoff: handoffOf("raw") }, NONE, NOW);
    assert.deepEqual([written.stage, written.step], ["ops", "taken"]);
    // A session is a session's: its own steps, not this one.
    assert.notEqual(nextFor({ ...BASE, ...SESSION({ choice: null }), gated: true }, NONE, NOW).stage, "session-mark");
  });
  it("is the same for a Reel's project: a project here is the main video's, and a copy at work beside it is not said", () => {
    assert.equal(nextFor({ ...BASE, ...APP({ way: "hyperframes", project: PROJECT(), copy: { left: 90, usual: null } }) }, NONE, NOW).stage, "in-app");
  });
});

describe("the next step for a video or a session kept on another Mac (Phase 3, L2; D3)", () => {
  /** What edit.js reads of a video whose record says it is kept on the Mac Studio, on another Mac: `onOtherMac`, with the Mac in `mac`. */
  const KEPT = { onOtherMac: true, mac: "Mac Studio" };
  const ON_STUDIO = { stage: "on-other-mac", text: "It is on the Mac Studio. Carry on there." };
  const PLANNED_FACTS = { kind: null, planned: { route: "script", voice: null, footage: "", waiting: [], joining: false, joinFailed: false, set: true, project: false } };
  it("is that Mac's, whatever the video's own step would be here, until its hand-off is written", () => {
    for (const over of [
      {}, { reading: "running" }, { reading: "none" }, { reading: "failed" }, { readingsOff: true, reading: "none" }, { offersAnswered: false }, { v2: false },
      RAW({ placeholder: true }), RAW(), APP({ copy: { left: 90, usual: null } }), APP({ way: "hyperframes", project: PROJECT() }), APP({ way: "hyperframes", project: PROJECT({ exported: true }) }),
      APP({ way: "hyperframes", app: false }), CLIP(), CLIP({ v2: false }), RAW({ gated: true }), RAW({ finishRunning: true }),
      // A video with no kind, which edit.js does not say is waiting here (its card is not offered on this Mac), and a plan with footage to come.
      { kind: null }, PLANNED_FACTS, { ...PLANNED_FACTS, planned: { ...PLANNED_FACTS.planned, route: "explainer", voice: "heygen" } },
      // The other Mac's claim, which a command may still write there, says no more than that it is there.
      { elsewhere: true }
    ]) assert.deepEqual(shown(nextFor({ ...BASE, ...over, ...KEPT }, NONE, NOW)), ON_STUDIO, JSON.stringify(over));
    assert.deepEqual(shown(nextFor({ ...BASE, ...KEPT, mac: "Sallie's laptop" }, NONE, NOW)), { stage: "on-other-mac", text: "It is on Sallie's laptop. Carry on there." });
  });
  it("stays that Mac's after a hand-off when it has a conflict or is held beside a session (keeperFirst), for a video and for a session", () => {
    assert.deepEqual(shown(nextFor({ ...BASE, ...KEPT, keeperFirst: true, handoff: OPS_HANDOFF }, NONE, NOW)), ON_STUDIO);
    assert.deepEqual(shown(nextFor({ ...BASE, ...RAW(), ...KEPT, keeperFirst: true, handoff: { ...OPS_HANDOFF, kind: "raw" } }, NONE, NOW)), ON_STUDIO);
    assert.deepEqual(shown(nextFor({ ...BASE, ...SESSION(), ...KEPT, keeperFirst: true, handoff: { ...OPS_HANDOFF, kind: "session" } }, NONE, NOW)), ON_STUDIO);
  });
  it("is a session's that Mac's too: its choice, its reading, its items, its hand-off and its empty revision are all made there", () => {
    for (const over of [
      SESSION({ choice: null }), SESSION({ choice: null, teachingsOn: false }), { ...SESSION(), reading: "running" }, { ...SESSION({ teachingsOn: false }), reading: "none" }, { ...SESSION(), reading: "failed" },
      SESSION({ undecided: 3 }), SESSION(), { ...SESSION(), v2: false }, SESSION({ emptyOwed: true }), { ...SESSION(), elsewhere: true }
    ]) assert.deepEqual(shown(nextFor({ ...BASE, ...over, ...KEPT }, NONE, NOW)), ON_STUDIO, JSON.stringify(over));
  });
  it("is BRIMM Ops' step once a hand-off is written, which she takes on any Mac, and done when nothing is left", () => {
    assert.deepEqual(shown(nextFor({ ...BASE, ...KEPT, handoff: OPS_HANDOFF }, NONE, NOW)), { stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.taken}` });
    assert.equal(nextFor({ ...BASE, ...RAW(), ...KEPT, handoff: { ...OPS_HANDOFF, kind: "raw" } }, NONE, NOW).stage, "ops");
    assert.deepEqual(shown(nextFor({ ...BASE, ...SESSION(), ...KEPT, handoff: { ...OPS_HANDOFF, kind: "session" } }, NONE, NOW)), { stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.sessionTaken}` });
    const EMPTY = { ...OPS_HANDOFF, revision: 2, kind: "session", emptyAt: 2, file: "" };
    assert.deepEqual(shown(nextFor({ ...BASE, ...SESSION(), ...KEPT, handoff: EMPTY }, NONE, NOW)), { stage: "ops", text: `In BRIMM Ops: ${OPS_TEXTS.withdrawn}` });
    assert.deepEqual(nextFor({ ...BASE, ...SESSION({ choice: "transcript only" }), ...KEPT }, NONE, NOW), { done: true });
    assert.deepEqual(nextFor({ ...BASE, ...KEPT, handoff: OPS_HANDOFF }, { ...NONE, handoffs: { [OPS_HANDOFF.id]: { kind: "episode", step: "cascade", revision: 1, at: AT } } }, NOW), { done: true });
  });
  it("keeps the words of a video open on the other Mac, which is not kept there", () => {
    assert.deepEqual(shown(nextFor({ ...BASE, elsewhere: true, mac: "Mac Studio", reading: "running" }, NONE, NOW)), { stage: "open-elsewhere", text: "It is open on the Mac Studio. Carry on there." });
    assert.deepEqual(shown(nextFor({ ...BASE, ...SESSION(), elsewhere: true, mac: "Mac Studio" }, NONE, NOW)), { stage: "open-elsewhere", text: "It is open on the Mac Studio. Carry on there." });
    assert.deepEqual(shown(nextFor({ ...BASE, ...SESSION(), onOtherMac: false, elsewhere: true, mac: "Mac Studio" }, NONE, NOW)), { stage: "open-elsewhere", text: "It is open on the Mac Studio. Carry on there." });
  });
});

describe("the next step for a finished video's Reels (plan PR 16)", () => {
  const REEL_2 = 'You have exported Reel 2 from HyperFrames. Say "hand off the Reels" to add it to the hand-off.';
  const FINISHED_BY_HER = { ...NONE, finished: { [BASE.id]: "2026-10-24T09:00:00-05:00" } };
  const noted = (step, revision = 1) => ({ ...NONE, handoffs: { [OPS_HANDOFF.id]: { kind: "episode", step, revision, at: "2026-10-24T09:00:00-05:00" } } });
  /** A finished video with its hand-off written and a Reel exported from HyperFrames that the hand-off does not hold. */
  const waiting = (over = {}) => ({ ...BASE, handoff: OPS_HANDOFF, reelsExported: [2], ...over });
  it("comes ahead of every step in BRIMM Ops, of the step that comes back for a newer revision, and of done", () => {
    const sixty = OPS_HANDOFF.at + 60 * 86400000;
    for (const [what, facts, notes, now] of [
      ["no step noted", waiting(), NONE, NOW],
      ["taken", waiting(), noted("taken"), NOW],
      ["kit", waiting(), noted("kit"), NOW],
      ["posted", waiting(), noted("posted"), NOW],
      ["live", waiting(), noted("live"), NOW],
      ["every step noted", waiting(), noted("cascade"), NOW],
      ["a newer revision, taken again", waiting({ handoff: { ...OPS_HANDOFF, revision: 2 } }), noted("kit"), NOW],
      ["a hand-off 61 days old", waiting(), NONE, sixty + 1],
      ["a hand-off 61 days old with every step noted", waiting(), noted("cascade"), sixty + 1]
    ]) assert.deepEqual(shown(nextFor(facts, notes, now)), { stage: "reels-exported", text: REEL_2 }, what);
    // Its words are not a step of the page's: they note none, and show nothing.
    const n = nextFor(waiting(), NONE, NOW);
    assert.deepEqual([n.done, n.step, n.after], [false, "", ""]);
  });
  it("has the page's steps back once the Reels are in the hand-off, or when none is exported", () => {
    for (const over of [{ reelsExported: [] }, { reelsExported: undefined }, { reelsExported: null }]) {
      const n = nextFor(waiting(over), NONE, NOW);
      assert.deepEqual([n.stage, n.step], ["ops", "taken"], JSON.stringify(over));
    }
    const again = nextFor(waiting({ reelsExported: [], handoff: { ...OPS_HANDOFF, revision: 2 } }), noted("kit"), NOW);
    assert.deepEqual([again.stage, again.step, again.text], ["ops", "taken", `In BRIMM Ops: ${OPS_TEXTS.takenAgain(2, 1)}`]);
  });
  it("comes after a drop folder, a conflict, her answer and a version held as a session, as every stage of a video does", () => {
    for (const [over, stage] of [[{ conflicted: true }, "conflicted"], [{ kind: null, waiting: true }, "waiting"], [{ heldAsSession: true }, "held-session"]]) {
      assert.equal(nextFor(waiting(over), NONE, NOW).stage, stage, JSON.stringify(over));
    }
    assert.equal(nextFor({ ...waiting(), ...DROP(), handoff: null }, NONE, NOW).stage, "arriving");
  });
  it("is not ahead of her word that the video is finished: it stays done, and she can set the video aside (ruling 1)", () => {
    assert.deepEqual(nextFor(waiting(), FINISHED_BY_HER, NOW), { done: true });
    assert.deepEqual(nextFor(waiting({ reelsExported: [1, 2] }), { ...FINISHED_BY_HER, handoffs: noted("kit").handoffs }, NOW), { done: true });
    // The stage is not one that nothing noted can skip: her word is taken while a Reel waits.
    assert.equal(nextFor(waiting(), NONE, NOW).done, false);
  });
  it("is not said when the gate holds the video, when the other Mac has it open, or when no hand-off is written", () => {
    // A video the gate holds as a session keeps the page's step of a hand-off that is written, as it did, and is told nothing of Reels.
    const held = nextFor(waiting({ gated: true }), NONE, NOW);
    assert.deepEqual([held.stage, held.step], ["ops", "taken"]);
    const away = nextFor(waiting({ elsewhere: true, mac: "Mac Studio" }), NONE, NOW);
    assert.deepEqual([away.stage, away.step], ["ops", "taken"]);
    const none = nextFor(waiting({ handoff: null }), NONE, NOW);
    assert.equal(none.stage, "handoff-owed");
    assert.equal(nextFor(waiting({ handoff: null, offersAnswered: false }), NONE, NOW).stage, "spellings");
  });
  it("names only whole Reel numbers: what is no number in the fact is left out, and none left is no stage (review F7)", () => {
    assert.deepEqual(shown(nextFor(waiting({ reelsExported: [2, "3", null, 1.5, NaN, undefined, {}] }), NONE, NOW)), { stage: "reels-exported", text: REEL_2 });
    for (const none of [["x"], [null, undefined], [1.5, NaN], "2", { 0: 2, length: 1 }]) {
      const n = nextFor(waiting({ reelsExported: none }), NONE, NOW);
      assert.deepEqual([n.stage, n.step], ["ops", "taken"], JSON.stringify(none));
    }
  });
  it("is a finished video's alone: a raw video, an iPhone clip and a session ignore it", () => {
    for (const over of [
      APP({ way: "hyperframes", project: PROJECT(), handoff: { ...OPS_HANDOFF, kind: "raw" } }),
      CLIP({ way: "hyperframes", project: PROJECT(), handoff: { ...OPS_HANDOFF, kind: "short video" } }),
      { ...SESSION(), handoff: { ...OPS_HANDOFF, kind: "session" } }
    ]) {
      const n = nextFor({ ...BASE, ...over, reelsExported: [2] }, NONE, NOW);
      assert.notEqual(n.stage, "reels-exported", JSON.stringify(over));
    }
  });
  it("is a finish at work's stage while one copies, where a Reel waits, and the page's step where none does (ruling 4)", () => {
    const running = nextFor(waiting({ finishRunning: true }), NONE, NOW);
    assert.deepEqual(shown(running), { stage: "finish-running", text: "Its finish is running. The panel shows how far it is." });
    const quiet = nextFor(waiting({ finishRunning: true, reelsExported: [] }), NONE, NOW);
    assert.deepEqual([quiet.stage, quiet.step], ["ops", "taken"]);
  });
  it("needs nothing of the guide's waits: it is not among the stages something is on its way at, and a video passing from it to the page's step is a change", () => {
    assert.ok(!COMING.includes("reels-exported"));
    const at = (over) => ({ facts: waiting(over), next: nextFor(waiting(over), NONE, NOW), folder: null, record: null });
    assert.notEqual(signatureOf([at({})]), signatureOf([at({ reelsExported: [] })]));
    assert.equal(signatureOf([at({})]), signatureOf([at({ reelsExported: [1, 2] })]));
  });
});

describe("the next step while a finish waits for its late check (BRIMM Ops does not wait for it)", () => {
  const CHECKING = { due: Date.parse("2026-10-20T15:20:00-05:00"), took: ["Downloads"], at: "15:20" };
  const handoffOf = (kind) => ({ ...OPS_HANDOFF, kind });
  const noted = (step, kind = "episode") => ({ ...NONE, handoffs: { [OPS_HANDOFF.id]: { kind, step, revision: 1, at: "2026-10-24T09:00:00-05:00" } } });
  it("is BRIMM Ops' step for a raw video, as it is once the finish has ended, and not that its finish is running", () => {
    for (const [what, over] of [
      ["on the HyperFrames way", APP({ way: "hyperframes", project: PROJECT({ exported: true }) })],
      ["on the HyperFrames way, whose project is not known to be exported", APP({ way: "hyperframes" })],
      ["edited in Final Cut before", APP({ editedInFinalCut: true })]
    ]) {
      const facts = { ...BASE, ...over, handoff: handoffOf("raw"), finishRunning: true, checking: CHECKING };
      const ended = nextFor({ ...facts, finishRunning: false, checking: null }, NONE, NOW);
      const n = nextFor(facts, NONE, NOW);
      assert.deepEqual([n.stage, n.step, n.text], ["ops", "taken", `In BRIMM Ops: ${OPS_TEXTS.taken + OPS_TEXTS.online}`], what);
      assert.deepEqual(n, ended, what);
    }
  });
  it("is BRIMM Ops' step for an iPhone clip too", () => {
    const facts = { ...BASE, ...CLIP({ way: "hyperframes", project: PROJECT({ exported: true }) }), handoff: handoffOf("short video"), finishRunning: true, checking: CHECKING };
    const n = nextFor(facts, NONE, NOW);
    assert.deepEqual([n.stage, n.step, n.text], ["ops", "taken", `In BRIMM Ops: ${OPS_TEXTS.taken}`]);
  });
  it("goes on through the page's steps as she notes them, and is done when she has said the video is finished, as at any other time", () => {
    const facts = { ...BASE, ...APP({ way: "hyperframes" }), handoff: handoffOf("raw"), finishRunning: true, checking: CHECKING };
    assert.deepEqual([nextFor(facts, noted("taken"), NOW).stage, nextFor(facts, noted("taken"), NOW).step], ["ops", "kit"]);
    assert.deepEqual(nextFor(facts, { ...NONE, finished: { [BASE.id]: "2026-10-24T09:00:00-05:00" } }, NOW), { done: true });
    assert.deepEqual(nextFor(facts, noted("cascade"), NOW), { done: true });
  });
  it("is still its finish is running while the finish copies, with no check to wait for yet: a hand-off an earlier finish wrote does not change that", () => {
    for (const over of [APP({ way: "hyperframes" }), CLIP({ way: "hyperframes" }), APP({ editedInFinalCut: true })]) {
      const n = nextFor({ ...BASE, ...over, handoff: handoffOf(over.kind === "short video" ? "short video" : "raw"), finishRunning: true, checking: null }, NONE, NOW);
      assert.deepEqual([n.stage, n.text], ["finish-running", "Its finish is running. The panel shows how far it is."], JSON.stringify(over));
    }
  });
  it("is the Reels step for a finished video's Reels exported meanwhile, to say after the check, and its finish is running only while the finish copies", () => {
    const waiting = (over = {}) => ({ ...BASE, handoff: OPS_HANDOFF, reelsExported: [2], finishRunning: true, checking: CHECKING, ...over });
    const reels = nextFor(waiting(), NONE, NOW);
    assert.deepEqual(shown(reels), { stage: "reels-exported", text: 'You have exported Reel 2 from HyperFrames. Say "hand off the Reels" after 15:20 to add it to the hand-off.' });
    const more = nextFor(waiting({ reelsExported: [1, 3] }), NONE, NOW);
    assert.deepEqual(shown(more), { stage: "reels-exported", text: 'You have exported Reel 1 and Reel 3 from HyperFrames. Say "hand off the Reels" after 15:20 to add them to the hand-off.' });
    // With no check to wait for yet the finish still copies, and that command refuses another beside it.
    const copying = nextFor(waiting({ checking: null }), NONE, NOW);
    assert.deepEqual(shown(copying), { stage: "finish-running", text: "Its finish is running. The panel shows how far it is." });
    // Where no Reel waits it is the page's step, as at any other time.
    const quiet = nextFor(waiting({ reelsExported: [] }), NONE, NOW);
    assert.deepEqual([quiet.stage, quiet.step], ["ops", "taken"]);
    // The Reels step is said as it is said with no finish at work, but for when to say it.
    const none = nextFor(waiting({ finishRunning: false, checking: null }), NONE, NOW);
    assert.deepEqual(shown(none), { stage: "reels-exported", text: 'You have exported Reel 2 from HyperFrames. Say "hand off the Reels" to add it to the hand-off.' });
  });
  it("is no finish at work's stage for `guide … tell` either: a tell that waited for the Reels finish says its hand-off is ready, with the Reels step for a Reel exported meanwhile", () => {
    const at = (over) => ({ facts: { ...BASE, handoff: OPS_HANDOFF, reelsExported: [2], ...over }, next: nextFor({ ...BASE, handoff: OPS_HANDOFF, reelsExported: [2], ...over }, NONE, NOW), folder: null, record: null });
    const copying = at({ finishRunning: true });
    const checking = at({ finishRunning: true, checking: CHECKING });
    assert.deepEqual([copying, checking].map((item) => item.next.stage), ["finish-running", "reels-exported"]);
    // Still copying: it goes on waiting. At the check: the hand-off is written, and the step is the Reels, after the check.
    assert.equal(told(copying, copying, copying), null);
    assert.equal(told(copying, copying, checking), 'Pricing talk (3fa9c1): Its hand-off is ready. You have exported Reel 2 from HyperFrames. Say "hand off the Reels" after 15:20 to add it to the hand-off.');
    // Asked at the check, it waits for nothing: the Reels step at once.
    assert.equal(told(checking, checking, checking), 'Pricing talk (3fa9c1): You have exported Reel 2 from HyperFrames. Say "hand off the Reels" after 15:20 to add it to the hand-off.');
  });
  it("is no stage to wait for: the page's step needs her, and the check needs nothing of hers", () => {
    assert.ok(!COMING.includes("ops"));
    assert.ok(!COMING.includes("finish-running"));
  });
});

describe("what the guide leads with once a late check found a problem after she was told she could go on", () => {
  const LEAD = 'The check of its copies in Dropbox found a problem. Say "how far is it?" to see what.';
  const handoffOf = (kind) => ({ ...OPS_HANDOFF, kind });
  const problem = (over = {}) => ({ ...BASE, ...APP({ way: "hyperframes" }), handoff: handoffOf("raw"), lateProblem: true, ...over });
  it("is the problem in one plain sentence and what to say, ahead of the step it would say, whose stage and step stay", () => {
    const plain = nextFor(problem({ lateProblem: false }), NONE, NOW);
    const n = nextFor(problem(), NONE, NOW);
    assert.deepEqual(n, { ...plain, text: `${LEAD} ${plain.text}` });
    assert.deepEqual([n.stage, n.step], ["ops", "taken"]);
    assert.ok(n.text.startsWith(`${LEAD} In BRIMM Ops: `));
  });
  it("leads every kind of video with a hand-off: a clip, a finished video, a raw video edited in Final Cut before, and a stage that is not the page's", () => {
    for (const over of [
      CLIP({ way: "hyperframes", handoff: handoffOf("short video") }),
      { kind: "finished", handoff: OPS_HANDOFF },
      APP({ editedInFinalCut: true, handoff: handoffOf("raw") }),
      { kind: "finished", handoff: OPS_HANDOFF, reelsExported: [2] },
      APP({ way: "hyperframes", handoff: handoffOf("raw"), conflicted: true })
    ]) {
      const plain = nextFor({ ...BASE, ...over }, NONE, NOW);
      const n = nextFor({ ...BASE, ...over, lateProblem: true }, NONE, NOW);
      assert.deepEqual([n.stage, n.text], [plain.stage, `${LEAD} ${plain.text}`], JSON.stringify(over));
    }
  });
  it("is said by every answer that says the step: the list, the video, and the line `tell` says", () => {
    const facts = problem();
    const item = { facts, next: nextFor(facts, NONE, NOW), folder: null, record: null };
    assert.ok(overviewLines({ drop: "D", items: [item], old: 0 })[2].startsWith(`  ${facts.name}: ${LEAD} In BRIMM Ops: `));
    assert.equal(videoLines(item)[0], `${facts.name}: ${item.next.text}`);
    assert.equal(told(item, item, item), `${facts.name}: ${item.next.text}`);
    assert.ok(told(item, item, item).startsWith(`${facts.name}: ${LEAD} `));
  });
  it("is not said while a finish runs, with or without a check to wait for: a later finish is what puts it right", () => {
    const running = nextFor(problem({ finishRunning: true }), NONE, NOW);
    assert.deepEqual(shown(running), { stage: "finish-running", text: "Its finish is running. The panel shows how far it is." });
    const checking = nextFor(problem({ finishRunning: true, checking: { due: NOW, took: [] } }), NONE, NOW);
    assert.deepEqual([checking.stage, checking.step], ["ops", "taken"]);
    assert.ok(!checking.text.includes(LEAD));
  });
  it("is not said for a video with no hand-off, for a session, or for one that is done", () => {
    assert.ok(!nextFor(problem({ handoff: null, offersAnswered: false }), NONE, NOW).text.includes(LEAD));
    assert.ok(!nextFor({ ...BASE, ...SESSION({ choice: null }), lateProblem: true }, NONE, NOW).text.includes(LEAD));
    assert.deepEqual(nextFor(problem(), { ...NONE, finished: { [BASE.id]: "2026-10-24T09:00:00-05:00" } }, NOW), { done: true });
    assert.deepEqual(nextFor(problem(), { ...NONE, handoffs: { [OPS_HANDOFF.id]: { kind: "episode", step: "cascade", revision: 1, at: "2026-10-24T09:00:00-05:00" } } }, NOW), { done: true });
  });
  it("is said in sentences under 25 words, with no path or flag", () => {
    assert.doesNotMatch(LEAD, /\/|\\|--|\.js\b/);
    for (const sentence of LEAD.split(/(?<=[.;])\s+/)) assert.ok(sentence.split(/\s+/).length < 25, sentence);
  });
});

describe("the guide's lists", () => {
  const item = (name, over = {}, next = { done: false, stage: "spellings", text: "T.", step: "", after: "" }) => ({ facts: { ...BASE, name, ...over }, next, folder: null, record: null });
  const waiting = { done: false, stage: "waiting", text: "W.", step: "", after: "" };
  it("puts a video waiting for her answer first, then the newest first", () => {
    const items = [item("Old", { at: 1 }), item("Asked", { at: 0 }, waiting), item("New", { at: 3 }), item("Same B", { at: 2 }), item("Same A", { at: 2 })];
    assert.deepEqual(ordered(items).map((i) => i.facts.name), ["Asked", "New", "Same A", "Same B", "Old"]);
  });
  it("finds a video by its name, label or id, whatever its case and spacing, and never repeats what was said", () => {
    const items = [
      item("Video of 20 Oct, 09:00 (Mac Studio) (aaaaaa)", { aliases: ["Video of 20 Oct, 09:00 (Mac Studio)", "e-20261020-aaaaaa", "aaaaaa"] }),
      item("Pricing talk (bbbbbb)", { aliases: ["Pricing talk", "bbbbbb"] }),
      item("Pricing talk (cccccc)", { aliases: ["Pricing talk", "cccccc"] })
    ];
    assert.equal(findIn(items, "video of 20 oct,  09:00 (mac studio)").item, items[0]);
    assert.equal(findIn(items, "bbbbbb").item, items[1]);
    assert.equal(findIn(items, "Pricing talk (cccccc)").item, items[2]);
    assert.deepEqual(findIn(items, "Pricing talk"), { why: "More than one video fits that: Pricing talk (bbbbbb) and Pricing talk (cccccc). Say which." });
    assert.deepEqual(findIn(items, "Coaching call Jane Doe"), { why: NO_FIT });
    assert.equal(NO_FIT, 'No video under way fits that. Say "what\'s next?" to see the ones that are.');
  });
  it("say the drop folder first, then what is under way, then how many videos from before the switch are not guided", () => {
    const drop = "Dropbox › The BRIMM DB › BRIMM Video › Drop › Mac Studio";
    assert.deepEqual(overviewLines({ drop, items: [item("Old", { at: 1 }), item("Asked", { at: 0 }, waiting), item("Done", {}, { done: true })], old: 2 }), [
      `Your drop folder: ${drop}`, "Under way:", "  Asked: W.", "  Old: T.", "2 videos from before the switch are not guided."
    ]);
    assert.deepEqual(overviewLines({ drop, items: [], old: 1 }), [`Your drop folder: ${drop}`, NOTHING_UNDER_WAY, "1 video from before the switch is not guided."]);
    assert.equal(NOTHING_UNDER_WAY, "Nothing is under way. To start, put the video in your drop folder.");
  });
  it("say, right under the drop folder's line, when this Mac does not let BRIMM Video Studio look in it, and then nothing that tells her to put a video in (L1c, finding 6)", () => {
    assert.equal(dropUnreadable("Desktop › Drop, in your home folder"), "This Mac does not let BRIMM Video Studio look in your drop folder, Desktop › Drop, in your home folder. Allow it in System Settings, under Privacy & Security, Files and Folders, then ask again.");
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 1, unreadable: true }), ["Your drop folder: D", dropUnreadable("D"), "1 video from before the switch is not guided."]);
    assert.deepEqual(overviewLines({ drop: "D", items: [item("Asked", { at: 0 }, waiting)], old: 0, unreadable: true }), ["Your drop folder: D", dropUnreadable("D"), "Under way:", "  Asked: W."]);
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 0 }), ["Your drop folder: D", NOTHING_UNDER_WAY]);
  });
  it("the import's line comes after her chat's own, and then nothing tells her to put a video in", () => {
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 0, unreadable: true, access: "X" }), ["Your drop folder: D", dropUnreadable("D"), "X"]);
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 0, unreadable: false, access: "X" }), ["Your drop folder: D", "X"]);
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 0, access: "" }), ["Your drop folder: D", NOTHING_UNDER_WAY]);
    const local = overviewLines({ drop: "D", items: [], old: 0, local: true, access: "X" });
    assert.deepEqual(local, ["Your drop folder: D", "X"]);
    assert.ok(!local.includes(NOTHING_UNDER_WAY) && !local.includes(AIRDROP));
    assert.deepEqual(overviewLines({ drop: "D", items: [item("Asked", { at: 0 }, waiting)], old: 0, access: "X" }), ["Your drop folder: D", "X", "Under way:", "  Asked: W."]);
  });
  it("a blocked video's step is its line, and is not coming", () => {
    const blocked = { ...BASE, drop: { here: true, state: "blocked", blocked: "X" } };
    assert.deepEqual(nextFor(blocked, NONE, NOW), { done: false, stage: "blocked", text: "X", step: "", after: "" });
    assert.ok(!COMING.includes("blocked"));
    assert.equal(trailOf({ ...blocked, id: "", at: 5, source: { mac: "", file: "a.mov", bytes: 3 } }).growing, true);
  });
  it("add, on a Mac with a drop folder of its own and nothing under way, the AirDrop sentence for a clip (L9)", () => {
    assert.equal(AIRDROP, "A clip from your iPhone? Send it to this Mac with AirDrop. It lands in Downloads: drag it from there into your drop folder.");
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 0, local: true }), ["Your drop folder: D", NOTHING_UNDER_WAY, AIRDROP]);
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 1, local: true }), ["Your drop folder: D", NOTHING_UNDER_WAY, AIRDROP, "1 video from before the switch is not guided."]);
    // Not on a Mac whose drop folder is in Dropbox, and not when it cannot look in the folder or a video is under way.
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 0, local: false }), ["Your drop folder: D", NOTHING_UNDER_WAY]);
    assert.deepEqual(overviewLines({ drop: "D", items: [], old: 0, local: true, unreadable: true }), ["Your drop folder: D", dropUnreadable("D")]);
    assert.ok(!overviewLines({ drop: "D", items: [item("Asked", { at: 0 }, waiting)], old: 0, local: true }).includes(AIRDROP));
  });
  it("say after a video's own lines the lines edit.js adds of its own for it, and none for a video that is done", () => {
    const ops = { done: false, stage: "ops", text: "In BRIMM Ops: K.", step: "kit", after: "P." };
    const also = ["Studio checks Dropbox's copies at 15:20. You do not need to wait for it."];
    assert.deepEqual(videoLines({ ...item("A (aaaaaa)", {}, ops), also }), ["A (aaaaaa): In BRIMM Ops: K.", "Then: P.", "Step: kit", ...also]);
    assert.deepEqual(videoLines({ ...item("A (aaaaaa)"), also }), ["A (aaaaaa): T.", ...also]);
    assert.deepEqual(videoLines({ ...item("A (aaaaaa)", {}, { done: true }), also }), ["A (aaaaaa) is done: nothing is left to do for it."]);
    assert.deepEqual(videoLines({ ...item("A (aaaaaa)", {}, ops), also: [] }), videoLines(item("A (aaaaaa)", {}, ops)));
    const drop = "Dropbox › The BRIMM DB › BRIMM Video › Drop › Mac Studio";
    assert.deepEqual(overviewLines({ drop, items: [{ ...item("Old", { at: 1 }), also }, item("New", { at: 2 })], old: 0 }), [`Your drop folder: ${drop}`, "Under way:", "  New: T.", "  Old: T.", `    ${also[0]}`]);
  });
  it("say one video's step, and for a BRIMM Ops step the one after it and its word", () => {
    assert.deepEqual(videoLines(item("A (aaaaaa)")), ["A (aaaaaa): T."]);
    assert.deepEqual(videoLines(item("A (aaaaaa)", {}, { done: true })), ["A (aaaaaa) is done: nothing is left to do for it."]);
    assert.deepEqual(videoLines(item("A (aaaaaa)", {}, { done: false, stage: "ops", text: "In BRIMM Ops: K.", step: "kit", after: "P." })), ["A (aaaaaa): In BRIMM Ops: K.", "Then: P.", "Step: kit"]);
    assert.deepEqual(videoLines(item("A (aaaaaa)", {}, { done: false, stage: "ops", text: "In BRIMM Ops: C.", step: "cascade", after: "" })), ["A (aaaaaa): In BRIMM Ops: C.", "Then: that is the last step.", "Step: cascade"]);
  });
});

describe("the times the guide gives", () => {
  it("are from the panel's run and this Mac's speeds, and none while one is not known", () => {
    assert.deepEqual(READING_STEPS, ["Asking Claude", "Making the rough cut"]);
    assert.equal(readyIn({ left: 180, total: 360, n: 2, of: 4 }), 360);
    assert.equal(readyIn({ left: 120, total: null, n: 4, of: 4 }), 120);
    assert.equal(readyIn({ left: 120, total: null, n: 2, of: 4 }), null);
    assert.equal(readyIn({ left: null, total: null, n: 4, of: 4 }), null);
    assert.equal(readyIn({ left: 30, total: null, n: null, of: null }), null);
    assert.equal(roughIn({ "Asking Claude": 0.31, "Making the rough cut": 0.12 }, 2400), 1032);
    assert.equal(roughIn({ "Asking Claude": 0.31 }, 2400), null);
    assert.equal(roughIn({ "Asking Claude": 0.31, "Making the rough cut": 0.12 }, undefined), null);
    assert.equal(roughIn({}, 2400), null);
  });
  it("give a reading's time by what the video is: a raw video's with its rough cut, a finished video's and an iPhone clip's Claude's call alone; none for a session, a kind not known, or while a speed or the length is not known", () => {
    const rates = { "Asking Claude": 0.3, "Making the rough cut": 0.12 };
    assert.equal(readingIn(rates, 600, "raw"), 252);
    assert.equal(readingIn(rates, 600, "raw"), roughIn(rates, 600));
    assert.equal(readingIn(rates, 600, "short video"), 180);
    assert.equal(readingIn(rates, 600, "finished"), 180);
    assert.equal(readingIn({ "Asking Claude": 0.3 }, 600, "short video"), 180);
    for (const [speeds, seconds, kind] of [
      [rates, 600, "session"], [rates, 600, null], [rates, 600, "film"],
      [{}, 600, "raw"], [{}, 600, "short video"], [{ "Asking Claude": 0.3 }, 600, "raw"], [{ "Making the rough cut": 0.12 }, 600, "finished"],
      [rates, 0, "short video"], [rates, 0, "raw"], [rates, undefined, "finished"], [rates, -5, "short video"],
      [{ "Asking Claude": 0 }, 600, "finished"], [{ "Asking Claude": "fast" }, 600, "short video"], [{ "Asking Claude": null }, 600, "finished"]
    ]) assert.equal(readingIn(speeds, seconds, kind), null, JSON.stringify([speeds, seconds, kind]));
  });
  it("say a reading is taking longer than usual once it is past its usual time by more than 2 minutes or a quarter of that time, whichever is more, and until then give the time left of it, less than a minute once it is past", () => {
    assert.equal(READING_GRACE_S, 120);
    // A reading of 3 minutes: 2 minutes past it is more than a quarter of it. Each side of the line.
    assert.deepEqual(readingLeftOf(180, 0), { readingLeft: 180, readingOver: false });
    assert.deepEqual(readingLeftOf(180, 60), { readingLeft: 120, readingOver: false });
    assert.deepEqual(readingLeftOf(180, 59.6), { readingLeft: 120, readingOver: false });
    assert.deepEqual(readingLeftOf(180, 180), { readingLeft: 0, readingOver: false });
    assert.deepEqual(readingLeftOf(180, 300), { readingLeft: 0, readingOver: false });
    assert.deepEqual(readingLeftOf(180, 301), { readingLeft: null, readingOver: true });
    // A reading of 1000 seconds: a quarter of it, 250 seconds, is more than 2 minutes.
    assert.deepEqual(readingLeftOf(1000, 1250), { readingLeft: 0, readingOver: false });
    assert.deepEqual(readingLeftOf(1000, 1251), { readingLeft: null, readingOver: true });
    // A reading of 8 minutes, where the two are the same; and one of no time at all, which runs 2 minutes past it.
    assert.deepEqual(readingLeftOf(480, 600), { readingLeft: 0, readingOver: false });
    assert.deepEqual(readingLeftOf(480, 601), { readingLeft: null, readingOver: true });
    assert.deepEqual(readingLeftOf(0, 120), { readingLeft: 0, readingOver: false });
    assert.deepEqual(readingLeftOf(0, 121), { readingLeft: null, readingOver: true });
    // No time while either is not known, or how long it has taken is less than none (this Mac's clock was set back).
    for (const [usual, elapsed] of [[null, 60], [undefined, 60], [Number.NaN, 60], [-1, 60], [180, null], [180, undefined], [180, Number.NaN], [180, -1], [180, Infinity]]) {
      assert.deepEqual(readingLeftOf(usual, elapsed), { readingLeft: null, readingOver: false }, `${usual}, ${elapsed}`);
    }
  });
  it("give the working copy's time from the speed progress.js learned for its step, and none while the speed or the length is not known", () => {
    assert.equal(COPY_STEP, "Making the video for HyperFrames");
    assert.equal(COPY_STEP, WORK_COPY_STEP);
    assert.equal(copyIn({ [COPY_STEP]: 0.1 }, 2400), 240);
    assert.equal(copyIn({ [COPY_STEP]: 0.0999 }, 2400), 240);
    assert.equal(copyIn({ [COPY_STEP]: 0.1, "Asking Claude": 0.31 }, 600), 60);
    for (const [rates, seconds] of [[{}, 2400], [{ [COPY_STEP]: 0.1 }, undefined], [{ [COPY_STEP]: 0.1 }, 0], [{ [COPY_STEP]: 0.1 }, -5], [{ [COPY_STEP]: 0 }, 2400], [{ [COPY_STEP]: "fast" }, 2400], [{ [COPY_STEP]: null }, 2400], [{ "Asking Claude": 0.31 }, 2400]]) assert.equal(copyIn(rates, seconds), null, JSON.stringify([rates, seconds]));
    // The reading's two steps are as they were: the rough cut is made until wave 2 stops the reading making one.
    assert.deepEqual(READING_STEPS, ["Asking Claude", "Making the rough cut"]);
  });
});

describe("the names of videos with no label yet", () => {
  it("tell apart two of one size by when they came, and by a number when that is the same minute; never by a file's name", () => {
    const v = (name, at, aliases = []) => ({ name, at, aliases });
    assert.deepEqual(apart([v("A video of 5 bytes", 1), v("A video of 5 bytes", 2), v("A video of 9 bytes", 3), v("Video of 20 Oct, 14:58 (Mac Studio)", 4, ["Video of 20 Oct, 14:58 (Mac Studio)"])], (ms) => `t${ms}`).map((x) => x.name),
      ["A video of 5 bytes that came at t1", "A video of 5 bytes that came at t2", "A video of 9 bytes", "Video of 20 Oct, 14:58 (Mac Studio)"]);
    assert.deepEqual(apart([v("A video of 5 bytes", 2), v("A video of 5 bytes", 1), v("A video of 5 bytes", 1)], () => "14:58").map((x) => x.name),
      ["A video of 5 bytes that came at 14:58 (3)", "A video of 5 bytes that came at 14:58 (1)", "A video of 5 bytes that came at 14:58 (2)"]);
  });
});

describe("what counts as a change while the guide waits", () => {
  it("is a video come or gone, a stage or an import's step, never the time left or a size", () => {
    const at = (over, next = { done: false, stage: "importing", text: "x", step: "", after: "" }) => ({ facts: { ...BASE, id: "", name: "A video of 5 bytes", ...DROP({ state: "importing", step: "Reading the sound", left: 60, total: 300 }), ...over }, next, folder: null, record: null });
    const base = signatureOf([at({})]);
    assert.equal([WAIT_MS, POLL_MS].join(), "90000,5000");
    assert.equal(signatureOf([at({ name: "A video of 1.2 GB", drop: { here: true, state: "importing", step: "Reading the sound", left: 10, total: 100 } })]), base);
    assert.notEqual(signatureOf([at({ drop: { here: true, state: "importing", step: "Writing the transcript", left: 10, total: 100 } })]), base);
    assert.notEqual(signatureOf([at({}), at({})]), base);
    assert.notEqual(signatureOf([at({}, { done: false, stage: "arriving", text: "x", step: "", after: "" })]), base);
  });
  it("waits only while a video is coming in, being imported, being read, having its video for HyperFrames made, or (PR H5b) a plan's footage made into one video", () => {
    assert.deepEqual(COMING, ["arriving", "importing", "reading-later", "reading", "session-reading", "making-copy", "joining"]);
  });
  it("sees a video pass from the video for HyperFrames being made to its being opened, and not the time left", () => {
    const at = (over) => ({ facts: { ...BASE, ...APP(over) }, next: nextFor({ ...BASE, ...APP(over) }, NONE, NOW), folder: null, record: null });
    const making = signatureOf([at({ copy: { left: 90, usual: 120 } })]);
    assert.equal(signatureOf([at({ copy: { left: 30, usual: null } })]), making);
    assert.notEqual(signatureOf([at({})]), making);
    assert.notEqual(signatureOf([at({ way: "hyperframes", project: PROJECT() })]), signatureOf([at({})]));
    assert.notEqual(signatureOf([at({ way: "hyperframes", project: PROJECT({ exported: true }) })]), signatureOf([at({ way: "hyperframes", project: PROJECT() })]));
  });
});

describe("what guide tell says", () => {
  const JANE = { mac: "Mac Studio", file: "Client Jane.mov", bytes: 5 };
  const at = (facts) => ({ facts, next: nextFor(facts, NONE, NOW), folder: null, record: null });
  const arriving = at({ ...BASE, id: "", name: "A video of 5 bytes", source: JANE, ...DROP() });
  const importing = at({ ...arriving.facts, name: "Video of 20 Oct, 15:00 (Mac Studio)", aliases: ["Video of 20 Oct, 15:00 (Mac Studio)"], ...DROP({ state: "importing", step: "Reading the sound" }) });
  const retry = at({ ...arriving.facts, ...DROP({ state: "retry" }) });
  const waiting = at({ ...BASE, name: "Video of 20 Oct, 15:00 (Mac Studio) (3fa9c1)", kind: null, waiting: true, reading: "none", source: JANE });
  const reading = at({ ...BASE, reading: "none" });
  const later = at({ ...BASE, ...RAW({ reading: "later", readsAt: "10:58" }) });
  const read = at({ ...BASE, offersAnswered: false });
  const failed = at({ ...BASE, reading: "failed" });
  const sessionReading = at({ ...BASE, ...SESSION(), reading: "running" });
  const sessionRead = at({ ...BASE, ...SESSION({ undecided: 2 }) });
  const ops = at({ ...BASE, handoff: OPS_HANDOFF });
  const done = at({ ...BASE, ...SESSION({ choice: "transcript only" }) });
  it("waits up to 5 minutes a round and 12 rounds at most, 60 minutes in all, looking every 15 seconds, and follows a video from its drop folder into Episodes by its file, which it never says", () => {
    assert.deepEqual([UPDATE_MS, TELL_ROUNDS, TELL_MS, TELL_POLL_MS], [300000, 12, 3600000, 15000]);
    // The 60 minutes its last round says it waited are those of its rounds.
    assert.equal(TELL_ROUNDS * UPDATE_MS, TELL_MS);
    const ep = at({ ...BASE, id: "e-20261020-aaaaaa", source: JANE, at: 2 });
    const older = at({ ...BASE, id: "e-20261014-bbbbbb", source: JANE, at: 1 });
    const ID = "e-20261020-aaaaaa";
    assert.deepEqual(trailOf(arriving.facts), { ...JANE, growing: true, came: 0 });
    assert.deepEqual(trailOf(importing.facts), { ...JANE, growing: false, came: 0 });
    assert.deepEqual(trailOf(ep.facts), { id: ID, ...JANE });
    assert.deepEqual(trailOf(reading.facts), { id: BASE.id });
    // In a drop folder by its Mac and file, whose size grows while it comes in.
    const grown = at({ ...arriving.facts, source: { ...JANE, bytes: 9 } });
    assert.deepEqual(follow(trailOf(arriving.facts), [ep, grown]), { item: grown, trail: { ...JANE, bytes: 9, growing: true, came: 0 } });
    // Out of it, by the newest answered video that holds a file of that name and size; then by its id, with its file.
    assert.deepEqual(follow(JANE, [older, ep]), { item: ep, trail: { id: ID, ...JANE } });
    assert.equal(follow({ ...JANE, bytes: 9 }, [older, ep]), null);
    // A file still coming in when last seen may grow and be filed before the next look: then a larger one, filed since it came.
    const ep9 = at({ ...ep.facts, source: { ...JANE, bytes: 9 } });
    assert.deepEqual(follow({ ...JANE, growing: true, came: 2 }, [older, ep9]), { item: ep9, trail: { id: ID, ...JANE, bytes: 9 } });
    assert.equal(follow({ ...JANE, bytes: 9, growing: true, came: 0 }, [ep]), null);
    assert.equal(follow({ ...JANE, growing: true, came: 2 }, [at({ ...older.facts, source: { ...JANE, bytes: 9 } })]), null);
    // A file of that name in the other Mac's drop folder is another video.
    assert.equal(follow({ ...JANE, mac: "Sallie's laptop" }, [grown]), null);
    assert.deepEqual(follow({ id: ID, ...JANE }, [older, ep]), { item: ep, trail: { id: ID, ...JANE } });
    assert.deepEqual(follow({ id: ID }, [older, ep]), { item: ep, trail: { id: ID } });
    assert.equal(follow({ id: "e-20261020-cccccc" }, [ep]), null);
    // By its id, until the import of its file, at its size, did not finish: then by that file in its drop folder.
    assert.deepEqual(follow({ id: ID, ...JANE }, [ep, retry]), { item: retry, trail: { id: ID, ...JANE } });
    assert.equal(follow({ id: ID, ...JANE }, [ep, arriving]).item, ep);
    assert.equal(follow({ id: ID, ...JANE }, [ep, at({ ...retry.facts, source: { ...JANE, bytes: 9 } })]).item, ep);
    assert.equal(follow({ id: ID }, [ep, retry]).item, ep);
  });
  it("says in one line that it is ready, that Claude has read it, or its next step; and nothing while it is still on its way", () => {
    for (const [was, seen, now, want] of [
      [arriving, arriving, arriving, null],
      [arriving, arriving, importing, null],
      [later, later, reading, null],
      [arriving, importing, null, 'Video of 20 Oct, 15:00 (Mac Studio) is not under way any more. Say "what\'s next?" to see the ones that are.'],
      [importing, importing, waiting, 'Video of 20 Oct, 15:00 (Mac Studio) (3fa9c1): It is ready. It is waiting for your answer. Say "what\'s waiting?" to see its card.'],
      [importing, importing, reading, 'Pricing talk (3fa9c1): It is ready. Claude is reading it. A notice comes when it is done; then say "what did Claude find?".'],
      [importing, importing, retry, 'A video of 5 bytes: Its import did not finish. Say "try it again".'],
      [reading, reading, read, 'Pricing talk (3fa9c1): Claude has read it. Say "what did Claude find?", then answer the spellings card.'],
      [sessionReading, sessionReading, sessionRead, 'Pricing talk (3fa9c1): Claude has read it. Keep, drop or change each of its principles and Reel ideas. Say "show me the principles".'],
      [reading, reading, failed, 'Pricing talk (3fa9c1): Claude\'s reading of it did not finish. Say "how far is it?" to see why.'],
      // Nothing on its way: its next step at once, as the guide says it.
      [waiting, waiting, waiting, 'Video of 20 Oct, 15:00 (Mac Studio) (3fa9c1): It is waiting for your answer. Say "what\'s waiting?" to see its card.'],
      [read, read, read, 'Pricing talk (3fa9c1): Claude has read it. Say "what did Claude find?", then answer the spellings card.'],
      [ops, ops, ops, `Pricing talk (3fa9c1): In BRIMM Ops: ${OPS_TEXTS.taken}`],
      [retry, retry, retry, 'A video of 5 bytes: Its import did not finish. Say "try it again".'],
      [done, done, done, "Pricing talk (3fa9c1) is done: nothing is left to do for it."]
    ]) assert.equal(told(was, seen, now), want, JSON.stringify([was.next.stage, now && now.next.stage]));
    assert.equal(stillLine(arriving), 'A video of 5 bytes: It is still on its way after 60 minutes. It is coming into your drop folder. Wait for the "Ready" notice.');
  });
  it("says of a video still on its way at the end of a round that it is, with its next step and any time left that gives; then the line for her chat to run it again as the next round", () => {
    const timed = at({ ...BASE, reading: "running", readingLeft: 180, readingOver: false });
    const over = at({ ...BASE, reading: "running", readingLeft: null, readingOver: true });
    for (const [item, want] of [
      [arriving, 'A video of 5 bytes: Still on its way. It is coming into your drop folder. Wait for the "Ready" notice.'],
      [reading, 'Pricing talk (3fa9c1): Still on its way. Claude is reading it. A notice comes when it is done; then say "what did Claude find?".'],
      [timed, 'Pricing talk (3fa9c1): Still on its way. Claude is reading it, about 3 minutes left. A notice comes when it is done; then say "what did Claude find?".'],
      [over, 'Pricing talk (3fa9c1): Still on its way. Claude is reading it, and it is taking longer than usual. A notice comes when it is done; then say "what did Claude find?".']
    ]) assert.equal(progressLine(item), want, item.next.stage);
    // The command her chat runs next names the video as the round last saw it, by words the next round finds it by, whatever words found
    // it in this one: its id, or, in a drop folder, its label. Each is one word as her guards take one (studio.js WORD), which a shell
    // reads back as it is: in double quotes, as every id and label Studio makes can be, the labels of Sallie's laptop among them.
    assert.equal(AGAIN(reading, 1), 'For Claude: still on its way. Run this in the background next: guide "e-20261020-3fa9c1" tell 2');
    assert.equal(AGAIN(importing, 11), 'For Claude: still on its way. Run this in the background next: guide "Video of 20 Oct, 15:00 (Mac Studio)" tell 12');
    const labelled = (name) => at({ ...importing.facts, name, aliases: [name] });
    const LAPTOP = "Video of 13 Dec, 10:40 (Sallie's laptop)";
    assert.equal(AGAIN(labelled(LAPTOP), 1), `For Claude: still on its way. Run this in the background next: guide "${LAPTOP}" tell 2`);
    // A label holding what a shell reads inside double quotes (a ", a $, a backtick or a backslash), and no ': in single quotes.
    const SHELLY = 'The "big" talk $(echo no) `echo no` \\ !';
    assert.equal(AGAIN(labelled(SHELLY), 2), `For Claude: still on its way. Run this in the background next: guide '${SHELLY}' tell 3`);
    // A label neither can hold, with a ' as well, or with a line break: no line for her chat, so the round ends with the line before it.
    for (const odd of [`Sallie's "big" talk $(echo no) \`echo no\``, "Video of 13 Dec, 10:40\n(Mac Studio)", "Video of 13 Dec, 10:40\r(Mac Studio)"]) {
      assert.equal(AGAIN(labelled(odd), 2), null, JSON.stringify(odd));
    }
    // Her guard lets each command through whole, in the background, as her skill runs it: this Mac's node and edit.js, then its words.
    for (const item of [reading, labelled(LAPTOP), labelled(SHELLY)]) {
      const line = AGAIN(item, 1);
      const command = `${EDIT} ${line.slice(line.indexOf("next: ") + "next: ".length)}`;
      const asked = { tool_name: "Bash", tool_input: { command, description: "x", run_in_background: true } };
      assert.deepEqual(guardDecision(asked, { checkout: CHECKOUT, node: NODE }), { decision: "allow", reason: "BRIMM Video Studio's own command" }, command);
    }
    // A line for her chat, which her skill tells by how it starts and never says to her, as it tells Reel Kit's.
    assert.equal(FOR_CLAUDE, KIT_FOR_CLAUDE);
    assert.ok(AGAIN(reading, 1).startsWith(FOR_CLAUDE));
  });
  it("knows a file in a drop folder with no label yet only by a name its size gives it, and any other video by its label or its id", () => {
    const grown = at({ ...arriving.facts, name: "A video of 9 bytes", source: { ...JANE, bytes: 9 } });
    assert.deepEqual([arriving, grown, importing, waiting, reading].map(namedBySize), [true, true, false, false, false]);
  });
  it("keeps waiting while a finish copies, and says in one line that its hand-off is ready as soon as it is written, not when its late check has been made", () => {
    const RAW_HANDOFF = { ...OPS_HANDOFF, kind: "raw" };
    const exported = { ...BASE, ...APP({ way: "hyperframes", project: PROJECT({ exported: true }) }) };
    const CHECKING = { due: NOW + 900000, took: ["Downloads"] };
    const first = at({ ...exported, finishRunning: true });
    const second = at({ ...exported, finishRunning: true, handoff: RAW_HANDOFF });
    const stage = (item) => item.next.stage;
    assert.deepEqual([first, second].map(stage), ["finish-running", "finish-running"]);
    // The hand-off the finish wrote: a revision above the one before, or the first.
    const written = { ...RAW_HANDOFF, revision: 2, at: RAW_HANDOFF.at + 600000 };
    const READY = (text) => `Pricing talk (3fa9c1): Its hand-off is ready. In BRIMM Ops: ${text}`;
    const TAKE = OPS_TEXTS.taken + OPS_TEXTS.online;
    const FAILED = 'Pricing talk (3fa9c1): Its finish did not write a hand-off. Say "how far is it?" to see why.';
    for (const [was, seen, now, want] of [
      // Still copying, as the first finish or a second one.
      [first, first, first, null],
      [second, second, second, null],
      [first, first, second, null],
      // The hand-off is written and the finish waits for its late check: it is ready, now.
      [first, first, at({ ...exported, finishRunning: true, handoff: { ...RAW_HANDOFF, revision: 1 }, checking: CHECKING }), READY(TAKE)],
      [second, second, at({ ...exported, finishRunning: true, handoff: written, checking: CHECKING }), READY(TAKE)],
      // Its marker says it wrote the hand-off, whatever the hand-off the guide read is.
      [second, second, at({ ...exported, finishRunning: true, handoff: RAW_HANDOFF, checking: CHECKING }), READY(TAKE)],
      // The run has ended well, and was not looked at while it waited.
      [first, first, at({ ...exported, handoff: RAW_HANDOFF }), READY(TAKE)],
      [second, first, at({ ...exported, handoff: written }), READY(TAKE)],
      // The run has ended without a hand-off: the first finish wrote none, the second the hand-off it had.
      [first, first, at(exported), FAILED],
      [second, second, at({ ...exported, handoff: RAW_HANDOFF }), FAILED],
      [first, first, at({ ...exported, offersAnswered: false }), FAILED],
      // A finish her yes started that ended without a hand-off before the first look (a run that began and ended at once): that is said
      // at the first look, in place of the step from before it. A finish at work is waited for all the same.
      [at({ ...exported, finishFailed: true }), at({ ...exported, finishFailed: true }), at({ ...exported, finishFailed: true }), FAILED],
      [first, first, at({ ...exported, finishRunning: true, finishFailed: true }), null],
      // Not under way any more.
      [first, first, null, 'Pricing talk (3fa9c1) is not under way any more. Say "what\'s next?" to see the ones that are.'],
      // A finish she is not waiting for (it was not running when she asked) is its next step at once, as for any video.
      [at({ ...exported, handoff: RAW_HANDOFF }), at({ ...exported, handoff: RAW_HANDOFF }), at({ ...exported, handoff: RAW_HANDOFF }), `Pricing talk (3fa9c1): In BRIMM Ops: ${TAKE}`]
    ]) assert.equal(told(was, seen, now), want, JSON.stringify([stage(was), now && stage(now)]));
    // Past an hour a finish still copying is still on its way, with its step, and says where to see how far it is.
    assert.equal(stillLine(first), 'Pricing talk (3fa9c1): It is still on its way after 60 minutes. Its finish is running. The panel shows how far it is.');
  });
  it("keeps waiting while the video for HyperFrames is made, and says the next step in one line when it is done", () => {
    const making = at({ ...BASE, ...APP({ copy: { left: 90, usual: null } }) });
    const later = at({ ...BASE, ...APP({ copy: { left: 30, usual: null } }) });
    const open = at({ ...BASE, ...APP() });
    const editing = at({ ...BASE, ...APP({ way: "hyperframes", project: PROJECT({ last: "today at 3:41 pm" }) }) });
    const stage = (item) => item.next.stage;
    assert.deepEqual([making, later, open, editing].map(stage), ["making-copy", "making-copy", "open-app", "in-app"]);
    for (const [was, seen, now, want] of [
      [making, making, making, null],
      [making, making, later, null],
      [making, later, open, 'Pricing talk (3fa9c1): Say "open it in HyperFrames" to edit it there.'],
      // A finish that failed before it is none of what has happened since the first look: the step is said, as the guide says it.
      [making, making, at({ ...BASE, ...APP(), finishFailed: true }), 'Pricing talk (3fa9c1): Say "open it in HyperFrames" to edit it there.'],
      [making, making, editing, 'Pricing talk (3fa9c1): Edit it in HyperFrames. Your last request there was today at 3:41 pm. When you are done, export it on This Mac, as MP4, then say "hand it off".'],
      [making, making, null, 'Pricing talk (3fa9c1) is not under way any more. Say "what\'s next?" to see the ones that are.'],
      // A video with nothing on its way gets its next step at once.
      [open, open, open, 'Pricing talk (3fa9c1): Say "open it in HyperFrames" to edit it there.'],
      [editing, editing, editing, 'Pricing talk (3fa9c1): Edit it in HyperFrames. Your last request there was today at 3:41 pm. When you are done, export it on This Mac, as MP4, then say "hand it off".']
    ]) assert.equal(told(was, seen, now), want, JSON.stringify([stage(was), stage(seen), now && stage(now)]));
    // Past an hour it is still on its way, with its step.
    assert.equal(stillLine(making), 'Pricing talk (3fa9c1): It is still on its way after 60 minutes. The video for HyperFrames is being made, about 2 minutes left. Say "open it in HyperFrames" when it is done.');
    // It is followed by its id, as every video in Episodes is.
    assert.deepEqual(trailOf(making.facts), { id: BASE.id });
  });
});

describe("the step of a planned video: film it, then what its footage is (PR H4, H5a)", () => {
  const NOTES = { version: 1, handoffs: {}, finished: {} };
  const NOW = Date.parse("2026-11-04T12:00:00-05:00");
  const plan = (planned) => ({ name: "Too many SKUs (400000)", id: "e-20261104-400000", kind: null, waiting: false, planned });
  const FILM = "Film it to its shot list, then drop the files in your drop folder. To read the teleprompter script, say 'show me the script': it opens as a copy to read, and changes come through the chat.";
  const TOLD = (footage) => `Its footage so far: ${footage}. When it is all in, say "that's all the footage".`;
  it("is film while no footage has come, as it was: a script, with no footage given or none counted", () => {
    for (const planned of [{ route: "script", voice: null }, { route: "script", voice: null, footage: "" }]) {
      assert.deepEqual(nextFor(plan(planned), NOTES, NOW), { done: false, stage: "film", text: FILM, step: "", after: "" });
    }
  });
  it("is footage once a script has some, saying what it has in the words it is given, and when to say it is all in", () => {
    for (const footage of ["1 talking part", "2 talking parts, 1 screen recording and 2 b-roll clips", "1 screen recording and 1 b-roll clip"]) {
      assert.deepEqual(nextFor(plan({ route: "script", voice: null, footage }), NOTES, NOW), { done: false, stage: "footage", text: TOLD(footage), step: "", after: "" }, footage);
    }
  });
  it("is the same step for an explainer whatever footage it is given: an explainer has none, and its voice is its step", () => {
    const VOICE = "Record the voiceover from the teleprompter script, then drop the sound file in your drop folder.";
    for (const footage of [undefined, "", "1 talking part"]) {
      assert.equal(nextFor(plan({ route: "explainer", voice: null, footage }), NOTES, NOW).text, VOICE);
      assert.equal(nextFor(plan({ route: "explainer", voice: "heygen", footage }), NOTES, NOW).text, "When the HyperFrames part is ready, you'll choose the HeyGen voice there.");
    }
  });
  it("comes before BRIMM Ops' steps and changes none of them: the stage is not ops, and a hand-off's steps say what they said", () => {
    const next = nextFor(plan({ route: "script", voice: null, footage: "1 talking part" }), NOTES, NOW);
    assert.notEqual(next.stage, "ops");
    assert.equal(next.step, "");
    assert.deepEqual(OPS, { episode: ["taken", "kit", "posted", "live", "cascade"], "short video": ["taken", "posttext", "posted"], session: ["taken", "checked"], withdrawal: ["withdrawn"] });
    assert.equal(opsText(HANDOFF(), "taken", false, null), OPS_TEXTS.taken);
    assert.equal(opsText(HANDOFF({ kind: "raw" }), "taken", false, null), OPS_TEXTS.taken + OPS_TEXTS.online);
    assert.equal(opsText(HANDOFF(), "cascade", false, NOTE({ step: "cascade" })), OPS_TEXTS.cascade);
  });
});

describe("the step of a planned video whose footage is being made into one video, or could not be (PR H5b)", () => {
  const NOTES = { version: 1, handoffs: {}, finished: {} };
  const NOW = Date.parse("2026-11-04T12:00:00-05:00");
  const plan = (planned) => ({ name: "Too many SKUs (400000)", id: "e-20261104-400000", kind: null, waiting: false, planned });
  const SCRIPT = { route: "script", voice: null, footage: "1 talking part and 2 b-roll clips" };
  const JOINING = "Its footage is being made into one video. A notice comes when it is ready.";
  const FAILED = 'Its footage could not be made into one video. Say "how far is it?" to see why.';
  it("is joining while the run that makes its video is at work: a script's, with a notice to come, ahead of the footage it has", () => {
    assert.deepEqual(nextFor(plan({ ...SCRIPT, joining: true }), NOTES, NOW), { done: false, stage: "joining", text: JOINING, step: "", after: "" });
    assert.equal(nextFor(plan({ ...SCRIPT, footage: "", joining: true }), NOTES, NOW).stage, "joining");
    assert.equal(JOINING, "Its footage is being made into one video. A notice comes when it is ready.");
  });
  it("is join-failed when its last run ended and it is still a plan, and says how to see why", () => {
    assert.deepEqual(nextFor(plan({ ...SCRIPT, joinFailed: true }), NOTES, NOW), { done: false, stage: "join-failed", text: FAILED, step: "", after: "" });
    // A run at work again is the run that is at work, not the one before.
    assert.equal(nextFor(plan({ ...SCRIPT, joining: true, joinFailed: true }), NOTES, NOW).stage, "joining");
    assert.equal(FAILED, 'Its footage could not be made into one video. Say "how far is it?" to see why.');
  });
  it("is the step it was for a plan with neither; an explainer's run takes its voice in (PR H6, guide: explainer.test.js)", () => {
    assert.equal(nextFor(plan(SCRIPT), NOTES, NOW).stage, "footage");
    assert.equal(nextFor(plan({ ...SCRIPT, joining: false, joinFailed: false }), NOTES, NOW).stage, "footage");
    for (const [flags, stage] of [[{ joining: true }, "joining"], [{ joinFailed: true }, "join-failed"]]) assert.equal(nextFor(plan({ route: "explainer", voice: null, ...flags }), NOTES, NOW).stage, stage);
  });
  it("comes before BRIMM Ops' steps and changes none of them", () => {
    for (const planned of [{ ...SCRIPT, joining: true }, { ...SCRIPT, joinFailed: true }]) {
      const next = nextFor(plan(planned), NOTES, NOW);
      assert.deepEqual([next.stage === "ops", next.step, next.after], [false, "", ""]);
    }
    assert.deepEqual(OPS, { episode: ["taken", "kit", "posted", "live", "cascade"], "short video": ["taken", "posttext", "posted"], session: ["taken", "checked"], withdrawal: ["withdrawn"] });
  });
  it("is on its way, for `guide wait` and `guide tell`, while it is joining: and it says its next step, in one line, when the run has ended", () => {
    assert.ok(COMING.includes("joining"));
    const item = (facts) => ({ facts, next: nextFor(facts, NOTES, NOW), folder: null, record: null });
    const joining = item(plan({ ...SCRIPT, joining: true }));
    const video = item({ ...BASE, kind: "raw", way: "unopened", app: true, reading: "later", readsAt: "12:20" });
    const failed = item(plan({ ...SCRIPT, joinFailed: true }));
    assert.equal(told(joining, joining, joining), null);
    assert.equal(told(joining, joining, failed), `Too many SKUs (400000): ${FAILED}`);
    assert.equal(told(joining, joining, video), `${video.facts.name}: ${video.next.text}`);
    assert.equal(told(joining, joining, null), 'Too many SKUs (400000) is not under way any more. Say "what\'s next?" to see the ones that are.');
  });
});

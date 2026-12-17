// The library window's pure parts (spec 2026-12-16-library-window-design, 5.1, 5.2, 5.4 and Appendix A). `edit.js library` builds its
// one JSON line from the guide's own pass, and takes from here everything that is a rule rather than a read:
//   VIEWS            the sidebar's videos views, in order, each with its words and the line it shows when empty
//   LIFECYCLE        the five views a video is in at most one of
//   STAGES           every stage the guide can return, and the library's own: its row words, its view, its button rule and its step on the trail
//   stageOf(id, …)   a stage's id, words and view for one row, another Mac's video put in In progress rather than Waiting on you
// Everything here is pure: nothing is read or written, and this file never imports edit.js. Every line she reads is Jason's to approve
// word for word: tests/fixtures/library-words.json is the list, and tests/library.test.js holds every word here to it.
import { spokenMac } from "./kinds.js";

/** The sidebar's videos views, in its order (5.1). Archived joins them in L4. */
export const VIEWS = Object.freeze([
  { id: "waiting", words: "Waiting on you", empty: "Nothing is waiting on you." },
  { id: "progress", words: "In progress", empty: "Nothing in progress." },
  { id: "handed", words: "Handed off", empty: "Nothing handed off yet." },
  { id: "planned", words: "Planned", empty: "No planned videos." },
  { id: "sessions", words: "Sessions", empty: "No sessions." },
  { id: "left", words: "Left alone", empty: "Nothing left alone." },
  { id: "all", words: "All", empty: "No videos yet. Put a video in your drop folder and it shows here." },
].map((v) => Object.freeze(v)));

/** The views every unarchived video is in at most one of, by its stage (5.1). Sessions and All are not among them. */
export const LIFECYCLE = Object.freeze(["waiting", "progress", "handed", "planned", "left"]);

/** @typedef {"Imported"|"Answered"|"Read"|"Named"|"Chosen"|"Planned"|"Filmed"|"In HyperFrames"|"Exported"|"Handed off"} TrailStep
    The step of the trail a stage stands at: the last step the video has reached, as the trail shows it "now" (the output's sample: Exported is
    "now" once it is exported). A video's trail is Imported › Answered › Read › Named › In HyperFrames › Exported › Handed off, a session's
    Imported › Answered › Read › Chosen › Handed off, a plan's Planned › Filmed › In HyperFrames › Exported › Handed off. A stage the guide gives
    to more than one kind (conflicted, waits-v2, reading-failed, open-elsewhere) has the step of the trail it is most often on. */

/** @typedef {{ label: string, say?: string, lead?: true, run?: string[] }} ButtonRule
    The row's one button, as the table words it; Task 7's buttonOf makes it the row's button.
    - `say`: the sentence it copies, with "<name>" where the video's name goes.
    - `lead`: it copies the stage's lead prompt, the first option `cardFor` gives (prompts.js).
    - `run`: the command it runs, the record's id and "--json" still to add: ["app"] or ["guide", "ops"].
    - none of these: Talk to Claude's sentence, "What's next for “<name>”?". */

const talk = Object.freeze({ label: "Talk to Claude" });
const talkLead = Object.freeze({ label: "Talk to Claude", lead: true });
const handOff = Object.freeze({ label: "Hand it off…", say: "Hand off “<name>”" });
const openApp = Object.freeze({ label: "Open in HyperFrames", run: Object.freeze(["app"]) });

/** One stage of the table. `words` is a string, or a function of the stage's facts: `mac` (the Mac as Studio speaks it, or "another Mac"
    when no Mac was given), `day`, `revision`. A fact not given is left out of the words, never said as "undefined". */
const stage = (words, view, button, at) => Object.freeze({ words, view, button, at });

/** Every stage the guide can return (each toDo of guide.js, BRIMM Ops' step `ops`, `done` and each Reel Kit state's), from Appendix A; the
    stages Appendix A leaves out are drafted by its rules (the plan's Task 6). Then the library's own: left alone, from before the card, made
    by a newer Studio, a record that can't be read, and a record still arriving from Dropbox. The guide's own `arriving` is a drop file coming
    into a drop folder, so the library's record still arriving is `record-arriving`. */
export const STAGES = Object.freeze({
  // A drop file, and its import.
  arriving: stage("Arriving…", "progress", null, "Imported"),
  importing: stage("Importing…", "progress", null, "Imported"),
  retry: stage("The import stopped", "waiting", Object.freeze({ label: "Try again…", say: "Try it again" }), "Imported"),
  blocked: stage("Can't be read yet", "waiting", Object.freeze({ label: "Talk to Claude", say: "Look again" }), "Imported"),
  zoom: stage("Held: Zoom download", "waiting", null, "Imported"),
  // Its card, and the Macs it is on.
  waiting: stage("Needs your answer", "waiting", Object.freeze({ label: "Answer…", say: "What's waiting?" }), "Imported"),
  "answering-elsewhere": stage(({ mac }) => `Being answered on ${mac}`, "progress", null, "Imported"),
  "open-elsewhere": stage(({ mac }) => `Open on ${mac}`, "progress", null, "In HyperFrames"),
  "on-other-mac": stage(({ mac }) => `On ${mac}`, "progress", null, "Imported"),
  "held-session": stage("Held beside a session", "waiting", Object.freeze({ label: "Talk to Claude", say: "It was a session after all" }), "Imported"),
  conflicted: stage("Dropbox kept two copies", "waiting", Object.freeze({ label: "Talk to Claude", say: "Sort out the conflict" }), "Imported"),
  // Claude's reading, and what it found.
  reading: stage("Claude is reading", "progress", null, "Answered"),
  "reading-later": stage("Claude is reading", "progress", null, "Answered"),
  "reading-failed": stage("The reading stopped", "waiting", talk, "Answered"),
  "readings-off": stage("Readings are off here", "waiting", null, "Answered"),
  spellings: stage("Check spellings", "waiting", Object.freeze({ label: "Check spellings", say: "What did Claude find in “<name>”?" }), "Read"),
  name: stage("Needs a name", "waiting", Object.freeze({ label: "Name…", say: "Give “<name>” its name" }), "Read"),
  // Its edit: HyperFrames, or Reel Kit.
  "kit-offer": stage("Choose how to edit it", "waiting", talk, "Named"),
  "open-app": stage("Ready to edit", "waiting", openApp, "Named"),
  "making-copy": stage("Making the copy for HyperFrames", "progress", null, "Named"),
  "in-app": stage("In HyperFrames", "progress", openApp, "In HyperFrames"),
  "app-off": stage("HyperFrames isn't set up here", "waiting", null, "Named"),
  "clip-next": stage("Ready to edit or hand off", "waiting", handOff, "Named"),
  exported: stage("Exported", "waiting", handOff, "Exported"),
  "reel-kit-queued": stage("Reel Kit: working", "progress", null, "Named"),
  "reel-kit-working": stage("Reel Kit: working", "progress", null, "Named"),
  "reel-kit-rendering": stage("Reel Kit: working", "progress", null, "Named"),
  "reel-kit-storyboard": stage("Reel Kit: your turn", "waiting", talkLead, "Named"),
  "reel-kit-ready": stage("Reel Kit: your turn", "waiting", talkLead, "Named"),
  "reel-kit-stopped": stage("Reel Kit: stopped", "waiting", talk, "Named"),
  "reel-kit-refused": stage("Reel Kit: stopped", "waiting", talk, "Named"),
  "reel-kit-render-failed": stage("Reel Kit: stopped", "waiting", talk, "Named"),
  "reel-kit-failed": stage("Reel Kit: stopped", "waiting", talk, "Named"),
  "reel-kit-unread": stage("Reel Kit: can't be read", "waiting", null, "Named"),
  "reel-kit-opened": stage("Open in HyperFrames", "waiting", Object.freeze({ label: "Hand it off…", lead: true }), "In HyperFrames"),
  "reel-kit-rendered": stage("Exported", "waiting", handOff, "Exported"),
  // Its hand-off, and BRIMM Ops.
  "reels-exported": stage("Reels exported", "waiting", Object.freeze({ label: "Hand off the Reels…", lead: true }), "Handed off"),
  // A finished video arrives made: its next step is its hand-off.
  "handoff-owed": stage("Ready to hand off", "waiting", handOff, "Exported"),
  "waits-v2": stage("Waiting for version 2 here", "waiting", null, "Exported"),
  "finish-running": stage("Handing off…", "progress", null, "Exported"),
  ops: stage(({ day, revision }) => [day ? `Handed off ${day}` : "Handed off", revision != null && revision !== "" ? `revision ${revision}` : "", "waiting in BRIMM Ops"].filter(Boolean).join(" · "), "handed", Object.freeze({ label: "Open BRIMM Ops", run: Object.freeze(["guide", "ops"]) }), "Handed off"),
  done: stage("Done", "handed", null, "Handed off"),
  // A client or group session. Hand it off… is never offered for one: it has its own prompts.
  "session-mark": stage("Session: your choice", "waiting", talkLead, "Answered"),
  "session-choice": stage("Session: your choice", "waiting", talkLead, "Answered"),
  "session-empty-owed": stage("Session: your choice", "waiting", talkLead, "Answered"),
  "session-off": stage("Session: readings are off here", "waiting", null, "Answered"),
  "session-reading": stage("Claude is reading", "progress", null, "Answered"),
  "session-decide": stage("Session: your choice", "waiting", talkLead, "Read"),
  // Every item decided, its hand-off still to write when she says "done" (guide.js): hers to do, so Waiting on you, its button the stage's
  // lead prompt, "Done" (prompts.js). Claude's call, for Jason to overturn: Appendix A put it with the handed-off videos, words "Done".
  "session-done": stage("Session: your choice", "waiting", talkLead, "Chosen"),
  // A planned video.
  film: stage("Planned", "planned", talk, "Planned"),
  footage: stage("Planned", "planned", talk, "Planned"),
  "heygen-voice": stage("Planned", "planned", talk, "In HyperFrames"),
  "heygen-open": stage("Planned", "planned", talk, "In HyperFrames"),
  joining: stage("Joining the parts", "progress", null, "Filmed"),
  "join-failed": stage("The join stopped", "waiting", talk, "Filmed"),
  // The library's own.
  "left-alone": stage("Left alone", "left", null, "Imported"),
  "before-card": stage("From an earlier Studio", null, null, "Imported"),
  newer: stage("Made by a newer Studio", null, null, "Imported"),
  unreadable: stage("Record can't be read", "waiting", null, "Imported"),
  "record-arriving": stage("Arriving from Dropbox…", "progress", null, "Imported"),
});

/** One row's stage: its id, its words and its view. `mac` is the Mac the guide's own words name (answering-elsewhere, open-elsewhere,
    on-other-mac), `day` and `revision` BRIMM Ops' hand-off's. A video another Mac keeps (`otherMac`) is never in Waiting on you: nothing about it
    is hers to do on this Mac, so a stage whose view would be that is In progress, and its words say the Mac after the stage's (5.1, 5.2). */
export function stageOf(id, { otherMac = "", mac = "", day, revision } = {}) {
  const row = Object.hasOwn(STAGES, id) ? STAGES[id] : null;
  if (!row) throw new Error(`The library has no stage "${id}".`);
  const on = mac || otherMac;
  const words = typeof row.words === "function" ? row.words({ mac: on ? spokenMac(on) : "another Mac", day, revision }) : row.words;
  if (!otherMac) return { id, words, view: row.view };
  return { id, words: `${words} · on ${spokenMac(otherMac)}`, view: row.view === "waiting" ? "progress" : row.view };
}

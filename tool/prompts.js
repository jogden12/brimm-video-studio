// Studio's prompt guide (spec 2026-12-10-prompt-guide-design): the one list of every prompt Sallie can say in her Studio chat, the steps of
// the workflow they belong to, and what Studio never does, with the cards built from it. Her chat asks only cards Studio printed, word for
// word, so every label here is a phrase of her skill (tests/prompts.test.js ties the two together, and every stage of guide.js to a step).
//   STEPS            the flowchart's steps, in order: each with the guide's stages it holds
//   PROMPTS          each prompt as her skill words it, in the order cards take them
//   NOT_HERE         what Studio never does: one line on why, then where it is done
//   cardFor(facts)   the prompt card for one video (edit.js guideItems' facts, with `stage` and `reelNumbers`), or for none (null)
//   likeCard(says)   a card of the prompts she likely meant, worded only from the list
//   stepCard(id)     the card for a how-to question about one step, with no video's facts
// Everything here is pure: nothing is read or written. Every line she reads (a step's line, a prompt's `does`, a "not here" line) is
// Jason's to approve word for word.

const freeze = (value) => {
  if (value && typeof value === "object") {
    for (const inner of Object.values(value)) freeze(inner);
    Object.freeze(value);
  }
  return value;
};

const kit = (state) => `reel-kit-${state}`;

/** The flowchart's steps, in its order. `lane` is where its box sits: the main lane from drop to BRIMM Ops, Reel Kit's, a client or group
    session's, a video from a script's, and "any time". Each stage the guide can return (guide.js's toDo stages, BRIMM Ops' `ops`, `done`, and
    each Reel Kit state's) is in exactly one step; a stage any route can reach is in the "any time" step. */
export const STEPS = freeze([
  { id: "drop", title: "Drop it in", line: "Put the video in your drop folder, and Studio brings it in.", lane: "main", stages: ["arriving", "importing", "retry", "zoom"] },
  { id: "kind", title: "Say what it is", line: "Answer its card: what kind of video it is.", lane: "main", stages: ["answering-elsewhere", "held-session"] },
  { id: "read", title: "Claude reads it", line: "Claude reads it and makes a rough cut. A notice comes when it's done.", lane: "main", stages: ["reading", "reading-later", "reading-failed", "readings-off"] },
  { id: "spellings", title: "Spellings and name", line: "Check the names Claude heard, and name a raw episode.", lane: "main", stages: ["spellings", "name", "handoff-owed"] },
  { id: "edit", title: "Choose how to edit it", line: "Reel Kit, HyperFrames, or hand it off as it is.", lane: "main", stages: ["kit-offer", "clip-next"] },
  { id: "hyperframes", title: "Edit in HyperFrames", line: "Edit it in HyperFrames, then export it on this Mac.", lane: "main", stages: ["app-off", "open-app", "making-copy", "in-app", "exported"] },
  { id: "reel-kit", title: "A Reel Kit edit", line: "Reel Kit makes the edit for you. Ask how it's going.", lane: "reel-kit", stages: ["queued", "working", "rendering", "stopped", "failed", "refused", "render-failed", "unread"].map(kit) },
  { id: "reel-kit-storyboard", title: "Storyboard and notes", line: "Look at its storyboard, leave your notes, then build it.", lane: "reel-kit", stages: [kit("storyboard")] },
  { id: "reel-kit-render", title: "Render it", line: "Render it, or change it in HyperFrames, then hand it off.", lane: "reel-kit", stages: ["ready", "opened", "rendered"].map(kit) },
  { id: "reel-kit-style", title: "Your Reel Kit style", line: "See or change the look Reel Kit gives your edits.", lane: "reel-kit", stages: [] },
  { id: "handoff", title: "Hand it off", line: "Studio checks what you made and writes its hand-off for BRIMM Ops.", lane: "main", stages: ["finish-running", "reels-exported"] },
  { id: "ops", title: "BRIMM Ops", line: "Its steps in BRIMM Ops, up to posting what you approve.", lane: "main", stages: ["ops", "done"] },
  { id: "session", title: "A client or group session", line: "Choose what you want from it: its teachings, or the transcript only.", lane: "session", stages: ["session-mark", "session-choice", "session-off", "session-reading", "session-empty-owed"] },
  { id: "session-decide", title: "Its principles and Reel ideas", line: "Keep, drop or change each one, then say it's done.", lane: "session", stages: ["session-decide", "session-done"] },
  { id: "script-plan", title: "A plan from your script", line: "Claude makes a plan from your script before you film.", lane: "script", stages: [] },
  { id: "script-film", title: "Film it and drop the footage", line: "Film it to its shot list, then drop the files in your drop folder.", lane: "script", stages: ["film", "footage", "joining", "join-failed"] },
  { id: "script-voice", title: "The HeyGen voice", line: "Choose the HeyGen voice in HyperFrames, then say it's done.", lane: "script", stages: ["heygen-open", "heygen-voice"] },
  { id: "any", title: "Any time", line: "What's waiting, how far things have got, and corrections.", lane: "any", stages: ["waiting", "waits-v2", "on-other-mac", "open-elsewhere", "blocked", "conflicted"] }
]);

/** One prompt. `say` and `also` are her skill's own words for it, exactly; `does` is its one plain line; `steps` the steps it is shown at;
    `card: false` keeps off every card a prompt whose words only she can fill (a placeholder, an example name or number), and "Help", which
    asks for the card itself; `when` the facts it
    needs: `notSession` (never a client or group session), `app` (HyperFrames on this Mac), `kit` (Reel Kit set up, and the video seen upright
    or in Reel Kit already), `reel` (a Reel of the video's, whose number fills "Reel 2"), `session` (a client or group session itself, not a
    video the gate holds as one), `teachings` (a session, whose teachings can be read on this Mac), and the stages it fits, as guide.js words
    them: `at` (only at these), `notAt` (never at these) and `rawNotAt` (never for a raw video at these); `fresh` is for no video at all (one
    that starts a new video), never on a video's card. `leads` names the stages whose guide
    line names this prompt: there it comes first on the card. */
const prompt = (say, does, steps, more = {}) => ({ say, also: [], does, steps, reelKit: false, card: true, when: {}, leads: [], ...more });
const NOT_SESSION = { notSession: true };
const KIT = { reelKit: true, when: { notSession: true, kit: true } };

export const PROMPTS = freeze([
  prompt("What's waiting?", "The videos waiting for your answer, each with its card.", ["kind", "any"], { leads: ["waiting"] }),
  prompt("How far is it?", "How far each video has got.", ["handoff", "any"], { leads: ["finish-running"] }),
  // A new video, before it is dropped (Jason, 11 Dec): only where no video is meant, never on a video's own card.
  prompt("I have a new video", "Start a new video: say whether it's a session, then drop it in.", ["drop"], { when: { fresh: true } }),
  prompt("I've dropped it", "Where your video is, and when it will be ready.", ["drop"], { also: ["Is it ready?"] }),
  // No reading is coming of a reading that failed, or on a Mac whose readings are off.
  prompt("Tell me when it's ready", "I'll tell you here when Claude has read it.", ["drop", "read"], { also: ["Let me know when Claude has read it"], when: { notAt: ["reading-failed", "readings-off"] } }),
  // Only an import that stopped is tried again: while one comes in or runs, retry refuses it, and a Zoom download is moved by hand.
  prompt("Try it again", "Start its import again, after it stopped.", ["drop"], { when: { at: ["retry"] }, leads: ["retry"] }),
  // Only where the import could not look (her skill's row; guide.js `blocked`).
  prompt("Look again", "Look in your drop folder again, once you've allowed it.", ["drop", "any"], { also: ["I allowed it"], when: { at: ["blocked"] }, leads: ["blocked"] }),
  prompt("Which one is it?", "Open the video in QuickTime Player, to see which one it is.", ["kind"]),
  // Nothing of a video held by a stale session mark is read (guide.js, session-mark).
  prompt("What did Claude find?", "What Claude's reading made of it, and what comes next.", ["read", "spellings", "session"], { when: { notAt: ["session-mark"] }, leads: ["spellings", "session-reading"] }),
  prompt("Show me the spellings", "The names Claude heard, to check how each is spelled.", ["spellings"], { when: NOT_SESSION }),
  prompt("Call it …", "Give the episode its name.", ["spellings"], { card: false }),
  prompt("It's Hormozi, not Hormozy", "Fix how a name is spelled in its words.", ["spellings"], { card: false }),
  prompt("Show me the transcript / Claude's notes / the cut plan", "Open a copy to read: the transcript, Claude's notes or the cut plan.", ["spellings"], { card: false }),
  prompt("How are the Reel Kit edits going?", "How each Reel Kit edit is doing, and what it needs from you.", ["reel-kit"], KIT),
  // Only an edit that stopped is carried on: one that failed, was refused, or can't be read is Jason's (guide.js kitStep).
  prompt("Carry on with the edit", "Pick up a Reel Kit edit that stopped.", ["reel-kit"], { ...KIT, also: ["Carry on"], when: { ...KIT.when, at: [kit("stopped")] }, leads: [kit("stopped")] }),
  prompt("Make a Reel Kit edit", "Reel Kit edits it for you: hi-fi, lo-fi or showcase.", ["edit", "reel-kit"], KIT),
  prompt("Open it in HyperFrames", "Open it in HyperFrames on your Mac, to edit it there.", ["edit", "hyperframes"], { also: ["Open the Pricing episode in HyperFrames"], when: { notSession: true, app: true } }),
  // Only where a finished video's Reels are exported and not in its hand-off: while a finish runs, `finish … reels` refuses another.
  prompt("Hand off the Reels", "Add the Reels you exported to the hand-off it has.", ["handoff"], { also: ["Add the Reels to the hand-off"], when: { notSession: true, at: ["reels-exported"] }, leads: ["reels-exported"] }),
  // Never while a finish runs, nor where Reels wait for "Hand off the Reels". Nor for a raw video before HyperFrames has opened it: at its Reel
  // Kit offer it is offered Reel Kit or HyperFrames, never handing it off as it is (guide.js kitOfferStep), and at app-off, open-app and
  // making-copy nothing of it is exported. There a tap is only refused: finish has nothing to hand off (edit.js finishWay "unopened") and says
  // NEVER_OPENED, or APP_NOT_SET_UP on a Mac without HyperFrames. Once it is opened (in-app) or exported, it is handed off.
  prompt("Hand it off", "Studio checks the video and writes its hand-off for BRIMM Ops.", ["edit", "hyperframes", "handoff", "reel-kit-render"], { also: ["Finish the episode"], when: { notSession: true, notAt: ["finish-running", "reels-exported"], rawNotAt: ["kit-offer", "app-off", "open-app", "making-copy"] }, leads: ["exported", kit("opened"), kit("rendered")] }),
  prompt("What did I do in HyperFrames?", "What you asked for in HyperFrames, newest first.", ["hyperframes"], { also: ["What have I changed?"], when: { notSession: true, app: true } }),
  prompt("What versions are there?", "The versions HyperFrames kept, to go back to one.", ["hyperframes"], { also: ["Go back to before the music"], when: { notSession: true, app: true } }),
  prompt("Any ideas for graphics?", "Claude's ideas for graphics, with their times.", ["hyperframes"], { when: NOT_SESSION }),
  prompt("Use that title", "Approve the title Claude suggested, or give your own.", ["hyperframes"], { also: ["Make the title …"], when: NOT_SESSION }),
  prompt("Open the Pricing episode", "Open an episode by its name.", ["hyperframes"], { card: false }),
  prompt("What's in the reference folder?", "The pictures in your reference folder of post styles.", ["hyperframes", "script-plan"], { when: NOT_SESSION }),
  prompt("Use <name> from the reference folder as a style reference", "Give the graphics the look of a picture from the reference folder.", ["script-plan"], { card: false }),
  prompt("I posted it", "Tell me you've done a step in BRIMM Ops.", ["ops"], { also: ["I've done that"] }),
  prompt("Show me the Reels", "Claude's suggested Reels, with a preview where there is one.", ["ops"], { when: NOT_SESSION }),
  prompt("Make Reel 2", "Make this Reel a project of its own in HyperFrames.", ["ops"], { also: ["Open Reel 2 in HyperFrames"], when: { notSession: true, app: true, reel: true } }),
  prompt("Ask Claude again for Reels", "Claude suggests Reels again.", ["ops"], { when: NOT_SESSION }),
  prompt("Reel 2's title is …", "Give a Reel its title.", ["ops"], { card: false, when: NOT_SESSION }),
  prompt("Drop 2", "Leave one out by its number: a Reel, or a session's principle or idea.", ["ops", "session-decide"], { card: false }),
  prompt("That one is all done", "Stop guiding a video.", ["ops", "any"], { also: ["Forget that one"] }),
  prompt("Show me the storyboard", "The edit's storyboard, in the side panel, for your notes.", ["reel-kit-storyboard"], KIT),
  prompt("Make the changes", "Make its next storyboard from your notes.", ["reel-kit-storyboard"], KIT),
  prompt("Looks good: render it", "Build it from the storyboard; then you're asked to render it.", ["reel-kit-storyboard"], { ...KIT, also: ["Looks good, render it", "Go"] }),
  prompt("My notes are in", "Pass on the notes you left on the storyboard.", ["reel-kit-storyboard"], KIT),
  prompt("Render it", "Render the built edit into its video.", ["reel-kit-render"], { ...KIT, leads: [kit("ready")] }),
  prompt("Open this edit in HyperFrames", "Open the built edit in HyperFrames, to change it and export it there.", ["reel-kit-render"], { reelKit: true, also: ["open it in HyperFrames"], when: { notSession: true, kit: true, app: true }, leads: [kit("ready")] }),
  prompt("Show my style", "Your Reel Kit style, and how it differs from the one it came with.", ["reel-kit-style"], { reelKit: true, also: ["How is my style different?"], when: NOT_SESSION }),
  prompt("Change my style: …", "Change your Reel Kit style, in your words.", ["reel-kit-style"], { reelKit: true, card: false, when: NOT_SESSION }),
  prompt("Carry on with my style", "Pick up a change to your style that stopped.", ["reel-kit-style"], { reelKit: true, when: NOT_SESSION }),
  prompt("My earlier styles", "Your earlier styles, to go back to one.", ["reel-kit-style"], { reelKit: true, when: NOT_SESSION }),
  prompt("Go back to <name>", "Go back to an earlier style, by its name.", ["reel-kit-style"], { reelKit: true, card: false, when: NOT_SESSION }),
  prompt("Carry my style over", "Bring your style onto Reel Kit's newer version, on your yes.", ["reel-kit-style"], { reelKit: true, when: NOT_SESSION }),
  prompt("How is the Reel Kit setup going?", "How setting up Reel Kit on this Mac is going.", ["reel-kit-style"], { reelKit: true, when: NOT_SESSION }),
  prompt("Its teachings", "Claude reads its teachings: its principles and Reel ideas.", ["session"], { also: ["Get the teachings of <label>"], when: { session: true, teachings: true }, leads: ["session-choice"] }),
  prompt("The transcript only", "Keep only its transcript, with no teachings read.", ["session"], { when: { session: true }, leads: ["session-choice", "session-off"] }),
  prompt("Clear the session mark", "Take the session mark off a video that isn't one.", ["session"], { also: ["It isn't a session", "Take the session mark off"], leads: ["session-mark"] }),
  prompt("It was a session after all", "Mark it a client or group session, after you answered.", ["kind", "session"], { leads: ["held-session", "session-empty-owed"] }),
  prompt("Show me the principles", "Its principles and Reel ideas, to keep, change or drop.", ["session-decide"], { also: ["Show me the Reel ideas"] }),
  prompt("Done", "Write its hand-off, once every item is decided.", ["session-decide"], { leads: ["session-done"] }),
  prompt("Keep 1 and 3", "Keep the principles or ideas you name by number.", ["session-decide"], { card: false }),
  prompt("Change 3", "Change a principle or idea, in your words.", ["session-decide"], { card: false }),
  prompt("The client agreed to Reel 2", "Note that the client agreed to a Reel, in a dialog on your Mac.", ["session-decide"], { card: false }),
  prompt("I have a script", "Claude makes a plan from your script before you film.", ["script-plan"], { also: ["Make a video from my script"] }),
  prompt("Make an explainer from my script", "Graphics and words on screen, with your voice or a HeyGen one.", ["script-plan"]),
  prompt("Show me the plan for <title>", "A video's plan: its cues, its shots and its script.", ["script-plan", "script-film"], { also: ["Drop the plan for <title>"], card: false }),
  prompt("I want to change the script", "Open a copy of the script to read; changes come through me.", ["script-film"], { also: ["Show me the script for <title>"] }),
  prompt("That's all the footage for <title>", "Make the video from the footage you dropped.", ["script-film"], { card: false }),
  prompt("That's not footage for <title>", "Take a video out of a plan's footage.", ["script-film"], { card: false }),
  prompt("The client agreed to <label>", "Note that the client agreed to footage, in a dialog on your Mac.", ["script-film"], { card: false }),
  prompt("The HeyGen voice is done", "Make the video from the HeyGen voice you chose.", ["script-voice"], { when: NOT_SESSION }),
  prompt("Sort out the conflict", "Choose which of two copies of a change to keep.", ["any"], { leads: ["conflicted"] }),
  prompt("It's actually raw", "Change what kind of video it is, after you answered.", ["any"], { when: NOT_SESSION }),
  prompt("Update Studio", "Check for a newer BRIMM Video Studio.", ["any"]),
  // The guide's own phrases (her skill's "Guide her" opening line), and a card of a stage no prompt fits.
  prompt("What's next?", "The next step for your newest video, one step at a time.", ["any"], { also: ["Where was I?", "Guide me"] }),
  // What asks for the card itself, and the card's own last option, said in her words (her skill's row for prompts.md).
  prompt("Help", "A card of what you can say now, for your newest video.", ["any"], { also: ["I'm stuck", "What can I say?"], card: false }),
  prompt("Show me the guide", "Every prompt, start to finish, and a flowchart.", ["any"])
]);

/** What Studio never does: `asks` are what each covers, for Claude to match her words to; `line` is said as given, nothing more. */
export const NOT_HERE = freeze([
  { key: "post", asks: ["post a video", "schedule a post", "send a video or a post"], line: "Studio never posts. Only what you approve in BRIMM Ops goes out, through your scheduler." },
  { key: "ai-sallie", asks: ["an AI avatar of Sallie", "lip-sync", "her face or voice made by AI"], line: "The BRIMM doesn't use an AI Sallie for now. Ask Jason if that changes." },
  { key: "session-out", asks: ["send a session to HeyGen", "send a session to Higgsfield"], line: "A session stays off HeyGen and Higgsfield to keep clients private." },
  { key: "opusclip", asks: ["OpusClip"], line: 'OpusClip isn\'t used anymore. Reels are made here: say "Show me the Reels".' },
  { key: "change-studio", asks: ["change Studio itself", "change Studio's settings", "change this Mac's set-up"], line: "That's Jason's to change. Tell him what you'd like." },
  { key: "delete", asks: ["delete a video"], line: "To delete a video, use the library window: choose the video. Delete from Dropbox… takes its recording out of Dropbox; Move to Trash… takes this Mac's files." },
  { key: "archive", asks: ["archive a video"], line: "Archive it in the library window: choose the video, then Archive." },
  { key: "free", asks: ["free up space"], line: "Do it in the library window: choose the video, then Free up space." },
  { key: "trash", asks: ["put a video in the Trash"], line: "Do it in the library window: choose the video, then Move to Trash…." },
  // Last: what is on no list, near no prompt and on no route (prompts.md's rule 3 ends here under the strict lock; the open lock's rule 1 passes it over).
  { key: "elsewhere", asks: ["anything that isn't about your videos"], line: "Studio is only for your videos. For anything else, ask Jason." }
]);

// The card's last option is the list's own "Show me the guide", and so is never offered twice.
const GUIDE = freeze({ label: "Show me the guide", description: "Every prompt, start to finish, and a flowchart." });
const NEXT = "What's next?";
const NONE_OF_THESE = freeze({ label: "None of these", description: "Say it another way, or tell me what you'd like to get done." });
const HEADER = "Prompts";
const MOST = 3;
// With no video under way: the prompts that start one.
const START = ["I have a new video", "I've dropped it", "I have a script"];

/** The step a stage of the guide belongs to, or null. */
export const stepOf = (stage) => STEPS.find((s) => s.stages.includes(stage)) || null;

// A client or group session, or a video the gate holds as one: never HyperFrames, Reel Kit or a Reel.
const isSession = (facts) => facts.kind === "session" || Boolean(facts.session) || facts.gated === true || facts.heldAsSession === true;
// A client or group session itself: its teachings and its transcript only are its own, not a video's the gate holds by a stale mark.
const isOwnSession = (facts) => facts.kind === "session";
const inKit = (facts) => Array.isArray(facts.reelKit) && facts.reelKit.length > 0;
const reelOf = (facts) => (facts && Array.isArray(facts.reelNumbers) && Number.isInteger(facts.reelNumbers[0]) ? facts.reelNumbers[0] : null);

/** Whether a prompt can be offered for this video: its `when` against the facts, its stage among them. With no video (null), only what needs
    no video's facts and fits any stage. */
export function offered(p, facts) {
  const { notSession, app, kit: needsKit, reel, session, teachings, at, notAt, rawNotAt, fresh } = p.when;
  if (fresh) return !facts;
  if (!facts) return !app && !needsKit && !reel && !session && !teachings && !at;
  if (at && !at.includes(facts.stage)) return false;
  if (notAt && notAt.includes(facts.stage)) return false;
  if (rawNotAt && facts.kind === "raw" && rawNotAt.includes(facts.stage)) return false;
  if (notSession && isSession(facts)) return false;
  if (session && !isOwnSession(facts)) return false;
  if (app && facts.app !== true) return false;
  if (needsKit && !(facts.kitReady === true && (facts.upright === true || inKit(facts)))) return false;
  if (reel && reelOf(facts) === null) return false;
  if (teachings && facts.session?.teachingsOn === false) return false;
  return true;
}

// A prompt as a card's option: a Reel's number filled from the video.
const optionOf = (p, facts) => ({ label: p.when.reel ? p.say.replace(/\bReel 2\b/, `Reel ${reelOf(facts)}`) : p.say, description: p.does });
const fits = (facts) => (p) => p.card && offered(p, facts);
const card = (question, options) => ({ questions: [{ question, header: HEADER, multiSelect: false, options }] });

/** The prompt card for one video: the three prompts first in the list that fit its stage's step and its facts, those its guide line names
    first, then "Show me the guide". A stage none fits, or one in no step, gets "What's next?". With no video under way (null), the prompts
    that start one. */
export function cardFor(facts) {
  if (!facts) return card("What would you like to do?", [...START.map((say) => PROMPTS.find((p) => p.say === say)).filter(fits(null)).map((p) => optionOf(p, null)), { ...GUIDE }]);
  const forStep = (id) => PROMPTS.filter((p) => p.steps.includes(id) && p.say !== GUIDE.label).filter(fits(facts));
  const step = stepOf(facts.stage);
  let chosen = step ? forStep(step.id) : [];
  if (!chosen.length) chosen = PROMPTS.filter((p) => p.say === NEXT);
  const leading = chosen.filter((p) => p.leads.includes(facts.stage));
  const ordered = [...leading, ...chosen.filter((p) => !leading.includes(p))].slice(0, MOST);
  return card(`What would you like to do with ${facts.name}?`, [...ordered.map((p) => optionOf(p, facts)), { ...GUIDE }]);
}

/** The card for a how-to question about one step of the guide (`prompts how`): the first three of that step's prompts that need no video's
    facts, then "Show me the guide"; "What's next?" when none does. Null for a step not in the guide. */
export function stepCard(id) {
  if (!STEPS.some((s) => s.id === id)) return null;
  let chosen = PROMPTS.filter((p) => p.steps.includes(id) && p.say !== GUIDE.label).filter(fits(null));
  if (!chosen.length) chosen = PROMPTS.filter((p) => p.say === NEXT);
  return card("What would you like to do?", [...chosen.slice(0, MOST).map((p) => optionOf(p, null)), { ...GUIDE }]);
}

/** A card of the one to three prompts she likely meant, each named by its words in the list (a `say` or an `also`), worded as the list words
    them, with "None of these" last; or { why } for any other wording, a prompt never for a card, or one this video can't do. */
export function likeCard(says, facts) {
  if (!Array.isArray(says) || says.length === 0) return { why: "Name one to three prompts from the list." };
  if (says.length > MOST) return { why: `At most ${MOST} prompts go on a card.` };
  const chosen = [];
  for (const said of says) {
    const p = PROMPTS.find((x) => x.say === said || x.also.includes(said));
    if (!p) return { why: `"${said}" is not a prompt in the list.` };
    if (!p.card) return { why: `"${said}" never goes on a card: it needs her own words, or asks for the card itself.` };
    if (!offered(p, facts)) return { why: `"${said}" can't be done for this video on this Mac.` };
    if (!chosen.includes(p)) chosen.push(p);
  }
  return { card: card("Did you mean one of these?", [...chosen.map((p) => optionOf(p, facts)), { ...NONE_OF_THESE }]) };
}

/** The line for something Studio never does, by its key, or null. */
export const notHereLine = (key) => NOT_HERE.find((n) => n.key === key)?.line ?? null;

/** Each key of what Studio never does, with the asks it covers: one line each. */
export const notHereList = () => NOT_HERE.map((n) => `${n.key}: ${n.asks.join(", ")}`);

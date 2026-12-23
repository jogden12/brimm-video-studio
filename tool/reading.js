// Claude's reading of a video, once Sallie has said what it is (spec 2026-10-22, section 2, "What the answer does" and "The one
// Claude call", and section 3, "The reading, per kind"). `kind` starts it detached, as `read --now <folder> --kind <kind> --rev
// <rev>` (edit.js), and this is the work of that run: one Claude call, with the request of the kind (readings.js), tried twice,
// and what it read written into the episode by the rule (unedited.js intoEpisode), with its late check.
// - A finished video: its Reel suggestions, and the spellings, as offers for her to answer. Its plan is not changed: a finished
//   video keeps the whole of itself, so each suggestion's stretch is its phrases' own times, on the video's own clock.
// - A raw video: the plan changed by Claude's decisions, with the pauses the import kept, its cut log, the rough cut's captions
//   and transcript, Claude's notes, the Reel suggestions and the spellings as offers; and the rough cut rendered on this Mac, by
//   today's ffmpeg, as version 0 of the main video, and opened in QuickTime
//   Player. It replaces files the import's late check looks at. On the Mac that owns that check (this Mac's own pending, with no other
//   import of the video at work) it starts at once and takes those files out of the check, under a lock the check also takes
//   (late-wait.js keepCheckInStep); otherwise it waits first while that check still holds the video.
// - An iPhone clip: the spellings as offers, one line on what the clip is, and its graphic cues (three at most, PR H2). It changes the
//   record alone, in the one write it makes: the cues are kept in the record's `reading.graphicCues`, beside `reading.about`, and the
//   clip's cut plan is left exactly as the import wrote it. It replaces no file that the import's late check looks at, so it does not
//   wait for that check.
// - A client or group session, once she has asked for its teachings (`teachings`, edit.js) and while this Mac's training gate is
//   on: every speaker of the meeting's own transcript but her is replaced before the call, the reply is read for principles,
//   recurring principles and Reel ideas, every field that holds a name brimm-video can see is taken out (sessions.js), and what
//   is left is written under the session's name, for her to decide in her chat. Asked for again, the earlier teachings are set
//   aside into history/ first.
// The suggestions are Reel candidates with no crops yet (reels.json version 2), numbered on from the highest number ever given to
// the video, so that no number is given twice under one id. The record keeps what the call did (`reading`). Before anything is
// asked, and again just before the call, the record must still be the answer the run was started for. The log and the result
// name the episode by its name and id, and never quote Claude's reply or the transcript.
// While Claude is at work, the run keeps the moment it first asked Claude beside its result (ASKING_FILE), for the guide's time left of
// it; a reading of a video at least 5 minutes long that ends well keeps how fast Claude's call, and a raw video's rough cut, went among
// this Mac's rates (keepSpeeds), which the guide's times are made of.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import { requestFor, readReading, reelCuesRequest, reelPhraseLines, readReelCues } from "./readings.js";
import { applyDecisions, clipRanges, notesText, pausesOfPlan } from "./notes.js";
import { keptSpans, roughRate, roughCaptions, planText, probeArgs, factsOf, streamsOf } from "./cuts.js";
import { stampedText } from "./lib.js";
import { stretchesOf, fitReel } from "./reframe.js";
import { reelsFile, reelEntries, REELS_FILE } from "./reel-candidates.js";
import { readEpisode, writeEpisode, localStamp, kindOf, shownName, heldElsewhere, undone, recordNumbers } from "./episode.js";
import { commitOf, thisCheckout, statusReadFolders } from "./filing.js";
import { NEWER_REACHES, buildOf, forThisMac, isInstalled } from "./build.js";
import { keepCheckInStep, ownCheckOnly } from "./late-wait.js";
import { gated } from "./gate.js";
import { highestNumberOf } from "./finish.js";
import { episodeWork, runsFolder, readSettings } from "./settings.js";
import { fileSafe, shortId } from "./names.js";
import { askOnce, roughCut, intoEpisode, putHere, filesOf, importHold, sameVideo, CLAUDE_MODEL, CLAUDE_TRIES, AGAIN_MS } from "./unedited.js";
import { addRates, noProgress, progressFolder } from "./progress.js";
import { READING_STEPS } from "./guide.js";
import { deletedRecordingWhy } from "./deleted-note.js";
import { isWhole, readThrough, textWriter, LATE_CHECK_MS } from "./dropbox.js";
import { lastLine } from "./run.js";
import { stamp } from "./shared/text.js";
import { checkNames } from "./sessions.js";
import { namesOf, withoutNames } from "./kinds.js";
import { TEACHINGS_FORMAT, accountWhy, teachingsWhy, teachingsFiles, earlierTeachings, sessionSeen, seenFrom, planOf, teachingsText, ideasText } from "./teachings.js";
import { fileAt, folderAt, keptOnAMac, recordingAt } from "./where.js";

/** The path of a file of the episode `found` (where.js fileAt): in its folder in Dropbox, or in its video/ folder on this Mac when its record keeps its own files there. */
const fileOf = (ctx, found, rel) => fileAt(ctx, { folder: found.folder, record: found.record ?? found.read?.record }, rel);

/** How often a raw reading looks again while the import's late check holds its video, and how long it waits in all before it
    gives up and says why: the check comes at most LATE_CHECK_MS after the import filed the video, and a little more is allowed. */
export const READ_LOOK_MS = 60 * 1000;
export const READ_HOLD_MS = LATE_CHECK_MS + 15 * 60 * 1000;
/** How long `claude auth status` may take. */
const ACCOUNT_MS = 30 * 1000;

/** The kinds `read` is started for (`--kind`), as the record keeps them: an iPhone clip is a "short video". */
export const READ_KINDS = ["finished", "raw", "short video", "session"];
/** What each kind is called to her. */
const KIND_SAID = { finished: "finished by your editor", raw: "raw with retakes", "short video": "an iPhone clip", session: "a client or group session" };

const READINGS_OFF = "Readings are off on this Mac: ask Jason.";
/** What a reading of another kind says of a session, which is read only for its teachings, through `teachings`. */
const SESSION_LATER = "A session is read only for its teachings, which come in a later step.";
/** What to say next when nothing was read, and Claude may be asked again. */
const AGAIN = "Nothing was changed. Tell me what it is again, and Claude reads it again.";
/** The same, for a session, whose teachings are asked for again. */
const AGAIN_TEACHINGS = "Nothing was changed. Ask for its teachings again to have Claude read it.";
/** The notice a reading posts on this Mac once what it read is in the episode, and what to say next. */
const noticeOf = (name) => `Claude has read ${name}: say "what did Claude find?"`;
const FOUND = 'Say "what did Claude find?"';

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";
/** A sum to the thousandth of a second. */
const ms = (t) => Math.round(t * 1000) / 1000;
/** "1 thing", "2 things". */
const counted = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Text with its first letter in capitals. */
const capital = (text) => text[0].toUpperCase() + text.slice(1);
/** A part of a sentence, made a sentence: with its full stop. */
const sentence = (part) => `${String(part).replace(/\.$/, "")}.`;

/** Why the run cannot go on with the episode's `record` as the answer it was started for (`kind`, `rev`), in plain words, or "":
    for any kind but a session, a session, which is read only for its teachings; one whose kind is not the kind any more (or that
    has none, as a video not answered); for any kind but a session, one whose session mark is not cleared (the gate's own
    predicate), and one read already for this answer (one reading for each answer: its `reading.at` is not before `answer.at`,
    or either cannot be read; `kind … --again` sets an old reading aside); for a session, one whose teachings were not asked for
    (`session.teachings` "asked", at `session.asked`), and one read already since they were (one reading for each ask: its
    `reading.at` is not before `session.asked`, or either cannot be read; asking again is what reads it again); one whose answer
    Dropbox undid (its rev is below the answer's); one another Mac has open (its claim); and one whose last change on this Mac
    Dropbox took away. Each names the video as edit.js does (shownName). */
function notAsAnswered(record, { kind, rev, machine, home }) {
  const name = shownName(record);
  const read = record.reading !== undefined && record.reading !== null;
  if (kind === "session") {
    if (kindOf(record) !== "session") return `${name} is no longer answered as ${KIND_SAID[kind]}, so Claude did not read it. Nothing was changed.`;
    const mark = isObject(record.session) ? record.session : {};
    const asked = mark.teachings === "asked" ? Date.parse(mark.asked) : NaN;
    if (!Number.isFinite(asked)) return `${name}'s teachings were not asked for, so Claude did not read it. Nothing was changed.`;
    if (read && !(isObject(record.reading) && Date.parse(record.reading.at) < asked)) return `${name} was read already since its teachings were asked for. Nothing was asked of Claude.`;
  } else {
    if (kindOf(record) === "session") return SESSION_LATER;
    if (kindOf(record) !== kind) return `${name} is no longer answered as ${KIND_SAID[kind]}, so Claude did not read it. Nothing was changed.`;
    if (gated(record)) return `${name} is marked a client or group session, so Claude did not read it. Nothing was changed.`;
    const answeredAt = isObject(record.answer) ? Date.parse(record.answer.at) : NaN;
    if (read && !(isObject(record.reading) && Date.parse(record.reading.at) < answeredAt)) return `${name} was read already for this answer. Nothing was asked of Claude.`;
  }
  if (record.rev < rev) return `Dropbox undid the answer for ${name}, so Claude did not read it. Say what it is again.`;
  const held = heldElsewhere(record, machine);
  if (held) return `${held.by} has ${name} open, so Claude did not read it. Nothing was changed.`;
  return undone(record, home);
}

/** The account Claude Code is signed in to on this Mac, as `claude auth status` says it: "<email> (<organisation>)", or the email
    alone, or "" when it cannot be read. It is run as the call is, through `run`, in a new empty folder `folder` of the run's own,
    and with the call's one option that applies to it, reading no settings file (--setting-sources ""). It is kept in the
    record, and never printed. */
export async function accountOf({ run, tools }, folder) {
  try {
    mkdirSync(folder, { recursive: true });
    const ended = await run(tools.claude, ["--setting-sources", "", "auth", "status", "--json"], { cwd: folder, limit: ACCOUNT_MS, out: 100000 });
    if (ended.outOfTime || ended.code !== 0) return "";
    const told = JSON.parse(ended.stdout);
    if (!isObject(told)) return "";
    const email = [told.email, told.emailAddress, isObject(told.account) ? told.account.email : ""].find(isText) || "";
    const org = [told.orgName, told.organizationName, isObject(told.organization) ? told.organization.name : told.organization].find(isText) || "";
    return email ? `${email.trim()}${org ? ` (${org.trim()})` : ""}` : "";
  } catch (e) {
    return "";
  }
}

/** Whether a reading read nothing at all from a reply: every list empty, every text empty, and something wrong with it. A reply
    that finds nothing to suggest and nothing to spell is whole, and is not one of these. */
const nothingRead = (read) => read.problems.length > 0 && Object.entries(read).every(([key, value]) => key === "problems" || (Array.isArray(value) ? value.length === 0 : !value));

/** The first few words of a stretch's words, and its last few, when Claude did not say them. */
const opening = (words) => words.split(/\s+/).filter(Boolean).slice(0, 4).join(" ");
const closing = (words) => words.split(/\s+/).filter(Boolean).slice(-4).join(" ");

/** A Reel candidate with no crops yet (reels.json version 2), numbered `n`, of a suggestion `item`: { ranges, phrases, why, point,
    first, last, hook, check }, where `ranges` are its stretches in seconds of the video and `phrases` the plan's phrases it holds.
    Its stretches are put on the video's picture grid, each end on a whole picture as reelCandidates puts them, and none has a
    crop; it has no preview and its `title` is "". null when it comes to less than one picture. */
function candidateOf(item, n, facts) {
  const stretches = stretchesOf(keptSpans(item.ranges.map((range) => ({ ...range, keep: true })), roughRate(facts)));
  if (!stretches.length) return null;
  const seconds = ms(stretches.reduce((sum, s) => sum + s.end - s.start, 0));
  const words = item.phrases.map((p) => String(p.text).trim()).filter(Boolean).join(" ");
  return {
    n, start: stretches[0].start, end: stretches[stretches.length - 1].end, ranges: stretches.map(({ start, end }) => ({ start, end })), seconds, fits: fitReel({ start: 0, end: seconds }),
    title: "", reason: item.why || "", point: item.point || "", first: item.first || opening(words), last: item.last || closing(words), ...(item.hook ? { hook: item.hook } : {}),
    words, phrases: item.phrases.map((p) => p.id), ...(item.check ? { check: item.check } : {}), preview: null
  };
}

/** A finished video's suggestions as stretches of the whole video: each from its first phrase's start to its last phrase's end,
    the rules' cuts not run on it, since nothing of a finished video is cut. One that names a phrase the plan does not have, or
    ends before it starts, is left out. { items, left }. */
function wholeStretches(plan, suggestions) {
  const phrases = Array.isArray(plan.phrases) ? plan.phrases : [];
  const place = new Map(phrases.map((p, i) => [p.id, i]));
  const items = [];
  let left = 0;
  for (const s of suggestions) {
    const [i, j] = [place.get(s.from), place.get(s.to)];
    if (i === undefined || j === undefined || j < i) {
      left += 1;
      continue;
    }
    items.push({ ranges: [{ start: phrases[i].start, end: phrases[j].end }], phrases: phrases.slice(i, j + 1), why: s.why, point: s.point, first: s.first, last: s.last });
  }
  return { items, left };
}

/** The suggestions as she can read them beside the video, `<name>.reel-suggestions.txt`: a convenience copy, written at the
    reading. What Claude shows her is written from reels.json when she asks, on her current clock. */
function suggestionsText({ name, kind, candidates, problems, at }) {
  const head = [
    `Reel suggestions for ${name}, from Claude's reading of its words on ${at.slice(0, 10)}. Claude could not see or hear the video, so check each one against it.`,
    `The times are the recording's own, from its start${kind === "raw" ? ", not the rough cut's" : ""}.`
  ].join("\n");
  const blocks = candidates.map((c) => {
    const seconds = Math.round(c.seconds);
    return [
      `${c.n}. ${stamp(c.start)} to ${stamp(c.end)}, ${seconds} second${seconds === 1 ? "" : "s"}${c.ranges.length > 1 ? ", without what is cut in between" : ""}.`,
      c.first && `   Opens with: ${c.first}`,
      c.last && `   Closes with: ${c.last}`,
      c.reason && `   Why it holds attention: ${c.reason}`,
      c.point && `   Its point: ${c.point}`,
      c.hook && `   Words for the screen: ${c.hook}`,
      !c.fits.fits && `   It does not fit a Reel. ${c.fits.why}`,
      c.check && `   ${c.check}`
    ].filter(Boolean).join("\n");
  });
  const body = blocks.length ? blocks : ["Claude suggested no stretch that stands alone."];
  const unused = problems.length ? [["What could not be used from its reply:", ...problems.map((p) => `- ${p}`)].join("\n")] : [];
  return [head, ...body, ...unused].join("\n\n") + "\n";
}

/** The first line of the cut log a raw reading writes: its times are the recording's, and what Claude did to the plan. */
const readPlanNote = (changes, notes) => `The times here are the recording's own, from its start.\nClaude read this plan and ${changes ? `changed it in ${counted(changes, "place")}` : "changed nothing in it"}.${notes ? ` Its notes are in ${notes}.` : ""}`;

/** The spellings Claude offers, less any the episode has already, and each word heard once. */
function offersFor(spellings, record) {
  const known = new Set((Array.isArray(record.spellings) ? record.spellings : []).map((pair) => pair[0]));
  const seen = new Set();
  return spellings.filter((s) => !known.has(s.heard) && !seen.has(s.heard) && Boolean(seen.add(s.heard)));
}


/** The rules' plan of a raw video as its first reading set it aside in history/ (written(), below): `<moment> <stem>.cut-plan.json`,
    with its cut log `<moment> <stem>.cut-plan.txt` beside it. { json, txt, text }: their paths from the episode's `folder` (`txt`
    null when there is no cut log of that moment) and the plan's text, of the newest such plan that Claude has not read (it holds
    no `claude` block); or null when there is none. A raw video read again starts from it (edit.js, `kind … --again`). */
export function rulesPlanKept(folder, stem) {
  let names = [];
  try {
    names = readdirSync(join(folder, "history"));
  } catch (e) {
    return null;
  }
  const ending = ` ${stem}.cut-plan.json`;
  for (const name of names.filter((n) => n.endsWith(ending)).sort().reverse()) {
    try {
      const text = readFileSync(join(folder, "history", name), "utf8");
      const plan = JSON.parse(text);
      if (!isObject(plan) || plan.claude || !Array.isArray(plan.phrases)) continue;
      const txt = `history/${name.slice(0, -ending.length)} ${stem}.cut-plan.txt`;
      return { json: `history/${name}`, txt: existsSync(join(folder, txt)) ? txt : null, text };
    } catch (e) {
      // One that cannot be read is no plan to start from.
    }
  }
  return null;
}

/** Claude's clips, as clipRanges names one it left out ("Clip 1 was left out: …", "… it overlaps clip 2."), named so that their
    numbers, which are Claude's own, are not taken for the numbers the reading gives the suggestions it keeps. */
const claudesClip = (line) => String(line).replace(/^Clip (\d+) was left out: /, "Claude's clip $1 was left out: ").replace(/overlaps clip (\d+)\./, "overlaps Claude's clip $1.");

/** Whether every file the record lists, the video among them, is in the episode's `folder` at its listed size, as the import filed
    them (plan R1c): a reading that starts before the import's late check is made may do so only when nothing the check would put
    back is missing or short. False when the record lists none. */
export function asFiled(folder, record, ctx = null) {
  const listed = Object.entries(record.files || {});
  if (!listed.length) return false;
  const size = (rel) => statSync(ctx ? fileAt(ctx, { folder, record }, rel) : join(folder, rel), { throwIfNoEntry: false })?.size;
  return size(record.video.file) === record.video.bytes && listed.every(([rel, bytes]) => size(rel) === bytes);
}

/** The marker a reading keeps in its episode's work folder (settings.js episodeWork), beside its result, while Claude is at work on it, for the
    guide's time left of it (edit.js guideReading): { version: 1, nonce, at }, `at` the moment its run first asked Claude, in milliseconds on
    this Mac's clock, after any wait for the import's late check, and `nonce` the one in the lock the run holds (detached.js runDetached). The
    run takes it away when it ends. A marker left behind by a run that died is not believed (askedAt), and the next reading writes its own. */
export const ASKING_FILE = "read.asking.json";

const askingFile = (home, folder) => join(episodeWork(home, folder), ASKING_FILE);

/** Keep the moment a reading's run first asked Claude (ASKING_FILE), written whole: under a name of this process's own, then renamed, so that
    the guide never reads half of it. One that cannot be written costs the reading nothing: the guide gives no time of it. */
function markAsking(home, folder, { nonce, at }) {
  const file = askingFile(home, folder);
  const writing = `${file}.${process.pid}.writing`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(writing, `${JSON.stringify({ version: 1, nonce: nonce || "", at })}\n`);
    renameSync(writing, file);
  } catch (e) {
    try {
      rmSync(writing, { force: true });
    } catch (e2) {
      // Left where it is: it is no marker.
    }
  }
}

/** When the reading the detached run `run` (detached.js runningRun's) is at work on, of the episode `folder` on this Mac, first asked Claude,
    in milliseconds on this Mac's clock, by the marker it keeps (ASKING_FILE); null when `run` is no reading, holds its lock with no nonce,
    or has kept no marker of its own: one a run before it left is not believed. */
export function askedAt(home, folder, run) {
  if (!run || run.command !== "read" || typeof run.nonce !== "string" || run.nonce === "") return null;
  let marker = null;
  try {
    marker = JSON.parse(readFileSync(askingFile(home, folder), "utf8"));
  } catch (e) {
    return null;
  }
  return isObject(marker) && marker.version === 1 && marker.nonce === run.nonce && Number.isFinite(marker.at) ? marker.at : null;
}

/** The most seconds a step of a reading is counted as taking for each second of its video, when its speed is kept (keepSpeeds): it takes no
    longer than the video is long. On the Mac Studio Claude's call takes about 0.3 for each second and the rough cut about 0.1 (finish-time.js
    MOST_PER_SECOND says the same of a hand-off), so a step that took as long as the video is long was held up by something other than its
    work, and counts as taking this much: one reading cannot make the guide's times run away. */
export const READ_MOST_PER_SECOND = 1;

/** The shortest video, in seconds, whose reading keeps its speeds (keepSpeeds): 5 minutes. Claude's call takes a while to start whatever
    the video's length, which over a short clip's few seconds counts as far too long for each second; blended with the speed before, each
    reading counting for half, it would about double the next long video's time. */
export const READ_SHORTEST_S = 300;

/** The names a reading's steps are kept under among this Mac's rates: the guide's, which its times are made of (guide.js READING_STEPS). */
const [ASKING_STEP, ROUGH_STEP] = READING_STEPS;

/** Keep the speeds a reading of a video that ended well measured, among this Mac's rates (progress.js addRates, rates.json), each blended with
    the speed this Mac has: for Claude's call that read it, `asked`, and for a raw video's rough cut, `rough` (undefined when it made none),
    the milliseconds each took, for each of the `length` seconds of the video as its record has it (the length the guide's times are made
    of), at the most READ_MOST_PER_SECOND. Nothing is kept of a video shorter than READ_SHORTEST_S, or whose length is not known. A file
    that cannot be written costs the reading nothing. */
function keepSpeeds(home, { asked, rough }, length) {
  if (!Number.isFinite(length) || !(length >= READ_SHORTEST_S)) return;
  const per = (ms) => (Number.isFinite(ms) && ms > 0 ? Math.min(ms / 1000 / length, READ_MOST_PER_SECOND) : null);
  const measured = Object.fromEntries([[ASKING_STEP, per(asked)], [ROUGH_STEP, per(rough)]].filter(([, speed]) => speed !== null));
  if (Object.keys(measured).length) addRates(progressFolder(home), measured);
}

/** Read the episode `found` ({ folder, name, record }, as findEpisode found it) as `deps.kind` (finished, raw, short video), the
    answer of rev `deps.rev`: the detached run's work. Resolves { ok, made, failed, next }, the run's result, in plain words that
    name the episode by its name (shownName) and never quote Claude's reply or the transcript. `ctx` is edit.js's (this Mac's
    settings, home, root, isWhole, openApp, and its deps for the render), and `deps` are the run's: `run` and `tools` (the
    programs, Claude Code among them), `wait`, `now`, `log`, `notify` (the import's notice), `readAll` (how a file is brought over),
    `early` (runDetached's, for the result once what it read is in), `nonce` (runDetached's, the one in the lock the run holds, which the
    marker of when it first asked Claude is kept with: ASKING_FILE), and the rule's options, as askAgain is given them. Nothing
    is asked of Claude, and nothing written, when:
    - this Mac's readings are off, at the start or after a wait for the import (its settings are read again then);
    - the record is not the answer it was started for (notAsAnswered: read already for this answer among them, or for a session,
      for this ask of its teachings), at the start, after each look while it waits, and right before each try of the call; or a
      newer record is still coming over;
    - for a session, right before each try of the call, by this Mac's settings read again: its training gate is off or lapsed,
      the claude command is signed in to another account than the one Jason checked, or its readings are off (the gate and
      `teachings` checked them before; this is the backstop);
    - Claude Code is not on this Mac; the import still holds the video (importHold), for a raw reading, and for a finished one
      that would replace a file the import put in (reels.json, its suggestions), and that does not clear within READ_HOLD_MS,
      or clears only by a person's hand, unless this Mac's own late check is all that holds it and every file is as the import filed
      it (ownCheckOnly, asFiled): then the reading starts at once and keeps that check in step (late-wait.js keepCheckInStep); or a
      file it reads is not on this Mac and cannot be brought over.
    When Claude cannot be asked, nothing is written either. Otherwise what it read goes in by the rule, with the record; then the
    rough cut opens, the notice is posted and the result is written early, before the late check is waited for. While Claude is at
    work, the run keeps when it first asked Claude (ASKING_FILE), for the guide's time left, and takes it away when it ends; a reading
    of a video at least READ_SHORTEST_S long that ends well keeps the speeds of its steps among this Mac's rates (keepSpeeds). */
/** This Mac's build: as the run was given it, or as its own checkout says. A line's words turn on it: an installed Mac is told that a newer
    version reaches it by itself, and a checkout to ask Jason to update it. */
const buildFor = (ctx, deps) => deps.build ?? ctx.build ?? buildOf(thisCheckout());

export async function readEpisodeNow(ctx, found, deps) {
  const { kind, rev } = deps;
  const home = ctx.home;
  const log = deps.log || (() => {});
  const wait = deps.wait || ((ms_) => new Promise((done) => setTimeout(done, ms_)));
  const now = () => (deps.now || ctx.now)();
  const whole = deps.isWhole || ctx.isWhole || ((path) => isWhole(path));
  const stop = (why, next = "") => ({ ok: false, made: [], failed: [why], next });
  /** Whether this Mac's readings are off, as its settings say now: read again from its disk, or as the run was given them. */
  const readingsOff = () => (readSettings(home).settings || ctx.settings).readings === false;
  if (ctx.settings.readings === false) return stop(READINGS_OFF);
  const session = kind === "session";
  const asWas = { kind, rev, machine: ctx.machine, home };
  let record = found.record;
  const first = notAsAnswered(record, asWas);
  if (first) return stop(first);
  const name = shownName(record);
  const named = `${name} (${shortId(record.id)})`;
  if (!deps.tools.claude) return stop("Claude Code is not installed on this Mac, so Claude cannot read it.");
  /** The record read again: { record } while it is still the answer, and no newer one is coming over; or { why }. */
  const again = () => {
    const read = readEpisode(found.folder);
    if (!read.record) return { why: `The record of ${name} cannot be read now (${String(read.why).replace(/\.$/, "")}), so Claude did not read it.` };
    if (read.newer) return { why: `${name} was written by a newer BRIMM Video Studio meanwhile, so Claude did not read it. ${isInstalled(buildFor(ctx, deps)) ? NEWER_REACHES : "Ask Jason to update this Mac."}` };
    // A record file above the one read, which Dropbox is still bringing over, may be another Mac's answer, or its session mark.
    if ((recordNumbers(found.folder)[0] || 0) > read.record.rev) return { why: `Dropbox is still bringing a newer record of ${name} over, so Claude did not read it.` };
    const why = notAsAnswered(read.record, asWas);
    return why ? { why } : { record: read.record };
  };
  const video = record.video.file;
  const stem = basename(video, extname(video));

  // A reading that replaces a file the import's late check looks at waits while that check is still to come, and asks nothing
  // and writes nothing meanwhile: a raw reading always (the plan, the cut log, the rough cut's captions), and a finished one when
  // the import put in a reels.json or suggestions (as the full import does). It does not wait when the check is this Mac's own alone
  // and every file is as the import filed it (plan R1c): it takes the files it replaces out of the check as it puts them in. An iPhone
  // clip's replaces no file: it changes the record alone (its graphic cues are kept in the record's reading, and its cut plan is left as
  // the import wrote it), so it never waits.
  const replaces = kind === "raw" || (kind === "finished" && [REELS_FILE, `${stem}.reel-suggestions.txt`].some((rel) => existsSync(fileOf(ctx, found, rel))));
  // An episode kept on this Mac has its files here (where.js): no late check of Dropbox's holds them, and nothing waits for one (D4).
  if (replaces && !keptOnAMac(record)) {
    let waited = 0;
    for (;;) {
      const hold = importHold({ root: ctx.root, statusFolders: statusReadFolders(ctx), home, machine: ctx.machine, record, now: now() });
      if (!hold.why) break;
      // This Mac's own check is all that holds it, and every file is as the import filed it: no wait. The reading takes its files out of
      // the check when it puts them in (keepCheckInStep), and the check is still made of every other file.
      if (ownCheckOnly(ctx, record) && asFiled(found.folder, record, ctx)) {
        log(`${named}: Claude reads it now, while the import's late check of its copies is still to come.`);
        break;
      }
      if (!hold.waits || waited >= READ_HOLD_MS) return stop(hold.why);
      if (!waited) log(`${named}: Claude reads it once the import has checked its copies.`);
      await wait(READ_LOOK_MS);
      waited += READ_LOOK_MS;
      const read = again();
      if (read.why) return stop(read.why);
      record = read.record;
    }
    if (readingsOff()) return stop(READINGS_OFF);
  }

  // The files it reads: the plan, for a raw video the video, its captions, its words and its cut log, which the rough cut
  // and what is set aside are made of, and for a session the meeting's own transcript, when there is one, and the
  // teachings an earlier reading wrote, which it sets aside. One Dropbox has not brought over yet is read through, so that it
  // does. A session's files are said by what they are, never by name.
  // A recording she deleted from Dropbox is not read, whether it is gone or a file is in Original files again (plan L4c).
  const deleted = kind === "raw" ? deletedRecordingWhy(home, found, record, name) : "";
  if (deleted) return stop(deleted);
  const planRel = `${stem}.cut-plan.json`;
  // The recording is read where recordingAt gives it: its copy in Original files/ once it has moved there (L6, ruling 8).
  const pathOf = (rel) => (rel === record.video.file ? recordingAt(ctx, { folder: found.folder, record }) : fileOf(ctx, found, rel));
  const there = (rel) => existsSync(pathOf(rel));
  const earlier = session ? earlierTeachings(record) : [];
  const need = session ? [...seenFrom(record), ...earlier.filter(there)] : [planRel, ...(kind === "raw" ? [video, `${stem}.srt`, ...[`${stem}.words.json`, `${stem}.cut-plan.txt`].filter(there)] : [])];
  const said = (rel) => (!session ? rel : rel === planOf(record) ? "its cut plan" : earlier.includes(rel) ? "its earlier teachings" : "the meeting's own transcript");
  const gone = need.find((rel) => !there(rel));
  if (gone) return stop(session ? `${capital(said(gone))} is not in the episode's folder, so Claude did not read ${name}.` : `${gone} is not in the episode's folder, so Claude did not read ${name}.`);
  const bring = deps.readAll || readThrough;
  for (const rel of need.filter((r) => !whole(pathOf(r)))) {
    try {
      await bring(pathOf(rel));
    } catch (e) {
      // It is said below, with the others that are not here.
    }
  }
  const coming = need.filter((rel) => !whole(pathOf(rel)));
  if (coming.length) return stop(`Dropbox is still bringing ${coming.map(said).join(", ")} over to this Mac, so Claude did not read ${name}.`, session ? AGAIN_TEACHINGS : AGAIN);
  let plan;
  // What a session's names are checked against, and the meeting's speakers, its own replaced (teachings.js sessionSeen).
  let seen = null;
  if (session) {
    seen = sessionSeen(folderAt(ctx, { folder: found.folder, record }, "local"), record, { host: ctx.settings.host, records: found.folder });
    if (seen.why) return stop(`${capital(seen.why)}, so Claude did not read ${name}.`);
    plan = seen.plan;
  } else {
    try {
      plan = JSON.parse(readFileSync(fileOf(ctx, found, planRel), "utf8"));
      if (!isObject(plan) || !Array.isArray(plan.phrases) || !Array.isArray(plan.ranges)) throw new Error("it is not a cut plan this tool wrote");
    } catch (e) {
      return stop(`The cut plan of ${name} cannot be read (${e instanceof SyntaxError ? "it is not JSON" : e.code || e.message}), so Claude did not read it.`);
    }
  }
  const facts = isObject(plan.facts) ? plan.facts : {};
  const duration = Number.isFinite(facts.duration) ? facts.duration : record.video.seconds;
  // A session is shown no file name, and the meeting's speakers only when one but her was replaced: the same `about` reads it.
  const about = session ? { duration, ...(seen.speakers ? { speakers: seen.speakers } : {}) } : { video, duration };
  const request = requestFor(kind, plan, about);
  /** For a session, why it may not be read now, by this Mac's settings read again and the account it is signed in to, or "".
      Settings that cannot be read now are a refusal: nothing says the gate is still on. */
  const sessionWhy = (account) => {
    if (!session) return "";
    const settings = readSettings(home).settings;
    if (!settings) return `This Mac's settings cannot be read now, so Claude did not read ${name}: ask Jason.`;
    return teachingsWhy(settings, now()) || accountWhy(account, settings) || (settings.readings === false ? READINGS_OFF : "");
  };
  const work = join(runsFolder(home), `read-${process.pid}-${now()}`);
  mkdirSync(work, { recursive: true });
  try {
    // The account first: the record is read again after it, right before each try of the call.
    let account = await accountOf(deps, join(work, "account"));
    log(`${named}: Claude is asked to read it as ${KIND_SAID[kind]}.`);
    let read = null;
    let why = "";
    // The milliseconds Claude's call that read it took, for this Mac's speeds (keepSpeeds).
    let asked = null;
    for (let n = 1; n <= CLAUDE_TRIES && !read; n++) {
      if (n > 1) await wait(AGAIN_MS);
      // A session's account is read again before each try after the first: it is checked right before every call.
      if (session && n > 1) account = await accountOf(deps, join(work, "account"));
      const gate = sessionWhy(account);
      if (gate) return stop(gate);
      const still = again();
      if (still.why) return stop(still.why);
      record = still.record;
      // The moment Claude is first asked, for the guide's time left (askedAt): after any wait for the import's late check, and not again for a
      // second try, which is the same reading taking longer.
      if (n === 1) markAsking(home, found.name, { nonce: deps.nonce, at: now() });
      const began = now();
      const got = await askOnce(request, join(work, `claude-${n}`), deps, { read: (reply) => readReading(kind, reply, about), nothing: nothingRead, quote: false }).catch((e) => ({ why: `the work stopped (${(e && e.code) || "an error"})` }));
      if (got.read) {
        read = got.read;
        asked = now() - began;
      } else {
        why = got.why;
        log(`${named}: Claude could not be asked (${why})${n < CLAUDE_TRIES ? ". It is asked once more." : "."}`);
      }
    }
    if (!read) return stop(`Claude could not read it: ${sentence(why)}`, session ? AGAIN_TEACHINGS : AGAIN);
    const at = localStamp(new Date(now()));
    log(`${named}: Claude has read it.`);
    if (session) return await writtenSession(ctx, found, deps, { record, read, at, account, work, named, name, log, now, seen });
    const timing = {};
    const result = await written(ctx, found, deps, { kind, record, plan, facts, read, at, account, work, named, name, stem, log, now, timing });
    // Only a video's speeds are kept, the guide's times being of a video's reading (a session's is of its teachings, and is not timed), and
    // only once it read well: a reading that did not is no measure of this Mac.
    if (result.ok) keepSpeeds(home, { asked, rough: timing.rough }, record.video.seconds);
    return result;
  } finally {
    rmSync(work, { recursive: true, force: true });
    // What the marker says is over once the run ends, however it ends.
    try {
      rmSync(askingFile(home, found.name), { force: true });
    } catch (e) {
      // Not believed once the run has let its lock go (askedAt).
    }
  }
}

/** How long Claude may take over a Reel's cues: three minutes. The run that makes the Reel's video holds the working copy's lock for as
    long as it works, so that one that hangs would hold every video of the episode for good (workcopy.js REEL_FACES_MS says the same of
    the face finder). A Reel is at most 90 seconds, and its cues are three at most: on 2026-10-13 a plan of 58 seconds took 19. */
export const REEL_CUES_MS = 3 * 60 * 1000;

/** Ask Claude for the graphic cues of a Reel of a video her editor finished, once, through the reading's own call (unedited.js askOnce:
    its model, its locked-down arguments, its folder of the run's own for each call, a reply read as data) with the request for a Reel's
    cues (readings.js reelCuesRequest) over the phrases of the cut plan that the Reel's `stretch` ({ start, end } in seconds of the
    video) holds, and nothing else of the video. Resolves { cues } (numbered cues, three at most; none when Claude had none to suggest),
    or { why }, in fixed words that quote nothing Claude or the recording said, when it was not asked or there is no answer to use: it is
    never thrown from here. This is the run's own work and writes nothing; the run keeps the cues (workcopy.js).
    It is asked only of a finished video that may be read, by the record as it is on this Mac's disk right now (the run holds the working
    copy's lock and not the episode's, so she may have answered otherwise meanwhile), and only while this Mac's readings are on (the same
    setting a reading checks before it asks, read again from the disk): a session, a video not answered and a video of another kind are
    never read for cues. `ctx` is { home, settings } (edit.js's), `found` { folder }, `work` the run's own folder, and `deps` the run's:
    { run, tools }. */
export async function askReelCues({ ctx, found, record, stretch, work }, deps) {
  try {
    if ((readSettings(ctx.home).settings || ctx.settings).readings === false) return { why: "readings are off on this Mac" };
    if (!deps.tools.claude) return { why: "Claude Code is not installed on this Mac" };
    const stem = basename(record.video.file, extname(record.video.file));
    const now = readEpisode(found.folder);
    if (!now.record || now.newer) return { why: "the episode's record cannot be read now" };
    if (kindOf(now.record) !== "finished" || gated(now.record)) return { why: "it is no longer a finished video that may be read" };
    let plan;
    try {
      plan = JSON.parse(readFileSync(fileOf(ctx, found, `${stem}.cut-plan.json`), "utf8"));
    } catch (e) {
      return { why: `its cut plan cannot be read (${e instanceof SyntaxError ? "it is not JSON" : e.code || e.message})` };
    }
    const lines = reelPhraseLines(isObject(plan) ? plan.phrases : [], stretch);
    if (!lines.length) return { why: "the cut plan has no phrase in the Reel" };
    const request = reelCuesRequest(lines, { video: record.video.file, duration: stretch.end - stretch.start });
    const got = await askOnce(request, join(work, "claude-cues"), deps, { read: readReelCues, nothing: (read) => read.cues.length === 0 && read.problems.length > 0, quote: false, limit: REEL_CUES_MS });
    return got.read ? { cues: got.read.cues } : { why: got.why };
  } catch (e) {
    return { why: `the work stopped (${(e && e.code) || "an error"})` };
  }
}

/** What a reading writes of what Claude read (`read`), by the rule, and the result it ends with: see readEpisodeNow. The milliseconds a raw
    video's rough cut took, when it made one, go into `timing.rough`, for this Mac's speeds (keepSpeeds). */
async function written(ctx, found, deps, { kind, record, plan, facts, read, at, account, work, named, name, stem, log, now, timing = {} }) {
  const home = ctx.home;
  const folder = found.folder;
  // The episode's own files are read where the record keeps them: in its video/ folder on this Mac when it is kept here (where.js).
  const own = folderAt(ctx, { folder, record }, "local");
  const files = filesOf(work, { name: named, hold: true, log });
  const madeAt = [];
  const text = (rel, body) => {
    const to = join(folder, rel);
    files.text(to, body);
    madeAt.push(to);
  };
  const made = [];
  const failed = [];
  // What of Claude's reply could not be used: said in the files she reads, and counted, never quoted, in the result.
  let unused = [...read.problems];
  let candidates = [];
  let render = null;
  let planLast = "";
  const reeled = kind === "finished" || kind === "raw";
  // Numbers are never given twice under one video's id: a reading numbers on from the highest ever given (finish.js).
  const base = highestNumberOf(ctx.root, record, folder, ctx.home);
  const number = (items) => {
    const out = [];
    for (const item of items) {
      const candidate = facts.height ? candidateOf(item, base + out.length + 1, facts) : null;
      if (candidate) out.push({ candidate, item });
      else if (facts.height) unused.push("A suggestion was left out: it comes to less than one picture.");
    }
    return out;
  };

  if (kind === "finished") {
    const stretched = wholeStretches(plan, read.suggestions);
    if (stretched.left) unused.push(`${counted(stretched.left, "suggestion")} named phrases the plan does not have, or ended before it started, and ${stretched.left === 1 ? "was" : "were"} left out.`);
    candidates = number(stretched.items).map((n) => n.candidate);
  }

  if (kind === "raw") {
    // The import's plan, the rules' alone, and its cut log are set aside in history/ by the rule, put in before the reading
    // replaces them, so that a raw reading made again can start from them.
    // A rules' plan that `kind … --again` put back from history/ is kept there already, whole: it is not set aside twice.
    const rules = plan.claude ? null : rulesPlanKept(own, stem);
    if (!plan.claude && !(rules && rules.text === readFileSync(join(own, `${stem}.cut-plan.json`), "utf8"))) {
      const aside = `${localStamp(new Date(now())).replace(/:/g, "-")} ${stem}`;
      for (const ending of [".cut-plan.json", ".cut-plan.txt"]) {
        const at_ = join(own, `${stem}${ending}`);
        if (existsSync(at_)) text(`history/${aside}${ending}`, readFileSync(at_, "utf8"));
      }
    }
    // The plan changed by Claude's decisions with the pauses the import kept (pausesOfPlan), so a cut falls where the rules'
    // cuts fall, and its suggestions taken from the plan as it then is.
    const pauses = pausesOfPlan(plan);
    const applied = applyDecisions(plan, read.decisions, pauses);
    const next = applied.plan;
    const picked = clipRanges(next, read.suggestions, pauses);
    unused = [...unused, ...applied.ignored, ...picked.ignored.map(claudesClip)];
    const points = new Map(read.suggestions.map((s) => [s.n, s.point]));
    const kept = number(picked.clips.map((clip) => ({ ranges: clip.ranges, phrases: next.phrases.filter((p) => p.keep && p.start < clip.end && p.end > clip.start), why: clip.why, point: points.get(clip.n), hook: clip.hook, check: clip.check, clip })));
    candidates = kept.map((k) => k.candidate);
    const clips = kept.map((k) => ({ ...k.item.clip, n: k.candidate.n }));
    const notesFile = `${stem}.edit-notes.txt`;
    const changes = (next.changes || []).length;
    const spans = keptSpans(next.ranges, roughRate(facts));
    const roughSrt = roughCaptions(next.phrases, spans);
    // The plan as the import writes it: it keeps the pauses, and what Claude made of it, its graphic cues among them, which the
    // notes and the HyperFrames project are given (graphic-cues.js).
    const claude = { decisions: read.decisions, graphicCues: read.graphicCues, ignored: unused, clips: clips.map((clip) => ({ ...clip, files: [] })) };
    const readPlan = { ...plan, phrases: next.phrases, ranges: next.ranges, kept: next.kept, cut: next.cut, by: next.by || plan.by || "rules", ...(next.changes ? { changes: next.changes } : {}), claude };
    text(notesFile, notesText({ notes: read.notes, graphicCues: read.graphicCues, problems: unused }, next, clips));
    text(`${stem}.rough-cut.srt`, roughSrt);
    text(`${stem}.rough-cut.transcript.txt`, stampedText(roughSrt));
    text(`${stem}.cut-plan.txt`, planText(next, readPlanNote(changes, notesFile)));
    // The rough cut, rendered as version 0 into BRIMM Video Work from the plan as Claude read it. No Final Cut file is written, and
    // the record holds no entry for it: it is kept on this Mac, and said only when the reading's files cannot be put in.
    const began = now();
    const rendered = await renderRough(ctx, found, deps, { record, plan: next, facts, work, named, name, log, now });
    if (rendered.why) failed.push(`The rough cut could not be made: ${sentence(rendered.why)}`);
    else {
      render = rendered;
      timing.rough = now() - began;
    }
    // The plan is put in last of the files, as the import writes it last.
    planLast = JSON.stringify(readPlan, null, 2) + "\n";
    made.push("the cut plan as Claude read it", "Claude's notes", ...(render ? ["the rough cut, version 0"] : []));
  }

  if (reeled) {
    text(`${stem}.reel-suggestions.txt`, suggestionsText({ name, kind, candidates, problems: unused, at }));
    const none = !facts.height ? "it has no picture" : "Claude suggested no stretch that stands alone";
    text(REELS_FILE, JSON.stringify(reelsFile({ video: record.video.file, by: "read", made: at, candidates, highest: base, ...(candidates.length ? {} : { none }) }), null, 2) + "\n");
    if (candidates.length) made.push(candidates.length === 1 ? `Reel suggestion ${candidates[0].n}` : `Reel suggestions ${candidates[0].n} to ${candidates[candidates.length - 1].n}`);
  }
  if (planLast) text(`${stem}.cut-plan.json`, planLast);
  if (kind === "short video") made.push("a line on what the clip is");
  // An iPhone clip's one line on what it is is for her: said with what was found, in the result's `next`, which `kind`'s wait and
  // `status` say, once the name filter has taken out of it the names of its file (kinds.js withoutNames), as a line about a video
  // named by its label is. It is the only words of Claude's reply a result holds. With no line, what to say next alone.
  const about = kind === "short video" && typeof read.about === "string" ? withoutNames(read.about, namesOf(record.video.file), [], { paths: false }).trim().replace(/[\s.]+$/, "") : "";
  const saidNext = about ? `Claude says it is: ${about}. ${FOUND}` : FOUND;
  const offered = (r) => offersFor(read.spellings, r);
  const spellingCount = offered(record).length;
  if (spellingCount) made.push(`${counted(spellingCount, "spelling")} to check`);
  if (unused.length) failed.push(`${counted(unused.length, "part")} of Claude's reply could not be used${reeled ? `: ${stem}.reel-suggestions.txt says which` : ""}.`);

  // The rough cut is rendered into BRIMM Video Work and opens in QuickTime Player as soon as the record holding what was read is
  // in (onPut). The record holds no entry for it.
  const change = (r) => ({
    ...r,
    ...(reeled ? { reels: [...(Array.isArray(r.reels) ? r.reels : []).filter((reel) => reel.status !== "candidate"), ...reelEntries(candidates)] } : {}),
    offers: { ...(isObject(r.offers) ? r.offers : {}), spellings: offered(r) },
    reading: { kind, model: CLAUDE_MODEL, at, on: ctx.machine, account, outcome: "read", ...(kind === "short video" ? { about: read.about, graphicCues: read.graphicCues } : {}) },
  });
  const okNow = () => !failed.some((f) => f.startsWith("The rough cut"));
  // Once what it read is in: the rough cut opens, the notice goes out, and the result is written early, before the late check.
  const onPut = () => {
    if (render) {
      try {
        ctx.openApp("QuickTime Player", render.to);
      } catch (e) {
        failed.push(`The rough cut could not be opened in QuickTime Player: ${sentence(e.message || e)}`);
      }
    }
    try {
      (deps.notify || (() => {}))(noticeOf(name));
    } catch (e) {
      // A notice is a courtesy: the result says the same.
    }
    if (deps.early) deps.early({ ok: okNow(), made, failed: [...failed], next: saidNext });
  };
  const file = record.video.file;
  // An iPhone clip's reading changes the record alone (its line on what it is, its graphic cues and its spellings): it is written by
  // the rule, as a command that writes only the record writes it, on the record the call was made from.
  if (!madeAt.length) {
    try {
      const writer = { commit: deps.commit || commitOf(thisCheckout()), on: ctx.machine };
      const opts = { ...(deps.clone ? { clone: deps.clone } : {}), ...(deps.sameDisk ? { sameDisk: deps.sameDisk } : {}) };
      writeEpisode(folder, change(record), { expectRev: record.rev, writeText: textWriter({ work: join(work, "record"), ...opts }), writer, home });
    } catch (e) {
      const why = e.code === "CHANGED" ? "this episode changed while Claude read it" : String(forThisMac(e, buildFor(ctx, deps)).message).replace(/\.$/, "");
      return { ok: false, made: [], failed: [...failed, `Nothing was written: ${why}.`], next: AGAIN };
    }
    try {
      (deps.notify || (() => {}))(noticeOf(name));
    } catch (e) {
      // A notice is a courtesy: the result says the same.
    }
    log(`${named}: read.`);
    return { ok: true, made, failed, next: saidNext };
  }
  // The rule's own lines name the video's file first: the reading names the episode by its name and id.
  const intoLog = (line) => log(line.startsWith(`${file}: `) ? `${named}: ${line.slice(file.length + 2)}` : `${named}: ${line}`);
  // Nothing of it is in the episode, nor opened: the rough cut stays on this Mac, named as the episode is named.
  const kept = render ? [`The rough cut of ${name} is kept on this Mac, in BRIMM Video Work, as "${basename(render.to)}".`] : [];
  // An episode kept on this Mac is put into its video/ here (putHere): nothing waits for Dropbox, and no late check is kept in step.
  if (keptOnAMac(record)) {
    const put = await putLocal(ctx, found, deps, { record, madeAt, files, work, change, onPut, log: intoLog });
    if (!put.put) return { ok: false, made: [], failed: [...failed, ...put.problems, ...kept], next: AGAIN };
    log(`${named}: read.`);
    return { ok: okNow(), made, failed: [...failed], next: saidNext };
  }
  // This Mac's own late check of the import takes the files it is about to put in out of its list as they go in, under a lock it also
  // takes (plan R1c), so that it never puts the import's older file back over one the reading wrote.
  const step = await keepCheckInStep(ctx, { name: found.name, record, paths: madeAt }, { wait: deps.wait || ((ms_) => new Promise((done) => setTimeout(done, ms_))), log: (line) => log(`${named}: ${line}`) }).catch((e) => {
    // Nothing is locked or marked when it throws (keepCheckInStep lets its lock go on every path). The code goes to the log alone.
    log(`${named}: the import's late check could not be kept in step (${(e && e.code) || "an error"}).`);
    return { why: `Something went wrong on this Mac before Claude's reading of ${name} could be put in, so nothing it read was put in.` };
  });
  if (step.why) return { ok: false, made: [], failed: [...failed, step.why, ...kept], next: AGAIN };
  let into;
  try {
    // The files are in once `onPut` is called: their entries leave the check then, and the lock goes.
    into = await intoEpisode(join(folder, file), madeAt, work, { ...deps, home, settings: ctx.settings, build: buildFor(ctx, deps), files, log: intoLog }, { change, expectRev: record.rev, onPut: () => {
      if (step.end) step.end({ put: true });
      return onPut();
    } });
  } finally {
    // Whatever happened, the check is left as it was when nothing went in (a put that failed, or one that threw), and the lock goes.
    if (step.end) step.end({ put: false });
  }
  const problems = [...into.problems, ...into.notes].map(sentence);
  if (!into.put) return { ok: false, made: [], failed: [...failed, ...problems, ...kept], next: AGAIN };
  log(`${named}: read.`);
  return { ok: !into.problems.length && okNow(), made, failed: [...failed, ...problems], next: saidNext };
}

/** Put what a reading wrote (`madeAt`, the paths it means to write, each made whole in `files`) into an episode kept on this Mac, by putHere: each file into
    its video/ folder, the replaced ones set aside in video/history/, the record last. `onPut` is called once they are in. Resolves { put: true } or { put:
    false, problems }, the problems in plain words. Nothing waits, and no late check is kept in step or made. */
async function putLocal(ctx, found, deps, { record, madeAt, files, work, change, onPut, log }) {
  const folder = found.folder;
  const writer = { commit: deps.commit || commitOf(thisCheckout()), on: ctx.machine };
  const opts = { ...(deps.clone ? { clone: deps.clone } : {}), ...(deps.sameDisk ? { sameDisk: deps.sameDisk } : {}) };
  const put = await putHere({ folder, record }, madeAt.map((to) => ({ rel: relative(folder, to).split(sep).join("/"), from: files.at(to) })), {
    ...opts, home: ctx.home, work: join(work, "record"), writer, change, expectRev: record.rev, log, now: ctx.now(), build: buildFor(ctx, deps),
    ...(deps.onRecordCopy ? { onRecordCopy: deps.onRecordCopy } : {})
  });
  if (!put.put) return { put: false, problems: [sentence(put.why), "Nothing was changed in the episode."] };
  await onPut();
  return { put: true };
}

/** What a session's reading writes of what Claude read (`read`), by the rule, and the result it ends with (see readEpisodeNow):
    - every list's numbers (the place in Claude's list) offset together, each Reel idea's principle with them, to number on from
      the highest number ever given to the video (highestNumberOf), so that no number is given twice under its id;
    - every field that holds a name brimm-video can see taken out (sessions.js checkNames, with `seen.names`), and only what is
      left kept: the teachings file `<name>.principles.json` (teachings.js TEACHINGS_FORMAT), which holds her items, what was taken
      out (by field and why, never the name) and what of the reply could not be used, and the copies she reads beside it,
      `<name>.principles.txt` and `<name>.reel-ideas.txt`, all named by the session's name (teachingsFiles), never by its file's;
    - the teachings an earlier reading wrote, set aside into history/ whole first, by the rule, in the same put;
    - the record: its reading, which names the teachings file, and no decision of hers any more, since those were of the items
      set aside. No reels.json, no Reel suggestions and no spellings: a session has none.
    The result counts what it kept, says each field taken out as "<field>: <why>." and the line that the capitalised words were
    not checked (namesSkipped), and counts what could not be used: nothing of the reply. */
async function writtenSession(ctx, found, deps, { record, read, at, account, work, named, name, log, now, seen }) {
  const folder = found.folder;
  const files = filesOf(work, { name: named, hold: true, log });
  const madeAt = [];
  const text = (rel, body) => {
    const to = join(folder, rel);
    files.text(to, body);
    madeAt.push(to);
  };
  // Numbers are never given twice under one video's id: every list numbers on from the highest ever given (finish.js), and a
  // Reel idea names the principle it shows by that principle's number.
  const base = highestNumberOf(ctx.root, record, folder, ctx.home);
  const on = (n) => n + base;
  const numbered = {
    principles: read.principles.map((p) => ({ ...p, n: on(p.n) })),
    recurringPrinciples: read.recurringPrinciples.map((r) => ({ ...r, n: on(r.n) })),
    reelIdeas: read.reelIdeas.map((r) => ({ ...r, n: on(r.n), principle: Number.isInteger(r.principle) ? on(r.principle) : null }))
  };
  const { kept, dropped } = checkNames(numbered, seen.names);
  const names = teachingsFiles(record);
  // The teachings an earlier reading of it wrote are set aside in history/ by the rule, whole (the reading brought them over
  // first), put in before they are replaced.
  const aside = localStamp(new Date(now())).replace(/:/g, "-");
  for (const rel of earlierTeachings(record)) {
    const was = join(folderAt(ctx, { folder, record }, "local"), rel);
    if (existsSync(was)) text(`history/${aside} ${rel}`, readFileSync(was, "utf8"));
  }
  const teachings = { format: TEACHINGS_FORMAT, version: 1, made: at, principles: kept.principles, recurringPrinciples: kept.recurringPrinciples, reelIdeas: kept.reelIdeas, dropped, skipped: seen.skipped, problems: read.problems };
  text(names.json, JSON.stringify(teachings, null, 2) + "\n");
  text(names.txt, teachingsText(name, at.slice(0, 10), teachings));
  text(names.ideas, ideasText(name, at.slice(0, 10), teachings));
  const made = [counted(kept.principles.length, "principle"), counted(kept.recurringPrinciples.length, "recurring principle"), counted(kept.reelIdeas.length, "Reel idea")];
  const failed = [
    ...dropped.map((d) => `${d.field}: ${d.why}.`),
    ...(seen.skipped ? [seen.skipped] : []),
    ...(read.problems.length ? [`${counted(read.problems.length, "part")} of Claude's reply could not be used: ${names.txt} says which.`] : [])
  ];
  // Her decisions were of the items it replaces: they are let go with them, and so is a client's agreement noted for one of them
  // (`agreed`, by the number of a Reel idea that is set aside), since a new item must not inherit an agreement never given.
  const change = (r) => {
    const { decided, edits, agreed, ...mark } = isObject(r.session) ? r.session : {};
    return { ...r, session: mark, reading: { kind: "session", model: CLAUDE_MODEL, at, on: ctx.machine, account, outcome: "read", principles: names.json } };
  };
  const onPut = () => {
    try {
      (deps.notify || (() => {}))(noticeOf(name));
    } catch (e) {
      // A notice is a courtesy: the result says the same.
    }
    if (deps.early) deps.early({ ok: true, made, failed: [...failed], next: FOUND });
  };
  // The rule's own lines name the video's file first: the reading names the session by its name and id.
  const file = record.video.file;
  const intoLog = (line) => log(line.startsWith(`${file}: `) ? `${named}: ${line.slice(file.length + 2)}` : `${named}: ${line}`);
  if (keptOnAMac(record)) {
    const put = await putLocal(ctx, found, deps, { record, madeAt, files, work, change, onPut, log: intoLog });
    if (!put.put) {
      const now_ = readEpisode(folder).record;
      if (now_ && isObject(now_.session) && now_.session.teachings === "transcript only") return { ok: false, made: [], failed: [`You asked for the transcript only of ${name} while Claude read it, so nothing it read was kept.`], next: "" };
      return { ok: false, made: [], failed: [...put.problems], next: AGAIN_TEACHINGS };
    }
    log(`${named}: read.`);
    return { ok: true, made, failed: [...failed], next: FOUND };
  }
  const into = await intoEpisode(join(folder, file), madeAt, work, { ...deps, home: ctx.home, settings: ctx.settings, build: buildFor(ctx, deps), files, log: intoLog }, { change, expectRev: record.rev, onPut });
  const problems = [...into.problems, ...into.notes].map(sentence);
  if (!into.put) {
    // Her answer of the transcript only, given while Claude read it, is why: nothing it read is kept, as she asked.
    const now_ = readEpisode(folder).record;
    if (now_ && isObject(now_.session) && now_.session.teachings === "transcript only") return { ok: false, made: [], failed: [`You asked for the transcript only of ${name} while Claude read it, so nothing it read was kept.`], next: "" };
    return { ok: false, made: [], failed: [...problems], next: AGAIN_TEACHINGS };
  }
  log(`${named}: read.`);
  return { ok: !into.problems.length, made, failed: [...failed, ...problems], next: FOUND };
}

/** Render a raw video's rough cut on this Mac, as version 0 of its main video: today's ffmpeg rough cut (unedited.js roughCut,
    cuts.js roughCutArgs) of the plan `plan`, into BRIMM Video Work, `<folder>/renders/<name> – version 0.mp4`, never into
    Dropbox. ffprobe is asked first which streams the video has, and whether it is the video the plan was made of. It is opened
    once the reading is in the episode, not here. Resolves { at, to } or { why }. */
async function renderRough(ctx, found, deps, { record, plan, facts, work, named, name, log, now }) {
  const video = recordingAt(ctx, { folder: found.folder, record });
  try {
    const probed = join(work, "facts.json");
    const probe = await deps.run(deps.tools.ffprobe, probeArgs(video, probed));
    const printed = probe.code === 0 && existsSync(probed) ? readFileSync(probed, "utf8") : "";
    const seen = printed ? factsOf(printed) : null;
    if (!seen) return { why: `${record.video.file} could not be read (${lastLine(probe.stderr)})` };
    if (!sameVideo(facts, seen)) return { why: `${record.video.file} is not the video its cut plan was made of` };
    const to = join(episodeWork(ctx.home, found.name), "renders", `${fileSafe(name)} – version 0.mp4`);
    mkdirSync(dirname(to), { recursive: true });
    log(`${named}: making the rough cut, version 0.`);
    const files = filesOf(join(work, "render"), { name: named, log });
    const why = await roughCut(video, to, { plan, facts, spans: keptSpans(plan.ranges, roughRate(facts)), streams: streamsOf(printed) }, { ...deps, files, log: () => {}, progress: deps.progress || noProgress });
    if (why) return { why };
    return { at: localStamp(new Date(now())), to };
  } catch (e) {
    return { why: `the work stopped (${(e && e.code) || "an error"})` };
  }
}

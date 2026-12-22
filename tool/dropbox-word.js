// Jason's Dropbox word: that Dropbox's AI features are off and only he and Sallie can open the episode folders. It is one file in
// BRIMM Video, `.studio-checks/dropbox-word.json`, a dot folder beside `.studio-status/` and `.reel-kit/`, so Finder and BRIMM Ops'
// scan pass it over. Every Mac reads it; only Jason gives it, in his own Terminal, with `node tool/dropbox-word.js give --ai-off
// --only-sallie-and-jason`, and it is good for 90 days (plan 2026-12-18-library-window-l3, Task 6; Jason's answer B, 18 Dec). Until it
// is given, and current, recordings stay on each Mac: no original or poster goes up to Dropbox. A word that is not whole on this Mac,
// a conflicted copy beside it, or a time in the future counts as not given.
//
// It is written by the rule for writing into Dropbox (dropbox.js textWriter), never made by a recursive mkdir, and never under Claude.
// Its lines are Jason's (library-words.json, `dropbox`), and name no person, path or email.
//
// This module imports only leaves (settings.js, dropbox.js, episode.js, under-claude.js), never busy.js, whose imports reach filing.js:
// filing.js reads the word at a run's start, so the agent's label and the kick's time limit are kept here, the same as busy.js's by a test.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { isWhole, readThrough as readThroughOf, textWriter } from "./dropbox.js";
import { localStamp } from "./episode.js";
import { homeRefusal, studioHome } from "./home.js";
import { isMain } from "./is-main.js";
import { readSettings, rootGone, runsFolder } from "./settings.js";
import { underClaude } from "./under-claude.js";

/** How long Jason's word is good for, from the moment he gave it: 90 days. */
export const WORD_DAYS = 90;
/** How many days before it lapses fleet.js begins to say so. */
export const WORD_SOON_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How long the read that brings the file down may go with no bytes coming: 20 seconds, so that a run is never held long by it. */
const BRING_DOWN_QUIET_MS = 20 * 1000;

/** The import's launch agent, and how long its kick may take: busy.js's AGENT_LABEL and KICK_TIMEOUT_MS, kept the same by a test. */
const AGENT = "com.thebrimm.unedited";
const KICK_MS = 5000;

/** The lines Jason reads, word for word as he approves them (library-words.json, `dropbox`): `<date>`, `<code>` and `<n>` are filled
    in. fleet.js says the notes (the plan's ruling F5). */
export const WORD_WORDS = Object.freeze({
  help: "Use: node tool/dropbox-word.js give --ai-off --only-sallie-and-jason, or show, or take-back.",
  given: "Recorded: Dropbox's AI features are off, and only you and Sallie can open the episode folders. Good until <date>.",
  givenAfter: "Recordings waiting on this Mac go up now. On another Mac they go up the next time it takes a video in, or at its next login.",
  current: "Jason's Dropbox check is current, until <date>.",
  lapsed: "Jason's Dropbox check lapsed on <date>. Recordings stay on each Mac until he gives it again.",
  none: "Jason's Dropbox check has not been given. Recordings stay on each Mac until he gives it.",
  unread: "Jason's Dropbox check can't be read on this Mac, so it counts as not given. Recordings stay on each Mac.",
  conflicted: "Written, but a conflicted copy in BRIMM Video/.studio-checks keeps it from counting. Remove that copy and give it again.",
  takenBack: "Taken back. Recordings stay on each Mac until you give it again.",
  notClaude: "Only Jason gives this, in his own Terminal. Nothing was written.",
  noRoot: "BRIMM Video's folder in Dropbox can't be found on this Mac. Nothing was written.",
  notWritten: "It could not be written (<code>). Nothing changed.",
  noteSoon: "Note: Jason's Dropbox check lapses in <n> days.",
  noteSoonOne: "Note: Jason's Dropbox check lapses in 1 day.",
  noteLapsed: "Note: Jason's Dropbox check has lapsed; recordings stay on each Mac.",
  noteNone: "Note: Jason's Dropbox check has not been given; recordings stay on each Mac."
});

/** The folder the word is kept in, in BRIMM Video. */
const checksFolder = (root) => join(root, ".studio-checks");
/** The word's file, in BRIMM Video. */
export const wordFile = (root) => join(checksFolder(root), "dropbox-word.json");

/** A time with its offset, as localStamp writes it: the same pattern as settings.js's teachingsWhole (private there), held equal by a test. */
export const WORD_AT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;

/** The keys of the word as `give` writes it, and no others. */
const WORD_KEYS = ["version", "given", "aiOff", "onlySallieAndJason", "at"];

/** Whether `w` is the word as `give` writes it: version 1, given, AI features off, only Sallie and Jason, and the moment as a time
    with its offset, and no other key. Each is checked strictly; a taken-back word is not given. */
export function wordWhole(w) {
  return (
    Boolean(w) && typeof w === "object" && !Array.isArray(w) &&
    Object.keys(w).every((key) => WORD_KEYS.includes(key)) &&
    w.version === 1 && w.given === true && w.aiOff === true && w.onlySallieAndJason === true &&
    typeof w.at === "string" && WORD_AT.test(w.at) && Number.isFinite(Date.parse(w.at))
  );
}

/** The word as this Mac has it: { word }, what the file holds, or { fault }: "none" when there is no file, "conflicted" when any name
    in .studio-checks holds "conflicted copy", and "unread" when the file is not whole here (Dropbox has not brought it down) or can't
    be read or parsed. A file that is not whole is never read. `whole` is dropbox.js isWhole unless a test gives another. */
export function readWordSync(root, { whole = isWhole } = {}) {
  let names;
  try {
    names = readdirSync(checksFolder(root));
  } catch (e) {
    return { fault: e?.code === "ENOENT" ? "none" : "unread" };
  }
  if (names.some((name) => /conflicted copy/i.test(name))) return { fault: "conflicted" };
  const file = wordFile(root);
  if (!existsSync(file)) return { fault: "none" };
  if (!whole(file)) return { fault: "unread" };
  try {
    return { word: JSON.parse(readFileSync(file, "utf8")) };
  } catch (e) {
    return { fault: "unread" };
  }
}

/** Bring the word's file down to this Mac when Dropbox has it here as a placeholder: it is read through once (dropbox.js readThrough),
    giving up after BRING_DOWN_QUIET_MS with no bytes. A read that fails is passed over: the word then reads as "unread". Nothing is
    done when there is no file or it is whole. `readThrough` and `whole` are dropbox.js's unless a test gives others. */
export async function bringWordDown(root, { readThrough = readThroughOf, whole = isWhole } = {}) {
  const file = wordFile(root);
  if (!existsSync(file) || whole(file)) return;
  try {
    await readThrough(file, { quietMs: BRING_DOWN_QUIET_MS });
  } catch (e) {
    // Not brought down: it reads as unread.
  }
}

/** What the word is at `now` (ms), from `read` (readWordSync): { state, until }. "ok" while it is given and under WORD_DAYS old;
    "lapsed" from WORD_DAYS on; "future" when its time is later than `now`; "unread" and "conflicted" as read; and "none" for no file,
    a taken-back word, or a word that is not whole. `until` is when it lapses (ms) for "ok" and "lapsed", else null. */
export function wordState(read, now) {
  if (read?.fault === "unread" || read?.fault === "conflicted") return { state: read.fault, until: null };
  if (!read || read.fault || !wordWhole(read.word)) return { state: "none", until: null };
  const at = Date.parse(read.word.at);
  if (at > now) return { state: "future", until: null };
  const until = at + WORD_DAYS * DAY_MS;
  return { state: now >= until ? "lapsed" : "ok", until };
}

/** Whether the word is given and current at `now`: only "ok" is. */
export const wordCurrent = (read, now) => wordState(read, now).state === "ok";

/** Ask the import's background job to look now: /bin/launchctl kickstart, never -k, so that a run at work is never stopped. It may
    take KICK_MS at most, and how it ends is not minded. `spawn` and `uid` are the Mac's own unless a test gives others. */
export function kickAgent({ spawn = spawnSync, uid = process.getuid() } = {}) {
  spawn("/bin/launchctl", ["kickstart", `gui/${uid}/${AGENT}`], { stdio: "ignore", timeout: KICK_MS });
}

/** The kick the isMain block gives wordMain, from the environment: none when BRIMM_VIDEO_HOME is set, since the app never sets it and
    every test and by-hand run with a home of its own does, so none of them asks this Mac's own job to look (as busy.js and upkeep.js
    do); else one that calls `kick` (kickAgent). */
export const kickFor = (env, kick = kickAgent) => (env.BRIMM_VIDEO_HOME ? undefined : () => kick());

/** A line with its markers filled in. */
const filled = (line, marks) => Object.entries(marks).reduce((text, [mark, value]) => text.replace(`<${mark}>`, String(value)), line);
/** A day as the lines show it: as localStamp gives it, to the day. */
const dayOf = (ms) => localStamp(new Date(ms)).slice(0, 10);

/** The two flags `give` takes, both needed. */
const GIVE_FLAGS = ["--ai-off", "--only-sallie-and-jason"];

/** What `node dropbox-word.js` does: resolves to its exit code.
    - `give --ai-off --only-sallie-and-jason` (both flags, in either order) writes the given word, reads it back as every Mac does, says
      `given` and `givenAfter`, kicks the import (a kick that fails is passed over), and ends 0. A word written that does not read back as
      current says `conflicted` (a conflicted copy beside it in .studio-checks) or `unread` (a file not whole here), kicks nothing, and
      ends 1. Without
      both flags it says `help` and ends 2.
    - `take-back` writes the taken-back word, says `takenBack`, and ends 0.
    - Each of these is refused under Claude (`notClaude`, 2), and when this Mac's settings can't be read or BRIMM Video's folder is gone
      (`noRoot`, 1). A write that throws says `notWritten` with its code, and ends 1.
    - `show` brings a placeholder down, says `current`, `lapsed`, `none` or `unread` (for unread, conflicted and future, the plan's ruling
      F10, and when this Mac's settings can't be read or BRIMM Video's folder is gone), and ends 0. It writes nothing, and is never
      refused.
    - Anything else says `help` and ends 2.
    `home` is Studio's home (home.js studioHome of `env` when not given). `ps` and `pid` are a test's stand-ins for the process table and
    this process; `now` gives the time in ms; `say` is given each line; `kick` asks the import to look (none when not given: the isMain
    block gives kickAgent unless BRIMM_VIDEO_HOME is set); `writer` makes the writer (dropbox.js textWriter); `readThrough` and `whole`
    are bringWordDown's. */
export async function wordMain(argv, { home, env = process.env, ps, pid, now = Date.now, say = (line) => process.stdout.write(`${line}\n`), kick = () => {}, writer = textWriter, readThrough, whole } = {}) {
  const [command, ...rest] = argv;
  const giveAsked = command === "give" && rest.length === GIVE_FLAGS.length && GIVE_FLAGS.every((flag) => rest.includes(flag));
  if (command === "show" && !rest.length) return show();
  if (!giveAsked && !(command === "take-back" && !rest.length)) return ended(WORD_WORDS.help, 2);
  let claude;
  try {
    claude = underClaude(env, { ...(ps ? { ps } : {}), ...(pid !== undefined ? { pid } : {}) });
  } catch (e) {
    claude = true;
  }
  if (claude) return ended(WORD_WORDS.notClaude, 2);
  const root = rootOf();
  if (root === null || rootGone(root)) return ended(WORD_WORDS.noRoot, 1);

  const time = now();
  const at = localStamp(new Date(time));
  const word = giveAsked ? { version: 1, given: true, aiOff: true, onlySallieAndJason: true, at } : { version: 1, given: false, at };
  // Named for this run, "word-<pid>-<time>", so that filing.js clearRuns takes it away should this run stop before it does.
  const work = join(runsFolder(homeOf()), `word-${process.pid}-${time}`);
  try {
    try {
      // Made alone, under BRIMM Video's folder, which is there: never a folder above it.
      mkdirSync(checksFolder(root));
    } catch (e) {
      if (e?.code !== "EEXIST") throw e;
    }
    const file = wordFile(root);
    writer({ work })(file, `${JSON.stringify(word, null, 2)}\n`, { replace: existsSync(file) });
  } catch (e) {
    return ended(filled(WORD_WORDS.notWritten, { code: typeof e?.code === "string" ? e.code : "unknown" }), 1);
  } finally {
    try {
      rmSync(work, { recursive: true, force: true });
    } catch (e) {
      // Left behind: filing.js clearRuns takes a leftover word-<pid>-<time> folder away, and the word's own outcome stands.
    }
  }
  if (!giveAsked) {
    say(WORD_WORDS.takenBack);
    return 0;
  }
  // Read back as every Mac reads it: a word this Mac can't read as current (a conflicted copy beside it, or a file not whole here) is not
  // given, whatever was written, so it is said why, and nothing is asked to look.
  const { state } = wordState(readWordSync(root, whole ? { whole } : {}), time);
  if (state !== "ok") return ended(state === "conflicted" ? WORD_WORDS.conflicted : WORD_WORDS.unread, 1);
  say(filled(WORD_WORDS.given, { date: dayOf(Date.parse(at) + WORD_DAYS * DAY_MS) }));
  say(WORD_WORDS.givenAfter);
  try {
    kick();
  } catch (e) {
    // The import looks at its next run anyway.
  }
  return 0;

  function ended(line, code) {
    say(line);
    return code;
  }
  function homeOf() {
    return home === undefined ? studioHome(env) : home;
  }
  /** BRIMM Video's folder, as this Mac's settings give it, or null when they can't be read. */
  function rootOf() {
    try {
      const { settings } = readSettings(homeOf());
      return settings && typeof settings.root === "string" ? settings.root : null;
    } catch (e) {
      return null;
    }
  }
  async function show() {
    const root = rootOf();
    if (root === null || rootGone(root)) return ended(WORD_WORDS.unread, 0);
    const opts = { ...(readThrough ? { readThrough } : {}), ...(whole ? { whole } : {}) };
    await bringWordDown(root, opts);
    const { state, until } = wordState(readWordSync(root, whole ? { whole } : {}), now());
    if (state === "ok") return ended(filled(WORD_WORDS.current, { date: dayOf(until) }), 0);
    if (state === "lapsed") return ended(filled(WORD_WORDS.lapsed, { date: dayOf(until) }), 0);
    return ended(state === "none" ? WORD_WORDS.none : WORD_WORDS.unread, 0);
  }
}

if (isMain(import.meta.url)) {
  const refusal = homeRefusal();
  if (refusal) {
    process.stderr.write(`${refusal}\n`);
    process.exitCode = 2;
  } else {
    // Only a run that names no other home kicks the import (kickFor).
    wordMain(process.argv.slice(2), { home: studioHome(), kick: kickFor(process.env) }).then(
      (code) => {
        process.exitCode = code;
      },
      () => {
        process.exitCode = 1;
      }
    );
  }
}

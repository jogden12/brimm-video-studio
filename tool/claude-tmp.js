// A short, private folder for Claude Code's own temp files (CLAUDE_CODE_TMPDIR), for the Reel Kit worker (reel-kit-worker.js, which
// re-exports these) and for her chat in the app (chat-host.js). A leaf: it imports only node's own modules. Moved here from
// reel-kit-worker.js as it was, with a letter to begin the folder's name (plan 2026-12-23-chat-in-the-app-1-host, R10).
//
// And the two things that variable means to a command of Studio's, each by a name: the temp base of the one session the command runs
// in (sessionTmpOf), and this Mac's base, under which is the folder every session shares (macTmpOf). No other file reads the variable
// (tests/claude-tmp.test.js): a new reader picks the meaning it needs.
import { lstatSync, mkdirSync, mkdtempSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";

/** The most bytes Claude Code (2.1.334) lets its own temp folder have, `<CLAUDE_CODE_TMPDIR>/claude-<uid>`: with a longer one it gives
    every command, as its TMPDIR and as a place the command may write whole, /tmp/claude-<uid>, the folder every Claude Code process of
    this Mac user shares (RK7-7). */
export const CLAUDE_TMP_MOST = 44;

/** Claude Code's own temp folder for the worker's commands, as Claude Code names it in the short folder freshClaudeTmp makes for
    `tmp` and `uid` (the six characters mkdtemp adds written as X): what CLAUDE_TMP_MOST holds. */
export const claudeTmpOf = ({ tmp, uid }) => join(tmp, `claude-${uid}`, "rXXXXXX", `claude-${uid}`);

/** The letter a run's own folder's name begins with, which says whose it is, and the whole name: that letter and the six letters or
    digits mkdtemp adds. */
const RUN_LETTER = /^[a-z]$/;
const RUN_NAME = /^[a-z][A-Za-z0-9]{6}$/;

/** The temp base of the Claude Code session a command runs in, from the environment the command was started with (`env`): that
    session keeps its own temp folder under it, `<this>/claude-<uid>`. /tmp when none is named, which is Claude Code's own default. Under
    her chat in the app it is the chat's own short folder (chat-lock.js chatEnv), and under a Reel Kit worker the run's own. Only for
    what is that one session's: the guard's read of what a command the session ran in the background printed (studio.js
    guardDecision). Never for the folder every session shares, nor to make a folder for another run in: that is macTmpOf. */
export const sessionTmpOf = (env = process.env) => env.CLAUDE_CODE_TMPDIR || "/tmp";

/** This Mac's base for Claude Code's temp folders, from the environment a command was started with (`env`): under it is the folder
    every Claude Code session of the Mac user `uid` shares, `<base>/claude-<uid>`, in which a run's own folder is made (freshClaudeTmp)
    and which her chat's commands and every worker's sandbox are kept from reading (settings.js factsOf, places.js gatedPlaces).
    It is the base the session names (sessionTmpOf), with one exception: a run's own folder is never this Mac's base. A command her
    chat in the app runs is given the chat's own folder, `<base>/claude-<uid>/c<six>`, the jobs it starts too, and this then gives the
    base that folder was made in. Read as the base itself, a worker's folder was to be made inside the chat's, longer than Claude
    Code keeps (CLAUDE_TMP_MOST), so no edit started from her chat (25 Dec 2026); and the gate would have named a folder inside the
    chat's own in place of the shared one. A run's folder is known by its shape alone, in the shared folder of `uid`: the chat that
    made it may have ended and taken it away while a job it started runs on. Whoever names such a folder gets its base, which is no
    more than naming that base would give. */
export function macTmpOf(env = process.env, uid = process.getuid()) {
  const named = sessionTmpOf(env);
  const shared = dirname(named);
  return isAbsolute(named) && RUN_NAME.test(basename(named)) && basename(shared) === `claude-${uid}` ? dirname(shared) : named;
}

/** Make the run's own folder for Claude Code's temp files (the worker's CLAUDE_CODE_TMPDIR), fresh, unguessable and this user's alone
    (mkdtemp: 0700), and give its path: in Claude Code's shared temp folder for this user, `<tmp>/claude-<uid>` (this Mac's facts,
    settings.js factsOf; made 0700 when it is not there, as Claude Code makes it), which her chat's commands are already kept from
    reading (places.js gatedPlaces), and short enough (`most` bytes, claudeTmpOf) that Claude Code keeps its own temp folder for the
    worker's commands in it. Throws, making nothing, when that would be longer, or when the shared folder is not a folder of this user's
    that only this user may write (a link put there, say): the caller fails its job by name. The worker's sandbox may write the folder
    made (reel-kit-worker-tools.js workerSandbox) and never the shared one around it. Its name is `prefix` and six letters or digits:
    "r" for a Reel Kit run's, "c" for her chat's. A `prefix` that is not one small letter is refused before anything is made: macTmpOf
    knows a run's own folder by that shape (RUN_NAME), and one it did not know would be taken for this Mac's base. */
export function freshClaudeTmp({ tmp, uid }, most = CLAUDE_TMP_MOST, prefix = "r") {
  if (typeof prefix !== "string" || !RUN_LETTER.test(prefix)) throw new Error("a run's own folder is named by one small letter and what mkdtemp adds");
  const theirs = claudeTmpOf({ tmp, uid });
  if (Buffer.byteLength(theirs) > most) throw new Error(`${theirs} would be longer than the ${most} bytes Claude Code keeps its temp folder at`);
  const shared = join(tmp, `claude-${uid}`);
  try {
    mkdirSync(shared, { mode: 0o700 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  const there = lstatSync(shared);
  if (!there.isDirectory() || there.uid !== process.getuid() || (there.mode & 0o022) !== 0) throw new Error(`${shared} is not a folder of this user's alone`);
  return mkdtempSync(join(shared, prefix));
}

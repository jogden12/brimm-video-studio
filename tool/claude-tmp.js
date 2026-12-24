// A short, private folder for Claude Code's own temp files (CLAUDE_CODE_TMPDIR), for the Reel Kit worker (reel-kit-worker.js, which
// re-exports these) and for her chat in the app (chat-host.js). A leaf: it imports only node's own modules. Moved here from
// reel-kit-worker.js as it was, with a letter to begin the folder's name (plan 2026-12-23-chat-in-the-app-1-host, R10).
import { lstatSync, mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";

/** The most bytes Claude Code (2.1.334) lets its own temp folder have, `<CLAUDE_CODE_TMPDIR>/claude-<uid>`: with a longer one it gives
    every command, as its TMPDIR and as a place the command may write whole, /tmp/claude-<uid>, the folder every Claude Code process of
    this Mac user shares (RK7-7). */
export const CLAUDE_TMP_MOST = 44;

/** Claude Code's own temp folder for the worker's commands, as Claude Code names it in the short folder freshClaudeTmp makes for
    `tmp` and `uid` (the six characters mkdtemp adds written as X): what CLAUDE_TMP_MOST holds. */
export const claudeTmpOf = ({ tmp, uid }) => join(tmp, `claude-${uid}`, "rXXXXXX", `claude-${uid}`);

/** Make the run's own folder for Claude Code's temp files (the worker's CLAUDE_CODE_TMPDIR), fresh, unguessable and this user's alone
    (mkdtemp: 0700), and give its path: in Claude Code's shared temp folder for this user, `<tmp>/claude-<uid>` (this Mac's facts,
    settings.js factsOf; made 0700 when it is not there, as Claude Code makes it), which her chat's commands are already kept from
    reading (places.js gatedPlaces), and short enough (`most` bytes, claudeTmpOf) that Claude Code keeps its own temp folder for the
    worker's commands in it. Throws, making nothing, when that would be longer, or when the shared folder is not a folder of this user's
    that only this user may write (a link put there, say): the caller fails its job by name. The worker's sandbox may write the folder
    made (reel-kit-worker-tools.js workerSandbox) and never the shared one around it. Its name is `prefix` and six letters or digits:
    "r" for a Reel Kit run's, "c" for her chat's. */
export function freshClaudeTmp({ tmp, uid }, most = CLAUDE_TMP_MOST, prefix = "r") {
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

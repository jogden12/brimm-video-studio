// What a command her chat in the app runs is started with, for tests (the fault of 25 Dec 2026: an edit started there made no worker).
// The chat's own folder for Claude Code's temp files is made as chat-host.js makes it (claude-tmp.js freshClaudeTmp, "c"), in a temp base
// of the test's own, never the Mac's; and the environment is what chat-lock.js chatEnv gives the chat's claude, which hands it on to
// every command it runs, with the chat's id as Claude Code adds it. No claude is run here.
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { chatEnv } from "../chat-lock.js";
import { CLAUDE_TMP_MOST, freshClaudeTmp } from "../claude-tmp.js";
import { CHAT_MARK } from "../studio.js";

/** The base her chat's host makes its folders in on a real Mac, by its real path (chat-host.js). */
const MAC_BASE = "/private/tmp";

/** Her chat in the app, in the made-up base `tmp` for user `uid`:
    - `base`: `tmp` by its real path, which is what this Mac's facts hold (settings.js factsOf);
    - `shared`: the folder every Claude Code session of this user shares there, `<base>/claude-<uid>`;
    - `folder`: the chat's own folder in it, `<base>/claude-<uid>/c<six>`;
    - `env`: what a command the chat runs has of it: Claude Code's temp base (the chat's own folder), Studio's mark and the chat's id;
    - `whole`: the whole environment of a command the chat runs or a hook it asks: what chatEnv gives the chat's claude for `home`,
      and what Claude Code adds for its own (CLAUDECODE, the chat's id);
    - `most`: Claude Code's limit for its temp folder (CLAUDE_TMP_MOST), moved by the bytes this base is longer than the Mac's own
      /private/tmp, so that a folder fits here exactly when it would fit there (a worker's does for a user id of up to four digits,
      as each Mac of Studio's has: with more, no worker starts on a Mac at all, whoever asks);
    - `inMac(path)`: how many bytes `path`, a path under `base`, would have under /private/tmp. */
export function appChat({ tmp, uid = process.getuid(), home = "/made-up-home" }) {
  // By its real path, as the host's own base is spelled.
  const base = realpathSync.native(tmp);
  const folder = freshClaudeTmp({ tmp: base, uid }, Infinity, "c");
  const longer = Buffer.byteLength(base) - Buffer.byteLength(MAC_BASE);
  const given = chatEnv({ home, tmp: folder, base: {}, signIn: {} });
  const id = randomUUID();
  return {
    folder, base, shared: `${base}/claude-${uid}`,
    env: { CLAUDE_CODE_TMPDIR: given.CLAUDE_CODE_TMPDIR, [CHAT_MARK]: given[CHAT_MARK], CLAUDE_CODE_SESSION_ID: id },
    whole: { ...given, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: id },
    most: CLAUDE_TMP_MOST + longer,
    inMac: (path) => Buffer.byteLength(path) - longer
  };
}

/** Run `body` with `env` laid over this process's own environment, as a command started with it has it, and put the environment back
    whatever happens. A name given as undefined is one the command does not have. Tests in one file run one after another, so no
    other test sees it. */
export async function withEnv(env, body) {
  const kept = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  try {
    return await body();
  } finally {
    for (const [name, value] of Object.entries(kept)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

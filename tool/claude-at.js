// Claude Code, the program: the one finder all of Studio uses, and what is asked of it before her chat in the app starts it (design
// 2026-12-23-chat-in-the-app, section 5; plan part 1, R2): its signature, its version and its sign-in. A leaf: it imports only
// node's own modules, so that unedited.js, the setup, the status check and the chat's host can each use it.
import { spawn } from "node:child_process";
import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";

/** The oldest Claude Code her chat in the app is started with. */
export const CHAT_CLAUDE = "2.1.354";

/** What the program's signature must answer to: Apple's chain, and Anthropic's own team. */
export const SIGNED_BY = 'anchor apple generic and certificate leaf[subject.OU] = "Q6L2SF6YDW"';

const CODESIGN = "/usr/bin/codesign";
/** How long codesign and `claude --version` may take, when no limit is given. */
const SIGN_MS = 30000;
const VERSION_MS = 10000;
/** The most of a short program's words kept. */
const PRINTED = 1 << 20;

/** Whether `file` is a regular file that may be run. */
export function runnable(file) {
  try {
    if (!statSync(file).isFile()) return false;
    accessSync(file, constants.X_OK);
    return true;
  } catch (e) {
    return false;
  }
}

/** Where Claude Code is: the first file named claude that `exists` takes, in this order: each folder of `first` (node's own),
    each of `path` (the PATH it is given), Homebrew's two folders when `brew`, and the home's .local/bin, where its own installer puts
    it. Null when there is none. `brew` is on only for the account's own home, told by userInfo() and never by HOME, which a test
    changes: a made-up home never finds this Mac's own Homebrew copy. */
export function claudeIn({ home, first = [], path = [], brew = home === userInfo().homedir, exists = runnable }) {
  const dirs = [...first, ...path, ...(brew ? ["/opt/homebrew/bin", "/usr/local/bin"] : []), join(home, ".local", "bin")];
  return dirs.map((dir) => join(dir, "claude")).find((file) => exists(file)) ?? null;
}

/** Run a short program and resolve { code, stdout, outOfTime }, never rejecting: what it says on stderr is dropped, unread, and at
    `limit` ms, or when `signal` aborts, it is killed. `code` is null when it was killed or could not be started. */
export function runShort(command, args, { env, cwd, limit, signal } = {}) {
  return new Promise((resolve) => {
    let stdout = "";
    let done = false;
    let timer = null;
    const end = (code, outOfTime = false) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, stdout, outOfTime });
    };
    let child;
    try {
      child = spawn(command, args, { env, cwd, stdio: ["ignore", "pipe", "ignore"] });
    } catch (e) {
      return end(null);
    }
    child.on("error", () => end(null));
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      if (stdout.length < PRINTED) stdout += chunk;
    });
    child.stdout.on("error", () => {});
    child.on("close", (code) => end(code));
    signal?.addEventListener("abort", () => {
      child.kill("SIGKILL");
      child.stdout.destroy();
      end(null);
    }, { once: true });
    if (limit > 0) {
      timer = setTimeout(() => {
        child.kill("SIGKILL");
        // A program of its own that it left may hold the pipe open: it is not waited for.
        child.stdout.destroy();
        stdout = "";
        end(null, true);
      }, limit);
    }
  });
}

/** The three numbers of a version, or null when `text` holds none. */
const numbersOf = (text) => {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(typeof text === "string" ? text : "");
  return found ? [Number(found[1]), Number(found[2]), Number(found[3])] : null;
};

/** Whether `version` is `floor` or later, comparing the three numbers. A version with no three numbers is not. */
export function versionAtLeast(version, floor) {
  const have = numbersOf(version);
  const need = numbersOf(floor);
  if (!have || !need) return false;
  for (let i = 0; i < 3; i++) if (have[i] !== need[i]) return have[i] > need[i];
  return true;
}

/** The very file the program at `file` is: its real path, inode, size and time as one text, or null when nothing is there. It
    changes when Claude Code updates itself (ruling R5). */
export function programKey(file) {
  try {
    const real = realpathSync.native(file);
    const st = statSync(real);
    return `${real}:${st.ino}:${st.size}:${st.mtimeMs}`;
  } catch (e) {
    return null;
  }
}

/** Check 1 of her chat's start on the program `file`: its signature, asked of the file its links lead to, and then, only when that
    holds, its version, asked of `file` itself. Resolves { version, key }, `key` naming that very file (its real path, inode, size and
    time), or { code: "unsigned" | "old" }. A version that can't be read is "old". `env` is what the program is run with. */
export async function programOf({ file, env, run = runShort, limits = {} }) {
  const key = programKey(file);
  if (key === null) return { code: "unsigned" };
  const real = realpathSync.native(file);
  const signed = await run(CODESIGN, ["--verify", "--strict", `-R=${SIGNED_BY}`, real], { env, limit: limits.sign ?? SIGN_MS });
  if (signed.code !== 0) return { code: "unsigned" };
  const said = await run(file, ["--version"], { env, limit: limits.version ?? VERSION_MS });
  const version = said.code === 0 ? /\d+\.\d+\.\d+/.exec(said.stdout)?.[0] : null;
  if (!version || !versionAtLeast(version, CHAT_CLAUDE)) return { code: "old" };
  return { version, key };
}

/** Check 4: how this Mac's Claude Code is signed in. Resolves { ok: true, env: {} } or { ok: false, code: "signed-out" | "sign-in" }.
    Of what `auth status --json` prints only loggedIn and authMethod are read: the rest, an email and an organisation among it, is
    never kept, printed or put in an error. All of signing in is here (plan R19): `env` is what a way of signing in adds to the start of
    her chat, which today is nothing. */
export async function signInOf({ claude, env, cwd, run = runShort, limit = 30000 }) {
  const said = await run(claude, ["--setting-sources", "", "auth", "status", "--json"], { env, cwd, limit });
  let status = null;
  if (said.code === 0) {
    try {
      status = JSON.parse(said.stdout);
    } catch (e) {
      // Nothing that can be read: not signed in.
    }
  }
  if (status?.loggedIn !== true) return { ok: false, code: "signed-out" };
  return status.authMethod === "claude.ai" ? { ok: true, env: {} } : { ok: false, code: "sign-in" };
}

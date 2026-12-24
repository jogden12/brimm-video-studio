// The move of her chat from the Claude app into BRIMM Video Studio (L5, part 3). Two weeks after the app chat's first good reply on an
// installed Mac, the chat in the Claude app says one line and does no more, unless the app chat has failed since or the Mac's settings keep
// the old way (claudeApp, settings.js). This file holds the two dates, what is said of them, and how the old chat is known. It imports
// nothing of settings.js, which reads it.
import { closeSync, constants, fstatSync, mkdirSync, openSync, readSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { CHAT_MARK, studioFolder } from "./studio.js";

/** Whether the app this copy of Studio is in shows her chat. It is flipped with `chatShipped` (studio-app/Sources/Chat.swift), which a
    test holds it to: until then nothing of the move is said or done, and the chat in the Claude app works as it did. */
export const CHAT_SHIPPED = true;

/** How long the chat in the Claude app still works after the app chat's first good reply. */
export const MOVE_MS = 14 * 86400000;

/** Every word she reads of the move. `until` has the last day in place of <day>. */
export const MOVE_WORDS = Object.freeze({
  soon: "You can talk to Claude in Studio now: open BRIMM Video Studio and choose Chat.",
  until: "You can talk to Claude in Studio now: open BRIMM Video Studio and choose Chat. This chat works until <day>.",
  moved: "Your videos' chat is in Studio now. Open BRIMM Video Studio and choose Chat.",
  wayBack: "Until it works, use your Studio chat in the Claude app."
});

/** The two dates, beside settings.json: {"version":1,"began":"<ISO>" or null,"failed":"<ISO>" or null}, with "missed":true while the
    last reply that counts was one that could not be finished. The app writes it too, when the chat cannot start (Chat.swift). */
export const moveFile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "chat-move.json");

const MOST = 1024;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const isDate = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));

/** The record in the plain file at moveFile(home), read with no link followed and no pipe waited on; null for no file, one that is too
    big, or one that does not read as a record. `began` is null while a failure or a reply that could not be finished came before the
    first good reply; `missed` says the last reply that counts was one that could not be finished. */
function readMove(home) {
  let fd;
  try {
    fd = openSync(moveFile(home), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MOST) return null;
    const bytes = Buffer.alloc(MOST + 1);
    const read = readSync(fd, bytes, 0, MOST + 1, 0);
    if (read > MOST) return null;
    const record = JSON.parse(bytes.toString("utf8", 0, read));
    const dateOrNone = (value) => value === null || isDate(value);
    if (!record || record.version !== 1 || !dateOrNone(record.began) || !dateOrNone(record.failed)) return null;
    return { began: record.began, failed: record.failed, missed: record.missed === true };
  } catch (e) {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Writes the record whole under another name, then renames it over the file, which replaces a link rather than what it leads to. A
    record that cannot be written is left unwritten, and false is given: the old chat then stays as it is. */
function writeMove(home, { began, failed, missed }) {
  const file = moveFile(home);
  const temp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(temp, `${JSON.stringify({ version: 1, began, failed, ...(missed ? { missed: true } : {}) })}\n`, { mode: 0o600, flag: "wx" });
    renameSync(temp, file);
    return true;
  } catch (e) {
    try {
      rmSync(temp, { force: true });
    } catch (e2) {
      // A temp file that cannot be taken away is left.
    }
    return false;
  }
}

/** The app chat answered well: the date the two weeks count from is written when there is none, a failure is cleared, and so is a
    reply that could not be finished. */
export function noteGoodChat(home, now) {
  const record = readMove(home);
  if (record && record.began !== null && record.failed === null && !record.missed) return;
  writeMove(home, { began: record?.began ?? new Date(now).toISOString(), failed: null });
}

/** The app chat could not answer: nothing ends while this stands, and before the first good reply she is told nothing of Studio's
    chat. The first failure's date is kept. */
export function noteChatFailed(home, now) {
  const record = readMove(home);
  if (record && record.failed !== null) return;
  writeMove(home, { began: record?.began ?? null, failed: new Date(now).toISOString(), missed: record?.missed });
}

/** A reply of the app chat could not be finished. One alone may be the network; this gives whether it is the second or later with no
    good reply between, which counts as a failure of the chat (the caller notes it). */
export function noteFailedReply(home) {
  const record = readMove(home);
  if (record?.missed) return true;
  writeMove(home, { began: record?.began ?? null, failed: record?.failed ?? null, missed: true });
  return false;
}

/** How the chat in the Claude app stands on this Mac: { over, line }. `over` needs an installed app that shows her chat, a date at least MOVE_MS past, no
    failure standing and no `keep`. `line` is what `behind` says of the move at the start of that chat while it still works, "" when there
    is nothing to say. */
export function oldChat(home, { installed, keep, now, shipped = CHAT_SHIPPED }) {
  if (!shipped || !installed || keep) return { over: false, line: "" };
  const record = readMove(home);
  if (record && record.failed !== null) return { over: false, line: "" };
  const age = record && record.began !== null ? now - Date.parse(record.began) : -1;
  if (age < 0) return { over: false, line: MOVE_WORDS.soon };
  if (age >= MOVE_MS) return { over: true, line: "" };
  const last = new Date(Date.parse(record.began) + MOVE_MS);
  return { over: false, line: MOVE_WORDS.until.replace("<day>", `${last.getDate()} ${MONTHS[last.getMonth()]}`) };
}

/** Whether this run is one of the chat in the Claude app (ruling M3): Claude Code runs it, in her folder itself, and without the mark the
    app chat's Claude carries. HyperFrames' agent, Reel Kit's worker and Jason's own sessions run elsewhere. */
export function isOldChat({ home, env, cwd }) {
  if (env?.CLAUDECODE !== "1" || env[CHAT_MARK] === "1") return false;
  try {
    return realpathSync.native(cwd ?? process.cwd()) === realpathSync.native(studioFolder(home));
  } catch (e) {
    return false;
  }
}

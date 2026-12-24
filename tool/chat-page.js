// The page her chat in the Mac app shows beside it (L5, part 3, rulings M7 and M8): a guide, a storyboard or her style board, staged in
// her folder as for the Claude app (storyboard-opening.js) and never uploaded. A command run in the app's chat says which page to show in
// a small file beside settings.json; the host reads it while a chat is open and tells the window, after looking at every file of the page
// again. The registry of pages keeps its shape: this file only names one of them, for one chat, at one time. The window answers, through
// the host, in a second file, so that a command says a page is open only when the window shows it.
import { closeSync, constants, fstatSync, mkdirSync, openSync, readSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { SESSION_ID } from "./scan.js";
import { stagedPage } from "./storyboard-opening.js";
import { CHAT_MARK, studioFolder } from "./studio.js";

/** Every word a command says of a page shown beside the chat. `boardOpen` has the edit, as Studio names it, in place of <edit>. */
export const PAGE_WORDS = Object.freeze({
  guideOpen: "The guide is open beside this chat.",
  boardOpen: `The storyboard of <edit> is open beside this chat. Tell me the beat and what to change, or say "go" when it's right.`,
  styleNew: `The new board of your style is open beside this chat. Does this look like you? Say "yes" to keep it, or say what to change.`,
  styleNow: "Your Reel Kit style is open beside this chat.",
  pageFault: `This page couldn't be shown. Say "open it in my browser".`,
  // A style board has no page of its own in her browser: showing it again is what there is.
  stylePageFault: `This page couldn't be shown. Say "show my style" to try again, or ask Jason.`
});

/** {"version":1,"at":<ms>,"chat":"<chat id>","page":"<the page's id in the registry>"}. */
export const pageFile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "chat-page.json");

/** The window's word on it: {"version":1,"at":<the asking's>,"chat":"<chat id>","shown":true|false}. */
export const answerFile = (home) => join(dirname(pageFile(home)), "chat-page-shown.json");

/** How long a command waits for the window's word, in milliseconds. */
export const PAGE_WAIT_MS = 8000;

const MOST = 1024;
const PAGE_ID = /^[0-9a-z][0-9a-z-]{0,62}$/;

/** Whether this run is one of her chat in the app: its Claude carries the mark. */
export const inAppChat = (env) => env?.[CHAT_MARK] === "1";

/** The id of the app's chat this run is in; null in any other run, and where Claude Code gives no chat's id. */
export function chatOf(env) {
  const id = env?.CLAUDE_CODE_SESSION_ID;
  return inAppChat(env) && typeof id === "string" && SESSION_ID.test(id) ? id : null;
}

const isStamp = (r) => r !== null && typeof r === "object" && r.version === 1 && Number.isInteger(r.at) && r.at >= 0 && typeof r.chat === "string" && SESSION_ID.test(r.chat);
const isRecord = (r) => isStamp(r) && typeof r.page === "string" && PAGE_ID.test(r.page);
const isAnswer = (r) => isStamp(r) && typeof r.shown === "boolean";

/** Write `record` whole under another name, then rename it over `file`, which replaces a link rather than what it leads to. False when
    it is not written. */
function writeWhole(file, record) {
  const temp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(temp, `${JSON.stringify(record)}\n`, { mode: 0o600, flag: "wx" });
    renameSync(temp, file);
    return true;
  } catch {
    try {
      rmSync(temp, { force: true });
    } catch {
      // A temp file that cannot be taken away is left.
    }
    return false;
  }
}

/** What `file` holds, read with no link followed and no pipe waited on; null for no file, one that is too big, or one that is no JSON. */
function readWhole(file) {
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MOST) return null;
    const bytes = Buffer.alloc(MOST + 1);
    const read = readSync(fd, bytes, 0, MOST + 1, 0);
    return read > MOST ? null : JSON.parse(bytes.toString("utf8", 0, read));
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Say that the chat `chat` shows the page `page` of the registry. False when it is not written. */
export function showPage(home, { chat, page, now }) {
  const record = { version: 1, at: now, chat, page };
  return isRecord(record) && writeWhole(pageFile(home), record);
}

/** The page last asked for, { at, chat, page }; null when the file does not read as a record. */
export function readShow(home) {
  const record = readWhole(pageFile(home));
  return isRecord(record) ? { at: record.at, chat: record.chat, page: record.page } : null;
}

/** Say whether the window shows what was asked for at `at` in the chat `chat`. False when it is not written. */
export function answerPage(home, { chat, at, shown }) {
  const record = { version: 1, at, chat, shown };
  return isAnswer(record) && writeWhole(answerFile(home), record);
}

/** The window's last word, { at, chat, shown }; null when the file does not read as one. */
export function readAnswer(home) {
  const record = readWhole(answerFile(home));
  return isAnswer(record) ? { at: record.at, chat: record.chat, shown: record.shown } : null;
}

/** Ask for the staged page `id` beside the app chat this run is in: the asking's time, or null, with nothing asked of the window, when
    the page is not as it was staged, this is no app chat with an id, or the asking can't be written. */
export function askStaged(home, id, { env, now }) {
  const page = stagedPage(home, studioFolder(home), id);
  if (page === null) return null;
  try {
    // A word given on an earlier asking says nothing of this one.
    rmSync(answerFile(home), { force: true });
  } catch {
    return null;
  }
  return showPage(home, { chat: chatOf(env), page: page.id, now }) ? now : null;
}

/** Wait for the window's word on the asking made at `at` from this run's chat: true only when it says it shows the page. */
export async function shownBeside(home, at, { env, limit = PAGE_WAIT_MS, every = 100 }) {
  const chat = chatOf(env);
  if (chat === null) return false;
  const until = Date.now() + limit;
  for (;;) {
    const answer = readAnswer(home);
    if (answer && answer.at === at && answer.chat === chat) return answer.shown;
    if (Date.now() >= until) return false;
    await new Promise((done) => setTimeout(done, every));
  }
}

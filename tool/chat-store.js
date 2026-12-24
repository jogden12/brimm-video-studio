// What Studio keeps of her chats in the app (design 2026-12-23-chat-in-the-app; plan part 1): one record a chat (chats.json: ids,
// the video, times, the build and the day it was seen to hold a session's words; never a word of hers or of Claude's), which chat
// goes on, deleting a chat and its transcript, the 30-day and next-day sweep, and reading a transcript back to be shown. Claude
// Code keeps the transcript; Studio's own marks and consents are never touched by a deletion.
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { chatHeld, heldSince } from "./held.js";
import { programHome } from "./home.js";
import { claudeDirName, realOf } from "./places.js";
import { SESSION_ID } from "./scan.js";
import { settingsFile } from "./settings.js";
import { studioFolder } from "./studio.js";

/** How long after its last message a chat is kept (ruling R13). */
const KEPT_MS = 30 * 86400000;
/** The most messages a chat is read back with: its newest. */
const MOST_MESSAGES = 500;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isTime = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));
const isChat = (id) => typeof id === "string" && SESSION_ID.test(id);

/** The local day of the moment `ms`, as YYYY-MM-DD: a session's chat lasts until this Mac's own midnight. */
export function dayOf(ms) {
  const at = new Date(Number(ms));
  const two = (n) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

export const chatsFile = (home) => join(dirname(settingsFile(home)), "chats.json");

const isRecord = (r) => isObject(r) && isChat(r.id) && (r.video === null || typeof r.video === "string") && isTime(r.started) && isTime(r.last) && typeof r.build === "string"
  && (r.heldDay === null || (typeof r.heldDay === "string" && DAY.test(r.heldDay)));

/** The chats' records, [] with no file. Throws when the file cannot be read or is not the records, so that it is never written
    over. */
export function readChats(home) {
  let text;
  try {
    text = readFileSync(chatsFile(home), "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
  const kept = JSON.parse(text);
  if (kept?.version !== 1 || !Array.isArray(kept.chats) || !kept.chats.every(isRecord)) throw new Error("chats.json is not the chats' records");
  return kept.chats;
}

function writeChats(home, chats) {
  const file = chatsFile(home);
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify({ version: 1, chats })}\n`, { flag: "wx", mode: 0o600 });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

/** Note a message of hers to the chat `id`: its record is made at the first (ruling R12), and its last time set at each. */
export function noteChatSaid(home, { id, video = null, build, now = Date.now() }) {
  const chats = readChats(home);
  const at = new Date(Number(now)).toISOString();
  const found = chats.find((chat) => chat.id === id);
  if (found) Object.assign(found, { last: at, build });
  else chats.push({ id, video, started: at, last: at, build, heldDay: null });
  writeChats(home, chats);
}

/** Mark the chat `id` with the day of the moment `now`, when it holds a session's words (ruling R14): once, the first day kept. */
export function markHeld(home, id, now = Date.now()) {
  const chats = readChats(home);
  const found = chats.find((chat) => chat.id === id);
  if (!found || found.heldDay !== null) return;
  found.heldDay = dayOf(now);
  writeChats(home, chats);
}

/** Where Claude Code keeps the transcript of her folder's chat `id`. Throws for anything that is not a chat's id, so that no other
    path is ever made of it. */
export function transcriptOf(home, id, { env = process.env } = {}) {
  if (!isChat(id)) throw new Error("not a chat's id");
  return join(programHome(home, env), ".claude", "projects", claudeDirName(realOf(studioFolder(home))), `${id}.jsonl`);
}

/** Whether nothing at all is at `path`; false when it is there or cannot be told. */
function gone(path) {
  try {
    lstatSync(path);
    return false;
  } catch (e) {
    return e.code === "ENOENT";
  }
}

/** Whether the chat `id` holds a session's words (held.js chatHeld, which says yes when it cannot tell), or false while it has no
    transcript: there is nothing to read yet, and chatHeld would hold every new chat on a Mac with any mark. */
export function heldNow({ home, id, claude = null, env = process.env }) {
  const transcript = transcriptOf(home, id, { env });
  return gone(transcript) ? false : chatHeld({ home, sessionId: id, transcriptPath: transcript, claude });
}

/** Mark the chat `id` when it holds a session's words, with the day of the mark that holds it (its own time, not the day it was first
    seen), or today's when no mark says when. True when it was marked now. */
export function lookHeld({ home, id, claude = null, now = Date.now(), env = process.env }) {
  if (readChats(home).find((chat) => chat.id === id)?.heldDay !== null) return false;
  if (!heldNow({ home, id, claude, env })) return false;
  const since = heldSince({ home, sessionId: id, transcriptPath: transcriptOf(home, id, { env }), claude });
  markHeld(home, id, since === null ? now : Math.min(since, Number(now)));
  return true;
}

/** Whether the chat of the record `chat` can be gone on with: had by this build of Studio, and not one whose day of holding a
    session's words is past. */
export const goesOn = (chat, { build, today }) => Boolean(chat) && chat.build === build && !(chat.heldDay !== null && chat.heldDay < today);

/** The newest record of `video` that can be gone on with, or null. */
export function chatFor(chats, { video, build, today }) {
  const ones = chats.filter((chat) => chat.video === video && goesOn(chat, { build, today }));
  return ones.sort((a, b) => Date.parse(b.last) - Date.parse(a.last))[0] ?? null;
}

/** Take away what is at `path`: a link itself, never what it leads to; a folder with what is in it. Gone already is gone. */
function remove(path) {
  let there;
  try {
    there = lstatSync(path);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  if (there.isDirectory()) rmSync(path, { recursive: true });
  else unlinkSync(path);
}

/** Delete the chat `id`: its transcript, the folder beside it, then its record. True once all three are gone; false, with the
    record kept, when one stays. */
export function deleteChat(home, id, { env = process.env } = {}) {
  try {
    const transcript = transcriptOf(home, id, { env });
    const beside = transcript.slice(0, -".jsonl".length);
    remove(transcript);
    remove(beside);
    if (!gone(transcript) || !gone(beside)) return false;
    const chats = readChats(home);
    const rest = chats.filter((chat) => chat.id !== id);
    if (rest.length !== chats.length) writeChats(home, rest);
    return true;
  } catch (e) {
    return false;
  }
}

/** Delete the chats whose time is up, never `open`: 30 days after the last message, or after the day a chat was seen to hold a
    session's words; and drop the record of one whose transcript is gone. A chat not yet marked is asked first. The ids deleted, and
    `on(id, held)` told of each, `held` saying whether it held a session's words. Throws when the records cannot be read. */
export function sweepChats({ home, now = Date.now(), open = null, env = process.env, on = () => {} }) {
  const today = dayOf(now);
  const deleted = [];
  for (const chat of readChats(home)) {
    if (chat.id === open) continue;
    const lost = gone(transcriptOf(home, chat.id, { env }));
    let heldDay = chat.heldDay;
    if (!lost && heldDay === null && lookHeld({ home, id: chat.id, now, env })) heldDay = readChats(home).find((one) => one.id === chat.id).heldDay;
    const due = lost || Number(now) - Date.parse(chat.last) >= KEPT_MS || (heldDay !== null && heldDay < today);
    if (due && deleteChat(home, chat.id, { env })) {
      deleted.push(chat.id);
      on(chat.id, heldDay !== null);
    }
  }
  return deleted;
}

/** The text of a transcript line's content, when it is all text: a string, or text blocks; else null. */
function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content) || !content.length || !content.every((block) => block?.type === "text" && typeof block.text === "string")) return null;
  return content.map((block) => block.text).join("\n\n");
}

/** Whether a `user` row of a transcript, `said` its words, is a line she typed: what the app sends is kept with the SDK as its source
    and no origin. A background job's note, and whatever else Claude Code puts in her place, is not. */
const herOwn = (row, said) => row.promptSource === "sdk" && (row.origin ?? null) === null && !said.trimStart().startsWith("<task-notification>");

/** The chat `id` as it is shown read back: { messages: [{ by: "her" | "claude" | "card", at, text }], more }, the newest 500, or
    null when its transcript cannot be read. Her words, what she answered on a card, and Claude's replies; nothing of a tool, of
    Claude's thinking, of a side task or of Claude Code's own lines. */
export function historyOf(home, id, { env = process.env } = {}) {
  let text;
  try {
    text = readFileSync(transcriptOf(home, id, { env }), "utf8");
  } catch (e) {
    return null;
  }
  const messages = [];
  const replies = new Map();
  for (const line of text.split("\n")) {
    let row;
    try {
      row = JSON.parse(line);
    } catch (e) {
      continue;
    }
    if (!isObject(row) || row.isSidechain === true) continue;
    const at = typeof row.timestamp === "string" ? row.timestamp : "";
    if (row.type === "user" && row.isMeta !== true) {
      const answers = row.toolUseResult?.answers;
      if (isObject(answers)) {
        messages.push({ by: "card", at, text: Object.values(answers).flat().join(", ") });
        continue;
      }
      const said = textOf(row.message?.content);
      if (said !== null && herOwn(row, said) && !said.startsWith("[Request interrupted by user")) messages.push({ by: "her", at, text: said });
    } else if (row.type === "assistant" && row.message?.model !== "<synthetic>" && Array.isArray(row.message?.content)) {
      for (const block of row.message.content) {
        if (block?.type !== "text" || typeof block.text !== "string" || !block.text) continue;
        const of = row.message.id ?? row;
        const reply = replies.get(of);
        if (reply) reply.text += `\n\n${block.text}`;
        else {
          const message = { by: "claude", at, text: block.text };
          replies.set(of, message);
          messages.push(message);
        }
      }
    }
  }
  return { messages: messages.slice(-MOST_MESSAGES), more: messages.length > MOST_MESSAGES };
}

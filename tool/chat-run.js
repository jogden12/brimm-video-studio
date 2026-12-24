// The one record of her chat in the app while its Claude Code is running (chat-run.json, design 2026-12-23-chat-in-the-app; plan
// part 1): which host, which claude, which chat, its private folder, and whether Claude is answering. It is how a later host ends
// what an earlier one left, and how an update knows to wait. A leaf, so that busy.js can load it.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { processStart } from "./detached.js";
import { settingsFile } from "./settings.js";

export const chatRunFile = (home) => join(dirname(settingsFile(home)), "chat-run.json");

const isProcess = (p) => p !== null && typeof p === "object" && Number.isInteger(p.pid) && p.pid > 0 && typeof p.start === "string" && p.start !== "";

/** The run record, null when there is none, or "unread" when what is there cannot be read or is not one. */
export function readChatRun(home) {
  let text;
  try {
    text = readFileSync(chatRunFile(home), "utf8");
  } catch (e) {
    return e.code === "ENOENT" ? null : "unread";
  }
  try {
    const run = JSON.parse(text);
    const whole = run?.version === 1 && isProcess(run.host) && isProcess(run.claude) && typeof run.chat === "string" && typeof run.folder === "string" && typeof run.answering === "boolean";
    return whole ? run : "unread";
  } catch (e) {
    return "unread";
  }
}

/** Write the run record, whole, to a name beside it and renamed, readable by her alone. */
export function writeChatRun(home, record) {
  const file = chatRunFile(home);
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(record)}\n`, { flag: "wx", mode: 0o600 });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function clearChatRun(home) {
  rmSync(chatRunFile(home), { force: true });
}

/** Whether the process recorded as { pid, start } is running now: that pid, begun at that time. A pid used again is another. */
export function sameProcess(recorded, { startOf = processStart } = {}) {
  return isProcess(recorded) && startOf(recorded.pid) === recorded.start;
}

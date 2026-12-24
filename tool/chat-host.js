// The host of her Claude chat in the Mac app (design 2026-12-23-chat-in-the-app; plan part 1). The app starts it with no argument
// and reads and writes JSON, one object a line, each with "chat": 1. It makes the checks before a chat is opened, runs one Claude
// Code at a time (chat-claude.js), keeps what Studio keeps of a chat (chat-store.js) and says every word she reads. It keeps and
// logs no word of hers or of Claude's, and nothing Claude Code prints.
//
// Exit codes: 0 once "ended" is said; 1 on a fault that says nothing; 2, with nothing printed and stdin unread, under Claude, where
// that cannot be told, for a home that is not usable, or with any argument.
import { appendFileSync, existsSync, lstatSync, mkdirSync, realpathSync, renameSync, rmSync, statSync } from "node:fs";
import { spawn as nodeSpawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { updatingWhy } from "./busy.js";
import { chainUp, processTable, readProcesses } from "./chain.js";
import { CHAT_LIMITS, endLeft, startClaude } from "./chat-claude.js";
import { CHAT_SHIPPED, MOVE_WORDS, noteChatFailed, noteFailedReply, noteGoodChat, oldChat } from "./chat-move.js";
import { CHAT_PATH, buildFault, buildId, chatArgs, chatEnv, chatSettings, skillFault, writeSkill } from "./chat-lock.js";
import { clearChatRun, readChatRun, sameProcess, writeChatRun } from "./chat-run.js";
import { lastTried, noteTried, selfTest } from "./chat-selftest.js";
import { answerPage, readShow } from "./chat-page.js";
import { chatFor, deleteChat, goesOn, historyOf, lookHeld, noteChatSaid, readChats, sweepChats, transcriptOf, dayOf } from "./chat-store.js";
import { claudeIn, programKey, programOf, runShort, signInOf } from "./claude-at.js";
import { CLAUDE_TMP_MOST, freshClaudeTmp } from "./claude-tmp.js";
import { processStart, releaseEpisodeLock, takeEpisodeLock } from "./detached.js";
import { homeRefusal, programHome, studioHome } from "./home.js";
import { buildOf, isInstalled } from "./build.js";
import { isMain } from "./is-main.js";
import { isRunning } from "./run.js";
import { SESSION_ID } from "./scan.js";
import { effectiveLock, keepsClaudeApp, readSettings, settingsFile } from "./settings.js";
import { jsonLine, readerOf } from "./setup/protocol.js";
import { stagedPage } from "./storyboard-opening.js";
import { studioFolder, writeHerSkill } from "./studio.js";
import { underClaude } from "./under-claude.js";

/** Every word she reads from the chat, besides the line busy.js says while Studio is being updated. */
export const CHAT_WORDS = Object.freeze({
  checking: "Getting Claude ready…",
  testing: "Claude was updated. Studio is checking the new version, which takes a minute or so.",
  answering: "Claude is answering…",
  quiet: "Still waiting for Claude…",
  next: "Claude will read this next.",
  job: "A background job ended, so Claude went on.",
  stopped: "Stopped.",
  limitAt: "You've reached your plan's limit. Try again after <time>.",
  limit: "You've reached your plan's limit. Try again later.",
  offline: "Claude couldn't be reached. Check the internet, then try again.",
  failed: "Claude couldn't finish that. Try again.",
  noClaude: "Claude isn't on this Mac. Ask Jason.",
  old: "Claude on this Mac is too old for this chat. Ask Jason.",
  signedOut: "Claude isn't signed in on this Mac. Ask Jason.",
  newVersion: "Claude was updated, and the new version didn't pass Studio's check. Ask Jason.",
  changed: "Claude was just updated. Open this chat again.",
  shut: "Studio couldn't check this chat, so it is closed. Ask Jason.",
  elsewhere: "This chat is open somewhere else on this Mac. Close it there, then try again.",
  second: "Chat is already open in another copy of Studio.",
  ended: "Claude stopped. Open this chat again to go on.",
  before: "Studio was updated since this chat. You can read it here. Start a new chat to go on.",
  busy: "Claude is still answering. Stop it first, or wait.",
  gone: "That chat isn't here any more.",
  unread: "That chat couldn't be read. Ask Jason.",
  kept: "That chat couldn't be deleted. Ask Jason.",
  long: "That message is too long. Send it in parts.",
  dayOver: "This chat touched a client session, so it was kept only for that day. Start a new chat to go on.",
  jobRunning: "A job is still running in this chat. Stop it first, or wait."
});

/** The codes of a `shut` that are no failure of the app chat (ruling M5): the chat open somewhere else, its Claude gone or updated, its
    day over, and an update of Studio under way, which refuses the chat in the Claude app too. Any other is a failure, which holds the end
    of that chat off (chat-move.js) and says so after its words. */
const NO_FAILURE = new Set(["elsewhere", "ended", "changed", "day-over", "updating"]);

/** The word of a refusal whose code is not the word's own name. */
const WRONG_WORDS = { "day-over": "dayOver", job: "jobRunning" };

/** The word of each code that shuts a chat; any other is `shut`. */
const SHUT_WORDS = { "no-claude": "noClaude", old: "old", "self-test": "newVersion", "signed-out": "signedOut", elsewhere: "elsewhere", ended: "ended", changed: "changed" };
const REQUESTS = ["list", "open", "say", "answer", "dismiss", "stop", "stop-job", "read", "delete", "end", "page-shown"];
const VIDEO = /^[A-Za-z0-9._-]{1,128}$/;
const MOST_WORDS = 100000;
/** A run's private folder, as freshClaudeTmp names it for her chat. */
const RUN_FOLDER = /^c[A-Za-z0-9]{6}$/;
/** What start() gives when the program changed under it, and how often the checks are gone through before that is said. */
const AGAIN = Symbol("again");
const MOST_TRIES = 3;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LOG_MOST = 512 * 1024;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isId = (v) => typeof v === "string" && SESSION_ID.test(v);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** Wait for `promise`, `ms` at the most. */
const within = (promise, ms) => new Promise((done) => {
  const timer = setTimeout(done, ms);
  void Promise.resolve(promise).then(() => (clearTimeout(timer), done()));
});

/** The log, ~/Library/Logs/brimm-video-chat.log. */
export const chatLogFile = (home) => join(home, "Library", "Logs", "brimm-video-chat.log");

/** What a fact of each key may be; anything else is written "?". */
const FACTS = {
  chat: (v) => isId(v),
  claude: (v) => typeof v === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(v),
  build: (v) => typeof v === "string" && /^(b\d{1,9}|g[0-9a-f]{40})$/.test(v),
  ms: (v) => Number.isInteger(v) && v >= 0,
  n: (v) => Number.isInteger(v) && v >= 0,
  by: (v) => v === "her" || v === "job"
};

/** Add one line to the log: the time, `code` (one of the host's own words) and the facts, whose keys are a closed list. A log that
    cannot be written stops nothing. */
export function chatLog(home, code, facts = {}, now = Date.now()) {
  const said = Object.entries(facts).filter(([key]) => Object.hasOwn(FACTS, key)).map(([key, value]) => ` ${key}=${FACTS[key](value) ? value : "?"}`);
  try {
    mkdirSync(dirname(chatLogFile(home)), { recursive: true });
    appendFileSync(chatLogFile(home), `${new Date(now).toISOString()} ${code}${said.join("")}\n`, { mode: 0o600 });
  } catch (e) {
    // Nothing to do.
  }
}

/** A log that has grown past 512 KB is renamed `.1`, over the one before. */
function turnLog(home) {
  try {
    if (statSync(chatLogFile(home)).size > LOG_MOST) renameSync(chatLogFile(home), `${chatLogFile(home)}.1`);
  } catch (e) {
    // No log yet, or one that cannot be renamed.
  }
}

/** The time of day `seconds` names as she reads it: "3:37 PM", with the day before it when that is not today. */
function timeWords(seconds, now) {
  const at = new Date(seconds * 1000);
  const time = `${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, "0")} ${at.getHours() < 12 ? "AM" : "PM"}`;
  return dayOf(at.getTime()) === dayOf(now) ? time : `${at.getDate()} ${MONTHS[at.getMonth()]} ${time}`;
}

/** Whether the host runs under Claude Code, or that cannot be told: the process table is read once, and one that cannot be read, or
    whose chain from this process does not lead up to launchd, refuses (as app-only.js has it). */
function claudeOrUntold(env, deps) {
  try {
    const table = (deps.ps || readProcesses)();
    if (typeof table !== "string") return true;
    const pid = deps.pid ?? process.pid;
    return underClaude(env, { ps: () => table, pid }) || chainUp(processTable(table), pid).at(-1)?.pid !== 1;
  } catch (e) {
    return true;
  }
}

/** The host: what chatMain runs once it may. */
class Host {
  constructor({ home, env, stdout, deps }) {
    this.home = home;
    this.env = env;
    this.stdout = stdout;
    this.deps = deps;
    this.limits = { ...CHAT_LIMITS, ...deps.limits };
    this.now = deps.now ?? Date.now;
    this.runner = deps.run ?? runShort;
    this.run = (command, args, options) => this.short(command, args, options);
    this.tmp = deps.tmp ?? "/private/tmp";
    this.uid = deps.uid ?? process.getuid();
    this.startOf = deps.startOf ?? processStart;
    this.checkout = deps.checkout ?? resolve(dirname(fileURLToPath(import.meta.url)), "..");
    this.node = process.execPath;
    this.claudeHome = programHome(home, env);
    /** The chat whose Claude Code is running, or null, and the id of one being opened. */
    this.open = null;
    this.opening = null;
    this.build = null;
    /** Checks 1 and 3 as they passed, for as long as the program's file is the same (ruling R5). */
    this.checked = null;
    /** Set once the app closes its end, says end, or a signal comes, and looked at between every step: nothing more is started.
        `closer` aborts with it, ending whatever is being waited for. */
    this.closing = false;
    this.closer = new AbortController();
    this.turns = Promise.resolve();
  }

  close() {
    if (this.closing) return;
    this.closing = true;
    this.closer.abort();
  }

  /** A short program, given up and killed when the app closes. */
  short(command, args, options) {
    const gone = { code: null, stdout: "", outOfTime: true };
    const { signal } = this.closer;
    if (signal.aborted) return Promise.resolve(gone);
    let left;
    const closed = new Promise((done) => {
      left = () => done(gone);
      signal.addEventListener("abort", left, { once: true });
    });
    return Promise.race([this.runner(command, args, { ...options, signal }), closed]).finally(() => signal.removeEventListener("abort", left));
  }

  say(event, facts = {}) {
    try {
      this.stdout.write(`${jsonLine({ chat: 1, event, ...facts })}\n`);
    } catch (e) {
      // The app no longer reads.
    }
  }

  log(code, facts) {
    chatLog(this.home, code, facts, this.now());
  }

  /** A request not done, and why; `facts` are what more of it is said, a refused say's message. */
  wrong(request, id, code, words = CHAT_WORDS[WRONG_WORDS[code] ?? code] ?? "", facts = {}) {
    this.log("refused-request", isId(id) ? { chat: id } : {});
    this.say("wrong", { do: REQUESTS.includes(request) ? request : "", id: isId(id) ? id : "", code, words, ...facts });
  }

  /** Why the chat of the record `chat` cannot be gone on with: the day it was kept for is past, or Studio is another build. */
  whyNot(chat) {
    return chat.heldDay !== null && chat.heldDay < this.today() ? "day-over" : "before";
  }

  today() {
    return dayOf(this.now());
  }

  /** The chats as the window lists them, the newest last message first. */
  chats() {
    const at = { build: this.build, today: this.today() };
    return readChats(this.home)
      .map((chat) => ({ id: chat.id, video: chat.video, started: chat.started, last: chat.last, open: chat.id === this.open?.id, goes: goesOn(chat, at), held: chat.heldDay !== null }))
      .sort((a, b) => Date.parse(b.last) - Date.parse(a.last));
  }

  sayChats() {
    this.say("chats", { chats: this.chats() });
  }

  // --- the start ---

  /** Remove a run's private folder: only one of her chat's own, directly in Claude Code's temp folder for this user, and no link. */
  removeRunFolder(folder) {
    if (typeof folder !== "string" || dirname(folder) !== join(this.tmp, `claude-${this.uid}`) || !RUN_FOLDER.test(basename(folder))) return;
    try {
      if (lstatSync(folder).isDirectory()) rmSync(folder, { recursive: true, force: true });
    } catch (e) {
      // Gone already.
    }
  }

  /** Take the run record away. One that cannot be is read by the next host, which finds no such process. */
  forget() {
    try {
      clearChatRun(this.home);
    } catch (e) {
      this.log("record-kept");
    }
  }

  /** End what an earlier host left running and remove what it kept. False when that cannot be told or done. */
  async clearLeft() {
    const left = readChatRun(this.home);
    if (left === null) return true;
    if (left === "unread") return false;
    if (sameProcess(left.claude, { startOf: this.startOf })) {
      this.log("end-left", { chat: left.chat });
      const over = await endLeft(left.claude, { ...(this.deps.kill ? { kill: this.deps.kill } : {}), startOf: this.startOf, limits: this.limits });
      if (!over) return false;
    }
    this.removeRunFolder(left.folder);
    clearChatRun(this.home);
    return true;
  }

  /** Run `work` once what was asked for before it is done: the app's lines and the sweep are taken one at a time. */
  inTurn(work) {
    const done = this.turns.then(work);
    this.turns = done.catch(() => {});
    return done;
  }

  /** Her folder's skill in the Claude app, as the two weeks of the move have it now (chat-move.js): the host is what runs when they end,
      or when a failure of the app chat takes the end back. Only on an installed Mac whose app shows her chat, and never while an update
      of Studio is under way. A write that fails is left for the next sweep. */
  syncOld() {
    try {
      const build = this.deps.build ?? buildOf(this.checkout);
      const shipped = this.deps.chatShipped ?? CHAT_SHIPPED;
      if (!shipped || !isInstalled(build) || updatingWhy({ home: this.home, now: this.now() })) return;
      const { settings } = readSettings(this.home);
      if (!settings) return;
      const { over } = oldChat(this.home, { installed: true, keep: keepsClaudeApp(settings), now: this.now(), shipped });
      writeHerSkill(this.home, { checkout: settings.checkout, lock: effectiveLock(settings), moved: over });
    } catch (e) {
      this.log("old-kept");
    }
  }

  /** The app chat could not answer: the chat in the Claude app is kept working until it answers well again. */
  failed() {
    noteChatFailed(this.home, this.now());
    this.syncOld();
  }

  async sweep() {
    this.syncOld();
    this.tellSwept(this.sweepStore());
    await this.endOver();
  }

  /** Delete what is due: each chat taken, and whether it held a session's words. */
  sweepStore() {
    const swept = [];
    sweepChats({ home: this.home, now: this.now(), open: this.open?.id ?? this.opening, env: this.env, on: (id, held) => swept.push({ id, held }) });
    for (const { id } of swept) this.log("deleted", { chat: id });
    return swept;
  }

  /** Say what a sweep took, then the list once. One that held a session's words is said shut before it is said deleted, so that the
      window keeps what she had typed for it. */
  tellSwept(swept) {
    for (const { id, held } of swept) {
      if (held) this.shut(id, "day-over", CHAT_WORDS.dayOver);
      this.say("deleted", { id });
    }
    if (swept.length) this.sayChats();
  }

  /** The open chat, when the day it was kept for is past: once no reply is under way it is ended, said why, and deleted. */
  async endOver() {
    const chat = this.open;
    if (!chat || this.closing) return;
    this.lookHeld(chat);
    const record = readChats(this.home).find((one) => one.id === chat.id);
    if (!record || this.whyNot(record) !== "day-over" || chat.run.answering) return;
    await this.closeOpen();
    this.shut(chat.id, "day-over", CHAT_WORDS.dayOver);
    if (!deleteChat(this.home, chat.id, { env: this.env })) return;
    this.log("deleted", { chat: chat.id });
    this.say("deleted", { id: chat.id });
    this.sayChats();
  }

  // --- the checks ---

  /** The chat was not opened, or has been closed: its Claude Code is not running. */
  shut(id, code, words = CHAT_WORDS[SHUT_WORDS[code] ?? "shut"]) {
    const failure = !NO_FAILURE.has(code);
    if (failure) this.failed();
    this.log(code, { chat: id });
    this.say("shut", { id, code, words: failure ? `${words} ${MOVE_WORDS.wayBack}` : words });
  }

  /** Checks 1 and 3: the program, its signature and version, and this copy of Studio. { claude, version, key } or { code }, `key` naming
      the very file that was checked. */
  async programAndBuild() {
    const env = { HOME: this.claudeHome, PATH: CHAT_PATH };
    const claude = claudeIn({ home: this.claudeHome, first: this.deps.first ?? [dirname(process.execPath)], path: CHAT_PATH.split(":"), brew: this.deps.brew });
    if (!claude) return { code: "no-claude" };
    const key = programKey(claude);
    if (this.checked && this.checked.key === key) return { claude, version: this.checked.version, key };
    const program = await programOf({ file: claude, env, run: this.run, limits: this.limits });
    if (this.closing) return { code: "ended" };
    if (program.code) return program;
    const given = { run: this.run, env, limits: this.limits };
    if (await buildFault(this.checkout, given)) return { code: "build" };
    this.build = await buildId(this.checkout, given);
    if (!this.build) return { code: "build" };
    this.checked = { key: program.key, version: program.version };
    return { claude, version: program.version, key: program.key };
  }

  /** Check 2: a kept pass of this version with this build, or the self-test passes now. */
  async tried(id, claude, version) {
    const of = { claude: version, build: this.build };
    const last = lastTried(this.home, of);
    if (last) return last === "passed";
    this.say("checking", { id, words: CHAT_WORDS.testing });
    const result = await selfTest({
      program: claude, version, checkout: this.checkout, node: this.node, limits: this.limits, tmp: this.tmp, uid: this.uid,
      signal: this.closer.signal, ...(this.deps.spawn ? { spawn: this.deps.spawn } : {})
    });
    this.log(result.ok ? "self-test-passed" : `self-test-${result.code}`, of);
    // One the app's closing cut short says nothing of the version.
    if (!this.closing) noteTried(this.home, { ...of, result: result.ok ? "passed" : "failed", code: result.code ?? "", now: this.now() });
    return result.ok;
  }

  /** Check 5: "" when no process has this chat's id in its arguments, else "elsewhere", or "untold" when they cannot be read. */
  elsewhere(id) {
    let table;
    try {
      table = (this.deps.ps || readProcesses)();
    } catch (e) {
      return "untold";
    }
    if (typeof table !== "string") return "untold";
    return [...processTable(table).values()].some((row) => row.args.includes(id)) ? "elsewhere" : "";
  }

  /** Every check before a start, in the plan's order: { claude, version } or { code, words? }. It stops at the first that fails. */
  async checks(id) {
    const updating = updatingWhy({ home: this.home, now: this.now() });
    if (updating) return { code: "updating", words: updating };
    const program = await this.programAndBuild();
    if (this.closing) return { code: "ended" };
    if (program.code) return program;
    if (!(await this.tried(id, program.claude, program.version))) return { code: "self-test" };
    if (this.closing) return { code: "ended" };
    const env = chatEnv({ home: this.claudeHome, tmp: tmpdir(), base: this.env });
    const signIn = await signInOf({ claude: program.claude, env, cwd: existsSync(studioFolder(this.home)) ? studioFolder(this.home) : this.home, run: this.run, limit: this.limits.auth });
    if (this.closing) return { code: "ended" };
    if (!signIn.ok) return { code: signIn.code };
    const elsewhere = this.elsewhere(id);
    if (elsewhere) return { code: elsewhere };
    return { ...program, signIn: signIn.env };
  }

  // --- the page beside the chat ---

  /** Tell the window of a page a command of the open chat asked to show (chat-page.js), once for each asking, after looking at every file
      of the page again. One asked for before the chat was opened, or for another chat, is not shown. */
  lookPage(chat) {
    if (this.open !== chat) return;
    const show = readShow(this.home);
    if (!show || show.at === chat.shown) return;
    chat.shown = show.at;
    if (show.chat !== chat.id) return;
    const page = stagedPage(this.home, studioFolder(this.home), show.page);
    if (!page) {
      answerPage(this.home, { chat: chat.id, at: show.at, shown: false });
      return this.log("page-refused", { chat: chat.id });
    }
    this.log("page", { chat: chat.id });
    this.say("page", { id: chat.id, at: show.at, kind: page.kind, title: page.title, folder: page.stage, file: join(page.stage, "index.html") });
  }

  /** The window's word on the page it was last given, written for the command that waits for it (chat-page.js). One on a chat since
      closed, or on an asking a later one replaced, says nothing. */
  pageShown({ id, at, shown }) {
    if (!Number.isInteger(at) || typeof shown !== "boolean") return this.wrong("page-shown", id, "request");
    const chat = this.open;
    if (!chat || chat.id !== id || chat.shown !== at) return undefined;
    this.log(shown ? "page-shown" : "page-failed", { chat: chat.id });
    answerPage(this.home, { chat: chat.id, at, shown });
    return undefined;
  }

  // --- one running chat ---

  /** Write what is running. A process whose start time can't be read can't be told from another later, so such a record is not
      written (it would lock the chat after a crash): the write fails. */
  record(chat) {
    const host = this.startOf(process.pid);
    if (!host || !chat.start) throw new Error("no start time");
    writeChatRun(this.home, {
      version: 1, host: { pid: process.pid, start: host },
      claude: { pid: chat.pid, start: chat.start }, chat: chat.id, folder: chat.private, answering: chat.answering
    });
  }

  answering(chat, yes) {
    if (chat.answering === yes) return;
    chat.answering = yes;
    try {
      this.record(chat);
    } catch (e) {
      // The next write says it.
    }
  }

  /** Whether the chat holds a session's words now, marking it at the first yes (ruling R14). */
  lookHeld(chat) {
    try {
      if (lookHeld({ home: this.home, id: chat.id, claude: { pid: chat.pid, start: chat.start }, now: this.now(), env: this.env })) this.sayChats();
    } catch (e) {
      // Asked again at the next sweep, which fails closed itself.
      this.log("held-untold", { chat: chat.id });
    }
  }

  /** What the run says, as the window is given it: with the chat's id and its words. */
  heard(chat, { event, ...facts }) {
    const id = chat.id;
    if (event === "message") {
      this.say("message", { id, ...facts, ...(facts.state === "next" ? { words: CHAT_WORDS.next } : {}) });
      // Words thrown out while nothing else was under way end no turn.
      if (facts.state === "dropped" && chat.run && !chat.run.answering) this.answering(chat, false);
    } else if (event === "turn") {
      this.answering(chat, true);
      this.log("turn", { chat: id, by: facts.by });
      this.say("turn", { id, by: facts.by, words: facts.by === "job" ? CHAT_WORDS.job : CHAT_WORDS.answering });
    } else if (event === "quiet") {
      this.say("quiet", { id, words: CHAT_WORDS.quiet });
    } else if (event === "card") {
      this.log("card-asked", { chat: id });
      this.say("card", { id, ...facts });
    } else if (event === "jobs") {
      chat.jobs = facts.jobs.length;
      this.say("jobs", { id, ...facts });
    } else if (event === "turn-end") {
      // The first reply that ends well is what the two weeks of the move count from, and one that finds Claude signed out is a failure.
      if (facts.code === "done") {
        noteGoodChat(this.home, this.now());
        this.syncOld();
      } else if (facts.code === "signed-out") this.failed();
      // Two replies in a row that could not be finished are a failure too: one alone may be the network.
      const again = facts.code === "failed" && noteFailedReply(this.home);
      if (again) this.failed();
      const words = facts.code === "done" ? ""
        : facts.code === "limit" ? (facts.resetsAt ? CHAT_WORDS.limitAt.replace("<time>", timeWords(facts.resetsAt, this.now())) : CHAT_WORDS.limit)
          : facts.code === "signed-out" ? `${CHAT_WORDS.signedOut} ${MOVE_WORDS.wayBack}`
          : again ? `${CHAT_WORDS.failed} ${MOVE_WORDS.wayBack}`
            : CHAT_WORDS[{ stopped: "stopped", offline: "offline" }[facts.code] ?? "failed"];
      this.log(`turn-end-${facts.code}`, { chat: id });
      this.say("turn-end", { id, code: facts.code, words });
      this.answering(chat, chat.run?.answering ?? false);
      this.lookHeld(chat);
    } else {
      this.say(event, { id, ...facts });
    }
  }

  /** The chat's Claude Code has ended, with "asked" or the code of a fault. */
  over(chat, code) {
    clearInterval(chat.looks);
    if (this.open === chat) this.open = null;
    // A wait that ran out once the chat was open (a Stop nothing answered) is to her a chat that ended.
    if (code !== "asked") this.shut(chat.id, code === "time" ? "ended" : code);
    this.lookHeld(chat);
    this.removeRunFolder(chat.private);
    this.forget();
  }

  /** End the open chat's Claude Code, and wait until what was kept of the run is gone. */
  async closeOpen() {
    const chat = this.open;
    if (!chat) return;
    if (chat.run.answering) this.log("end-interrupt", { chat: chat.id });
    await chat.run.end();
    await chat.done;
  }

  /** An open chat that has begun to end is waited for, so that nothing is answered for it as if it were still there. */
  async afterEnd() {
    if (this.open?.run.ending) await this.open.done;
  }

  /** Start Claude Code for the chat `id`, its checks passed. Gives AGAIN, having started nothing or ended what it started, when the
      program is no longer the file that was checked: Claude Code may update itself at any moment. */
  async start({ id, video, claude, version, key, signIn }) {
    const folder = studioFolder(this.home);
    let cwd;
    try {
      if (!lstatSync(folder).isDirectory()) return this.shut(id, "folder");
      cwd = realpathSync.native(folder);
    } catch (e) {
      return this.shut(id, "folder");
    }
    const given = { checkout: this.checkout, node: this.node, folder };
    const chat = { id, video, run: null, pid: 0, start: "", private: null, answering: false, resumed: false, jobs: 0, looks: null, shown: readShow(this.home)?.at ?? null };
    let skill;
    try {
      chat.private = freshClaudeTmp({ tmp: this.tmp, uid: this.uid }, CLAUDE_TMP_MOST, "c");
      skill = join(chat.private, "skill");
      writeSkill(skill, given);
    } catch (e) {
      this.removeRunFolder(chat.private);
      return this.shut(id, "plugin");
    }
    Object.assign(chat, { skill, given });
    const lock = chatSettings({ ...given, skill });
    chat.resumed = existsSync(transcriptOf(this.home, id, { env: this.env }));
    let recorded = true;
    const spawn = (...spawned) => {
      const child = (this.deps.spawn ?? nodeSpawn)(...spawned);
      if (!child.pid) return child;
      const kill = child.kill.bind(child);
      child.kill = (signal) => {
        this.log(`end-${String(signal).toLowerCase()}`, { chat: id });
        return kill(signal);
      };
      Object.assign(chat, { pid: child.pid, start: this.startOf(child.pid) ?? "" });
      try {
        this.record(chat);
      } catch (e) {
        recorded = false;
        child.kill("SIGKILL");
      }
      return child;
    };
    const another = () => programKey(claude) !== key;
    const again = () => {
      this.removeRunFolder(chat.private);
      this.forget();
      this.log("changed", { chat: id });
      return AGAIN;
    };
    if (another()) return again();
    try {
      chat.run = await startClaude({
        program: claude,
        args: chatArgs({ lock, skill, checkout: this.checkout, id, resume: chat.resumed }),
        env: chatEnv({ home: this.claudeHome, tmp: chat.private, base: this.env, signIn }),
        cwd, lock, expect: { id, folder, version, skill },
        on: (event) => this.heard(chat, event),
        limits: this.limits,
        spawn,
        signal: this.closer.signal
      });
    } catch (e) {
      this.removeRunFolder(chat.private);
      this.forget();
      // One given up because the app is closing is not spoken of.
      if (this.closing) return undefined;
      return this.shut(id, !recorded ? "record" : e.code ?? "start");
    }
    // Looked at again now it is ready, before anything of hers can be given to it.
    if (!this.closing && another()) {
      await chat.run.end();
      return again();
    }
    this.open = chat;
    chat.done = chat.run.closed.then((code) => this.over(chat, code));
    // Closing as it became ready: the host's own end ends it.
    if (this.closing) return undefined;
    this.log("opened", { chat: id, claude: version, build: this.build });
    this.say("opened", { id, video, resumed: chat.resumed });
    chat.looks = setInterval(() => {
      try {
        this.lookPage(chat);
      } catch (e) {
        this.log("fault");
      }
    }, this.limits.page);
    chat.looks.unref?.();
  }

  // --- the requests ---

  async openChat({ id, video }) {
    if (this.closing) return undefined;
    if ((id !== undefined && !isId(id)) || (video !== undefined && (typeof video !== "string" || !VIDEO.test(video))) || (id !== undefined && video !== undefined)) return this.wrong("open", id, "request");
    await this.afterEnd();
    if (this.open?.run.answering) return this.wrong("open", id, "busy");
    const env = { HOME: this.claudeHome, PATH: CHAT_PATH };
    const build = await buildId(this.checkout, { run: this.run, env, limits: this.limits });
    if (build !== this.build) this.checked = null;
    this.build = build;
    const at = { build, today: this.today() };
    const chats = readChats(this.home);
    let found = null;
    if (id !== undefined) {
      found = chats.find((chat) => chat.id === id) ?? null;
      if (!found && this.open?.id !== id) return this.wrong("open", id, "gone");
      if (found && !goesOn(found, at)) return this.wrong("open", id, this.whyNot(found));
    } else if (video !== undefined) {
      found = chatFor(chats, { video, ...at });
      // One opened for this video and not yet spoken to is still the one.
      if (!found && this.open?.video === video && !chats.some((chat) => chat.id === this.open.id)) found = this.open;
    }
    const wanted = found?.id ?? id ?? randomUUID();
    if (this.open?.id === wanted) return this.say("opened", { id: wanted, video: this.open.video, resumed: this.open.resumed });
    // Another chat would end this one's Claude Code, and its background job with it.
    if (this.open?.jobs) return this.wrong("open", id, "job");
    await this.closeOpen();
    if (this.closing) return undefined;
    this.opening = wanted;
    try {
      this.say("checking", { id: wanted, words: CHAT_WORDS.checking });
      for (let tries = 1; ; tries++) {
        const passed = await this.checks(wanted);
        if (this.closing) return undefined;
        if (passed.code) return this.shut(wanted, passed.code, passed.words);
        if ((await this.start({ id: wanted, video: found ? found.video : video ?? null, ...passed })) !== AGAIN) return undefined;
        if (tries === MOST_TRIES) return this.shut(wanted, "changed");
      }
    } finally {
      this.opening = null;
    }
  }

  /** The open chat, when `id` is its id; `facts` go with a refusal. */
  opened(request, id, facts = {}) {
    if (!isId(id)) {
      this.wrong(request, id, "request", undefined, facts);
      return null;
    }
    if (this.open?.id !== id) {
      this.wrong(request, id, "not-open", undefined, facts);
      return null;
    }
    return this.open;
  }

  async saidToClaude({ id, message, words }) {
    // A refusal names the message, so that the window gives back that one.
    const of = isId(message) ? { message } : {};
    const no = (code, said) => this.wrong("say", id, code, said, of);
    if (!isId(id) || !isId(message) || typeof words !== "string" || !words.trim()) return no("request");
    if (words.length > MOST_WORDS) return no("long");
    const updating = updatingWhy({ home: this.home, now: this.now() });
    if (updating) return no("updating", updating);
    await this.afterEnd();
    const chat = this.opened("say", id, of);
    if (!chat) return undefined;
    this.lookHeld(chat);
    const record = readChats(this.home).find((one) => one.id === id);
    if (record && !goesOn(record, { build: this.build, today: this.today() })) return no(this.whyNot(record));
    if (skillFault(chat.skill, chat.given)) {
      await this.closeOpen();
      return this.shut(id, "plugin");
    }
    // The record first: a chat she has spoken to is one that can be found and deleted.
    noteChatSaid(this.home, { id, video: chat.video, build: this.build, now: this.now() });
    this.answering(chat, true);
    if (!chat.run.say(message, words)) no("not-open");
    return undefined;
  }

  async deleted({ id }) {
    if (!isId(id)) return this.wrong("delete", id, "request");
    const wasOpen = this.open?.id === id;
    if (!wasOpen && !readChats(this.home).some((chat) => chat.id === id)) return this.wrong("delete", id, "gone");
    if (wasOpen) await this.closeOpen();
    if (!deleteChat(this.home, id, { env: this.env })) return this.wrong("delete", id, "kept");
    this.log("deleted", { chat: id });
    this.say("deleted", { id });
    return this.sayChats();
  }

  history({ id }) {
    if (!isId(id)) return this.wrong("read", id, "request");
    let record = readChats(this.home).find((chat) => chat.id === id);
    const known = Boolean(record);
    if (!known && this.open?.id !== id) return this.wrong("read", id, "gone");
    // No words of a chat whose day is past: it is looked at first, in case no one has marked it yet.
    if (record) {
      if (this.open?.id === id) this.lookHeld(this.open);
      else {
        try {
          if (lookHeld({ home: this.home, id, now: this.now(), env: this.env })) this.sayChats();
        } catch (e) {
          return this.wrong("read", id, "unread");
        }
      }
      record = readChats(this.home).find((chat) => chat.id === id);
      if (record && this.whyNot(record) === "day-over") return this.wrong("read", id, "day-over");
    }
    const history = historyOf(this.home, id, { env: this.env });
    if (!history && known) return this.wrong("read", id, "unread");
    return this.say("history", { id, ...(history ?? { messages: [], more: false }) });
  }

  async handle(line) {
    if (!isObject(line) || line.fault || line.chat !== 1 || !REQUESTS.includes(line.do)) return this.wrong(line?.do, line?.id, "request");
    switch (line.do) {
      case "list":
        return this.sayChats();
      case "open":
        return this.openChat(line);
      case "say":
        return this.saidToClaude(line);
      case "answer": {
        const chat = this.opened("answer", line.id);
        if (!chat) return undefined;
        if (typeof line.card !== "string" || chat.run.answer(line.card, line.answers) !== "") return this.wrong("answer", line.id, "request");
        return this.log("card-answered", { chat: chat.id });
      }
      case "dismiss": {
        const chat = this.opened("dismiss", line.id);
        if (!chat) return undefined;
        if (typeof line.card !== "string" || chat.run.dismiss(line.card) !== "") return this.wrong("dismiss", line.id, "request");
        return this.log("card-answered", { chat: chat.id });
      }
      case "stop": {
        const chat = this.opened("stop", line.id);
        if (!chat) return undefined;
        this.log("stop", { chat: chat.id });
        return chat.run.stop();
      }
      case "stop-job": {
        const chat = this.opened("stop-job", line.id);
        if (!chat) return undefined;
        if (typeof line.job !== "string" || chat.run.stopJob(line.job) !== "") return this.wrong("stop-job", line.id, "request");
        return undefined;
      }
      case "read":
        return this.history(line);
      case "delete":
        return this.deleted(line);
      case "page-shown":
        return this.pageShown(line);
      default:
        return undefined;
    }
  }
}

/** Read `reader`'s lines as they come and give a function that hands them on, in their order, then null once the app has said end or
    closed its end. `closing` is called as soon as that is read. */
function queueOf(reader, closing) {
  const lines = [];
  let wake = null;
  const push = (line) => {
    lines.push(line);
    wake?.();
  };
  void (async () => {
    for (;;) {
      const line = await reader.next();
      if (line === null || (line.chat === 1 && line.do === "end")) break;
      push(line);
    }
    closing();
    push(null);
  })();
  return async () => {
    while (!lines.length) await new Promise((done) => (wake = done));
    return lines.shift();
  };
}

/** The host: read the app's lines from `stdin` and write its events to `stdout` until it says "ended", and give the exit code.
    `home` is Studio's (home.js studioHome of `env` when not given). `deps` are a test's stand-ins for this Mac: first, brew (where
    Claude Code is looked for), ps, pid, startOf, kill, run (a short program), spawn, tmp, uid, checkout, limits, now and signals. */
export async function chatMain(argv, { home, env = process.env, stdin = process.stdin, stdout = process.stdout, deps = {} } = {}) {
  // `--failed` is the app's, when this host could not start: it notes the failure, puts her folder's skill as it now is, and ends.
  const failedOnly = argv.length === 1 && argv[0] === "--failed";
  if (argv.length && !failedOnly) return 2;
  if (claudeOrUntold(env, deps)) return 2;
  if (home === undefined && homeRefusal(env)) return 2;
  const at = home === undefined ? studioHome(env) : home;
  if (typeof at !== "string" || !isAbsolute(at)) return 2;

  if (typeof stdout.on === "function") stdout.on("error", () => {});
  const host = new Host({ home: at, env, stdout, deps });
  if (failedOnly) {
    host.failed();
    return 0;
  }
  const signals = deps.signals ?? process;
  let stopNow;
  const stopped = new Promise((done) => (stopNow = done));
  /** A signal, or a throw: no line still waiting is taken. */
  let halted = false;
  const onSignal = () => {
    halted = true;
    host.close();
    stopNow(null);
  };
  signals.on("SIGTERM", onSignal);
  signals.on("SIGINT", onSignal);
  // A throw no one caught ends Claude Code and says fault. What it says may name a file or a person: it is not logged.
  const faults = deps.faults ?? process;
  const onFault = () => {
    host.log("fault");
    code = "fault";
    onSignal();
  };
  faults.on("uncaughtException", onFault);
  faults.on("unhandledRejection", onFault);

  const lock = join(dirname(settingsFile(at)), "chat.lock");
  let held = null;
  let sweeping = null;
  let under = null;
  let code = "asked";
  try {
    // The app's lines are read as they come, so that its end, or its closing its own end, is seen while a chat is being opened.
    const next = queueOf(readerOf(stdin), () => host.close());
    turnLog(at);
    host.log("start");
    mkdirSync(dirname(lock), { recursive: true });
    const deadline = Date.now() + host.limits.other;
    for (;;) {
      const taken = takeEpisodeLock(lock, "chat", isRunning, { startOf: host.startOf });
      if (taken.taken) {
        held = taken.text;
        break;
      }
      if (Date.now() >= deadline || host.closing) break;
      await sleep(100);
    }
    if (!held) code = host.closing ? code : "second";
    else if (!(await host.clearLeft())) code = "fault";
    else {
      host.build = await buildId(host.checkout, { run: host.run, env: { HOME: host.claudeHome, PATH: CHAT_PATH }, limits: host.limits });
      // Her folder's skill first (the two weeks of the move), as each later sweep does.
      host.syncOld();
      // What the first sweep takes is said once the app has been told the host is ready.
      const swept = host.sweepStore();
      host.say("ready", { chats: host.chats() });
      host.tellSwept(swept);
      sweeping = setInterval(() => {
        void host.inTurn(() => host.sweep()).catch(() => host.log("fault"));
      }, host.limits.sweep);
      sweeping.unref?.();
      for (;;) {
        // What was asked before the end is done.
        const line = await Promise.race([next(), stopped]);
        if (line === null || halted) break;
        const handled = host.inTurn(() => host.handle(line));
        under = handled.catch(() => {});
        await Promise.race([handled, stopped]);
      }
    }
  } catch (e) {
    // What it says may name a file or a person: it is not logged.
    host.log("fault");
    code = "fault";
  }
  host.close();
  clearInterval(sweeping);
  // What was under way when a signal or a throw came has given up by now, and is let put away what it made. One a throw left waiting
  // for good is not waited for long.
  await within(under, host.limits.other);
  try {
    await host.closeOpen();
  } catch (e) {
    host.log("fault");
  }
  if (held) {
    try {
      releaseEpisodeLock(lock, held);
    } catch (e) {
      host.log("fault");
    }
  }
  host.log(`ended-${code}`);
  // A fault is a failure of the app chat, noted before it is said; its note is a file of its own, whatever else is damaged.
  if (code === "fault") host.failed();
  host.say("ended", { code, words: code === "asked" ? "" : code === "fault" ? `${CHAT_WORDS.shut} ${MOVE_WORDS.wayBack}` : CHAT_WORDS[code === "second" ? "second" : "shut"] });
  signals.off("SIGTERM", onSignal);
  signals.off("SIGINT", onSignal);
  faults.off("uncaughtException", onFault);
  faults.off("unhandledRejection", onFault);
  return 0;
}

if (isMain(import.meta.url)) {
  chatMain(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
      process.stdin.destroy();
    },
    () => {
      process.exitCode = 1;
      process.stdin.destroy();
    }
  );
}

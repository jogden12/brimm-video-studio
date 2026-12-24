// A stand-in for chat-host.js, for looking at the chat in the app by hand (plan L5 part 2, Task 4). A --fake-engine build copies it to
// tool/chat-host.js of an app that holds nothing else of Studio, so it imports only node's own modules. It reads one word, its
// scenario, from <TMPDIR>/brimm-fake-engine/chat/scenario:
//   reply, format, card, cards, waiting, quiet, limit, job, testing, signed-out, elsewhere, before, second, day-over, updating or page
// (reply when the file is not there or holds another word). It speaks the line protocol of plan part 1 by the real host's rules: one
// request at a time, one chat open, `wrong busy` to an open during a reply, `wrong not-open` for a chat that isn't open, no `chats`
// after a say, a card gone at its turn's end, `wrong job` to an open of another chat while a job runs, and `ended` `asked` with exit 0
// as soon as stdin closes, an opening under way included. `day-over` ends the chat once its reply is done, as for a session's words
// whose day is past; `updating` refuses every message, as during an update. `page` shows a page beside the chat, as a command of the
// real chat does, and says it is open only once the window says it shows it: the page is <TMPDIR>/brimm-fake-engine/chat/page, a
// made-up storyboard of six beats written there when that folder holds none, its title the line in chat/page-title and its kind the
// line in chat/page-kind.
// It runs no Claude Code and reads nothing of anyone's. It appends each request's `do` to <TMPDIR>/brimm-fake-engine/library-ran/
// ran.jsonl, never her words; besides the made-up storyboard of `page`, that is all it writes. Its `words` are the host's own (chat-host.js CHAT_WORDS, and busy.js's
// updating line), copied, and a test holds them to the approval list; Claude's words, the cards and the history are made up.
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";

const ROOT = join(tmpdir(), "brimm-fake-engine");
const RAN_FOLDER = join(ROOT, "library-ran");
const SCENARIOS = ["reply", "format", "card", "cards", "waiting", "quiet", "limit", "job", "testing", "signed-out", "elsewhere", "before", "second", "day-over", "updating", "page"];
/** How far apart a reply's pieces come. */
const STEP = 200;

const WORDS = {
  checking: "Getting Claude ready…",
  testing: "Claude was updated. Studio is checking the new version, which takes a minute or so.",
  answering: "Claude is answering…",
  quiet: "Still waiting for Claude…",
  next: "Claude will read this next.",
  job: "A background job ended, so Claude went on.",
  stopped: "Stopped.",
  limit: "You've reached your plan's limit. Try again later.",
  signedOut: "Claude isn't signed in on this Mac. Ask Jason.",
  elsewhere: "This chat is open somewhere else on this Mac. Close it there, then try again.",
  second: "Chat is already open in another copy of Studio.",
  before: "Studio was updated since this chat. You can read it here. Start a new chat to go on.",
  busy: "Claude is still answering. Stop it first, or wait.",
  gone: "That chat isn't here any more.",
  long: "That message is too long. Send it in parts.",
  dayOver: "This chat touched a client session, so it was kept only for that day. Start a new chat to go on.",
  jobRunning: "A job is still running in this chat. Stop it first, or wait.",
  updating: "BRIMM Video Studio is being updated on this Mac. Try again once it has finished.",
  boardOpen: `The storyboard of <edit> is open beside this chat. Tell me the beat and what to change, or say "go" when it's right.`,
  pageFault: `This page couldn't be shown. Say "open it in my browser".`,
  guideOpen: "The guide is open beside this chat.",
  styleNew: `The new board of your style is open beside this chat. Does this look like you? Say "yes" to keep it, or say what to change.`
};

function scenarioOf() {
  try {
    const word = readFileSync(join(ROOT, "chat", "scenario"), "utf8").trim();
    return SCENARIOS.includes(word) ? word : "reply";
  } catch {
    return "reply";
  }
}

const scenario = scenarioOf();
const say = (event, facts = {}) => process.stdout.write(`${JSON.stringify({ chat: 1, event, ...facts })}\n`);
const record = (entry) => {
  try {
    mkdirSync(RAN_FOLDER, { recursive: true });
    appendFileSync(join(RAN_FOLDER, "ran.jsonl"), `${JSON.stringify(entry)}\n`);
  } catch {
    // A record that can't be written loses nothing of the window's.
  }
};

const goes = scenario !== "before";
/** The chats listed, newest last first: Spring offer's, and one about no video, each with a short made-up history. */
let chats = [
  {
    id: "4f1a2c10-6c1e-4c1a-9d5e-1a2b3c4d5e01", video: "v20261210-0900-b2", started: "2026-12-14T15:05:00.000Z", last: "2026-12-14T15:20:00.000Z",
    history: [
      { by: "her", at: "2026-12-14T15:05:00.000Z", text: "Check the spellings in “Spring offer”." },
      { by: "claude", at: "2026-12-14T15:05:20.000Z", text: "There are two names to check:\n\n- **Maren** is said three times.\n- **Oak House** appears once.\n\nDo they look right?" },
      { by: "her", at: "2026-12-14T15:19:00.000Z", text: "Yes, both are right." },
      { by: "claude", at: "2026-12-14T15:20:00.000Z", text: "Thank you. I've kept both spellings." }
    ]
  },
  {
    id: "4f1a2c10-6c1e-4c1a-9d5e-1a2b3c4d5e02", video: null, started: "2026-12-12T18:30:00.000Z", last: "2026-12-12T18:40:00.000Z",
    history: [
      { by: "her", at: "2026-12-12T18:30:00.000Z", text: "What's waiting on me?" },
      { by: "claude", at: "2026-12-12T18:30:30.000Z", text: "One video needs its spellings checked: Spring offer." }
    ]
  }
];

/** The chat open: { id, video, resumed }. Whether it is answering, the card waiting, her messages waiting, the jobs running. */
let open = null;
let answering = false;
/** Her message sent and not yet read, its turn about to begin. */
let starting = null;
let card = null;
let waiting = [];
let jobs = [];
let timers = [];
let ending = false;
/** How many blocks of Claude's words the open chat has had: the host names them b1, b2 and on, and starts again at the next open. */
let blocks = 0;
const nextBlock = () => `b${++blocks}`;

const later = (ms, then) => timers.push(setTimeout(then, ms));
const stopTimers = () => {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
};
const listed = (id) => chats.find((chat) => chat.id === id);
const isOpen = (id) => open !== null && open.id === id;
/** The list as the host says it, the newest first. */
const listing = () =>
  [...chats].sort((a, b) => b.last.localeCompare(a.last))
    .map((chat) => ({ id: chat.id, video: chat.video, started: chat.started, last: chat.last, open: open?.id === chat.id, goes: chat.goes ?? goes, held: chat.held ?? false }));
const sayChats = () => say("chats", { chats: listing() });
/** As the host says it: an id that isn't one is "". */
const wrong = (request, id, code, words = "", facts = {}) => say("wrong", { do: typeof request === "string" ? request : "", id: typeof id === "string" ? id : "", code, words, ...facts });
/** A request for a chat that isn't the open one. */
const notOpen = (request, id, facts) => wrong(request, id, typeof id === "string" ? "not-open" : "request", "", facts);
/** Claude's words kept in the chat's history, as Claude Code's transcript keeps them. */
const keep = (by, text) => listed(open?.id)?.history.push({ by, at: new Date().toISOString(), text });

const closeCard = () => {
  if (card) say("card-gone", { id: open.id, card });
  card = null;
};

/** The turn is over: its card goes, and a message that waited is read next. */
function turnEnd(code, words = "") {
  closeCard();
  answering = false;
  say("turn-end", { id: open.id, code, words });
  const next = waiting.shift();
  if (next) startTurn(next);
}

/** Claude's words in pieces, `STEP` apart, as one block, then what comes after them. */
function reply(pieces, then) {
  const id = open.id;
  const block = nextBlock();
  pieces.forEach((add, at) => later(STEP * (at + 1), () => say("text", { id, block, add })));
  later(STEP * (pieces.length + 1), () => {
    say("text-whole", { id, block, text: pieces.join("") });
    keep("claude", pieces.join(""));
    then();
  });
}

const PIECES = ["I looked at ", "“Spring offer”. ", "The rough cut is 6 minutes, ", "with three Reels marked. ", "Shall I go on to the captions?"];
const FORMAT = [
  "## The plan for Spring offer\n\nThe **opening** works. Three things next:\n\n",
  "- Trim the pause at the start\n- Add the offer's date\n  - on screen, for five seconds\n\n1. Captions\n2. The Reels\n3. The hand-off\n\n",
  "| Cut | Length | Words on screen |\n|---|---|---|\n| Main | 6:02 | Spring offer |\n| Reel 1 | 0:45 | Three spots left |\n| Reel 2 | 0:58 | Book by Friday |\n\n",
  "```\nspring-offer_main_v3.mp4   6:02   captions burned in\n```\n\n",
  "The page is [The BRIMM](https://thebrimm.com/spring). ![A picture of the room](https://thebrimm.com/room.jpg) <b>Not bold</b>."
];
const OPTIONS = [
  { label: "Keep the opening", description: "Start on your first line, as filmed." },
  { label: "Trim the pause", description: "Cut the two seconds before you speak." },
  { label: "Start on the offer", description: "Move the offer line to the front." }
];
const QUESTIONS = [{ question: "How should the opening go?", header: "Opening", options: OPTIONS, many: false }];
const TWO = [
  QUESTIONS[0],
  { question: "Which Reels do you want?", header: "Reels", options: [{ label: "Three spots left", description: "45 seconds." }, { label: "Book by Friday", description: "58 seconds." }], many: true }
];

/** The asking for a page not yet answered: { at, then }. */
let asking = null;

const BEATS = ["The offer, said in your first line.", "Why the price is what it is.", "Three spots left, on screen.", "What a client gets.", "Book by Friday.", "The close, to camera."];

/** The folder of the page shown, by its real path, with a made-up storyboard written there when it holds no page. */
function pageFolder() {
  const folder = join(ROOT, "chat", "page");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "index.html");
  if (!existsSync(file)) {
    const beats = BEATS.map((words, at) => `<section id="beat-${at + 1}"><h2>Beat ${at + 1}</h2><p>${words}</p></section>`).join("\n");
    writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><title>Storyboard</title>
<style>body { font: 15px/1.5 Georgia, serif; margin: 0; padding: 20px; background: #fff; color: #222; }
section { border: 1px solid #ccc; padding: 12px 16px; margin: 0 0 12px; } h2 { font-size: 14px; margin: 0 0 4px; }</style></head>
<body><h1>Spring offer</h1>
${beats}
</body></html>
`);
  }
  return realpathSync.native(folder);
}

function pageTitle() {
  try {
    return readFileSync(join(ROOT, "chat", "page-title"), "utf8").trim() || "Spring offer main: storyboard";
  } catch {
    return "Spring offer main: storyboard";
  }
}

/** The kind of page shown, the line in chat/page-kind: guide, style-board or, when there is none, storyboard. */
function pageKind() {
  try {
    const kind = readFileSync(join(ROOT, "chat", "page-kind"), "utf8").trim();
    return ["guide", "style-board"].includes(kind) ? kind : "storyboard";
  } catch {
    return "storyboard";
  }
}

/** What Claude says once a page of `kind` is open. */
const opened = (kind) => (kind === "guide" ? WORDS.guideOpen : kind === "style-board" ? WORDS.styleNew : WORDS.boardOpen.replace("<edit>", "Spring offer (lo-fi, version 1)"));

/** Ask the window to show the page, and give whether it said it does, false too once 8 s have passed. */
function showPage(id) {
  const folder = pageFolder();
  const at = Date.now();
  say("page", { id, at, kind: pageKind(), title: pageTitle(), folder, file: join(folder, "index.html") });
  return new Promise((done) => {
    asking = { at, then: done };
    later(8000, () => {
      asking = null;
      done(false);
    });
  });
}

/** What Claude does with a message, by the scenario. */
function turn() {
  const id = open.id;
  switch (scenario) {
    case "format":
      reply(FORMAT, () => turnEnd("done"));
      break;
    case "card":
    case "cards":
      reply(["One thing to choose before I go on."], () => {
        card = `card-${randomUUID()}`;
        say("card", { id, card, questions: scenario === "card" ? QUESTIONS : TWO });
      });
      break;
    case "waiting":
    {
      const block = nextBlock();
      PIECES.slice(0, 3).forEach((add, at) => later(STEP * (at + 1), () => say("text", { id, block, add })));
    }
      break;
    case "quiet":
      later(STEP, () => say("quiet", { id, words: WORDS.quiet }));
      break;
    case "limit":
      later(STEP, () => turnEnd("limit", WORDS.limit));
      break;
    case "job":
      reply(PIECES.slice(0, 2), () => {
        turnEnd("done");
        jobs = ["job-1"];
        say("jobs", { id, jobs });
        later(1000, () => {
          answering = true;
          say("turn", { id, by: "job", words: WORDS.job });
          reply(["The render finished: Spring offer is ready to watch."], () => {
            jobs = [];
            say("jobs", { id, jobs });
            turnEnd("done");
          });
        });
      });
      break;
    case "day-over":
      // The host marks the chat at the session's words and says the list, the reply going on.
      listed(id).held = true;
      sayChats();
      reply(PIECES, () => {
        turnEnd("done");
        later(STEP, () => dayOver(id));
      });
      break;
    case "page":
      void showPage(id).then((shown) => {
        reply([shown ? opened(pageKind()) : WORDS.pageFault], () => turnEnd("done"));
      });
      break;
    default:
      reply(PIECES, () => turnEnd("done"));
  }
}

/** The open chat's day is past: it is ended, said why, deleted, and off the list. */
function dayOver(id) {
  closeOpen();
  say("shut", { id, code: "day-over", words: WORDS.dayOver });
  chats = chats.filter((chat) => chat.id !== id);
  say("deleted", { id });
  sayChats();
}

function startTurn(message) {
  answering = true;
  starting = message;
  const id = open.id;
  later(STEP, () => {
    starting = null;
    say("message", { id, message, state: "read" });
    say("turn", { id, by: "her", words: WORDS.answering });
    turn();
  });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Ends the open chat, saying nothing of it, as the host does before it opens another. */
function closeOpen() {
  stopTimers();
  card = null;
  starting = null;
  waiting = [];
  jobs = [];
  answering = false;
  open = null;
  blocks = 0;
}

async function openChat({ id, video }) {
  if (answering) return wrong("open", id, "busy", WORDS.busy);
  let found = null;
  if (id !== undefined) {
    found = listed(id) ?? null;
    if (!found && open?.id !== id) return wrong("open", id, "gone", WORDS.gone);
    if (found && !(found.goes ?? goes)) return wrong("open", id, "before", WORDS.before);
  } else if (video !== undefined) {
    found = chats.find((chat) => chat.video === video && (chat.goes ?? goes)) ?? null;
    if (!found && open?.video === video && !listed(open.id)) found = open;
  }
  const wanted = found?.id ?? id ?? randomUUID();
  if (open?.id === wanted) return say("opened", { id: wanted, video: open.video, resumed: open.resumed });
  if (jobs.length) return wrong("open", id, "job", WORDS.jobRunning);
  closeOpen();
  say("checking", { id: wanted, words: WORDS.checking });
  if (scenario === "testing") {
    say("checking", { id: wanted, words: WORDS.testing });
    return new Promise(() => {});
  }
  await sleep(STEP);
  if (ending) return undefined;
  if (scenario === "signed-out") return say("shut", { id: wanted, code: "signed-out", words: WORDS.signedOut });
  if (scenario === "elsewhere") return say("shut", { id: wanted, code: "elsewhere", words: WORDS.elsewhere });
  open = { id: wanted, video: found ? found.video : video ?? null, resumed: Boolean(listed(wanted)) };
  say("opened", { id: wanted, video: open.video, resumed: open.resumed });
  return undefined;
}

function saidToClaude({ id, message, words }) {
  // A refusal names the message, as the host's does.
  const of = typeof message === "string" ? { message } : {};
  if (scenario === "updating") return wrong("say", id, "updating", WORDS.updating, of);
  if (!isOpen(id)) return notOpen("say", id, of);
  if (typeof words !== "string" || !words.trim()) return wrong("say", id, "request", "", of);
  if (words.length > 100000) return wrong("say", id, "long", WORDS.long, of);
  if (!listed(id)) {
    const now = new Date().toISOString();
    chats.push({ id, video: open.video, started: now, last: now, goes: true, history: [] });
  }
  listed(id).last = new Date().toISOString();
  keep("her", words);
  if (answering) {
    waiting.push(message);
    return say("message", { id, message, state: "next", words: WORDS.next });
  }
  startTurn(message);
  return undefined;
}

function stop({ id }) {
  if (!isOpen(id)) return notOpen("stop", id);
  if (!answering) return undefined;
  stopTimers();
  const dropped = waiting.splice(0);
  for (const message of dropped) say("message", { id, message, state: "dropped" });
  // Words not yet read are only thrown out: no turn has begun to end.
  if (starting) {
    say("message", { id, message: starting, state: "dropped" });
    starting = null;
    answering = false;
    return undefined;
  }
  turnEnd("stopped", WORDS.stopped);
  return undefined;
}

function answered({ id, card: asked, answers }) {
  if (!isOpen(id)) return notOpen("answer", id);
  if (!card || asked !== card || !Array.isArray(answers)) return wrong("answer", id, "request");
  card = null;
  keep("card", answers.map((answer) => answer.typed ?? answer.picked?.join(", ")).join(", "));
  reply(["Good. ", "I'll do that now, ", "then show you the cut."], () => turnEnd("done"));
  return undefined;
}

async function handle(line) {
  const { do: request, id } = line;
  switch (request) {
    case "list":
      return sayChats();
    case "open":
      return openChat(line);
    case "say":
      return saidToClaude(line);
    case "stop":
      return stop(line);
    case "answer":
      return answered(line);
    case "page-shown":
      if (typeof line.shown !== "boolean") return wrong("page-shown", id, "request");
      if (isOpen(id) && asking?.at === line.at) {
        const { then } = asking;
        asking = null;
        then(line.shown);
      }
      return undefined;
    case "dismiss":
      if (!isOpen(id)) return notOpen("dismiss", id);
      return closeCard();
    case "stop-job":
      if (!isOpen(id) || !jobs.includes(line.job)) return wrong("stop-job", id, "request");
      jobs = jobs.filter((job) => job !== line.job);
      return say("jobs", { id, jobs });
    case "read": {
      const chat = listed(id);
      if (!chat && !isOpen(id)) return wrong("read", id, "gone", WORDS.gone);
      return say("history", { id, messages: chat?.history ?? [], more: false });
    }
    case "delete":
      if (!isOpen(id) && !listed(id)) return wrong("delete", id, "gone", WORDS.gone);
      if (isOpen(id)) closeOpen();
      chats = chats.filter((chat) => chat.id !== id);
      say("deleted", { id });
      return sayChats();
    case "end":
      return end();
    default:
      return wrong(request, id, "request");
  }
}

function end() {
  if (ending) return;
  ending = true;
  stopTimers();
  process.stdout.write(`${JSON.stringify({ chat: 1, event: "ended", code: "asked", words: "" })}\n`, () => process.exit(0));
}

process.stdout.on("error", () => process.exit(0));
if (scenario === "second") {
  process.stdout.write(`${JSON.stringify({ chat: 1, event: "ended", code: "second", words: WORDS.second })}\n`, () => process.exit(0));
} else {
  say("ready", { chats: listing() });
  let queue = Promise.resolve();
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (text) => {
    let line = null;
    try {
      line = JSON.parse(text);
    } catch {
      // Said as a request that is none.
    }
    record({ script: "chat-host", do: typeof line?.do === "string" ? line.do : null });
    queue = queue.then(() => (ending ? undefined : handle(line ?? {})));
  });
  // Closing stdin ends it once what was sent is done, as the real host reads its lines to their end first. An opening that stays
  // under way, as a self-test does, is ended too.
  lines.on("close", () => {
    queue = queue.then(end);
    setTimeout(end, 500);
  });
  process.on("SIGTERM", end);
  process.on("SIGINT", end);
}

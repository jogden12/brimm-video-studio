// One made-up good line of each event chat-host.js says to the app (plan L5 part 1, "The line protocol"), in its table's order, and one
// more `message`, the one that waits. The window's tests read them with studio-check, and the stand-in host's lines are held to their keys.
export const CHAT_ID = "11111111-1111-4111-8111-111111111111";
export const MESSAGE_ID = "22222222-2222-4222-8222-222222222222";
export const CHAT_VIDEO = "v20261210-0900-b2";

const chats = [{ id: CHAT_ID, video: null, started: "2026-12-14T15:05:00.000Z", last: "2026-12-14T15:06:00.000Z", open: true, goes: true, held: false }];
const id = CHAT_ID;

export const EVENTS = [
  { chat: 1, event: "ready", chats },
  { chat: 1, event: "chats", chats },
  { chat: 1, event: "checking", id, words: "Made-up words" },
  { chat: 1, event: "opened", id, video: CHAT_VIDEO, resumed: false },
  { chat: 1, event: "shut", id, code: "ended", words: "Made-up words" },
  { chat: 1, event: "turn", id, by: "her", words: "Made-up words" },
  { chat: 1, event: "quiet", id, words: "Made-up words" },
  { chat: 1, event: "message", id, message: MESSAGE_ID, state: "read" },
  { chat: 1, event: "text", id, block: "b1", add: "Made-up " },
  { chat: 1, event: "text-whole", id, block: "b1", text: "Made-up words." },
  { chat: 1, event: "text-gone", id, block: "b1" },
  { chat: 1, event: "card", id, card: "c1", questions: [{ question: "Which?", header: "Kind", options: [{ label: "A", description: "" }], many: false }] },
  { chat: 1, event: "card-gone", id, card: "c1" },
  { chat: 1, event: "jobs", id, jobs: ["j1"] },
  { chat: 1, event: "page", id, at: 1767000000000, kind: "guide", title: "Made-up words", folder: "/made-up/v1", file: "/made-up/v1/index.html" },
  { chat: 1, event: "turn-end", id, code: "done", words: "" },
  { chat: 1, event: "history", id, messages: [{ by: "her", at: "2026-12-14T15:05:00.000Z", text: "Made-up words" }], more: false },
  { chat: 1, event: "deleted", id },
  { chat: 1, event: "wrong", do: "say", id, code: "long", words: "Made-up words", message: MESSAGE_ID },
  { chat: 1, event: "ended", code: "asked", words: "" },
  { chat: 1, event: "message", id, message: MESSAGE_ID, state: "next", words: "Made-up words" }
];

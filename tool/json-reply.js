// `--json` on any command of edit.js (library window design 5.2): what a command said, as one reply the library window reads,
// { ok, code, words, ask }. Lines for Claude are left out; a card her chat would ask, or `app`'s question of the video's name, is `ask`.
import { FOR_CLAUDE, NEXT_CARD } from "./guide.js";
import { NAME_ASK } from "./project-names.js";

/** What a prompt card is printed after, as the guide's card is after NEXT_CARD (edit.js `prompts`): her skill asks the JSON after it word for word. */
export const PROMPT_CARD = "Prompt card: ";
/** What the card of a video with no kind is printed after (edit.js cardLinesFor). */
const KIND_CARD = "    Card: ";
/** Every start of a line that a card's JSON follows. */
const CARD_STARTS = [NEXT_CARD, PROMPT_CARD, KIND_CARD];

/** The card a line prints, or null: the JSON after one of CARD_STARTS, when it reads as an object. A line that only starts so is left a line. */
function cardIn(line) {
  const start = CARD_STARTS.find((s) => line.startsWith(s));
  if (!start) return null;
  try {
    const card = JSON.parse(line.slice(start.length));
    return card !== null && typeof card === "object" && !Array.isArray(card) ? card : null;
  } catch {
    return null;
  }
}

/** A command's `lines` and its exit `code` as one reply: `ok` only for code 0; `words`, the lines in order without those for Claude, its
    cards and NAME_ASK; `ask`, the first card it printed, or { question: NAME_ASK } when it asked the video's name, else null. */
export function jsonReply(lines, code) {
  const words = [];
  let ask = null;
  for (const line of lines) {
    if (typeof line !== "string") continue;
    if (line.startsWith(FOR_CLAUDE)) continue;
    if (line === NAME_ASK) {
      ask = ask ?? { question: NAME_ASK };
      continue;
    }
    const card = cardIn(line);
    if (card) {
      ask = ask ?? card;
      continue;
    }
    words.push(line);
  }
  return { ok: code === 0, code, words, ask };
}

/** `argv` without its `--json` words, and whether there was one. */
export function takeJson(argv) {
  const kept = argv.filter((word) => word !== "--json");
  return { argv: kept, json: kept.length !== argv.length };
}

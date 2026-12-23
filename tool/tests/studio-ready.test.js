// What her skill says is not ready yet (phase 4): each slice, once it has landed, is gone from there, so Claude never tells
// her to do by hand what brimm-video does now.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { studioFiles } from "../studio.js";

/** The words of each slice of phase 4 that has landed, and of the switch's fork (F10: the card, sessions and their teachings,
    what Claude found). None may be left under "Not ready yet". Each task adds its own. */
const LANDED = ["captions", "spelling", "words on screen", "lower third", "graphic", "Pictures folder", "make it Bright", "style", "cut", "Hormozi",
  "card", "session", "teachings", "principles", "Reel ideas", "new version", "spellings", "what did Claude find"];

describe("her skill's Not ready yet", () => {
  const skill = studioFiles({ checkout: "/c", node: "/n" })[".claude/skills/brimm-edit/SKILL.md"];
  // The section alone, to the next heading: since L3a (18 Dec 2026) the section after it, "Keeping an episode's folder on this Mac", says a session's
  // recording goes into Dropbox too, which is ready, and is no part of what is not.
  const at = skill.indexOf("## Not ready yet");
  const notReady = skill.slice(at, skill.indexOf("\n## ", at + 1));
  it("names nothing that is ready", () => {
    for (const word of LANDED) assert.doesNotMatch(notReady, new RegExp(`\\b${word}\\b`, "i"), word);
  });
  it("says what is not ready, and no longer a logo, a look or her hand edits, which were Final Cut's (Phase 2)", () => {
    assert.doesNotMatch(skill.split("also for a video it says was edited in Final Cut before").join(""), /A logo or a look on a Reel|Bringing in her hand edits|Final Cut/);
    // Freeing space is ready, in the library window (plan L4b): what is left of the line is checking the setup, and where the two others are done.
    assert.ok(notReady.includes('- Checking the setup: "That isn\'t ready yet; ask Jason."'), notReady);
    assert.doesNotMatch(notReady, /freeing space: "That isn't ready yet/i);
  });
});

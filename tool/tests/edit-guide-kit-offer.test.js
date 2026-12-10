// Reel Kit offered after intake, wired (spec 2026-12-10, reel-kit-offer-after-intake): edit.js reads whether this Mac's Reel Kit is set up
// (a stand-in here, `reelKitReady`), and `guide` and `spell … offers` print the card her chat asks (a video kept on this Mac that opens by itself
// after the card: open-once.test.js S3b). guide-kit-offer.test.js has the words by their
// facts; here a made-up episode is read as `guide` reads it, in a made-up home (exports-world.js). Nothing touches the real home, Dropbox or a program.
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NEXT_CARD } from "../guide.js";
import { FOLDER } from "./episodes.js";
import { ANSWERED } from "./exports-world.js";
import { depsOf, guideWorld } from "./guide-world.js";
import { PLAIN, on } from "./workcopy-world.js";

const NAMED = "Pricing: what to charge? (3fa9c1)";
const RAW_WORDS = 'Say "make a Reel Kit edit" for Reel Kit (hi-fi suits a sit-down take), or "open it in HyperFrames" to edit it there.';
const CLIP_WORDS = 'Say "make a Reel Kit edit" for Reel Kit (lo-fi suits an iPhone clip). Or open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Or say "hand it off" to hand it off as it is.';
const card = (name, options) => `${NEXT_CARD}${JSON.stringify({ questions: [{ question: `What next for ${name}?`, header: "Next", multiSelect: false, options: options.map(([label, description = ""]) => ({ label, description })) }] })}`;
const RAW_CARD = (name) => card(name, [["Make a Reel Kit edit", "Hi-fi suits a sit-down take."], ["Open it in HyperFrames"], ["Not now"]]);
const CLIP_CARD = (name) => card(name, [["Make a Reel Kit edit", "Lo-fi suits an iPhone clip."], ["Open it in HyperFrames"], ["Hand it off as it is"], ["Not now"]]);

const worlds = [];
after(() => {
  for (const w of worlds) w.t.done();
});
/** Her answer to its card, the import having seen it upright, as Reel Kit's main video must be (reel-kit-project.js startWhy). */
const UPRIGHT = { ...ANSWERED, seen: "upright, 0:23" };
const made = ({ over = {}, ...opts } = {}) => {
  const w = guideWorld({ projects: null, ...opts, over: { answer: UPRIGHT, ...over } });
  worlds.push(w);
  return w;
};
const ready = (yes) => ({ reelKitReady: () => yes });
const notAnswered = { offers: { spellings: [] } };

describe("the Reel Kit offer, as `guide` says it", () => {
  it("says Reel Kit first, and prints its card, for an answered raw episode on a Mac whose Reel Kit is set up", async () => {
    const w = made();
    const r = await on(depsOf(w, ready(true)), "guide", "3fa9c1");
    assert.equal(r.code, 0, r.text);
    assert.deepEqual(r.said.slice(0, 2), [`${NAMED}: ${RAW_WORDS}`, RAW_CARD(NAMED)]);
  });

  it("says it for an answered iPhone clip too, with handing it off as it is", async () => {
    const w = made({ kind: "short video" });
    const r = await on(depsOf(w, ready(true)), "guide", "3fa9c1");
    assert.equal(r.code, 0, r.text);
    assert.deepEqual(r.said.slice(0, 2), [`${NAMED}: ${CLIP_WORDS}`, CLIP_CARD(NAMED)]);
  });

  it("says today's step and prints no card where Reel Kit is not set up", async () => {
    const w = made();
    const r = await on(depsOf(w, ready(false)), "guide", "3fa9c1");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said[0], `${NAMED}: Say "open it in HyperFrames" to edit it there.`);
    assert.equal(r.said.some((l) => l.includes(NEXT_CARD)), false);
  });
});

describe("the Reel Kit offer, where Reel Kit could start it", () => {
  it("prints no card for a raw episode the import saw wide, whose main video Reel Kit refuses", async () => {
    const w = made({ over: { answer: { ...ANSWERED, seen: "wide, 42:10" } } });
    const r = await on(depsOf(w, ready(true)), "guide", "3fa9c1");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said[0], `${NAMED}: Say "open it in HyperFrames" to edit it there.`);
    assert.equal(r.said.some((l) => l.includes(NEXT_CARD)), false);
  });

  it("prints the card for an iPhone clip still called by its file's name, the way every clip comes in", async () => {
    const w = made({ kind: "short video", over: { name: { text: "IMG_0412", placeholder: true } } });
    const r = await on(depsOf(w, ready(true)), "guide", "3fa9c1");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said.filter((l) => l.startsWith(NEXT_CARD)).length, 1, r.text);
    assert.match(r.said.find((l) => l.startsWith(NEXT_CARD)), /What next for IMG_0412/);
  });
});

describe("the Reel Kit offer, after the spellings card", () => {
  it("prints the card once, after its own lines, when a raw episode's spellings are answered", async () => {
    const w = made({ over: notAnswered });
    const r = await on(depsOf(w, ready(true)), "spell", FOLDER, "offers", "none");
    assert.equal(r.code, 0, r.text);
    assert.doesNotMatch(r.text, PLAIN);
    assert.equal(r.said.filter((l) => l.startsWith(NEXT_CARD)).length, 1);
    assert.equal(r.said[r.said.length - 1], RAW_CARD(NAMED));
  });

  it("prints it for an iPhone clip too", async () => {
    const w = made({ kind: "short video", over: notAnswered });
    const r = await on(depsOf(w, ready(true)), "spell", FOLDER, "offers", "none");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said[r.said.length - 1], CLIP_CARD(NAMED));
  });

  it("prints none where Reel Kit is not set up", async () => {
    const w = made({ kind: "short video", over: notAnswered });
    const r = await on(depsOf(w, ready(false)), "spell", FOLDER, "offers", "none");
    assert.equal(r.code, 0, r.text);
    assert.equal(r.said.some((l) => l.includes(NEXT_CARD)), false);
  });

});

// Reel Kit offered after intake (spec 2026-12-10, reel-kit-offer-after-intake): once an iPhone clip's or a raw episode's spellings are
// answered, on a Mac where Reel Kit is set up, her next step names Reel Kit first and a card is printed for her chat to ask word for word.
// None of it needs a disk: the facts are given as edit.js would read them.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NEXT_CARD, kitOffer, kitOfferCard, nextFor, overviewLines, videoLines } from "../guide.js";

const NONE = { version: 1, handoffs: {}, finished: {} };
const NOW = Date.parse("2026-12-10T12:00:00-05:00");
const BASE = { name: "Dec 10 at 9.14 (3fa9c1)", id: "e-20261210-3fa9c1", aliases: [], at: 0, mac: "", drop: null, conflicted: false, waiting: false, heldAsSession: false, elsewhere: false, onOtherMac: false, readingsOff: false, reading: "done", readsAt: "", roughAt: "", offersAnswered: true, v2: true, app: true, placeholder: false, editedInFinalCut: false, finishRunning: false, checking: null, lateProblem: false, gated: false, session: null, handoff: null, source: null, project: null, copy: null, reelKit: [], kitReady: true, upright: true };
const CLIP = (over = {}) => ({ ...BASE, kind: "short video", way: "clip", ...over });
const RAW = (over = {}) => ({ ...BASE, kind: "raw", way: "unopened", ...over });
const next = (facts) => nextFor(facts, NONE, NOW);

const CLIP_WORDS = 'Say "make a Reel Kit edit" for Reel Kit (lo-fi suits an iPhone clip). Or open it in HyperFrames to edit it, then export it on this Mac and say "hand it off". Or say "hand it off" to hand it off as it is.';
const RAW_WORDS = 'Say "make a Reel Kit edit" for Reel Kit (hi-fi suits a sit-down take), or "open it in HyperFrames" to edit it there.';
const CLIP_WORDS_NO_APP = 'Say "make a Reel Kit edit" for Reel Kit (lo-fi suits an iPhone clip), or "hand it off" to hand it off as it is.';
const RAW_WORDS_NO_APP = 'Say "make a Reel Kit edit" for Reel Kit (hi-fi suits a sit-down take).';

describe("Reel Kit offered after intake", () => {
  it("names Reel Kit first in an answered clip's and raw episode's next step", () => {
    assert.deepEqual(next(CLIP()), { done: false, stage: "kit-offer", text: CLIP_WORDS, step: "", after: "" });
    assert.deepEqual(next(RAW()), { done: false, stage: "kit-offer", text: RAW_WORDS, step: "", after: "" });
    assert.equal(next(CLIP({ app: false })).text, CLIP_WORDS_NO_APP);
    assert.equal(next(RAW({ app: false })).text, RAW_WORDS_NO_APP);
    assert.equal(kitOffer(CLIP()), "clip");
    assert.equal(kitOffer(RAW()), "raw");
  });

  it("still offers it for a project made in HyperFrames but never opened", () => {
    const made = { opened: false, last: "", exported: false, exportsWords: "" };
    assert.equal(next(RAW({ way: "hyperframes", project: made })).stage, "kit-offer");
    assert.equal(next(CLIP({ way: "hyperframes", project: made })).stage, "kit-offer");
  });

  it("leaves today's step as it is whenever one condition fails", () => {
    const off = [
      ["Reel Kit not set up", { kitReady: false }],
      ["no Reel Kit fact", { kitReady: undefined }],
      ["a Mac that hands off version 1", { v2: false }],
      ["an explainer", { explainer: true }],
      ["spellings not answered", { offersAnswered: false }],
      ["a hand-off written", { handoff: { id: "e-20261210-3fa9c1", revision: 1, kind: "short video", emptyAt: null, at: NOW - 1000, file: "IMG_1.MOV" } }],
      ["seen wide, which Reel Kit refuses as a main video", { upright: false }],
      ["no word of how it was seen", { upright: undefined }],
      ["a Reel Kit edit of its main video", { reelKit: [{ key: "main", state: "queued", step: "", usage: false, qa: false }] }],
      ["a Reel Kit edit of a Reel", { reelKit: [{ key: "reel 2", state: "queued", step: "", usage: false, qa: false }] }],
      ["opened in HyperFrames", { way: "hyperframes", project: { opened: true, last: "", exported: false, exportsWords: "" } }],
      ["exported from HyperFrames", { way: "hyperframes", project: { opened: true, last: "", exported: true, exportsWords: "" } }],
      ["its video for HyperFrames being made", { way: "hyperframes", copy: { left: 120, usual: null } }],
      ["about to open in HyperFrames by itself", { way: "hyperframes", copy: { left: null, usual: null, opening: true } }],
      ["held by the gate", { gated: true }],
      ["open on the other Mac", { elsewhere: true, mac: "Mac Studio" }],
      ["kept on the other Mac", { onOtherMac: true, mac: "Mac Studio" }],
      ["a finish running", { finishRunning: true }],
      ["a late check waiting", { checking: { due: NOW + 60000, took: [], at: "12:01" } }],
      ["a late problem", { lateProblem: true }]
    ];
    for (const make of [CLIP, RAW]) {
      for (const [why, over] of off) {
        const facts = make(over);
        assert.equal(kitOffer(facts), null, `${make === CLIP ? "clip" : "raw"}: ${why}`);
        assert.deepEqual(next(facts), next({ ...facts, kitReady: false }), `${make === CLIP ? "clip" : "raw"}: ${why}`);
        assert.equal(kitOfferCard(facts), null, why);
      }
    }
  });

  it("offers it to a clip that keeps its file's name, which a clip needs no name of its own for, but not to a raw episode still to name", () => {
    assert.equal(next(CLIP({ placeholder: true })).stage, "kit-offer");
    assert.equal(kitOffer(RAW({ placeholder: true })), null);
    assert.notEqual(next(RAW({ placeholder: true })).stage, "kit-offer");
  });

  it("never offers it to a finished video or a session", () => {
    assert.equal(kitOffer({ ...BASE, kind: "finished", way: "" }), null);
    assert.equal(kitOffer({ ...BASE, kind: "session", way: "", session: { choice: null, teachingsOn: true, undecided: 0, emptyOwed: false } }), null);
  });

  it("builds the card: Reel Kit first, then HyperFrames where the app is on, hand off as it is for a clip, and Not now", () => {
    const card = (facts) => kitOfferCard(facts).questions.map((q) => ({ ...q, options: q.options.map((o) => [o.label, o.description]) }));
    const q = (options) => [{ question: `What next for ${BASE.name}?`, header: "Next", multiSelect: false, options }];
    const kitClip = ["Make a Reel Kit edit", "Lo-fi suits an iPhone clip."];
    const kitRaw = ["Make a Reel Kit edit", "Hi-fi suits a sit-down take."];
    const app = ["Open it in HyperFrames", ""];
    const asIs = ["Hand it off as it is", ""];
    const notNow = ["Not now", ""];
    assert.deepEqual(card(CLIP()), q([kitClip, app, asIs, notNow]));
    assert.deepEqual(card(CLIP({ app: false })), q([kitClip, asIs, notNow]));
    assert.deepEqual(card(RAW()), q([kitRaw, app, notNow]));
    assert.deepEqual(card(RAW({ app: false })), q([kitRaw, notNow]));
  });

  it("prints the card once under each video at its offer, in the overview and for one video", () => {
    const a = CLIP({ name: "Dec 10 at 9.14 (3fa9c1)", at: 2 });
    const b = CLIP({ name: "Dec 10 at 9.20 (77ab02)", id: "e-20261210-77ab02", at: 1 });
    const item = (facts) => ({ facts, next: next(facts), also: ["Also a line."] });
    const lineOf = (facts) => `${NEXT_CARD}${JSON.stringify(kitOfferCard(facts))}`;
    assert.equal(NEXT_CARD, "Next card: ");
    assert.deepEqual(videoLines(item(a)), [`${a.name}: ${CLIP_WORDS}`, lineOf(a), "Also a line."]);
    const lines = overviewLines({ drop: "BRIMM Video Work › Drop", items: [item(a), item(b)], old: 0 });
    assert.deepEqual(lines.slice(1), ["Under way:", `  ${a.name}: ${CLIP_WORDS}`, `    ${lineOf(a)}`, "    Also a line.", `  ${b.name}: ${CLIP_WORDS}`, `    ${lineOf(b)}`, "    Also a line."]);
    // A video at any other step has no card line.
    const plain = CLIP({ kitReady: false });
    assert.equal(videoLines(item(plain)).some((l) => l.startsWith(NEXT_CARD)), false);
  });
});

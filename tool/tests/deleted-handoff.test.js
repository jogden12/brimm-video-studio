// A record marked as deleted from Dropbox (plan L4c, Task 2) builds the hand-off it built before, in both versions: the mark is never passed on. Kept
// apart from the hand-off's own tests, which are the contract with BRIMM Ops and do not change.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildHandoff } from "../handoff.js";
import { buildHandoffV2, handoffFaultV2 } from "../handoff-v2.js";
import { marked } from "./deleted-world.js";

const record = (over = {}) => ({
  version: 6, id: "e-20261022-3fa9c1", rev: 4, kind: "raw",
  video: { file: "Pricing talk.mov", bytes: 100, seconds: 9.5, recorded: "2026-10-22", recordedFrom: "video" },
  name: { text: "Pricing talk", placeholder: false }, title: { text: "Price like you mean it", from: "person", approved: true },
  files: { "Pricing talk.mov": 100, "Original files/Pricing talk.mov": 100 }, ...over
});
const GIVEN = { revision: 1, made: "2026-10-22T15:02:11-04:00", madeOn: "Sallie's laptop", commit: "c709b57", id: "e-20261022-3fa9c1" };
const MAIN = { file: "Pricing talk.mov", seconds: 9.5, srt: "1\n00:00:00,000 --> 00:00:03,250\n Welcome to the show.\n\n" };

describe("the hand-off of a video whose recording was deleted from Dropbox", () => {
  it("is the same as before, in version 2", () => {
    const made = (r) => buildHandoffV2({ ...GIVEN, record: r, main: MAIN, onPicture: ["Pricing talk"] });
    assert.deepEqual(made(marked(record())), made(record()));
    assert.equal(handoffFaultV2(made(marked(record()))), "");
  });

  it("is the same as before, in version 1", () => {
    const made = (r) => buildHandoff({ ...GIVEN, record: r, main: { file: MAIN.file, seconds: MAIN.seconds, words: [] } });
    assert.deepEqual(made(marked(record())), made(record()));
  });
});

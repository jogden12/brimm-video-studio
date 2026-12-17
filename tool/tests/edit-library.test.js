// The library window's engine (spec 2026-12-16, L1): `edit.js library`, and the guide pass it is built on. Each test has a made-up root
// and home of its own (episodes.js setup, library-world.js); nothing here touches the real home, Downloads, Dropbox or a program.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./episodes.js";
import { manyVideos, timeGuidePass } from "./library-world.js";

describe("300 made-up videos", () => {
  it("the guide pass that library is built on reads them within the loose bound", async () => {
    const t = setup(); manyVideos(t, 300);
    const { ms, code, said } = await timeGuidePass(t);
    assert.equal(code, 0);
    assert.ok(said.includes("Under way:"), said.slice(0, 3).join(" | "));   // a real pass, not NOT_SET_UP
    assert.ok(ms < 5000, `${ms} ms`);   // CI bound; the 1 s budget is measured by library-timing.js
    t.done();
  });
});

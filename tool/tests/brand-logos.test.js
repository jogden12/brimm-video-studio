// Which logo goes where (Jason, 15 Dec 2026): the circle logos, the monogram and the stamp, are used less. They stay in the kit and
// are not deleted, but are used only sparingly; the wordmark and the stacked wordmark carry the brand. brand.md says so, and every
// project's copy of it with it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const brand = readFileSync(fileURLToPath(new URL("../brand/brand.md", import.meta.url)), "utf8");
const logos = brand.slice(brand.indexOf("## Logos"), brand.indexOf("## Shapes"));

describe("brand.md: the circle logos are used sparingly", () => {
  it("says the monogram and the stamp are used only sparingly, and kept", () => {
    assert.match(logos, /monogram and the stamp[^.\n]*only sparingly/i);
    assert.match(logos, /never deleted|stay in the kit/i);
  });
  it("no longer offers the monogram as the everyday corner mark", () => {
    assert.doesNotMatch(logos, /the monogram as a small mark in a corner;/);
  });
});

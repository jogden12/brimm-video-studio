// The library window's update note (library window design 5.6, L1c Task 24): `library`'s `update` is { ready } from libraryUpdate, true
// only while the build this Mac runs is older than the one upkeep noted, and never on a Mac marked dev or one that runs from a checkout.
// Each test has a home of its own, with upkeep's record written by its own writer.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { libraryUpdate } from "../edit.js";
import { readUpkeep, writeUpkeep } from "../upkeep-record.js";

const INSTALLED = { mode: "installed", version: "1.0.0", build: 5, commit: "0123456789abcdef0123456789abcdef01234567", short: "0123456", feed: "https://updates.example.invalid/appcast.xml", channel: "stable", support: "", broken: false };

/** Runs `fn` with a new home folder whose upkeep record notes build 6 as waiting, and takes the folder away after. */
function withNote(fn) {
  const home = mkdtempSync(join(tmpdir(), "brimm-update-ready-"));
  try {
    assert.equal(writeUpkeep(home, { ...readUpkeep(home), ready: { build: 6, at: "2026-12-05T13:45:00.000Z" } }), true);
    return fn(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

describe("library's update note", () => {
  it("is ready only while the running build is older than the noted one", () => {
    withNote((home) => {
      assert.deepEqual(libraryUpdate({ home, build: INSTALLED, settings: {} }), { ready: true });
      assert.deepEqual(libraryUpdate({ home, build: { ...INSTALLED, build: 6 }, settings: {} }), { ready: false });
      assert.deepEqual(libraryUpdate({ home, build: { ...INSTALLED, build: 7 }, settings: {} }), { ready: false });
    });
  });

  it("is never ready on a dev Mac or a checkout (the Mac Studio)", () => {
    withNote((home) => {
      assert.deepEqual(libraryUpdate({ home, build: INSTALLED, settings: { mode: "dev" } }), { ready: false });
      assert.deepEqual(libraryUpdate({ home, build: { mode: "dev" }, settings: {} }), { ready: false });
    });
  });

  it("with no note, or none that will do, is not ready", () => {
    const home = mkdtempSync(join(tmpdir(), "brimm-update-ready-"));
    try {
      assert.deepEqual(libraryUpdate({ home, build: INSTALLED, settings: {} }), { ready: false });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

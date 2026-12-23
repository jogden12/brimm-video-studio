// This Mac's note of the recordings she deleted from Dropbox, and the mark a record holds of it (plan L4c, Task 1). Each test has a home of its own,
// under the system's temp folder; nothing here touches Dropbox, the real home or a program.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { deletedNote, deletedOnPurpose, forgetDeleted, isOriginalDeleted, noteDeleted, readDeletedNote } from "../deleted-note.js";
import { originalsNote } from "../originals.js";

const ID = "e-20261014-3fa9c1";
const AT = "2026-10-20T15:00:00-05:00";
const EMPTY = { version: 1, videos: {} };
const marked = { id: ID, originalDeleted: { at: AT } };

const home = () => mkdtempSync(join(tmpdir(), "brimm-deleted-note-"));
const done = (h) => rmSync(h, { recursive: true, force: true });
const put = (h, text) => {
  mkdirSync(dirname(deletedNote(h)), { recursive: true });
  writeFileSync(deletedNote(h), text);
};

describe("this Mac's note of the recordings deleted from Dropbox", () => {
  it("is deleted.json beside originals.json", () => {
    const h = home();
    assert.equal(basename(deletedNote(h)), "deleted.json");
    assert.equal(dirname(deletedNote(h)), dirname(originalsNote(h)));
    done(h);
  });

  it("holds what is noted, whole, by the video's id, with no name, and leaves no temporary file", () => {
    const h = home();
    noteDeleted(h, ID, { at: AT, rev: 4 });
    noteDeleted(h, "e-20261015-000001", { at: AT, rev: 2 });
    assert.deepEqual(readDeletedNote(h), { version: 1, videos: { [ID]: { at: AT, rev: 4 }, "e-20261015-000001": { at: AT, rev: 2 } } });
    assert.deepEqual(JSON.parse(readFileSync(deletedNote(h), "utf8")), readDeletedNote(h));
    assert.deepEqual(readdirSync(dirname(deletedNote(h))), ["deleted.json"]);
    // Noted again, the entry is the new one, with `back` only when one is given.
    noteDeleted(h, ID, { at: AT, rev: 5, back: AT });
    assert.deepEqual(readDeletedNote(h).videos[ID], { at: AT, rev: 5, back: AT });
    noteDeleted(h, ID, { at: AT, rev: 6 });
    assert.deepEqual(readDeletedNote(h).videos[ID], { at: AT, rev: 6 });
    done(h);
  });

  it("reads as empty one that is missing, garbled or of another shape, and never throws", () => {
    const h = home();
    assert.deepEqual(readDeletedNote(h), EMPTY);
    for (const text of ["", "{", "null", "[]", "{\"version\":1}", "{\"version\":1,\"videos\":[]}", "{\"version\":1,\"videos\":null}"]) {
      put(h, text);
      assert.deepEqual(readDeletedNote(h), EMPTY, text);
    }
    rmSync(deletedNote(h));
    mkdirSync(deletedNote(h));
    assert.deepEqual(readDeletedNote(h), EMPTY, "a folder in its place");
    done(h);
  });

  it("writes nothing over a note it cannot read, which may name other videos, and says it could not", () => {
    const h = home();
    put(h, "{");
    assert.throws(() => noteDeleted(h, ID, { at: AT, rev: 4 }));
    assert.equal(forgetDeleted(h, ID), false, "it cannot tell that the note no longer names the video");
    assert.equal(readFileSync(deletedNote(h), "utf8"), "{");
    done(h);
  });

  it("throws when the note cannot be written, and forgetting says false, without throwing", () => {
    const h = home();
    noteDeleted(h, ID, { at: AT, rev: 4 });
    chmodSync(dirname(deletedNote(h)), 0o500);
    try {
      assert.throws(() => noteDeleted(h, "e-20261015-000001", { at: AT, rev: 2 }));
      assert.equal(forgetDeleted(h, ID), false);
      assert.equal(forgetDeleted(h, "e-20261015-000001"), true, "the note does not name it, so nothing is written");
    } finally {
      chmodSync(dirname(deletedNote(h)), 0o700);
    }
    assert.deepEqual(Object.keys(readDeletedNote(h).videos), [ID]);
    done(h);
  });

  it("forgets one video and keeps the others, and makes no note to forget from", () => {
    const h = home();
    assert.equal(forgetDeleted(h, ID), true);
    assert.equal(existsSync(deletedNote(h)), false);
    noteDeleted(h, ID, { at: AT, rev: 4 });
    noteDeleted(h, "e-20261015-000001", { at: AT, rev: 2 });
    assert.equal(forgetDeleted(h, ID), true);
    assert.deepEqual(Object.keys(readDeletedNote(h).videos), ["e-20261015-000001"]);
    done(h);
  });
});

describe("the mark", () => {
  it("is originalDeleted with a moment, and nothing else is", () => {
    assert.equal(isOriginalDeleted(marked), true);
    for (const record of [null, undefined, {}, { originalDeleted: null }, { originalDeleted: {} }, { originalDeleted: { at: 5 } }, { originalDeleted: AT }]) assert.equal(isOriginalDeleted(record), false, JSON.stringify(record));
  });

  it("is deleted on purpose by the record alone, by the note alone, and by neither", () => {
    const h = home();
    assert.equal(deletedOnPurpose(h, marked), true, "the record alone");
    assert.equal(deletedOnPurpose(h, { id: ID }), false, "neither");
    noteDeleted(h, ID, { at: AT, rev: 4 });
    assert.equal(deletedOnPurpose(h, { id: ID }), true, "the note alone");
    assert.equal(deletedOnPurpose(h, { id: "e-20261015-000001" }), false, "another video");
    assert.equal(deletedOnPurpose(h, { id: "constructor" }), false);
    // A note given is not read again.
    assert.equal(deletedOnPurpose(h, { id: ID }, EMPTY), false);
    assert.equal(deletedOnPurpose(h, { id: "x" }, { version: 1, videos: { x: { at: AT } } }), true);
    assert.equal(deletedOnPurpose(h, null), false);
    done(h);
  });

  it("is never asked of the record alone by leaving the home out", () => {
    for (const given of [undefined, ""]) assert.throws(() => deletedOnPurpose(given, marked));
  });
});

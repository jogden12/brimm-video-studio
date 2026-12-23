// The note of what Move to Trash… has taken off this Mac (tool/trash-note.js; plan 2026-12-22-library-window-l4b, Task 9): trashed.json beside
// originals.json, by which a video's FILES rows read "In the Trash" and not "Missing".
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { noteTrashed, readTrashNote, trashNoteFile } from "../trash-note.js";
import { originalsNote } from "../originals.js";
import { settingsFile } from "../settings.js";

const EMPTY = { version: 1, videos: {} };
const AT = "2026-12-23T10:00:00-05:00";
const LATER = "2026-12-23T11:00:00-05:00";
const home = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "trash-note-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const write = (at, text) => {
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, text);
};

describe("the note of what is in the Trash", () => {
  it("is beside originals.json", (t) => {
    const at = home(t);
    assert.equal(trashNoteFile(at), join(dirname(settingsFile(at)), "trashed.json"));
    assert.equal(dirname(trashNoteFile(at)), dirname(originalsNote(at)));
  });

  it("is empty when there is none, or it cannot be read, and never throws", (t) => {
    const at = home(t);
    assert.deepEqual(readTrashNote(at), EMPTY);
    for (const text of ["", "{", "null", "[]", "7", '"trash"', "{}", '{"videos":null}', '{"videos":[]}', '{"version":1,"videos":"e-1"}']) {
      write(trashNoteFile(at), text);
      assert.deepEqual(readTrashNote(at), EMPTY, text);
    }
    rmSync(trashNoteFile(at));
    mkdirSync(trashNoteFile(at));
    assert.deepEqual(readTrashNote(at), EMPTY, "a folder where the file would be");
  });

  it("gives only the three roles, each with its time, of each video", (t) => {
    const at = home(t);
    write(trashNoteFile(at), JSON.stringify({ version: 1, videos: { "e-1": { recording: AT, copy: 7, words: "", rough: AT, name: "ZZCLIENTZZ" }, "e-2": null, "e-3": "x", "e-4": {} } }));
    assert.deepEqual(readTrashNote(at), { version: 1, videos: { "e-1": { recording: AT } } });
  });

  it("notes a video's roles with their time, keeping what it held, written whole", (t) => {
    const at = home(t);
    noteTrashed(at, "e-1", ["recording", "copy"], AT);
    noteTrashed(at, "e-2", ["words"], AT);
    noteTrashed(at, "e-1", ["words", "copy"], LATER);
    const wanted = { version: 1, videos: { "e-1": { recording: AT, copy: LATER, words: LATER }, "e-2": { words: AT } } };
    assert.deepEqual(readTrashNote(at), wanted);
    assert.deepEqual(JSON.parse(readFileSync(trashNoteFile(at), "utf8")), wanted);
    assert.deepEqual(readdirSync(dirname(trashNoteFile(at))), ["trashed.json"], "no half-written file is left");
  });

  it("notes no role it does not know, and nothing where there is none to note", (t) => {
    const at = home(t);
    noteTrashed(at, "e-1", ["rough"], AT);
    noteTrashed(at, "e-1", [], AT);
    assert.throws(() => readFileSync(trashNoteFile(at)), { code: "ENOENT" }, "nothing is written");
    noteTrashed(at, "e-1", ["rough", "recording"], AT);
    assert.deepEqual(readTrashNote(at).videos, { "e-1": { recording: AT } });
  });

  it("starts again from a note that cannot be read", (t) => {
    const at = home(t);
    write(trashNoteFile(at), "{");
    noteTrashed(at, "e-1", ["recording"], AT);
    assert.deepEqual(readTrashNote(at), { version: 1, videos: { "e-1": { recording: AT } } });
  });

  it("throws when it cannot be written, and leaves the note as it was", (t) => {
    const at = home(t);
    noteTrashed(at, "e-1", ["recording"], AT);
    const before = readFileSync(trashNoteFile(at), "utf8");
    const folder = dirname(trashNoteFile(at));
    chmodSync(folder, 0o500);
    try {
      assert.throws(() => noteTrashed(at, "e-2", ["copy"], AT));
    } finally {
      chmodSync(folder, 0o700);
    }
    assert.equal(readFileSync(trashNoteFile(at), "utf8"), before);
    assert.deepEqual(readdirSync(folder), ["trashed.json"]);
  });
});

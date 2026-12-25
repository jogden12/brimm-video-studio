// Studio's record of its own notes in a Reel Kit project (reel-kit-worker.js ownFile, `<slug>.own.json`) as a restart of the Mac leaves
// it. macOS gives a disk its device number when it mounts it, so after a restart a note can report another number than the record holds
// for it, though nothing of the file has changed: the same inode, size, change time and bytes. Measured on the Mac Studio on 25 Dec
// 2026: 16777229 before the restart of 22 Dec, 16777231 since. No test can restart a Mac, so the number in the record is changed here
// instead, which is the same to the code that reads it. Not a test itself: tests/reel-kit-app.test.js and
// tests/reel-kit-worker.test.js import it (the second also mounts a disk image twice, which gives a real change of the number).
import { readFileSync, writeFileSync } from "node:fs";
import { ownFile } from "../reel-kit-worker.js";

/** Change the record of the edit `slug` in the home `home` so that every note in it is recorded on another device number than its file
    reports now, one number for them all, as a restart leaves it. Nothing else of the record is changed. Gives the paths of its notes. */
export function ownAfterRestart(home, slug) {
  const file = ownFile(home, slug);
  const record = JSON.parse(readFileSync(file, "utf8"));
  for (const note of record.files) note.dev += 2;
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
  return record.files.map((note) => note.path);
}

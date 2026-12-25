// The registry of staged pages (storyboard-opening.js) as a restart of the Mac leaves it. macOS gives a volume its device number when
// it mounts it, so after a restart a staged file can report another number than the registry holds for it, though nothing of the file
// has changed: the same inode, the same size, the same bytes. Measured on the Mac Studio on 25 Dec 2026: every file of the four pages
// staged on 4-9 Dec was recorded with 16777229 and reported 16777231 since the restart of 22 Dec. No test can restart a Mac, so the
// number in the record is changed here instead, which is the same to the code that reads it.
import { readFileSync, writeFileSync } from "node:fs";
import { registryFile } from "../storyboard-opening.js";

/** Change the registry of the home `home` so that every staged file is recorded on another device number than it reports now: one
    number for them all, as a restart leaves it, or with `each` a different number for every file. Nothing else of the registry is
    changed. Gives the registry's text as it is then. */
export function afterRestart(home, { each = false } = {}) {
  const registry = JSON.parse(readFileSync(registryFile(home), "utf8"));
  let n = 0;
  for (const page of registry.pages) {
    for (const f of page.files) f.dev = String(BigInt(f.dev) + 2n + (each ? BigInt(n++) : 0n));
  }
  const text = `${JSON.stringify(registry, null, 2)}\n`;
  writeFileSync(registryFile(home), text);
  return text;
}

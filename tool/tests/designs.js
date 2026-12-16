// The design a test's project is made from when the test is not about the design (spec 2026-12-15-style-from-design-file-design): the
// copy built into Studio, as design-store.js currentDesign gives it on a Mac that reaches no design file and keeps no copy of one. A project
// made from it has the brand's version 2.0 as Studio carried it before the design file: the same page and the same fonts. And the design
// file itself, where a test world's Dropbox holds it, as each Mac's does.
import * as fs from "node:fs";
import { dirname } from "node:path";
import { currentDesign } from "../design-store.js";
import { designFileOf } from "../settings.js";

/** A read of a file that is not there. */
const gone = (path) => {
  throw Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: "ENOENT" });
};
/** A Mac's disk with nothing on it, for currentDesign: every file it reads is not there. */
const NOTHING = { constants: fs.constants, openSync: gone, readFileSync: gone };

/** The copy built into Studio, as currentDesign gives it: `source` "built-in", and the line that says the file cannot be reached. */
export const BUILT_IN_DESIGN = currentDesign({ settings: { root: "/nowhere/BRIMM Video" }, home: "/nowhere", fs: NOTHING });

/** DESIGN-2026.md as the fixture holds it (the same bytes as the copy built into Studio). */
export const DESIGN_FIXTURE = new URL("./fixtures/design/DESIGN-2026.md", import.meta.url);

/** Put the design file where the settings find it by default (settings.js designFileOf): beside a test world's `root`, BRIMM Video, in
    BRIMM Marketing Assets, as The BRIMM DB holds it in Dropbox. A project made in that world takes its style from the file, and nothing is
    said of it. `text` is the fixture's unless a test gives its own. Gives the file's path. */
export function putDesign(root, text = fs.readFileSync(DESIGN_FIXTURE)) {
  const file = designFileOf({ root });
  fs.mkdirSync(dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

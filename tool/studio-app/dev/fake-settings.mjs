// A stand-in for settings.js, beside the stand-in library (dev/fake-library.mjs), for looking at the library window by hand (plan
// Task 18). A --fake-engine build copies it to tool/settings.js, so it imports only node's own modules. The window learns where Studio
// runs from on the development Mac by its own copy's `settings.js show` (design section 8, "The checkout on the Mac Studio"). In the
// library's dev scenario (<TMPDIR>/brimm-fake-engine/library/scenario holds "dev") `show` prints only that line, in settings.js's words,
// naming the stand-in's own Studio folder, so a window that runs edit.js from there runs the stand-in library again; in any other it
// prints nothing. Any other command prints nothing and ends with 2. It writes nothing.
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The folder above the stand-in's own: Studio's folder in a --fake-engine build, which holds tool/edit.js, the stand-in library. */
const STUDIO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Whether the library's scenario is the development Mac. */
function devScenario() {
  try {
    return readFileSync(join(tmpdir(), "brimm-fake-engine", "library", "scenario"), "utf8").trim() === "dev";
  } catch {
    return false;
  }
}

const argv = process.argv.slice(2);
if (argv.length === 1 && argv[0] === "show") {
  if (devScenario()) process.stdout.write(`  BRIMM Video Studio, run from:  ${STUDIO}\n`);
} else {
  process.exitCode = 2;
}

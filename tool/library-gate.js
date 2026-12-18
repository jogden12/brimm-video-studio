// The library's gate (spec 2026-12-16-library-window-design 5.1), in a leaf of its own so that the library (library.js re-exports both),
// originals.js and posters.js all ask one rule, and none of the last two reaches library.js: library.js → app.js → unedited.js → filing.js
// → posters.js would make a cycle that runs library.js's top level early. Moved here as they were (plan 2026-12-18-library-window-l3, Task 0).
// It imports only episode.js and gate.js.
import { kindOf } from "./episode.js";
import { gated } from "./gate.js";

/** Whether a record is of a client or group session, its mark cleared or not: of kind "session", or carrying a session's mark. A cleared one
    is written of the kind the video really is (edit.js kind --clear-session; never "session", CLEAR_BY_KIND), so only its mark says it was a
    session; edit.js writes a mark on a session alone. */
export const isSessionRecord = (record) => record !== null && typeof record === "object" && (kindOf(record) === "session" || (record.session !== null && typeof record.session === "object" && !Array.isArray(record.session)));

/** Whether the library treats a record as gated (5.1), a wider rule than gate.js `gated`: a session, its mark cleared or not (isSessionRecord);
    a video not yet answered or left alone (gate.js gated); a footage part (`part`); a version held beside a session (`held`). A gated row shows
    its label, a plain tile, no picture, no Show in Finder and no HYPERFRAMES or REEL KIT section. A plan is not gated. */
export const isLibraryGated = (record, { held = false, part = false } = {}) => gated(record) || isSessionRecord(record) || Boolean(held) || Boolean(part);

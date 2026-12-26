// A drop file's key (spec 2026-12-16-library-window-design, 5.2), in a leaf of its own so that the library (library.js re-exports it), the
// import and add.js all key a file by one rule, and duplicates.js can take it without reaching library.js. It imports only node:crypto.
import { createHash } from "node:crypto";

/** A drop file's key (5.2): 12 hex characters of the sha256 of its device and inode, "<dev>:<ino>". It names nothing, and stays the same
    for the same file while it grows and when it is renamed. It does not stay the same across a restart, which can give a disk another device
    number, so nothing kept on disk is matched by it alone (duplicates.js markOf). */
export const dropKey = ({ dev, ino }) => createHash("sha256").update(`${dev}:${ino}`).digest("hex").slice(0, 12);

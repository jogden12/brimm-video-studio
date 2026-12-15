// The made-up toolchain folders the tests of toolchainHolds and of `behind`'s check of the toolchain share (toolchain.test.js,
// behind-toolchain.test.js): a home of the test's own, with the folder of the pinned command line in it as the installer leaves it,
// changed as a test says. Nothing here touches a real home or runs a program; the program in it is a line of text.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PIN, cliPath, lockDir, toolchainDir } from "../hyperframes.js";

/** An integrity string that is shaped as one and is not the pin's. */
export const OTHER_INTEGRITY = `sha512-${"A".repeat(86)}==`;

/** Studio's own lock file for the pinned version (tool/hyperframes-lock), as its text. */
export const STUDIO_LOCK = readFileSync(join(lockDir(PIN.version), "package-lock.json"), "utf8");

/** Studio's own lock file with the integrity string of the command line itself changed: "" takes it out. */
const lockWith = (integrity) => {
  const lock = JSON.parse(STUDIO_LOCK);
  if (integrity) lock.packages["node_modules/hyperframes"].integrity = integrity;
  else delete lock.packages["node_modules/hyperframes"].integrity;
  return `${JSON.stringify(lock, null, 2)}\n`;
};

/** Put the toolchain folder of the pin into `home`, as the installer leaves it, changed by `over`: `version` (null for no
    package.json), `integrity` ("" for a lock file that has none, null for no lock file; another makes Studio's lock file with it in
    place of the pin's), `lock` (the lock file's whole text, which wins over `integrity`, null for none) and `program` (false for no
    program). With neither changed, the lock file is Studio's own, byte for byte, as npm ci leaves it. */
export function putToolchain(home, over = {}) {
  const { version = PIN.version, integrity = PIN.integrity, lock, program = true } = over;
  const dir = toolchainDir(home);
  const put = (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  if (version !== null) put(join(dir, "node_modules", "hyperframes", "package.json"), JSON.stringify({ name: "hyperframes", version }));
  const lockText = lock !== undefined ? lock : integrity === null ? null : integrity === PIN.integrity ? STUDIO_LOCK : lockWith(integrity);
  if (lockText !== null) put(join(dir, "package-lock.json"), lockText);
  if (program) put(cliPath(home), "// the pinned program\n");
  return dir;
}

/** A home of the test's own with the toolchain folder of the pin in it, changed by `over` (putToolchain). Gives { home, dir, done }. */
export function toolchainIn(over = {}) {
  const home = mkdtempSync(join(tmpdir(), "brimm-toolchain-"));
  const dir = putToolchain(home, over);
  return { home, dir, done: () => rmSync(home, { recursive: true, force: true }) };
}

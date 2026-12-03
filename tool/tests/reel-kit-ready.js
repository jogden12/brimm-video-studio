// What makes a made-up Mac's Reel Kit ready to run a job (reel-kit-install.js reelKitReady), as a whole install leaves it: the pin's
// kit with its new.py, Reel Kit's Python, `.setup-version` of the pin's version, the venv's `reel-kit.pth` naming the kit's pipeline, and
// the npx in its tools/bin, which asks Studio for HyperFrames inside a worker (a worker is not started without it: reel-kit.js npxAsks).
// A test that makes its own kit and Python calls this after.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PIN, binDir, hfCli, kitDir, npxShim, reelKitHome } from "../reel-kit.js";
import { freshClaudeTmp } from "../reel-kit-worker.js";

export function markReady(home) {
  mkdirSync(join(kitDir(home), "pipeline"), { recursive: true });
  writeFileSync(join(kitDir(home), "pipeline", "new.py"), "# made up\n", { flag: "a" });
  const rkh = reelKitHome(home);
  mkdirSync(rkh, { recursive: true });
  writeFileSync(join(rkh, ".setup-version"), `${PIN.version}\n`);
  const site = join(rkh, ".venv", "lib", `python${PIN.python.split(".").slice(0, 2).join(".")}`, "site-packages");
  mkdirSync(site, { recursive: true });
  writeFileSync(join(site, "reel-kit.pth"), `${join(kitDir(home), "pipeline")}\n`);
  const npx = join(binDir(home), "npx");
  if (!existsSync(npx)) {
    mkdirSync(binDir(home), { recursive: true });
    writeFileSync(npx, npxShim({ node: process.execPath, cli: hfCli(home), version: PIN.hyperframes.version }));
    chmodSync(npx, 0o755);
  }
}

const SANDBOX = fileURLToPath(new URL("./stand-ins/sandbox-exec.mjs", import.meta.url));

/** The stand-in for macOS's sandbox-exec (tests/stand-ins/sandbox-exec.mjs) in a made-up home: a small script that runs it, writing down
    each run in the home's sandbox-exec.log, as tests/reel-kit-worker.test.js does. Its path is what a test gives as `sandboxExec`
    (ctx.deps.reelKit on the commands path), so that no test runs the real one. */
export function standInSandbox(home) {
  const program = join(home, "sandbox-exec");
  if (!existsSync(program)) {
    mkdirSync(home, { recursive: true });
    writeFileSync(program, `#!/bin/sh\nSANDBOX_EXEC_LOG='${join(home, "sandbox-exec.log")}' exec '${process.execPath}' '${SANDBOX}' "$@"\n`);
    chmodSync(program, 0o755);
  }
  return program;
}

/** A stand-in for where a job makes the worker's short folder for Claude Code's temp files (reel-kit-worker.js freshClaudeTmp), given as
    `claudeTmp` in runJob's deps (ctx.deps.reelKit on the commands path): made by freshClaudeTmp itself, but in a folder of the made-up
    home in place of the Mac's own temp folder (settings.js factsOf: /private/tmp), which no test writes in. A test's folder is longer
    than the Mac's, so what it makes is not held to the bytes Claude Code keeps (CLAUDE_TMP_MOST): the tests of that limit give none. */
export const standInClaudeTmp = (home) => (facts) => {
  const tmp = join(home, "cc");
  mkdirSync(tmp, { recursive: true });
  return freshClaudeTmp({ tmp, uid: facts.uid }, Infinity);
};

/** A stand-in for Reel Kit's own HyperFrames program, where an install puts it (reel-kit.js hfCli), for the final render's tests: no
    test runs the real one. It is run as Studio's broker runs it, `<node> <it> <words…>` under the stand-in sandbox, and writes each run
    to `<home>/hyperframes.log` (its words, the folder it was run in, its whole environment). `check` prints a line and ends 0; `render
    … -o <file>` writes "A MADE-UP RENDER" to that file, from the folder it was run in, and ends 0; anything else ends 2. With
    `<home>/hf-wait` there, a render writes its pid to `<home>/hf.pid` and stays until it is killed (SIGTERM ignored). */
export function standInReelKitHf(home) {
  const cli = hfCli(home);
  mkdirSync(dirname(cli), { recursive: true });
  writeFileSync(cli, `import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const home = ${JSON.stringify(home)};
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(home, "hyperframes.log"))}, JSON.stringify({ args, cwd: process.cwd(), env: process.env }) + "\\n");
if (args[0] === "check") {
  process.stdout.write("9 layout samples\\n");
} else if (args[0] === "render" && args.includes("-o")) {
  if (existsSync(${JSON.stringify(join(home, "hf-wait"))})) {
    writeFileSync(${JSON.stringify(join(home, "hf.pid"))}, String(process.pid));
    process.on("SIGTERM", () => {});
    setInterval(() => {}, 1000);
  } else writeFileSync(resolve(args[args.indexOf("-o") + 1]), "A MADE-UP RENDER");
} else {
  process.stderr.write("the stand-in HyperFrames does not do that\\n");
  process.exit(2);
}
`);
  return cli;
}

// What makes a made-up Mac's Reel Kit ready to run a job (reel-kit-install.js reelKitReady), as a whole install leaves it: the pin's
// kit with its new.py, Reel Kit's Python, `.setup-version` of the pin's version, the venv's `reel-kit.pth` naming the kit's pipeline, and
// the npx in its tools/bin, which asks Studio for HyperFrames inside a worker (a worker is not started without it: reel-kit.js npxAsks).
// A test that makes its own kit and Python calls this after.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PIN, binDir, hfCli, kitDir, npxShim, reelKitHome } from "../reel-kit.js";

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

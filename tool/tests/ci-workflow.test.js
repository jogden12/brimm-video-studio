// GitHub's tests run on Linux and, since Jason's decision of 15 Dec 2026, on a Mac too, so a test that passes only on the
// Mac Studio, or only on Linux, shows up before it is merged. The repo is public, so the Mac runner costs nothing.
import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";

const WORKFLOW = new URL("../../.github/workflows/tests.yml", import.meta.url);

// Each job under `jobs:` as its own block of text, by name. No YAML package: the file is small and its shape is ours.
function jobs(text) {
  const body = text.split(/^jobs:\s*$/m)[1] || "";
  const out = {};
  let name = null;
  for (const line of body.split("\n")) {
    const m = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
    if (m) { name = m[1]; out[name] = ""; continue; }
    if (name) out[name] += line + "\n";
  }
  return out;
}

describe("GitHub's tests workflow", () => {
  const all = jobs(fs.readFileSync(WORKFLOW, "utf8"));
  const on = (runner) => Object.values(all).find((j) => new RegExp(`runs-on:\\s*${runner}\\s*$`, "m").test(j));

  it("keeps the Linux job, with its 5-minute limit", () => {
    const linux = on("ubuntu-latest");
    assert.ok(linux, "no job runs on ubuntu-latest");
    assert.match(linux, /timeout-minutes:\s*5\s*$/m);
  });

  it("runs the same tests on a Mac, with Node 22 or later and a 30-minute limit", () => {
    const mac = on("macos-latest");
    assert.ok(mac, "no job runs on macos-latest");
    assert.match(mac, /timeout-minutes:\s*30\s*$/m);
    const node = mac.match(/node-version:\s*(\d+)/);
    assert.ok(node && Number(node[1]) >= 22, "the Mac job's Node is not 22 or later");
    assert.match(mac, /run:\s*node --test\s*$/m);
    assert.match(mac, /working-directory:\s*tool\s*$/m);
  });
});

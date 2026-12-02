// Reel Kit's pin and where Reel Kit lives on a Mac (reel-kit.js; spec 2026-11-23 Reel Kit in Studio, sections 1 and 2; plan Task 1).
// The module only reads: its own pin file, and the folders folderFingerprint is given. The folders here are made up, in a temp
// folder; the real pin's values were read from the 1.2.0 download and the registries (by-hand check RK1), not here.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PIN, pinFrom, kitDir, reelKitHome, binDir, venvPython, hfDir, hfCli, cutoutHome, cutoutLayout, REQUIRED_PATHS, folderFingerprint } from "../reel-kit.js";
import { PIN as HF_PIN } from "../hyperframes.js";

const hex = (c) => c.repeat(64);
/** A pin of the right shape, with made-up values. */
const good = () => ({
  version: "1.2.0",
  fingerprint: `sha256-${hex("a")}`,
  required: ["SKILL.md", "VERSION", "pipeline/", "setup/", "kit/", "fx/LIBRARY.md", "cards/LIBRARY.md"],
  license: "LICENSE",
  hyperframes: { version: "0.8.139", integrity: `sha512-${"A".repeat(86)}==` },
  gsap: { version: "3.15.0", url: "https://cdn.example/gsap.min.js", sha256: hex("b") },
  uv: { version: "0.12.8", url: "https://example/uv.tar.gz", sha256: hex("c") },
  python: "3.12.9",
  locks: { main: { file: "reel-kit/requirements-1.2.0.lock", sha256: hex("0") }, mp: { file: "reel-kit/requirements-mp-1.2.0.lock", sha256: hex("0") } },
  models: [{ name: "m.onnx", bytes: 10, sources: [{ url: "https://example/m.onnx", sha256: hex("d") }, { url: "https://example/m1.onnx", sha256: hex("8") }] }],
  whisper: { repo: "Systran/faster-whisper-medium", revision: "1".repeat(40), files: [{ path: "model.bin", sha256: hex("e") }] },
  ffmpeg: { version: "9.0.2", ffmpeg: { url: "https://example/ffmpeg.zip", sha256: hex("f") }, ffprobe: { url: "https://example/ffprobe.zip", sha256: hex("9") } },
  cutout: {
    model: { name: "u2net_human_seg.onnx", bytes: 10, url: "https://example/u2net_human_seg.onnx", sha256: hex("7") },
    packages: [
      { name: "onnxruntime-node", version: "1.21.1", bytes: 20, url: "https://example/onnxruntime-node-1.21.1.tgz", sha256: hex("6") },
      { name: "onnxruntime-common", version: "1.21.1", bytes: 30, url: "https://example/onnxruntime-common-1.21.1.tgz", sha256: hex("5") }
    ]
  },
});
const refused = (pin, why) => assert.throws(() => pinFrom(JSON.stringify(pin)), /reel-kit\.pin\.json/, why ?? JSON.stringify(pin));

const scratch = mkdtempSync(join(tmpdir(), "reel-kit-pin-"));
after(() => rmSync(scratch, { recursive: true, force: true }));
let made = 0;
/** A made-up folder holding `files` ({ relative path: text }), written in the order given. */
function folder(files) {
  const dir = join(scratch, `f${made++}`);
  mkdirSync(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

describe("the pin", () => {
  it("takes a pin of the right shape, frozen all the way down", () => {
    const pin = pinFrom(JSON.stringify(good()));
    assert.deepEqual(pin, good());
    assert.ok(Object.isFrozen(pin) && Object.isFrozen(pin.models[0]) && Object.isFrozen(pin.models[0].sources[1]) && Object.isFrozen(pin.locks.main) && Object.isFrozen(pin.required));
  });

  it("refuses a pin whose version is not x.y.z or whose fingerprint is not sha256-<64 hex>", () => {
    for (const version of ["latest", "1.2", "../../x", "1.2.0 ", 120, ""]) refused({ ...good(), version });
    for (const fingerprint of [hex("a"), `sha256-${"a".repeat(63)}`, `sha256-${hex("A")}`, `sha512-${hex("a")}`, `sha256-${hex("a")}\n`, null]) refused({ ...good(), fingerprint });
    for (const bad of [null, [], "1.2.0", 5]) refused(bad);
    assert.throws(() => pinFrom("{"), SyntaxError);
  });

  it("refuses a pin missing any of the keys above, or any model without a source with a url and sha256", () => {
    for (const key of Object.keys(good())) {
      const pin = good();
      delete pin[key];
      refused(pin, `without ${key}`);
    }
    const withModel = (change) => ({ ...good(), models: [{ ...good().models[0], ...change }] });
    for (const change of [{ name: "../m" }, { name: "" }, { bytes: 0 }, { bytes: 1.5 }, { sources: undefined }, { sources: [] }, { sources: "https://example/m" }]) refused(withModel(change));
    const withSource = (change) => withModel({ sources: [good().models[0].sources[0], { ...good().models[0].sources[1], ...change }] });
    for (const change of [{ url: undefined }, { sha256: undefined }, { sha256: "abc" }, { sha256: hex("D") }, { url: "http://example/m" }, { url: "" }]) refused(withSource(change));
    refused(withModel({ url: "https://example/m.onnx", sha256: hex("d"), sources: undefined }), "the old one-url shape");
    for (const license of ["", "/LICENSE", "../LICENSE", "a/LICENSE", "LICENSE/", 5]) refused({ ...good(), license });
    refused({ ...good(), models: [] });
    const at = (key, value) => ({ ...good(), [key]: value });
    refused(at("required", []));
    refused(at("required", ["/abs"]));
    refused(at("required", ["a/../b"]));
    refused(at("hyperframes", { version: "0.8.139", integrity: "sha512-abc" }));
    refused(at("hyperframes", { integrity: good().hyperframes.integrity }));
    refused(at("gsap", { ...good().gsap, sha256: undefined }));
    refused(at("uv", { ...good().uv, url: undefined }));
    refused(at("python", "3.12"));
    refused(at("python", "3.13.1"));
    refused(at("locks", { main: good().locks.main }));
    refused(at("locks", { ...good().locks, mp: { file: "/abs.lock", sha256: hex("0") } }));
    refused(at("locks", { ...good().locks, mp: { file: "x.lock", sha256: "0" } }));
    refused(at("whisper", { ...good().whisper, revision: "main" }));
    refused(at("whisper", { ...good().whisper, files: [] }));
    refused(at("whisper", { ...good().whisper, files: [{ path: "model.bin" }] }));
    refused(at("whisper", { ...good().whisper, repo: "../x" }));
    refused(at("ffmpeg", { ...good().ffmpeg, ffprobe: undefined }));
    refused(at("ffmpeg", { ...good().ffmpeg, ffmpeg: { url: "https://example/ffmpeg.zip" } }));
  });

  it("refuses a cutout that is not one model and onnxruntime-node's packages, each by https and SHA-256", () => {
    const withCutout = (change) => ({ ...good(), cutout: { ...good().cutout, ...change } });
    const model = good().cutout.model;
    for (const change of [{ name: "../m.onnx" }, { name: "a/m.onnx" }, { name: "" }, { bytes: 0 }, { bytes: 1.5 }, { url: "http://example/m.onnx" }, { url: undefined }, { sha256: "abc" }, { sha256: hex("A") }]) {
      refused(withCutout({ model: { ...model, ...change } }), JSON.stringify(change));
    }
    refused(withCutout({ model: undefined }));
    const [node, common] = good().cutout.packages;
    for (const packages of [[], undefined, "onnxruntime-node", [common], [node, node], [{ ...node, version: "latest" }, common], [{ ...node, name: "@scope/onnxruntime-node" }, common],
      [node, { ...common, name: "../x" }], [node, { ...common, sha256: undefined }], [node, { ...common, url: "http://example/c.tgz" }],
      [node, { ...common, bytes: undefined }], [node, { ...common, bytes: 0 }], [{ ...node, bytes: 2.5 }, common]]) {
      refused(withCutout({ packages }), JSON.stringify(packages));
    }
  });

  it("holds Reel Kit 1.2.0, its four models with every source models.py lists, its licence and the files it relies on", () => {
    assert.equal(PIN.version, "1.2.0");
    assert.deepEqual(PIN.models.map((m) => m.name), ["depth_anything_v2_small.onnx", "face_landmarker.task", "hand_landmarker.task", "pose_landmarker_full.task"]);
    assert.deepEqual(PIN.models.map((m) => m.sources.length), [1, 1, 1, 2]);
    assert.deepEqual(PIN.models[3].sources.map((s) => s.url.split("/").at(-2)), ["latest", "1"]);
    assert.deepEqual(REQUIRED_PATHS, ["SKILL.md", "VERSION", "pipeline/", "setup/", "kit/", "fx/LIBRARY.md", "cards/LIBRARY.md"]);
    assert.equal(PIN.license, "LICENSE");
    assert.equal(REQUIRED_PATHS, PIN.required);
    assert.deepEqual([PIN.gsap.version, PIN.uv.version, PIN.ffmpeg.version, PIN.whisper.repo], ["3.15.0", "0.12.8", "9.0.2", "Systran/faster-whisper-medium"]);
    assert.match(PIN.python, /^3\.12\.\d+$/);
  });

  it("holds the cutout HyperFrames 0.8.139 runs: rembg's u2net_human_seg model and onnxruntime-node 1.21.1 from npm, each by SHA-256", () => {
    // Read on 2026-12-02 from HyperFrames 0.8.139's own code (background-removal/manager.ts, utils/optionalPackages.ts), and hashed from
    // the copies already on the Mac Studio: the model's MD5 is rembg's own pin of it, and each tarball's SHA-512 is npm's integrity.
    assert.deepEqual(PIN.cutout.model, {
      name: "u2net_human_seg.onnx", bytes: 175997641, url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_human_seg.onnx",
      sha256: "01eb6a29a5c4d8edb30b56adad9bb3a2a0535338e480724a213e0acfd2d1c73c"
    });
    assert.deepEqual(PIN.cutout.packages, [
      { name: "onnxruntime-node", version: "1.21.1", bytes: 80031905, url: "https://registry.npmjs.org/onnxruntime-node/-/onnxruntime-node-1.21.1.tgz", sha256: "94c8c061f889e88894888666af226d92e7d3f84593c30b98bf881b6404d99a17" },
      { name: "onnxruntime-common", version: "1.21.1", bytes: 64246, url: "https://registry.npmjs.org/onnxruntime-common/-/onnxruntime-common-1.21.1.tgz", sha256: "c0872a95e5058e854cfa22579bb8c8bfa3054918553514069b7fb7a978070527" }
    ]);
  });

  it("names no local path or Dropbox folder in the committed pin", () => {
    const text = readFileSync(new URL("../reel-kit.pin.json", import.meta.url), "utf8");
    assert.doesNotMatch(text, /\/Users\/|Dropbox|CloudStorage|~\//);
  });

  it("pins Reel Kit's own HyperFrames, not Studio's", () => assert.notEqual(PIN.hyperframes.version, HF_PIN.version));
});

describe("where Reel Kit lives", () => {
  it("keeps the toolchain and REEL_KIT_HOME in BRIMM Video Work, never ~/reel-kit", () => {
    assert.equal(kitDir("/h"), "/h/BRIMM Video Work/.toolchain/reel-kit-1.2.0");
    assert.equal(kitDir("/h", "1.3.0"), "/h/BRIMM Video Work/.toolchain/reel-kit-1.3.0");
    assert.equal(reelKitHome("/h"), "/h/BRIMM Video Work/.reel-kit");
    assert.equal(binDir("/h"), "/h/BRIMM Video Work/.reel-kit/tools/bin");
    assert.equal(venvPython("/h"), "/h/BRIMM Video Work/.reel-kit/.venv/bin/python");
    assert.equal(hfDir("/h"), "/h/BRIMM Video Work/.toolchain/hyperframes-0.8.139");
    assert.equal(hfCli("/h"), "/h/BRIMM Video Work/.toolchain/hyperframes-0.8.139/node_modules/hyperframes/bin/hyperframes.mjs");
    assert.equal(cutoutHome("/h"), "/h/BRIMM Video Work/.reel-kit/tools/cutout");
  });
});

describe("where the cutout lives", () => {
  it("lays the model and onnxruntime-node out under a folder as HyperFrames 0.8.139 looks for them under a home", () => {
    // HyperFrames has no other way to be told: MODELS_DIR is ~/.cache/hyperframes/background-removal/models, and an optional package
    // is ~/.cache/hyperframes/optional/<name>@<version>/node_modules/<name> (its version HyperFrames' own pin, 1.21.1).
    assert.deepEqual(cutoutLayout("/c"), {
      model: "/c/.cache/hyperframes/background-removal/models/u2net_human_seg.onnx",
      runtime: "/c/.cache/hyperframes/optional/onnxruntime-node@1.21.1",
      modules: "/c/.cache/hyperframes/optional/onnxruntime-node@1.21.1/node_modules"
    });
    const pin = pinFrom(JSON.stringify(good()));
    assert.equal(cutoutLayout("/c", { ...pin, cutout: { ...pin.cutout, packages: [pin.cutout.packages[1], { ...pin.cutout.packages[0], version: "1.22.0" }] } }).runtime, "/c/.cache/hyperframes/optional/onnxruntime-node@1.22.0");
  });
});

describe("the folder's fingerprint", () => {
  const files = { "SKILL.md": "skill", "VERSION": "1.2.0\n", "pipeline/common.py": "x = 1\n", "fx/a/b.html": "<b>", "Zeta.txt": "z", "é.txt": "e" };

  it("is sha256- and the SHA-256 of the sorted manifest", async () => {
    const { createHash } = await import("node:crypto");
    const sha = (text) => createHash("sha256").update(text).digest("hex");
    const one = folder({ "b.txt": "B", "a/c.txt": "C" });
    const manifest = `${sha("C")}  a/c.txt\n${sha("B")}  b.txt\n`;
    assert.equal(folderFingerprint(one), `sha256-${sha(manifest)}`);
  });

  it("gives the same fingerprint whatever order the files were written in", () => {
    const forward = folder(files);
    const backward = folder(Object.fromEntries(Object.entries(files).reverse()));
    assert.match(folderFingerprint(forward), /^sha256-[0-9a-f]{64}$/);
    assert.equal(folderFingerprint(forward), folderFingerprint(backward));
  });

  it("reads a name the same whether it was written composed or decomposed", () => {
    assert.equal(folderFingerprint(folder({ "café.txt": "x" })), folderFingerprint(folder({ "café.txt": "x" })));
  });

  it("leaves out .DS_Store and ._ files, and counts every other file", () => {
    const plain = folderFingerprint(folder(files));
    assert.equal(folderFingerprint(folder({ ...files, ".DS_Store": "junk", "fx/.DS_Store": "junk", "._SKILL.md": "fork", "fx/a/._b.html": "fork" })), plain);
    assert.notEqual(folderFingerprint(folder({ ...files, ".hidden": "" })), plain);
    assert.notEqual(folderFingerprint(folder({ ...files, "empty.txt": "" })), plain);
    const less = { ...files };
    delete less["fx/a/b.html"];
    assert.notEqual(folderFingerprint(folder(less)), plain);
  });

  it("changes the fingerprint when one byte of one file changes", () => {
    assert.notEqual(folderFingerprint(folder(files)), folderFingerprint(folder({ ...files, "pipeline/common.py": "x = 2\n" })));
  });

  it("changes the fingerprint when a file moves", () => {
    const moved = { ...files, "fx/b.html": files["fx/a/b.html"] };
    delete moved["fx/a/b.html"];
    assert.notEqual(folderFingerprint(folder(files)), folderFingerprint(folder(moved)));
  });

  it("refuses a folder with a link in it", () => {
    const toFile = folder(files);
    symlinkSync(join(toFile, "SKILL.md"), join(toFile, "fx", "link.md"));
    assert.throws(() => folderFingerprint(toFile), /link/);
    const toFolder = folder(files);
    symlinkSync(join(toFolder, "fx"), join(toFolder, "pipeline", "fx"));
    assert.throws(() => folderFingerprint(toFolder), /link/);
    const dangling = folder(files);
    symlinkSync(join(dangling, "nowhere"), join(dangling, "gone"));
    assert.throws(() => folderFingerprint(dangling), /link/);
  });

  it("says by its code, not its words, whether it was refused for a link or for something that is not a file or a folder", async () => {
    const { LINK_INSIDE, ODD_INSIDE } = await import("../reel-kit.js");
    assert.ok(LINK_INSIDE && ODD_INSIDE && LINK_INSIDE !== ODD_INSIDE);
    const linked = folder(files);
    symlinkSync(join(linked, "SKILL.md"), join(linked, "fx", "link.md"));
    assert.throws(() => folderFingerprint(linked), (e) => e.code === LINK_INSIDE);
    // A socket stands for anything that is neither a file nor a folder (a pipe too), made with node alone.
    const socketed = folder(files);
    const { createServer } = await import("node:net");
    const server = createServer();
    await new Promise((done) => server.listen(join(socketed, "fx", "s"), done));
    try {
      assert.throws(() => folderFingerprint(socketed), (e) => e.code === ODD_INSIDE);
    } finally {
      await new Promise((done) => server.close(done));
    }
  });
});

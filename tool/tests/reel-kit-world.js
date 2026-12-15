// A made-up Mac's world for the tests of Reel Kit's install (reel-kit-install.js runInstall, and quietStep, which sets it up one
// stage a call with nobody there). Not a test itself: tests/reel-kit-install.test.js and tests/reel-kit-quiet.test.js import it.
// Nothing real is run or fetched: every program is a stand-in (uv is tests/stand-ins/uv.mjs; npm, tar, unzip, ffmpeg, ffprobe and
// curl are small node scripts made here, each run by a /bin/sh line), the kit's setup.sh is a stand-in that only answers --check,
// and `fetch` serves made-up bytes whose SHA-256 the test's own pin holds. Only the test's node and /bin/sh run, and on a Mac
// /bin/cp -c, which clones a part that quietStep or setUpCutout keeps into its place (reel-kit-stages.js placed). Every world's
// folder is taken away when the tests of the file that imports this one end.
import { after } from "node:test";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PIN, folderFingerprint } from "../reel-kit.js";
import { PIN as HF_PIN, lockDir } from "../hyperframes.js";
import { installPlan, runInstall } from "../reel-kit-install.js";

export const FIXTURE_KIT = fileURLToPath(new URL("./fixtures/reel-kit-1.2.0/kit", import.meta.url));
const UV_STAND_IN = fileURLToPath(new URL("./stand-ins/uv.mjs", import.meta.url));
export const NODE = process.execPath;
export const q = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;
export const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const CREDIT = "Reel Kit is part of a made-up course, for this test.";
const roots = [];
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** A stand-in program: `<name>.mjs` holding `source`, run by a /bin/sh script `<name>` with this test's node. */
export function standIn(dir, name, source) {
  writeFileSync(join(dir, `${name}.mjs`), source);
  writeFileSync(join(dir, name), `#!/bin/sh\nexec ${q(NODE)} ${q(join(dir, `${name}.mjs`))} "$@"\n`);
  chmodSync(join(dir, name), 0o755);
  return join(dir, name);
}

/** Reel Kit's setup.sh as a stand-in: it writes how it was run to the log in HOME, answers only --check, runs its "render test"
    through the npx it finds on PATH (Studio's, in tools/bin), and ends READY unless HOME holds setup-not-ready. When HOME holds
    setup-leaves-pycache it leaves pipeline/__pycache__ in its kit, as the real check's Python does when it imports the pipeline. */
const setupSh = (hfVersion) => `#!/bin/sh
echo "$*" >> "$HOME/setup-stand-in.log"
[ "$1" = "--check" ] || { echo "setup stand-in: run without --check"; exit 3; }
v=$(npx -y hyperframes@${hfVersion} --version) || { echo "NOT READY: npx did not run HyperFrames"; exit 1; }
echo "STATUS hyperfrm  OK      hyperframes $v"
if [ -f "$HOME/setup-leaves-pycache" ]; then
  cache="$(dirname "$0")/../pipeline/__pycache__"
  mkdir -p "$cache" && echo "bytecode the check's Python wrote" > "$cache/common.cpython-312.pyc"
fi
if [ -f "$HOME/setup-not-ready" ]; then echo "STATUS venv      MISSING"; echo "NOT READY: apply the fixes above, then run setup again"; exit 1; fi
echo "${CREDIT}"
echo "READY"
`;

/** A pinned HyperFrames as a stand-in, put in place by the npm stand-in: --version (its own, from the folder npm put it in) and
    browser ensure, each written to HOME's log with the program's own path. */
const HF_SOURCE = `import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const args = process.argv.slice(2);
const cli = fileURLToPath(import.meta.url);
appendFileSync(process.env.HOME + "/hf-stand-in.log", JSON.stringify({ args, cli, offline: ["HF_HUB_OFFLINE", "PIP_NO_INDEX", "UV_OFFLINE"].filter((k) => k in process.env) }) + "\\n");
if (args[0] === "--version") { console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version); process.exit(0); }
if (args[0] === "browser" && args[1] === "ensure") process.exit(0);
process.exit(2);
`;

/** A Mac's world for one install: a home, a dropped kit (the fixture kit with a stand-in setup.sh, and its LICENSE beside it), a
    pin whose every download is one `fetch` serves, and the stand-in programs. */
export function world({ vp9 = true, gsapVersion = PIN.gsap.version, integrity = PIN.hyperframes.integrity, hfVersion = PIN.hyperframes.version, bad = {} } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "rk-install-")));
  roots.push(root);
  const home = join(root, "home");
  mkdirSync(home);
  const bin = join(root, "stand-ins");
  mkdirSync(bin);
  const log = join(bin, "uv.log");

  const download = join(root, "download");
  const kit = join(download, "skills", "reel-kit");
  cpSync(FIXTURE_KIT, kit, { recursive: true });
  writeFileSync(join(kit, "setup", "setup.sh"), setupSh(hfVersion));
  writeFileSync(join(download, "LICENSE"), "A made-up licence.\n");
  const drop = { ok: true, kit, version: "1.2.0", fingerprint: folderFingerprint(kit), hyperframes: hfVersion, gsap: gsapVersion, requirementsSha: "0".repeat(64), license: join(download, "LICENSE") };

  const served = new Map();
  const serve = (url, text) => {
    served.set(url, Buffer.from(text));
    return sha(Buffer.from(text));
  };
  // The test's pin of the version in use: the made-up kit is the pinned one, and every download is one fetch serves.
  const pin = JSON.parse(JSON.stringify(PIN));
  pin.fingerprint = drop.fingerprint;
  pin.hyperframes.version = hfVersion;
  // Another version's own integrity string, from Studio's lock file for it, when it has one: a pin is made with both.
  if (hfVersion !== PIN.hyperframes.version && existsSync(join(lockDir(hfVersion), "package-lock.json"))) {
    pin.hyperframes.integrity = JSON.parse(readFileSync(join(lockDir(hfVersion), "package-lock.json"), "utf8")).packages["node_modules/hyperframes"].integrity;
  }
  pin.uv.sha256 = serve(pin.uv.url, "a made-up uv tarball");
  pin.gsap = gsapVersion === HF_PIN.gsap.version
    ? { ...pin.gsap, version: gsapVersion }
    : { ...pin.gsap, version: gsapVersion, sha256: serve(pin.gsap.url, `/*!\n * GSAP ${gsapVersion}\n * made up\n */\n`) };
  pin.models = pin.models.map((m) => ({ ...m, sources: m.sources.map((s, i) => ({ url: s.url, sha256: serve(s.url, `model ${m.name} from source ${i}`) })) }));
  const resolveUrl = (path) => `https://huggingface.co/${pin.whisper.repo}/resolve/${pin.whisper.revision}/${path}`;
  pin.whisper.files = pin.whisper.files.map((f) => ({ path: f.path, sha256: serve(resolveUrl(f.path), `whisper ${f.path}`) }));
  pin.ffmpeg.ffmpeg.sha256 = serve(pin.ffmpeg.ffmpeg.url, "a made-up ffmpeg zip");
  pin.ffmpeg.ffprobe.sha256 = serve(pin.ffmpeg.ffprobe.url, "a made-up ffprobe zip");
  // The cutout: a made-up model, and each npm tarball made up too, its text naming the package (the tar stand-in unpacks it by that).
  pin.cutout.model = { ...pin.cutout.model, bytes: "a made-up cutout model".length, sha256: serve(pin.cutout.model.url, "a made-up cutout model") };
  pin.cutout.packages = pin.cutout.packages.map((p) => ({ ...p, sha256: serve(p.url, `npm tarball ${p.name} ${p.version}`) }));
  const fetched = [];
  const fetch = async (url, dest) => {
    fetched.push(url);
    if (!served.has(url)) return { code: 22 };
    writeFileSync(dest, bad[url] ?? served.get(url));
    return { code: 0 };
  };

  // uv comes out of the pinned tarball: the tar stand-in puts there a small script that runs uv.mjs with the log baked in.
  const uvWrapper = `#!/bin/sh\nUV_STAND_IN_LOG=${q(log)} exec ${q(NODE)} ${q(UV_STAND_IN)} "$@"\n`;
  const triple = basename(pin.uv.url).replace(/\.tar\.gz$/, "");
  const programs = {
    node: NODE,
    sh: "/bin/sh",
    npm: standIn(bin, "npm", `import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(bin, "npm.log"))}, JSON.stringify(args) + "\\n");
const prefix = args[args.indexOf("--prefix") + 1];
// As npm ci: the version is the one the folder's package.json asks for, and its lock file is left as it is, unless the test's npm
// fetched another integrity string than the lock file's (it then says so in the lock file, as npm install would).
const pkg = join(prefix, "node_modules", "hyperframes");
mkdirSync(join(pkg, "bin"), { recursive: true });
writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "hyperframes", version: JSON.parse(readFileSync(join(prefix, "package.json"), "utf8")).dependencies.hyperframes }));
const lock = JSON.parse(readFileSync(join(prefix, "package-lock.json"), "utf8"));
const integrity = ${JSON.stringify(integrity === PIN.hyperframes.integrity ? null : integrity)};
if (integrity) writeFileSync(join(prefix, "package-lock.json"), JSON.stringify({ ...lock, packages: { ...lock.packages, "node_modules/hyperframes": { ...lock.packages["node_modules/hyperframes"], integrity } } }));
writeFileSync(join(pkg, "bin", "hyperframes.mjs"), ${JSON.stringify(HF_SOURCE)});
`),
    tar: standIn(bin, "tar", `import { appendFileSync, chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(bin, "tar.log"))}, JSON.stringify(args) + "\\n");
if (args[0] !== "-xzf") process.exit(2);
// An npm tarball, as its text names it ("npm tarball <name> <version>"): its package/ folder, with what onnxruntime-node holds.
const npm = /^npm tarball (\\S+) (\\S+)$/.exec(readFileSync(args[1], "utf8"));
if (npm) {
  const pkg = join(args[args.indexOf("-C") + 1], "package");
  mkdirSync(join(pkg, "dist"), { recursive: true });
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: npm[1], version: npm[2], main: "dist/index.js" }));
  writeFileSync(join(pkg, "dist", "index.js"), "module.exports = {};\\n");
  process.exit(0);
}
const into = join(args[args.indexOf("-C") + 1], ${JSON.stringify(triple)});
mkdirSync(into, { recursive: true });
writeFileSync(join(into, "uv"), ${JSON.stringify(uvWrapper)});
chmodSync(join(into, "uv"), 0o755);
`),
    unzip: standIn(bin, "unzip", `import { appendFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(bin, "unzip.log"))}, JSON.stringify(args) + "\\n");
if (args[0] !== "-x" || args[1] !== "-k") process.exit(2);
writeFileSync(join(args[3], basename(args[2], ".zip")), "#!/bin/sh\\necho Reel Kit's ffmpeg\\n");
`),
    ffmpeg: standIn(bin, "ffmpeg", `console.log("Encoders:\\n V....D libx264  H.264${vp9 ? "\\n V....D libvpx-vp9  libvpx VP9" : ""}");\n`),
    ffprobe: standIn(bin, "ffprobe", "process.exit(0);\n"),
    curl: standIn(bin, "curl", `import { appendFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(bin, "curl.log"))}, JSON.stringify(args) + "\\n");
writeFileSync(args[args.indexOf("-o") + 1], "curl got " + args.at(-1));
`)
  };
  const lines = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
  return {
    root, home, drop, pin, fetch, fetched, programs, bin,
    uvRuns: () => lines(log).map((line) => JSON.parse(line)),
    setupRuns: () => lines(join(home, "setup-stand-in.log")),
    npmRuns: () => lines(join(bin, "npm.log")),
    tarRuns: () => lines(join(bin, "tar.log")).map((line) => JSON.parse(line)),
    scenario: (value) => writeFileSync(join(bin, "uv-stand-in.json"), JSON.stringify(value)),
    install: (plan, more = {}) => runInstall({ home, drop, plan: plan ?? installPlan({ home, drop, pin, mode: "dev" }), programs, fetch, ...more })
  };
}

/** Every name under a folder, relative, that ends .new or .old: what a stage left half made. */
export function leftovers(dir) {
  const found = [];
  const walk = (at, rel) => {
    let names = [];
    try {
      names = readdirSync(at);
    } catch {
      return;
    }
    for (const name of names) {
      const path = join(at, name);
      const relPath = rel ? `${rel}/${name}` : name;
      if (/\.(new|old|part)$/.test(name)) found.push(relPath);
      if (lstatSync(path).isDirectory()) walk(path, relPath);
    }
  };
  walk(dir, "");
  return found;
}

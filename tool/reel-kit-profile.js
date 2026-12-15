// The sandbox-exec profile Studio runs model-written Reel Kit code in, outside Claude Code (spec 2026-11-23 Reel Kit in Studio; plan Task
// 14, Ruling T14a; RK21, option 1). Two things run under it, and nothing else: the headless render of an approved edit
// (reel-kit-render.js: Reel Kit's render.py, on a copy of the project), and every HyperFrames call of the Reel Kit worker
// (reel-kit-hf.js: the worker's sandbox can't run HyperFrames' Chrome, so the worker asks Studio, and Studio runs it here). The profile is
// written from the very rules of the worker's Claude Code sandbox (reel-kit-worker-tools.js workerSandbox), so the two layers hold the
// same places, plus what RK21's first run found HyperFrames' Chrome needs (CHROME_NEEDS), and nothing wider. Kept apart from the render
// so that the worker's runner reads it with no import cycle.
import { execFileSync } from "node:child_process";
import { readdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { bashNeeds, bothSpellings, realOf as placeOf } from "./places.js";
import { binDir, cutoutLayout, hfDir } from "./reel-kit.js";
import { OUTSIDE_HOME_READS, OWN_NAMES, workerSandbox } from "./reel-kit-worker-tools.js";

/** macOS's own sandbox program. */
export const SANDBOX_EXEC = "/usr/bin/sandbox-exec";

/** The sandbox program a run was given (`given`), or a throw: it is always given, by the one that runs the job (her chat's detached
    half passes macOS's own, SANDBOX_EXEC), never taken by default further down, so that a caller that drops it on the way stops
    here and never runs macOS's own where a stand-in was meant. And no test runs macOS's own sandbox-exec: under node's test runner
    (its NODE_TEST_CONTEXT) the stand-in is what is given, and macOS's own is a throw, never a run. That guard does not cover every way
    of running a test: node sets NODE_TEST_CONTEXT only for a test file `node --test` runs in a process of its own, so under
    `--test-isolation=none`, or with a test file run directly, macOS's own program would not be refused here. `what` names the caller. */
export function sandboxProgram(given, what) {
  if (typeof given !== "string" || given === "") throw new Error(`${what}: the sandbox program is given by the caller (macOS's own is ${SANDBOX_EXEC})`);
  if (process.env.NODE_TEST_CONTEXT && given === SANDBOX_EXEC) throw new Error(`${what}: a test gives a stand-in for sandbox-exec, never macOS's own`);
  return given;
}

/** The system places a render reads: its programs, libraries, frameworks and fonts, Homebrew's programs (Studio's node and ffmpeg on the
    Mac Studio), the system's settings, time zones and shared caches, and its devices. */
const SYSTEM_READS = Object.freeze(["/System", "/usr", "/bin", "/sbin", "/Library", "/opt/homebrew", "/private/etc", "/private/var/db/timezone", "/private/var/db/dyld", "/private/var/select", "/dev"]);
/** The names of the system's own links and folders above those, which a program looks at to find its way. */
const SYSTEM_LOOKS = Object.freeze(["/", "/etc", "/tmp", "/var", "/private", "/private/var", "/private/var/db"]);
/** The system's devices a render may write to. */
const DEVICE_WRITES = Object.freeze(["/dev/null", "/dev/zero", "/dev/tty", "/dev/dtracehelper"]);
/** The system services a render may ask by name: the log, notifications, user and preference lookups (a preference is read only where
    CHROME_NEEDS gives the profile `user-preference-read`: RENDER-3), fonts, the GPU and Core Animation that a headless Chrome and
    VideoToolbox ask for. None that reaches the network (no nsurlsessiond, mDNSResponder, trustd or networkd),
    and none that starts a program outside the sandbox: Launch Services (launchservicesd, lsd.mapdb and coreservicesd) would let the
    model-written edit.py `open` an app or a link, which runs outside it, and the window server is left out with them. RK21 settles the
    list: it runs `open -g https://example.com` and `open -a TextEdit` inside the profile and expects both refused. */
export const MACH_SERVICES = Object.freeze([
  "com.apple.system.logger", "com.apple.logd", "com.apple.diagnosticd", "com.apple.system.notification_center", "com.apple.distributed_notifications@Uv3",
  "com.apple.system.opendirectoryd.libinfo", "com.apple.system.opendirectoryd.membership", "com.apple.cfprefsd.daemon", "com.apple.cfprefsd.agent",
  "com.apple.fonts", "com.apple.FontObjectsServer", "com.apple.SecurityServer", "com.apple.CARenderServer", "com.apple.MTLCompilerService",
  "com.apple.gpumemd.source", "com.apple.PowerManagement.control", "com.apple.audio.coreaudiod", "com.apple.audio.audiohald"
]);

/** What HyperFrames' headless Chrome needs beyond the rest, as RK21's first run found (2026-11-24, the Mac Studio, the build ledger's
    "RK21, first run"), and nothing wider: the network on this Mac's loopback alone (HyperFrames serves the composition to its Chrome from
    `server.listen(0, "127.0.0.1")`, a port no rule can name, so the whole loopback: a known cost, as Jason chose, since it reaches every
    service listening there), after the network is denied; Chrome's own Mach port rendezvous, registered and looked up by its prefix; and
    `system-sched`, as HyperFrames' lint worker lowers its own priority (`process-info-setcontrol` and `process-info*` of `target self` were
    each not enough). The internet stays out: RK21 found `curl` to a name or an address, Python's `urllib`, and `open` all refused. And,
    kept for HyperFrames alone until a real check and render have run without it, the reading of her preference domains through cfprefsd
    (RENDER-3, the 2 December review): with it, the code under the profile reads any domain whose name it knows, Finder's recent folders
    among them though that plist is a gated place; the final render's Python and the cutout need none, and are given none (cfprefsd's two
    services stay in MACH_SERVICES, and answer nothing without it). */
export const CHROME_NEEDS = Object.freeze([
  '(allow network-bind (local ip "localhost:*"))',
  '(allow network-inbound (local ip "localhost:*"))',
  '(allow network-outbound (remote ip "localhost:*"))',
  '(allow mach-register (global-name-prefix "org.chromium.Chromium.MachPortRendezvousServer."))',
  '(allow mach-lookup (global-name-prefix "org.chromium.Chromium.MachPortRendezvousServer."))',
  "(allow system-sched)",
  "(allow user-preference-read)"
]);

/** Any `.env` or `.env.<something>` file, in any case, wherever it is, as a regular expression of the profile's: never read under the
    profile. HyperFrames 0.8.139 reads `<the folder it is run in>/.env` before any command and adds every variable not already set (the
    program it starts as its browser, its ffmpeg, node's own options); denied, its read fails and it goes on without (the RK21 design
    review, 2026-12-01). A folder of that name is not meant, nor `.venv`. */
const ENV_FILE = "/\\.[eE][nN][vV](\\.[^/]*)?$";

/** A name in a regular expression that matches it in either case, letter by letter: `[cC][lL]…`, anything else escaped. */
const anyCase = (name) => [...name].map((ch) => (ch.toLowerCase() !== ch.toUpperCase() ? `[${ch.toLowerCase()}${ch.toUpperCase()}]` : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
/** A path as the start of a regular expression, each character that means something in one escaped. */
const literally = (path) => path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A path as a string of the profile's language, between double quotes with `\` and `"` escaped. A control character in it (a new
    line) throws: no path Studio makes holds one. */
function quoted(path) {
  if (typeof path !== "string" || !isAbsolute(path)) throw new Error(`renderProfile: ${JSON.stringify(path)} is not a whole path the profile can hold`);
  return stringOf(path);
}
/** Any text as a string of the profile's language (a regular expression's, say), `\` and `"` escaped; a control character throws. */
function stringOf(text) {
  if (/\p{Cc}/u.test(text)) throw new Error(`renderProfile: ${JSON.stringify(text)} holds a character the profile can't`);
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
const unique = (list) => [...new Set(list)];
const filter = (kind, paths) => unique(paths).map((path) => `(${kind} ${quoted(path)})`).join(" ");
/** The worker's sandbox's file lists (reel-kit-worker-tools.js workerSandbox), as a profile takes them: without the places outside
    the home that its commands alone are kept from (OUTSIDE_HOME_READS, Jason's decision B). A profile denies them by default all the
    same; denied here, they would also take back a program it reads where it is installed. */
function boxOf(given) {
  const box = workerSandbox(given).filesystem;
  const outside = new Set(OUTSIDE_HOME_READS.flatMap(bothSpellings));
  return { ...box, denyRead: box.denyRead.filter((path) => !outside.has(path)) };
}
/** Every folder above `path`, up to and with /. */
function above(path) {
  const all = [];
  for (let at = dirname(path); ; at = dirname(at)) {
    all.push(at);
    if (dirname(at) === at) return all;
  }
}

/** The text of the sandbox-exec profile a render runs in, for the project it may write, `project` (the render's copy of the edit, inside
    its fresh temp folder `tmp`), and the folders it may only read, `readOnly` (the edit's own project, whose source clip edit.py names),
    from the inputs of the worker's sandbox (workerSandbox: `checkout`, `kit`, `rkHome`, this Mac's `facts`, settings.js factsOf) and its
    very lists, in this order, the last rule that matches being the one that holds:
    - nothing at all (deny default); then the processes, signals and system lookups a program needs, and the Mach services of MACH_SERVICES;
      any program may be started (a bare `process-exec`: HyperFrames' Chrome starts its helpers, the npx its shell, sleep and mktemp,
      and the render's Python its children), each under this same profile, which is no way out of it (cutout-serve-5: the cutout's
      profile names its programs, the render's does not yet);
    - reads of the system (SYSTEM_READS);
    - every read the worker's sandbox denies (the whole home in both spellings, the gated places, the checkout, the worker settings' folder
      and her folder) denied;
    - reads of each program in `programs` (real paths: Studio's node, the programs Reel Kit's tools/bin links to), by the folder it is
      installed in (the folder above its own) unless that is the home, above it, a folder straight in the home, or a folder that holds
      a place the worker's sandbox denies, then by itself; after the home's deny, so that a program in the home (the app in
      ~/Applications, an nvm node) can run; then every read the worker's sandbox denies but the home's own denied again, so that no
      program and no program's folder opens a gated place, whether the place lies in that folder or holds it (the reads below open
      Reel Kit's tools again, where its own node and ffmpeg are);
    - (after the reads below: no `.env` file anywhere, ENV_FILE)
    - the folders above each place read back in and above each program's folder looked at (their names only, never their contents),
      and the places the worker's sandbox reads back in, but for the three of Claude Code's own (places.js bashNeeds), which no render needs: the project, `tmp`, KIT, Reel
      Kit's HyperFrames, HyperFrames' Chrome and REEL_KIT_HOME's own folders; and `readOnly`, read and never written;
    - writes of the project and `tmp` (the worker's allowWrite) and a few devices; then Studio's own names in both (the worker's
      denyWrite) denied, and again at any depth under either, in either case, by a regular expression that also names any
      `.env.<something>` and any `.studio.json<something>`, which Studio counts as its own too (reel-kit-worker-tools.js ownName) (the worker's Edit() rules do
      that in its sandbox; the look over the project after the render, sweepProject, is for the spellings the disk folds that no
      expression names);
    - neither write root itself taken away or renamed (a rule on the folder's own path, not on what is in it): code under the profile
      could otherwise put a link at a root's path, and what Studio does there afterwards, with no sandbox, would go wherever it led
      (Studio checks each root again all the same: reel-kit-worker-own.js rootOf);
    - the network denied; then, last, what HyperFrames' Chrome needs (CHROME_NEEDS: loopback, its Mach port, its own priority, and the
      reading of preference domains), unless
      `chrome` is false: the final render's own Python (Reel Kit's render.py, which imports the edit.py the worker wrote) runs with no
      network at all, as the worker's own sandbox does, and asks Studio for its HyperFrames calls (reel-kit-render.js). */
export function renderProfile({ checkout, project, kit, rkHome, facts, tmp, programs = [], readOnly = [], chrome = true }) {
  const box = boxOf({ checkout, project, kit, rkHome, facts, tmp });
  const claudeOwn = new Set(bashNeeds({ ...facts, folder: project }));
  const reads = unique([...box.allowRead.filter((path) => !claudeOwn.has(path)), ...readOnly.map(placeOf)].flatMap(bothSpellings));
  const writes = unique(box.allowWrite.flatMap(bothSpellings));
  const homes = unique([facts.home, facts.claudeHome ?? facts.home]);
  // Every read the worker's sandbox denies but the homes themselves: the gated places, the checkout, the worker settings' folder,
  // her folder and the rest. No program's install folder opens one of them.
  const homeSpellings = new Set(homes.flatMap(bothSpellings));
  const gated = box.denyRead.filter((path) => !homeSpellings.has(path));
  const installed = programs.filter((p) => typeof p === "string" && isAbsolute(p)).map((program) => {
    const root = dirname(dirname(program));
    // The folder it is installed in is too wide to open when it is the home, above it, or a folder straight in the home
    // (~/.local, for a program in ~/.local/bin: no one program's own), or when it holds a place the worker's sandbox denies (a
    // Dropbox folder that holds hers, a folder that holds the checkout). The program alone is read then.
    const tooHigh = root === "/" || homes.some((home) => home === root || home.startsWith(`${root}/`) || dirname(root) === home) || gated.some((path) => path === root || path.startsWith(`${root}/`));
    return tooHigh ? { kind: "literal", path: program } : { kind: "subpath", path: root };
  });
  const looks = unique([...SYSTEM_LOOKS, ...[...reads, ...writes, ...installed.map(({ path }) => path)].flatMap(above)]);
  // Studio's own names (OWN_NAMES), any `.env.<something>` beside `.env`, and any name that starts `.studio.json` (the name its state
  // writes take before they are renamed), as reel-kit-worker-tools.js ownName counts them.
  const own = `(${[...OWN_NAMES.map(anyCase), `${anyCase(".env")}\\.[^/]*`, `${anyCase(".studio.json")}[^/]*`].join("|")})`;
  const ownAnywhere = writes.map((root) => `(regex ${stringOf(`^${literally(root)}/(.*/)?${own}(/.*)?$`)})`).join(" ");
  const lines = [
    "(version 1)",
    "(deny default)",
    "(allow process-fork)",
    "(allow process-exec)",
    "(allow process-info* (target same-sandbox))",
    "(allow signal (target same-sandbox))",
    "(allow sysctl-read)",
    "(allow ipc-posix-shm*)",
    "(allow ipc-posix-sem)",
    "(allow iokit-open)",
    "(allow file-ioctl)",
    `(allow mach-lookup ${MACH_SERVICES.map((name) => `(global-name ${JSON.stringify(name)})`).join(" ")})`,
    `(allow file-read* (literal "/") ${filter("subpath", SYSTEM_READS)})`,
    `(deny file-read* ${filter("subpath", box.denyRead)})`,
    ...(installed.length ? [`(allow file-read* ${installed.map(({ kind, path }) => `(${kind} ${quoted(path)})`).join(" ")})`] : []),
    ...(installed.length && gated.length ? [`(deny file-read* ${filter("subpath", gated)})`] : []),
    `(allow file-read-metadata ${filter("literal", looks)})`,
    `(allow file-read* ${filter("subpath", reads)})`,
    `(deny file-read* (regex ${stringOf(ENV_FILE)}))`,
    `(allow file-write* ${filter("subpath", writes)})`,
    `(allow file-write-data ${filter("literal", DEVICE_WRITES)})`,
    `(deny file-write* ${filter("subpath", box.denyWrite)})`,
    `(deny file-write* ${ownAnywhere})`,
    `(deny file-write-unlink ${filter("literal", writes)})`,
    "(deny network*)",
    ...(chrome === false ? [] : CHROME_NEEDS)
  ];
  return `${lines.join("\n")}\n`;
}

// --- The cutout ---

/** The text of the sandbox-exec profile Studio runs cutout.py's background removal in (Jason, 2026-12-02: "Build it, after this merge";
    reel-kit-hf.js runs it so when the table says the call is the cutout), for the project it writes, `project`, the run's temp folder
    `tmp`, and the cutout's home `cutout` (reel-kit.js cutoutHome: given to that call as HOME). It is the render's, made narrower, and has
    no network at all: HyperFrames' remove-background starts no browser and serves nothing, so none of CHROME_NEEDS (no loopback, no Mach
    port of Chrome's, no priority of its own), and it never reaches a service on this Mac or anything off it. In order, the last rule
    that matches holding:
    - nothing (deny default); the processes, signals, system lookups and Mach services of a render (MACH_SERVICES), but no preference
      domain read (none of CHROME_NEEDS: RENDER-3), and of programs only those in `programs` started, each by its real path, never
      any other (cutout-serve-5);
    - reads of the system (SYSTEM_READS); then every read the worker's sandbox denies (the home in both spellings, the gated places,
      the checkout, the worker settings' folder, her folder) denied;
    - reads of the programs in `programs` (real paths: Studio's node, and the ffmpeg and ffprobe Reel Kit's tools/bin leads to): one
      inside REEL_KIT_HOME by itself (Reel Kit's own ffmpeg in tools/ffmpeg-<version>/, whose folder above is all of tools/), any other
      by the folder it is installed in, unless that is too high (as the render's: the home, above it, a folder straight in it, or one
      that holds a gated place); then the gated places denied again;
    - the names of the folders above each place read looked at; then reads of the project and `tmp`, Reel Kit's own HyperFrames (its
      program and the native modules it loads), the two links in tools/bin it is given ffmpeg and ffprobe by (each by itself), and of
      the cutout's home exactly the model, by itself, and onnxruntime-node's folder (cutoutLayout): never the rest of that home or of
      tools/, nor the kit, Reel Kit's Pythons, models, styles, libraries or Chrome;
    - no `.env` anywhere (ENV_FILE);
    - writes of the project and `tmp` alone, never Studio's own names there at any depth, neither taken away or renamed (as the render's);
    - given `userTemp`, this Mac's per-user temp folder (userTempOf), what onnxruntime's CoreML needs and nothing more (coremlNeeds:
      its own compiled models there, its compiler's working folder, read extensions for those models, the Neural Engine's service),
      each before the .env deny and every deny of a write; given none (null), none of it, and the cutout runs on the CPU;
    - the network denied, last. */
export function cutoutProfile({ checkout, project, kit, rkHome, facts, tmp, cutout, programs = [], userTemp = null }) {
  if (typeof cutout !== "string" || !isAbsolute(cutout)) throw new Error(`cutoutProfile: ${JSON.stringify(cutout)} is not a whole path the profile can hold`);
  const coreml = userTemp === null || userTemp === undefined ? null : coremlNeeds(userTemp);
  const box = boxOf({ checkout, project, kit, rkHome, facts, tmp });
  const { model, runtime } = cutoutLayout(cutout);
  const writes = unique(box.allowWrite.flatMap(bothSpellings));
  const reads = unique([...box.allowWrite, placeOf(hfDir(facts.home)), placeOf(runtime)].flatMap(bothSpellings));
  // The model by itself; and the two links HyperFrames is given ffmpeg and ffprobe by (hyperframesPins: Reel Kit's tools/bin), each the
  // link itself, never the rest of tools/bin: it looks at each before it runs it.
  const files = unique([placeOf(model), ...["ffmpeg", "ffprobe"].map((name) => join(placeOf(rkHome), "tools", "bin", name))].flatMap(bothSpellings));
  const homes = unique([facts.home, facts.claudeHome ?? facts.home]);
  const homeSpellings = new Set(homes.flatMap(bothSpellings));
  const gated = box.denyRead.filter((path) => !homeSpellings.has(path));
  const ownHome = unique([rkHome, placeOf(rkHome)].filter((path) => typeof path === "string"));
  const installed = programs.filter((p) => typeof p === "string" && isAbsolute(p)).map((program) => {
    if (ownHome.some((dir) => program.startsWith(`${dir}/`))) return { kind: "literal", path: program };
    const root = dirname(dirname(program));
    const tooHigh = root === "/" || homes.some((home) => home === root || home.startsWith(`${root}/`) || dirname(root) === home) || gated.some((path) => path === root || path.startsWith(`${root}/`));
    return tooHigh ? { kind: "literal", path: program } : { kind: "subpath", path: root };
  });
  const looks = unique([...SYSTEM_LOOKS, ...[...reads, ...files, ...writes, ...installed.map(({ path }) => path)].flatMap(above)]);
  // Studio's own names at any depth under each write root, as the render's profile writes them.
  const own = `(${[...OWN_NAMES.map(anyCase), `${anyCase(".env")}\\.[^/]*`, `${anyCase(".studio.json")}[^/]*`].join("|")})`;
  const ownAnywhere = writes.map((root) => `(regex ${stringOf(`^${literally(root)}/(.*/)?${own}(/.*)?$`)})`).join(" ");
  // Only the programs it is given are started, each by its real path, as the local page's profile names its Python (cutout-serve-5):
  // sandbox-exec starts Studio's node, and HyperFrames' background removal starts ffmpeg and ffprobe, no shell. Reading a program is
  // not what starting it needs, so a bare line would let it start any program on the Mac.
  const run = unique(programs.filter((p) => typeof p === "string" && isAbsolute(p)));
  const lines = [
    "(version 1)",
    "(deny default)",
    "(allow process-fork)",
    ...(run.length ? [`(allow process-exec ${filter("literal", run)})`] : []),
    "(allow process-info* (target same-sandbox))",
    "(allow signal (target same-sandbox))",
    "(allow sysctl-read)",
    "(allow ipc-posix-shm*)",
    "(allow ipc-posix-sem)",
    "(allow iokit-open)",
    "(allow file-ioctl)",
    `(allow mach-lookup ${MACH_SERVICES.map((name) => `(global-name ${JSON.stringify(name)})`).join(" ")})`,
    ...(coreml ? [coreml.mach] : []),
    `(allow file-read* (literal "/") ${filter("subpath", SYSTEM_READS)})`,
    `(deny file-read* ${filter("subpath", box.denyRead)})`,
    ...(installed.length ? [`(allow file-read* ${installed.map(({ kind, path }) => `(${kind} ${quoted(path)})`).join(" ")})`] : []),
    ...(installed.length && gated.length ? [`(deny file-read* ${filter("subpath", gated)})`] : []),
    `(allow file-read-metadata ${filter("literal", looks)})`,
    `(allow file-read* ${filter("subpath", reads)} ${filter("literal", files)})`,
    ...(coreml ? coreml.files : []),
    `(deny file-read* (regex ${stringOf(ENV_FILE)}))`,
    `(allow file-write* ${filter("subpath", writes)})`,
    `(allow file-write-data ${filter("literal", DEVICE_WRITES)})`,
    `(deny file-write* ${filter("subpath", box.denyWrite)})`,
    `(deny file-write* ${ownAnywhere})`,
    `(deny file-write-unlink ${filter("literal", writes)})`,
    "(deny network*)"
  ];
  return `${lines.join("\n")}\n`;
}

/** A per-user temp folder as macOS makes one, by its real path: `/private/var/folders/<two letters>/<a long name>/T`. */
const USER_TEMP = /^\/private\/var\/folders\/[A-Za-z0-9_+-]+\/[A-Za-z0-9_+-]+\/T$/;
const hex = (n) => "[0-9A-F]".repeat(n);
/** onnxruntime's own name for each compiled part of the model, exactly, as a regular expression's text (no anchors): `onnxruntime-`, a
    UUID in capitals, the pid of the node that made it, 16 hexadecimal digits in capitals, `.model`, then `.mlmodel` (a file) or
    `.mlmodelc` (a folder, with what is beneath it). Bounded repeats written out, as the profile's language is not known to take `{n}`. */
export const ORT_MODEL = `onnxruntime-${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}-[0-9]+-${hex(16)}\\.model\\.(mlmodel|mlmodelc(/.*)?)`;
/** CoreML's compiler's working folder in TemporaryItems, exactly: `NSIRD_node_` and six letters or digits (mkdtemp's), with what is
    beneath it (the kernel's log of a scratch run named `NSIRD_node_hum1d1`). */
export const NSIRD_NODE = `NSIRD_node_${"[A-Za-z0-9]".repeat(6)}(/.*)?`;

/** What onnxruntime's CoreML needs of the cutout's profile to run HyperFrames' background removal on the Neural Engine, for this Mac's
    per-user temp folder `userTemp` (userTempOf), as scratch runs under macOS's own sandbox-exec found it on the Mac Studio (4 Dec 2026,
    HyperFrames 0.8.139 and its onnxruntime-node 1.21.1, a made-up 1080x1920 clip at 30 frames a second). Each of the four is needed:
    without the first two CoreML falls back to the CPU; without either of the last two it runs, at a third of a frame a second.
    - reads and writes in that folder of onnxruntime's compiled models alone, by its own name exactly (ORT_MODEL:
      `onnxruntime-<uuid>-<pid>-<n>.model.mlmodel` and the `.mlmodelc` folder; never another name that starts so, where something could
      be kept for a later cutout to read: the review of #94): onnxruntime puts them there whatever TMPDIR says (NSTemporaryDirectory ignores it), and
      HyperFrames gives it no other place (it passes CoreML no options);
    - a look at the folder's TemporaryItems, and reads and writes of CoreML's compiler's own working folder in it (NSIRD_NODE:
      `NSIRD_node_` and six letters or digits, node being the program's name), never the rest of TemporaryItems;
    - read extensions issued for onnxruntime's compiled models alone, by which CoreML hands each to the Neural Engine's service;
    - that service, `com.apple.appleneuralengine`, by name.
    `{ mach, files }`: the Mach line, and the file lines, which go before the .env deny and every deny of a write, so that none of them
    opens a .env or a gated place. Throws for a folder that is not a per-user temp folder. */
function coremlNeeds(userTemp) {
  if (typeof userTemp !== "string" || !USER_TEMP.test(userTemp)) throw new Error(`cutoutProfile: ${JSON.stringify(userTemp)} is not a per-user temp folder as macOS makes one`);
  const under = (tail) => bothSpellings(userTemp).map((dir) => `(regex ${stringOf(`^${literally(dir)}/${tail}$`)})`).join(" ");
  const models = under(ORT_MODEL);
  return {
    mach: '(allow mach-lookup (global-name "com.apple.appleneuralengine"))',
    files: [
      `(allow file-read* file-write* ${models})`,
      `(allow file-read-metadata ${filter("literal", bothSpellings(join(userTemp, "TemporaryItems")))})`,
      `(allow file-read* file-write* ${under(`TemporaryItems/${NSIRD_NODE}`)})`,
      `(allow file-issue-extension (require-all (extension-class "com.apple.app-sandbox.read") (require-any ${models})))`
    ]
  };
}

/** This Mac's per-user temp folder, where onnxruntime's CoreML writes its compiled model (coremlNeeds): what `getconf
    DARWIN_USER_TEMP_DIR` says, by its real path, without the last slash. Null when getconf fails or says something that isn't such a
    folder: the cutout's profile is then as it was, and the cutout runs on the CPU. `run` (execFileSync's text) and `real` (realpathSync)
    are a test's. */
export function userTempOf({ run = (program, args) => execFileSync(program, args, { encoding: "utf8", timeout: 5000 }), real = realpathSync } = {}) {
  try {
    const dir = real(String(run("/usr/bin/getconf", ["DARWIN_USER_TEMP_DIR"])).trim().replace(/\/+$/, ""));
    return USER_TEMP.test(dir) ? dir : null;
  } catch {
    return null;
  }
}

/** The real paths of the programs the cutout runs: Studio's node (`node`), and the ffmpeg and ffprobe Reel Kit's tools/bin leads to
    (HyperFrames is given both by name: hyperframesPins). A link that leads nowhere is left out. */
export function cutoutProgramsOf(home, node) {
  const found = [];
  for (const path of [node, join(binDir(home), "ffmpeg"), join(binDir(home), "ffprobe")]) {
    try {
      found.push(realpathSync(path));
    } catch {
      // not there
    }
  }
  return unique(found);
}

/** The real paths of the programs a render runs that live outside the places it reads: Studio's node (`node`) and what each entry of Reel
    Kit's tools/bin links to (its node, ffmpeg, ffprobe and Python; its npx is a file there). A link that leads nowhere is left out. */
export function programsOf(home, node) {
  const found = [];
  let inBin = [];
  try {
    inBin = readdirSync(binDir(home)).map((name) => join(binDir(home), name));
  } catch {
    // no tools/bin
  }
  for (const path of [node, ...inBin]) {
    try {
      found.push(realpathSync(path));
    } catch {
      // not there
    }
  }
  return unique(found);
}

// --- The local storyboard page ---

/** The system services the local page's Python asks by name: the log, notifications, user lookups and preferences. None of a render's
    (no GPU, fonts or sound), none that reaches the network, and none that starts a program outside the sandbox. */
const PAGE_MACH = Object.freeze([
  "com.apple.system.logger", "com.apple.logd", "com.apple.system.notification_center", "com.apple.system.opendirectoryd.libinfo",
  "com.apple.system.opendirectoryd.membership", "com.apple.cfprefsd.daemon", "com.apple.cfprefsd.agent"
]);

/** What of the system the local page's Python reads, far less than a render (SYSTEM_READS): it runs one program, Python, which loads
    its own install and the system's libraries and serves files on threads. Each place is kept for a reason, after the system's own
    base profile (/System/Library/Sandbox/Profiles/system.sb and dyld-support.sb), and narrower than it:
    - `/` itself (its working folder; the loader opens it to find its way);
    - /System/Library: the system's frameworks (this Python links CoreFoundation) and CoreFoundation's own files there. The sealed
      system volume, which holds nothing of hers. Not the whole of /System, which reaches the data volume (/System/Volumes/Data);
    - /System/Cryptexes/OS and /System/Volumes/Preboot/Cryptexes/OS, the two spellings of where the loader's shared cache of the
      system's libraries is kept;
    - /usr/lib: the loader itself and the system's libraries (libSystem);
    - /usr/share: the locale data Python reads at its start for her language, the time zone link and ICU's data CoreFoundation may
      load. Sealed system data too. Not the rest of /usr: /usr/local is no system's;
    - /private/var/db/timezone: the time zone database, read through /etc/localtime for the time each note is saved at;
    - the devices it may open: /dev/null and /dev/zero, /dev/random and /dev/urandom (Python's random numbers), /dev/autofs_nowait
      (which the C library opens to look at a path without mounting anything) and /dev/dtracehelper (the loader's, for DTrace).
    Left out, as nothing the page does needs them: /Library, /opt/homebrew, /bin, /sbin, /usr/bin and /usr/local, every file of
    /private/etc (its zone link is looked at, never read: the server's look up of its own name goes through the system's directory
    service, which it asks by name, and so never reads /etc/hosts itself), /private/var/db/dyld and /private/var/select, /dev/tty
    and /dev/fd. */
const PAGE_SYSTEM_READS = Object.freeze([
  ["literal", "/"], ["subpath", "/System/Library"], ["subpath", "/System/Cryptexes/OS"], ["subpath", "/System/Volumes/Preboot/Cryptexes/OS"], ["subpath", "/usr/lib"],
  ["subpath", "/usr/share"], ["subpath", "/private/var/db/timezone"], ["literal", "/dev/null"], ["literal", "/dev/zero"], ["literal", "/dev/random"], ["literal", "/dev/urandom"],
  ["literal", "/dev/autofs_nowait"], ["literal", "/dev/dtracehelper"]
]);
/** The names the local page's Python looks at beyond the folders above what it reads, never what is in them: /etc/localtime's own link,
    the zone it leads to, and the system's way to the data volume (as the system's base profile allows). */
const PAGE_LOOKS = Object.freeze(["/private/etc/localtime", "/System/Volumes/Data/private"]);
/** The devices the local page's Python may write to: nothing of hers, only what is thrown away and the loader's DTrace helper. */
const PAGE_DEVICE_WRITES = Object.freeze(["/dev/null", "/dev/zero", "/dev/dtracehelper"]);

/** The text of the sandbox-exec profile Reel Kit's local storyboard page runs in (`reelkit storyboard … local`: KIT's
    storyboard/serve.py, Python's own http.server on `<project>/storyboard`, opened in her browser). The page is the worker's making and
    the server follows links, so a link the worker left in that folder (to a file, or to her whole home) would be served to a page it
    wrote, in a browser that has the network. Under this profile the server reads only:
    - of the system, only what its Python needs (PAGE_SYSTEM_READS, far less than a render's), and the programs in `programs` by
      themselves (Reel Kit's Python, by the venv's link and by its real path), which are the only programs it may run;
    - `storyboard` itself, by the folder's own real path as it is given (never resolved again here: a throw when what is at that path
      is no longer it; the sandbox judges the path a link leads to, so a link out of it, or one put at its path later, is refused
      whenever it is made), KIT's `storyboard/` (serve.py), and Reel Kit's Python and its venv in REEL_KIT_HOME;
    - the files in `scripts` by themselves, each a whole path: Studio's guard in front of serve.py (tool/reel-kit/serve-guard.py, by
      its path in Studio's checkout and its real path), and nothing else of the checkout;
    - never a `.env`, and nothing else of the home (every read the worker's sandbox denies is denied first);
    it writes only that folder's `notes.json` (her notes on the page, by that one name) and a few devices; and its network is its own
    port on this Mac, to bind and to be asked on, and nothing else: it can reach no other service here and nothing off this Mac.
    `port` is a whole number from 1024 to 65535. A hard link is a plain file to the sandbox: the look before the start refuses one
    (reel-kit-page.js plainTree). Run once under macOS's own sandbox-exec (RK21's page check, 2 Dec 2026: it came up, served the page,
    saved a note, and answered 404 for a link out), with the wider system reads of a render then; these narrower ones are to be run
    again by hand. */
export function pageProfile({ checkout, kit, rkHome, facts, storyboard, programs = [], scripts = [], port }) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error(`pageProfile: ${JSON.stringify(port)} is not a port the page may listen on`);
  quoted(storyboard);
  for (const script of scripts) quoted(script);
  // The folder is named as it is given, and never resolved here: it is the real path its caller took inside the pinned folder
  // (reel-kit-page.js pageStart), and a link put at that path since would otherwise be followed, and the folder it leads to (her
  // whole home, say) written into the profile as the page's to read. A path that is not its own real path is refused.
  if (placeOf(storyboard) !== storyboard) throw new Error("pageProfile: the storyboard folder is given by its own real path, and what is at that path now is not it");
  const box = boxOf({ checkout, project: dirname(storyboard), kit, rkHome, facts, tmp: join(rkHome, "tmp", "storyboard-page") });
  const places = unique(bothSpellings(storyboard));
  const reads = unique([...places, ...[join(kit, "storyboard"), join(rkHome, ".venv"), join(rkHome, "tools", "python")].map(placeOf).flatMap(bothSpellings)]);
  const run = unique(programs.filter((p) => typeof p === "string" && isAbsolute(p)));
  const own = unique(scripts);
  const looks = unique([...SYSTEM_LOOKS, ...PAGE_LOOKS, ...[...PAGE_SYSTEM_READS.map(([, path]) => path), ...PAGE_LOOKS, ...reads, ...run, ...own].flatMap(above)]);
  // No process of its own (the server answers on threads, and Python starts none), and no program run but its Python: a model-written
  // page has nothing to start, and nothing here to start it with.
  const lines = [
    "(version 1)",
    "(deny default)",
    ...(run.length ? [`(allow process-exec ${filter("literal", run)})`] : []),
    "(allow process-info* (target same-sandbox))",
    "(allow signal (target same-sandbox))",
    "(allow sysctl-read)",
    "(allow file-ioctl)",
    `(allow mach-lookup ${PAGE_MACH.map((name) => `(global-name ${JSON.stringify(name)})`).join(" ")})`,
    `(allow file-read* ${PAGE_SYSTEM_READS.map(([kind, path]) => `(${kind} ${quoted(path)})`).join(" ")})`,
    `(deny file-read* ${filter("subpath", box.denyRead)})`,
    ...(run.length ? [`(allow file-read* ${filter("literal", run)})`] : []),
    ...(own.length ? [`(allow file-read* ${filter("literal", own)})`] : []),
    `(allow file-read-metadata ${filter("literal", looks)})`,
    `(allow file-read* ${filter("subpath", reads)})`,
    `(deny file-read* (regex ${stringOf(ENV_FILE)}))`,
    `(allow file-write* ${filter("literal", places.map((dir) => join(dir, "notes.json")))})`,
    `(allow file-write-data ${filter("literal", PAGE_DEVICE_WRITES)})`,
    "(deny network*)",
    `(allow network-bind (local ip "localhost:${port}"))`,
    `(allow network-inbound (local ip "localhost:${port}"))`
  ];
  return `${lines.join("\n")}\n`;
}


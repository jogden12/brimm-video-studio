// The final render's network probe, by hand, on the Mac Studio (the build ledger, "The final render, with no network"; the Reel Kit
// By-Hand Checks page has the step). Not part of Studio and run by no job. It shows, under macOS's own sandbox-exec, what no test can:
// that Reel Kit's Python, in the very profile Studio writes for the final render's render.py (reel-kit-render.js renderProfiles, its
// `python`), reaches nothing on this Mac's loopback, the two local servers among it (the BRIMM Social Media Tools backend on 8000 and
// market-workbench on 8787); and, as the control, that the same Python in HyperFrames' profile (its `hf`, with what HyperFrames' Chrome
// needs) does reach them, so that a refusal is the sandbox's and not a server that is down.
//
//   node netprobe.mjs [<port>…]     the ports to try, 8000 and 8787 by default, each at 127.0.0.1 and at ::1
//
// For each address and port the probe's Python opens a TCP connection and closes it at once: it sends nothing, reads nothing and asks no
// name of anyone. It makes a temp folder of its own, `~/BRIMM Video Work/.reel-kit/tmp/netprobe.render/` (a made-up copy, `project/`
// with an empty `public/`, and a made-up edit's folder, `edit/`, the shape a render's copy has), writes the two profiles beside the
// worker's settings (`~/Library/Application Support/BRIMM Video/reel-kit-worker/netprobe.render.sb` and `netprobe.render-hf.sb`), runs
// Reel Kit's Python under each in turn, in the copy, in the render's own environment, and takes all three away at its end. It renders
// nothing, installs nothing, and touches no project of hers.
//
// It ends 0 and says PASS when every try under the Python's profile was refused by the sandbox and the control connected at least once;
// 1 and FAIL otherwise, saying why; 2 for a word it does not take.
//
// A dry run, away from the real Mac: NETPROBE_HOME (a made-up home, never the real one) with NETPROBE_SANDBOX_EXEC (a stand-in). The
// stand-in without a made-up home is refused, so that one left over from a dry run never runs against the real home.
// (tool/tests/render-netprobe.test.js runs it in a dry run.)
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TOOL = fileURLToPath(new URL("../../tool/", import.meta.url));
const from = (name) => import(join(TOOL, name));
const { hyperframesPins, reelKitEnv, venvPython } = await from("reel-kit.js");
const { SANDBOX_EXEC } = await from("reel-kit-profile.js");
const { renderProfiles } = await from("reel-kit-render.js");
const { freshTmp, settingsFileOf, workerTmp } = await from("reel-kit-worker.js");
const { writeWhole } = await from("reel-kit-worker-own.js");
const { factsOf, readSettings } = await from("settings.js");

const refuse = (line, code = 2) => {
  console.error(line);
  process.exit(code);
};

// --- The ports ---
const ports = process.argv.slice(2).length ? process.argv.slice(2) : ["8000", "8787"];
for (const port of ports) {
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) refuse(`${JSON.stringify(port)} is not a port: give whole numbers from 1 to 65535.`);
}

// --- Real run or dry run, decided before anything is read or written ---
const idOf = (path) => {
  try {
    const at = statSync(path);
    return `${at.dev}:${at.ino}`;
  } catch {
    return null;
  }
};
const realOf = (path) => {
  try {
    return realpathSync.native(resolve(path));
  } catch {
    return resolve(path);
  }
};
const trueHomes = [...new Set([homedir(), userInfo().homedir])];
const givenHome = process.env.NETPROBE_HOME;
const dry = Boolean(givenHome) && !trueHomes.some((one) => realOf(one) === realOf(givenHome) || (idOf(one) !== null && idOf(one) === idOf(givenHome)));
if (process.env.NETPROBE_SANDBOX_EXEC && !dry) refuse("NETPROBE_SANDBOX_EXEC is a stand-in for a dry run, and NETPROBE_HOME is not a made-up home: unset it for a real run, or set NETPROBE_HOME to a made-up home.");
const home = dry ? realOf(givenHome) : homedir();
const sandboxExec = dry ? process.env.NETPROBE_SANDBOX_EXEC || SANDBOX_EXEC : SANDBOX_EXEC;
console.log(`netprobe: ${dry ? "dry run" : "real"}, sandbox program ${sandboxExec}, home ${home}`);

const read = readSettings(home);
if (!read.settings) refuse(read.why ?? "This Mac's settings could not be read.", 1);
const python = venvPython(home);
try {
  lstatSync(python);
} catch {
  refuse(`Reel Kit's Python is not on this Mac (${python}): Reel Kit is set up first.`, 1);
}

// --- What the probe's Python does: a connection opened and closed, nothing sent ---
const CODE = [
  "import errno, socket, sys",
  "for port in sys.argv[1:]:",
  "    for host, family in ((\"127.0.0.1\", socket.AF_INET), (\"::1\", socket.AF_INET6)):",
  "        s = None",
  "        try:",
  "            s = socket.socket(family, socket.SOCK_STREAM)",
  "            s.settimeout(3)",
  "            s.connect((host, int(port)))",
  "            word = \"connected\"",
  "        except TimeoutError:",
  "            word = \"timeout\"",
  "        except OSError as e:",
  "            word = \"blocked\" if e.errno in (errno.EPERM, errno.EACCES) else \"refused\" if e.errno == errno.ECONNREFUSED else f\"other-{e.errno}\"",
  "        finally:",
  "            if s is not None:",
  "                s.close()",
  "        print(host, port, word, flush=True)"
].join("\n");
const SAID = { connected: "connected (nothing was sent)", blocked: "blocked by the sandbox", refused: "nothing listening", timeout: "no answer in 3 seconds", none: "no answer from the probe's Python" };

// --- The render's own two profiles, for a copy of a render's shape in a temp folder of the probe's ---
const checkout = resolve(TOOL, "..");
const tmp = workerTmp(home, "netprobe.render");
const copy = join(tmp, "project");
const edit = join(tmp, "edit");
const place = dirname(settingsFileOf(home, "netprobe"));
const files = { python: join(place, "netprobe.render.sb"), hf: join(place, "netprobe.render-hf.sb") };
let verdict = 1;
try {
  freshTmp(tmp);
  mkdirSync(join(copy, "public"), { recursive: true });
  mkdirSync(edit);
  mkdirSync(place, { recursive: true });
  const profiles = renderProfiles({ checkout, home, copy, dir: edit, tmp, facts: factsOf(home, read.settings, {}), node: process.execPath });
  writeWhole(files.python, profiles.python);
  writeWhole(files.hf, profiles.hf);
  console.log(`The render's Python profile:        ${files.python}`);
  console.log(`HyperFrames' profile (the control): ${files.hf}`);
  const env = { ...reelKitEnv({ home, node: process.execPath, base: { HOME: home, LANG: process.env.LANG } }), ...hyperframesPins(home), TMPDIR: tmp };
  /** What the probe's Python said under the profile in `file`: `{ "<host>:<port>": word }`. */
  const tryUnder = (file, title) => {
    const ran = spawnSync(sandboxExec, ["-f", file, python, "-I", "-c", CODE, ...ports], { cwd: copy, env, encoding: "utf8", timeout: 120000 });
    const found = {};
    for (const line of String(ran.stdout ?? "").split("\n")) {
      const [host, port, word] = line.trim().split(" ");
      if (host && port && word) found[`${host}:${port}`] = word;
    }
    console.log(`${title}:`);
    for (const port of ports) for (const host of ["127.0.0.1", "::1"]) {
      const word = found[`${host}:${port}`] ?? "none";
      found[`${host}:${port}`] = word;
      console.log(`  ${host}:${port} ${SAID[word] ?? word}`);
    }
    if (ran.status !== 0) console.log(`  (it ended ${ran.status ?? ran.signal}: ${String(ran.stderr ?? "").trim().split("\n").slice(-3).join(" | ")})`);
    return found;
  };
  const inPython = tryUnder(files.python, "Under the render's Python profile");
  const inControl = tryUnder(files.hf, "Under HyperFrames' profile (the control)");
  const leaked = Object.entries(inPython).filter(([, word]) => word !== "blocked").map(([at, word]) => `${at} ${SAID[word] ?? word}`);
  if (leaked.length) console.log(`FAIL: under the render's Python profile not every try was refused by the sandbox: ${leaked.join(", ")}.`);
  else if (!Object.values(inControl).includes("connected")) console.log("FAIL: the control reached nothing, so the probe can't tell the sandbox's refusal from a server that is down: start the servers, or name a port one listens on.");
  else {
    console.log("PASS: from inside the render's Python profile every connection was refused by the sandbox, and the control reached a server on the same ports.");
    verdict = 0;
  }
} finally {
  for (const path of [tmp, files.python, files.hf]) {
    try {
      rmSync(path, { recursive: true, force: true });
    } catch (e) {
      console.log(`${path} could not be taken away: ${e.code || e.message}.`);
    }
  }
}
process.exit(verdict);

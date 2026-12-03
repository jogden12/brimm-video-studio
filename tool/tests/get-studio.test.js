// get-studio.sh (design 8, Phase 5): the script one pasted line runs. It refuses a development Mac, or settings it cannot judge,
// before it makes, loads or downloads anything; downloads the newest build that can take over into a run folder of its own; checks
// it; and hands over to it as a one-shot launchd job, whose result lines it prints. Each test runs a copy of the script, its lowest=
// line saying 5 unless the test says otherwise, in a made-up world: a home of its own (HOME), an Applications folder of its own
// (BRIMM_GET_APPLICATIONS), and a folder of stand-ins first on the script's PATH (BRIMM_GET_PATH), then /usr/bin and /bin for the
// Mac's own plutil, ditto, stat and shasum, which only ever read or write made-up files. Each stand-in writes its line into the
// `ran` file: curl serves the made-up feed and zips from files; codesign and spctl say what the real ones would of a copy signed by
// the line's team and notarized, or not; launchctl's print says whether the job runs, and its bootstrap starts the world's job.zsh,
// never the program in the copy, with the job file's arguments. Nothing is fetched, signed, assessed, installed or loaded, and the
// Mac's own home, Applications and launchd are never looked at. The two made-up apps, builds 5 and 6, are zipped with the real
// ditto. The tests that run the script need a Mac, which has zsh, ditto and plutil; anywhere else they skip themselves and say why.
// The script's text is read on Linux too.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUNDLE_ID, FEED } from "../studio-app/build-info.js";
import { RELEASES_URL } from "../studio-app/release.js";
import { settingsFile } from "../settings.js";
import { RUN_FOLDER, installRoot } from "../take-over-copies.js";
import { TAKE_OVER_SAY } from "../take-over.js";
import { appcastTo } from "./studio-app-ship-world.js";

/** The script in this checkout. */
const SCRIPT = fileURLToPath(new URL("../studio-app/get-studio.sh", import.meta.url));
const notAMac = process.platform !== "darwin" || !existsSync("/bin/zsh") || !existsSync("/usr/bin/ditto") || !existsSync("/usr/bin/plutil") ? "get-studio.sh runs on a Mac, which has zsh, ditto and plutil" : false;
/** The made-up team that signs the made-up copies. */
const TEAM = "TEAMTEST01";
const APP = "BRIMM Video Studio.app";
const LABEL = "com.thebrimm.take-over";
const JOB_FILE = `${LABEL}.plist`;
/** The words of the line a person pastes, at their plainest. */
const LINE = ["--team", TEAM];
/** What the script says, word for word. */
const SAY = {
  usage: "Say: /bin/zsh -f get-studio.sh --team <team> [--build <n> --zip <sha256>] [--updates early]",
  already: "BRIMM Video Studio is already being installed on this Mac. Wait for it to finish, then paste the line again.",
  host: "The update host could not be reached, so nothing was changed. Check this Mac's internet connection, then paste the line again.",
  cannot: (n) => `Build ${n} of BRIMM Video Studio cannot install itself from this line, so nothing was changed.`,
  notThere: (n) => `Build ${n} of BRIMM Video Studio is not on the update host, so nothing was changed.`,
  noRelease: "No release of BRIMM Video Studio is ready for this Mac yet, so nothing was changed.",
  stranger: "The update host named a download that is not BRIMM Video Studio's, so nothing was changed.",
  downloading: (n) => `Downloading BRIMM Video Studio, build ${n}.`,
  notTheOne: "The download is not the one this line names, so nothing was changed.",
  notWhole: "The download did not come whole, so nothing was changed. Paste the line again.",
  notReady: "BRIMM Video Studio's install folder on this Mac could not be made ready, so nothing was changed. Ask Jason.",
  untrusted: (what) => `The download is not a BRIMM Video Studio this line trusts (${what}), so nothing was changed.`,
  handing: "Handing over to the new copy.",
  notStarted: "macOS did not start the new copy, so nothing was changed.",
  hidden: (place) => `The install stopped part way, and the older copy of BRIMM Video Studio is hidden in ${place}. Paste the line again, which puts it back.`,
  stopped: (n, place) => `BRIMM Video Studio, build ${n}, is in ${place}, but the install stopped before it was finished on this Mac. Open BRIMM Video Studio once, and it finishes.`,
  unsaid: "The install ended without saying how. Open BRIMM Video Studio to see how this Mac stands.",
  notPut: "The install stopped before BRIMM Video Studio was put on this Mac, so nothing was changed. Paste the line again.",
  still: "BRIMM Video Studio is still being installed, and goes on by itself. This window can be closed.",
  root: "This window works as the Mac's administrator, after sudo, so nothing was changed. Paste the line in a new window."
};
/** The requirement the line's team gives the new copy, as the script hands it to codesign. */
const REQUIREMENT = `=anchor apple generic and identifier "com.thebrimm.video-studio" and certificate 1[field.1.2.840.113635.100.6.2.6] and certificate leaf[field.1.2.840.113635.100.6.1.13] and certificate leaf[subject.OU] = "${TEAM}"`;
/** What the take-over's stand-in writes for build `n` installed: its lines, the last END installed. */
const says = (n) => [TAKE_OVER_SAY.putting, TAKE_OVER_SAY.installed(`1.0.${n}`, n), "END installed"].join("\n");
/** What the script prints for a whole run that installs build `n`. */
const wholeRun = (n) => [SAY.downloading(n), SAY.handing, TAKE_OVER_SAY.putting, TAKE_OVER_SAY.installed(`1.0.${n}`, n)];

const said = (r) => `status ${r.status}\n--- stdout\n${r.stdout}--- stderr\n${r.stderr}`;
/** That the run `r` ended with `status`, printed exactly `lines`, a line each, and said nothing on its standard error. */
function ends(r, status, lines) {
  assert.equal(r.status, status, said(r));
  assert.equal(r.stdout, lines.map((line) => `${line}\n`).join(""), said(r));
  assert.equal(r.stderr, "", said(r));
}
const sha256Of = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
/** The plist at `file`, as the Mac's own plutil reads it. */
function plistOf(file) {
  const read = spawnSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", "--", file], { encoding: "utf8" });
  assert.equal(read.status, 0, read.stderr);
  return JSON.parse(read.stdout);
}
/** The script's text. */
const scriptText = () => readFileSync(SCRIPT, "utf8");

/** An app's Info.plist, as XML, which the Mac's own plutil reads. */
const infoPlist = ({ id, version }) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>CFBundleIdentifier</key>\n\t<string>${id}</string>\n\t<key>CFBundleVersion</key>\n\t<string>${version}</string>\n</dict>\n</plist>\n`;
/** A made-up copy at the folder `app`: its Info.plist naming `id` (Studio's unless said) and `version`, and with `takeOver` the
    take-over's program, Contents/Resources/Studio/tool/take-over.js, which is never run. */
function makeApp(app, { id = BUNDLE_ID, version, takeOver = true }) {
  mkdirSync(join(app, "Contents", "Resources", "Studio", "tool"), { recursive: true });
  writeFileSync(join(app, "Contents", "Info.plist"), infoPlist({ id, version }));
  if (takeOver) writeFileSync(join(app, "Contents", "Resources", "Studio", "tool", "take-over.js"), "// A made-up take-over, never run.\n");
}

/** The made-up apps' zips, made once with the real ditto in a folder of their own: `zip5` and `zip6`, the builds 5 and 6, and
    `zipOf(name, app)` for another, `app` as makeApp takes it. */
function makeKit() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "get-studio-kit-")));
  const zipOf = (name, app) => {
    const folder = join(root, name);
    makeApp(join(folder, APP), app);
    const zip = join(root, `${name}.zip`);
    const made = spawnSync("/usr/bin/ditto", ["-c", "-k", "--keepParent", join(folder, APP), zip], { encoding: "utf8" });
    assert.equal(made.status, 0, made.stderr);
    return zip;
  };
  const cleanup = () => rmSync(root, { recursive: true, force: true });
  try {
    return { zip5: zipOf("5", { version: "5" }), zip6: zipOf("6", { version: "6" }), zipOf, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

/** The feed of builds 1 to 6, each from `betaFrom` on tagged beta, as ship.sh's tests have it, with the length of each build in
    `zips` (its zip, by build) made that zip's size. */
const feedOf = (zips, { betaFrom = 6 } = {}) =>
  Object.entries(zips).reduce(
    (xml, [build, zip]) => xml.replace(`BRIMM-Video-Studio-1.0.${build}.zip" length="1"`, `BRIMM-Video-Studio-1.0.${build}.zip" length="${statSync(zip).size}"`),
    appcastTo(6, { betaFrom })
  );

/** The stand-ins, each first on the script's PATH, and each writing its line into $RAN. */
const STAND_INS = {
  // curl: copies the feed ($FEED_FILE) or a zip the world serves ($WORLD/zips/<name>) to its -o file, and ends with 22, as curl -f
  // does when the host answers with an error, for $CURL_FAIL's url or one the world does not serve. When it fetches the feed, it
  // writes what the script's lock holds then into $WORLD/lock-at-curl. With $CURL_STALL set, a zip comes down part way and stalls:
  // a part of it in the -o file, $WORLD/stalled made, and twenty seconds asleep.
  curl: `#!/bin/zsh -f
print -r -- "curl $*" >> $RAN
url=$argv[-1] out=""
for (( i = 1; i < $#; i++ )); do [[ $argv[i] == -o ]] && out=$argv[i+1]; done
lock="$HOME/Library/Application Support/BRIMM Video/install/get-studio.lock/pid"
if [[ $url == "${FEED}" && -f $lock ]]; then print -r -- "$(<"$lock")" >> $WORLD/lock-at-curl; fi
if [[ -n \${CURL_FAIL-} && $url == "$CURL_FAIL" ]]; then exit 22; fi
if [[ $url == "${FEED}" ]]; then cp -- "$FEED_FILE" "$out"; exit; fi
name=\${url#"${RELEASES_URL}"}
if [[ $name == "$url" || ! -f $WORLD/zips/$name ]]; then exit 22; fi
if [[ -n \${CURL_STALL-} ]]; then print -r -- "part of a zip" > "$out"; : > $WORLD/stalled; exec /bin/sleep 20; fi
cp -- "$WORLD/zips/$name" "$out"
`,
  // codesign: --verify ends with 0 only when $FAIL_CODESIGN is unset and the requirement after -R is Studio's, Developer ID's, and
  // names the team the copy is signed by ($TEAM_SAYS, the line's unless said), quoted or not: the line's requirement, or a copy's
  // designated one. -d -r- prints $OLD_REQ, or a Developer ID copy's designated requirement whose team is $OLD_TEAM.
  codesign: `#!/bin/zsh -f
print -r -- "codesign $*" >> $RAN
if [[ $1 == --verify ]]; then
  [[ -z \${FAIL_CODESIGN-} ]] || exit 3
  req=""
  for (( i = 1; i < $#; i++ )); do [[ $argv[i] == -R ]] && req=$argv[i+1]; done
  team=\${TEAM_SAYS:-${TEAM}}
  [[ $req == '=anchor apple generic and identifier "com.thebrimm.video-studio"'* ]] || exit 3
  [[ $req == *"subject.OU] = \\"$team\\""* || $req == *"subject.OU] = $team"* ]] || exit 3
  exit 0
fi
if [[ $1 == -d ]]; then
  if [[ -n \${OLD_REQ-} ]]; then print -r -- "$OLD_REQ"; exit 0; fi
  print -r -- "designated => anchor apple generic and identifier \\"com.thebrimm.video-studio\\" and (certificate leaf[field.1.2.840.113635.100.6.1.9] /* exists */ or certificate 1[field.1.2.840.113635.100.6.2.6] /* exists */ and certificate leaf[field.1.2.840.113635.100.6.1.13] /* exists */ and certificate leaf[subject.OU] = \${OLD_TEAM:-${TEAM}})"
  exit 0
fi
exit 2
`,
  // spctl: says on its standard error, as the real one does, that the copy is accepted, and $SPCTL_SAYS for its source.
  spctl: `#!/bin/zsh -f
print -r -- "spctl $*" >> $RAN
print -u2 -r -- "$argv[-1]: accepted"
print -u2 -r -- "\${SPCTL_SAYS:-source=Notarized Developer ID}"
`,
  // launchctl: print says, as launchd does, that the job is about to start (state = spawn scheduled, runs = 0) while
  // $WORLD/spawn-left holds a number above 0, which each such answer counts down; that it runs (runs = 1) while $WORLD/job-pid
  // names a live process; that it is loaded and not running, having run $JOB_RUNS times (1 unless said), while $WORLD/job-loaded is
  // there; and ends with 113 otherwise. bootstrap ends with 5 when $BOOTSTRAP_FAILS is set; else it makes job-loaded, writes
  // $SPAWN_LOOKS, when it is set, into spawn-left, copies the job file to $WORLD/job.plist and its mode to $WORLD/job-mode, and starts
  // $WORLD/job.zsh in the background with the job file's ProgramArguments, its output going to the job's log as launchd's would,
  // writing its process number into job-pid and adding it to $WORLD/jobs, beside the time it started as the Mac's own ps says it in
  // the C locale (none when it has ended already). bootout takes job-loaded away.
  launchctl: `#!/bin/zsh -f
print -r -- "launchctl $*" >> $RAN
case $1 in
  print)
    if [[ -f $WORLD/spawn-left ]] && (( $(<$WORLD/spawn-left) > 0 )); then
      print -r -- $(( $(<$WORLD/spawn-left) - 1 )) > $WORLD/spawn-left
      print -r -- "$2 = {"$'\\n\\t'"active count = 0"$'\\n\\t'"state = spawn scheduled"$'\\n\\t'"runs = 0"$'\\n'"}"
      exit 0
    fi
    if [[ -f $WORLD/job-pid ]] && kill -0 "$(<$WORLD/job-pid)" 2>/dev/null; then
      print -r -- "$2 = {"$'\\n\\t'"active count = 1"$'\\n\\t'"state = running"$'\\n\\t'"runs = 1"$'\\n'"}"
      exit 0
    fi
    if [[ -f $WORLD/job-loaded ]]; then
      print -r -- "$2 = {"$'\\n\\t'"active count = 0"$'\\n\\t'"state = not running"$'\\n\\t'"runs = \${JOB_RUNS:-1}"$'\\n'"}"
      exit 0
    fi
    print -u2 -r -- "Could not find service in domain for user gui."
    exit 113 ;;
  bootstrap)
    if [[ -n \${BOOTSTRAP_FAILS-} ]]; then print -u2 -r -- "Bootstrap failed: 5: Input/output error"; exit 5; fi
    file=$3
    : > $WORLD/job-loaded
    [[ -z \${SPAWN_LOOKS-} ]] || print -r -- $SPAWN_LOOKS > $WORLD/spawn-left
    cp -- "$file" $WORLD/job.plist
    stat -f %Lp "$file" > $WORLD/job-mode
    args=() i=0
    while arg=$(plutil -extract ProgramArguments.$i raw -o - -- "$file" 2>/dev/null); do args+=("$arg"); (( i++ )); done
    out=$(plutil -extract StandardOutPath raw -o - -- "$file")
    err=$(plutil -extract StandardErrorPath raw -o - -- "$file")
    /bin/zsh -f $WORLD/job.zsh "\${args[@]}" < /dev/null >> "$out" 2>> "$err" &!
    print -r -- $! > $WORLD/job-pid
    print -r -- "$! $(LC_ALL=C /bin/ps -o lstart= -p $! 2>/dev/null)" >> $WORLD/jobs
    exit 0 ;;
  bootout)
    rm -f -- $WORLD/job-loaded
    exit 0 ;;
esac
exit 64
`
};

/** The take-over's stand-in, which launchctl's starts in place of the program in the copy: it runs `first`, writes $JOB_SAYS's lines
    into the result file 0.2 s apart, as the take-over does, and runs `last`. It leaves its run folder, which the take-over would
    remove, so that a folder still there after a run is one the script left. It sleeps by /bin/sleep, never a stand-in's. */
const jobWith = ({ first = "", last = "" } = {}) => `#!/bin/zsh -f
${first}
result="$HOME/Library/Application Support/BRIMM Video/install/take-over.txt"
for line in "\${(@f)JOB_SAYS}"; do
  [[ -n $line ]] || continue
  print -r -- "$line" >> "$result"
  /bin/sleep 0.2
done
${last}
`;

/** A stand-in for sleep that writes what it is asked into $WORLD/sleeps and sleeps a tenth of a second whatever that is: the
    script's looks come quick, and the file says how long each was meant to be. */
const tellingSleep = `#!/bin/zsh -f\nprint -r -- "$*" >> $WORLD/sleeps\nexec /bin/sleep 0.1\n`;

/** Commands of nine characters or fewer, short enough to pass the nine-character limit beside each check's <->, so that only the
    <-> stops them, each making a file, r, in the working folder: in the subscript of _, which is always set, the form zsh's
    arithmetic runs; and after a digit, which zsh's arithmetic takes for a bad math expression. */
const SHORT = ["_[$(>r)]", "7$(>r)"];

/** When each process of `pids` started, from one listing of the Mac's own ps: by pid, as a string, for each that it lists, the
    spaces in the start time made single. A pid it does not list has ended. ps words the time in the C locale here, as it does in the
    launchctl stand-in's bootstrap: another locale words it otherwise. */
function startsOf(pids) {
  const starts = new Map();
  if (pids.length === 0) return starts;
  const listed = spawnSync("/bin/ps", ["-o", "pid=,lstart=", "-p", pids.join(",")], { encoding: "utf8", env: { LC_ALL: "C" } });
  for (const line of (listed.stdout ?? "").split("\n")) {
    const [, pid, start] = line.match(/^\s*([1-9]\d*)\s+(\S.*\S)\s*$/) ?? [];
    if (pid) starts.set(pid, start.replace(/\s+/g, " "));
  }
  return starts;
}

/** Whether, within `ms` milliseconds (a look every 50), ps lists `pid` no longer, or, given `start` (as startsOf has it), no longer
    with that start time. */
function goneWithin(pid, ms, start) {
  const until = Date.now() + ms;
  for (;;) {
    const now = startsOf([pid]).get(String(pid));
    if (now === undefined || (start !== undefined && now !== start)) return true;
    if (Date.now() >= until) return false;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
}

let kit;

/**
 * A made-up Mac in a folder of its own, removed by `cleanup`: `home` (named `homeName`), `apps` (its Applications), `install`
 * (Studio's install folder in that home, not made yet), the stand-ins (STAND_INS, with `standIns` added or put in their place),
 * `job.zsh` (`job`, jobWith's by default), the feed (`feed`, or feedOf's of `zips`), and the zips served, `zips` by build (builds 5
 * and 6 by default). The script, `script`, is a copy whose lowest= line says `lowest`. `envOf(env)` is the environment a run is
 * given: the world's, a look at the job every tenth of a second (BRIMM_GET_EVERY 1), with `env` over it, and a name given undefined
 * left out. `run(args, env, cwd)` runs the script as a pasted line would, under a umask of 002, which the script must set right, in
 * the working folder `cwd` (the test's own unless said): { status, stdout, stderr, pid }. `ranLines()` gives the stand-ins' lines,
 * `ranAny(start)` whether one starts with `start`, and `runFolders()` the names in the install folder that RUN_FOLDER matches.
 * `cleanup({ kill })` first stops each job the launchctl stand-in started that is still running, by `kill` (process.kill unless a
 * test gives a stand-in).
 */
function world({ lowest = 5, job = jobWith(), zips = { 5: kit.zip5, 6: kit.zip6 }, feed, standIns = {}, homeName = "home" } = {}) {
  // The script is read before the world's folder is made, so that a script that is not there leaves no folder behind.
  const text = scriptText();
  assert.match(text, /^lowest=\d+$/m, "the script's lowest= line");
  const root = realpathSync(mkdtempSync(join(tmpdir(), "get-studio-")));
  const home = join(root, homeName);
  const apps = join(root, "apps");
  const bin = join(root, "bin");
  const served = join(root, "zips");
  const tmp = join(root, "tmp");
  for (const folder of [home, apps, bin, served, tmp]) mkdirSync(folder);
  for (const [build, zip] of Object.entries(zips)) copyFileSync(zip, join(served, `BRIMM-Video-Studio-1.0.${build}.zip`));
  const feedFile = join(root, "feed.xml");
  writeFileSync(feedFile, feed ?? feedOf(zips));
  const script = join(root, "get-studio.sh");
  writeFileSync(script, text.replace(/^lowest=\d+$/m, `lowest=${lowest}`));
  writeFileSync(join(root, "job.zsh"), job);
  for (const [name, body] of Object.entries({ ...STAND_INS, ...standIns })) {
    writeFileSync(join(bin, name), body);
    chmodSync(join(bin, name), 0o755);
  }
  const ran = join(root, "ran");
  const ranLines = () => (existsSync(ran) ? readFileSync(ran, "utf8").split("\n").filter(Boolean) : []);
  const install = installRoot(home);
  const envOf = (env = {}) =>
    Object.fromEntries(
      Object.entries({
        HOME: home,
        TMPDIR: tmp,
        PATH: "/usr/bin:/bin",
        BRIMM_GET_PATH: `${bin}:/usr/bin:/bin`,
        BRIMM_GET_APPLICATIONS: apps,
        BRIMM_GET_LIMIT: "30",
        BRIMM_GET_END_WAIT: "10",
        BRIMM_GET_EVERY: "1",
        WORLD: root,
        RAN: ran,
        FEED_FILE: feedFile,
        JOB_SAYS: says(5),
        ...env
      }).filter(([, value]) => value !== undefined)
    );
  return {
    root,
    home,
    apps,
    install,
    ran,
    feedFile,
    served,
    script,
    envOf,
    run: (args, env = {}, cwd) =>
      spawnSync("/bin/sh", ["-c", 'umask 002; exec /bin/zsh -f "$0" "$@"', script, ...args], {
        encoding: "utf8",
        timeout: 90000,
        env: envOf(env),
        cwd
      }),
    ranLines,
    ranAny: (start) => ranLines().some((line) => line.startsWith(start)),
    runFolders: () => (existsSync(install) ? readdirSync(install).filter((name) => RUN_FOLDER.test(name)).sort() : []),
    cleanup({ kill = (pid, signal) => process.kill(pid, signal) } = {}) {
      // A job the launchctl stand-in started is stopped only while it is still that job (gotchas.md, "A pid or a process group's
      // number is only good at the moment it is read"): its pid, a positive whole number, listed by one ps with the start time recorded
      // beside it at bootstrap. One gone by its bootstrap recorded none, and one ended since is not listed: neither is signalled.
      const jobs = join(root, "jobs");
      const recorded = new Map();
      for (const line of existsSync(jobs) ? readFileSync(jobs, "utf8").split("\n") : []) {
        const [, pid, start] = line.match(/^([1-9]\d*) (\S.*\S)\s*$/) ?? [];
        if (pid) recorded.set(pid, start.replace(/\s+/g, " "));
      }
      for (const [pid, start] of startsOf([...recorded.keys()])) {
        if (start !== recorded.get(pid)) continue;
        try {
          kill(Number(pid), "SIGKILL");
        } catch {
          // It ended between the listing and the signal.
        }
      }
      rmSync(root, { recursive: true, force: true });
    }
  };
}

/** Runs `test` in a new world made with `options`, and removes the world whatever happens. */
function inWorld(options, test) {
  const w = world(options);
  try {
    test(w);
  } finally {
    w.cleanup();
  }
}

/** The lines a zip was fetched by, and whether any job was handed over. */
const zipFetched = (w) => w.ranLines().some((line) => line.startsWith("curl ") && line.endsWith(".zip"));
const handedOver = (w) => w.ranAny("launchctl bootstrap ");
/** The names in the world's install folder, sorted: none when it is not there. */
const leftIn = (w) => (existsSync(w.install) ? readdirSync(w.install).sort() : []);

/** Runs the script as `w.run` does, but in a process group of its own and without waiting: once the file `ready` is there, it sends
    `signal` to the whole group, as Control-C or a closed window does to what runs in Terminal. Resolves to { status, signal,
    stdout, stderr }. */
function signalled(w, args, env, ready, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn("/bin/sh", ["-c", 'umask 002; exec /bin/zsh -f "$0" "$@"', w.script, ...args], { detached: true, env: w.envOf(env) });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (text) => (stdout += text));
    child.stderr.setEncoding("utf8").on("data", (text) => (stderr += text));
    const began = Date.now();
    const send = (what) => {
      try {
        process.kill(-child.pid, what);
      } catch {
        // The group has ended already.
      }
    };
    const look = setInterval(() => {
      if (existsSync(ready)) {
        clearInterval(look);
        send(signal);
      } else if (Date.now() - began > 30000) {
        clearInterval(look);
        send("SIGKILL");
      }
    }, 20);
    child.on("error", (error) => {
      clearInterval(look);
      reject(error);
    });
    child.on("close", (status, killedBy) => {
      clearInterval(look);
      resolve({ status, signal: killedBy, stdout, stderr });
    });
  });
}

describe("get-studio.sh", { skip: notAMac }, () => {
  before(() => {
    kit = makeKit();
  });
  after(() => kit?.cleanup());

  it("takes the newest proven build, hands over, prints the lines and tidies up", () => {
    inWorld({}, (w) => {
      const r = w.run(LINE);
      ends(r, 0, wholeRun(5));
      const folders = w.runFolders();
      assert.equal(folders.length, 1, folders.join(", "));
      assert.ok(folders[0].startsWith("5-"), folders[0]);
      const dir = join(w.install, folders[0]);
      // The job file, the result file, the feed, the job's log and the lock are gone; the run folder is left, its copy in it and its
      // download not: the script removes no copy once it has handed over.
      assert.deepEqual(readdirSync(w.install), [folders[0]]);
      assert.deepEqual(readdirSync(dir), [APP]);
      assert.equal(existsSync(join(w.home, "Library", "LaunchAgents")), false);

      const job = plistOf(join(w.root, "job.plist"));
      assert.deepEqual(Object.keys(job).sort(), ["AssociatedBundleIdentifiers", "Label", "LimitLoadToSessionType", "ProgramArguments", "RunAtLoad", "StandardErrorPath", "StandardOutPath"]);
      assert.equal(job.Label, LABEL);
      assert.deepEqual(job.ProgramArguments, [`${dir}/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio`, "--take-over"]);
      assert.equal(job.RunAtLoad, true);
      assert.equal(job.LimitLoadToSessionType, "Aqua");
      assert.deepEqual(job.AssociatedBundleIdentifiers, [BUNDLE_ID]);
      assert.equal(job.StandardOutPath, join(w.install, "take-over.log"));
      assert.equal(job.StandardErrorPath, join(w.install, "take-over.log"));
      assert.equal(readFileSync(join(w.root, "job-mode"), "utf8").trim(), "644");

      const lines = w.ranLines();
      const uid = process.getuid();
      const signature = lines.indexOf(`codesign --verify --deep --strict -R ${REQUIREMENT} ${dir}/${APP}`);
      const order = [
        lines.indexOf(`curl -q -fsS --proto =https --max-time 60 -o ${w.install}/appcast.xml ${FEED}`),
        lines.indexOf(`curl -q -fsS --proto =https --connect-timeout 60 --speed-limit 1024 --speed-time 120 --max-time 1800 -o ${dir}/download.zip ${RELEASES_URL}BRIMM-Video-Studio-1.0.5.zip`),
        signature,
        lines.indexOf(`spctl -a -t exec -vv ${dir}/${APP}`),
        lines.indexOf(`launchctl bootstrap gui/${uid} ${w.install}/${JOB_FILE}`),
        lines.lastIndexOf(`launchctl bootout gui/${uid}/${LABEL}`)
      ];
      assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), lines.join("\n"));
      assert.equal(lines.filter((line) => line.startsWith("launchctl bootout ")).length, 1, lines.join("\n"));
    });
  });

  it("--build takes that build whatever its tag, checks its zip's SHA-256, and --updates early reaches the job", () => {
    inWorld({}, (w) => {
      const r = w.run([...LINE, "--build", "6", "--zip", sha256Of(kit.zip6), "--updates", "early"], { JOB_SAYS: says(6) });
      ends(r, 0, wholeRun(6));
      const [folder] = w.runFolders();
      assert.ok(folder.startsWith("6-"), folder);
      const dir = join(w.install, folder);
      assert.ok(w.ranLines().includes(`curl -q -fsS --proto =https --connect-timeout 60 --speed-limit 1024 --speed-time 120 --max-time 1800 -o ${dir}/download.zip ${RELEASES_URL}BRIMM-Video-Studio-1.0.6.zip`), w.ranLines().join("\n"));
      assert.deepEqual(plistOf(join(w.root, "job.plist")).ProgramArguments, [`${dir}/BRIMM Video Studio.app/Contents/MacOS/BRIMM Video Studio`, "--take-over", "--updates", "early"]);
    });
    inWorld({}, (w) => {
      const other = createHash("sha256").update("another text").digest("hex");
      const r = w.run([...LINE, "--build", "6", "--zip", other]);
      ends(r, 1, [SAY.downloading(6), SAY.notTheOne]);
      assert.ok(zipFetched(w));
      assert.deepEqual(w.runFolders(), []);
      assert.equal(handedOver(w), false);
      // A stop before the hand-over leaves only the install folder: no run folder, no feed, no lock.
      assert.deepEqual(leftIn(w), []);
    });
  });

  it("a download gone before its SHA-256 is taken stops there, and zsh's own words for a file it cannot open never reach the window", () => {
    // stat's stand-in answers for the download as the real stat does, then takes it away, so that the hash finds no file to open.
    const stat = `#!/bin/zsh -f\nsaid=$(/usr/bin/stat "$@") || exit\n[[ $argv[-1] == */download.zip ]] && /bin/rm -f -- "$argv[-1]"\nprint -r -- "$said"\n`;
    inWorld({ standIns: { stat } }, (w) => {
      const r = w.run([...LINE, "--build", "6", "--zip", sha256Of(kit.zip6)]);
      ends(r, 1, [SAY.downloading(6), SAY.notTheOne]);
      assert.equal(handedOver(w), false);
      assert.deepEqual(leftIn(w), []);
    });
  });

  it("a development Mac, or settings that cannot be judged, are refused before anything is made, loaded or downloaded", () => {
    for (const [text, say] of [
      ['{"version":1,"machine":"Studio Test","mode":"dev"}\n', TAKE_OVER_SAY.dev],
      // A mark plutil does not see at the top, which the file's text shows.
      ['{"version": 1, "machine": "Studio Test", "before": {"mode" : "dev"}}\n', TAKE_OVER_SAY.dev],
      ["{", TAKE_OVER_SAY.settings],
      ['{"machine":"Studio Test"}\n', TAKE_OVER_SAY.settings],
      ['{"version":2,"machine":"Studio Test"}\n', TAKE_OVER_SAY.settings]
    ]) {
      inWorld({}, (w) => {
        mkdirSync(dirname(settingsFile(w.home)), { recursive: true });
        writeFileSync(settingsFile(w.home), text);
        const r = w.run(LINE);
        ends(r, 1, [say]);
        assert.equal(w.ranAny("curl "), false, text);
        assert.equal(w.ranAny("launchctl "), false, text);
        assert.equal(existsSync(w.install), false, text);
      });
    }
    inWorld({}, (w) => {
      mkdirSync(dirname(settingsFile(w.home)), { recursive: true });
      writeFileSync(settingsFile(w.home), '{"version":1,"machine":"Studio Test"}\n');
      const r = w.run(LINE, { CURL_FAIL: FEED });
      ends(r, 1, [SAY.host]);
      assert.ok(w.ranLines().some((line) => line.startsWith("curl ") && line.endsWith(` ${FEED}`)), w.ranLines().join("\n"));
    });
  });

  it("a line pasted as the Mac's administrator, after sudo, stops in step 1, before anything is made, loaded or downloaded", () => {
    // id's stand-in says the user is root (0), as it does in a window where sudo -s was run, whose home is still the person's.
    const id = `#!/bin/zsh -f\nprint -r -- "id $*" >> $RAN\nprint -r -- 0\n`;
    inWorld({ standIns: { id } }, (w) => {
      const r = w.run(LINE);
      ends(r, 1, [SAY.root]);
      assert.ok(w.ranAny("id -u"), w.ranLines().join("\n"));
      assert.equal(w.ranAny("curl "), false);
      assert.equal(w.ranAny("launchctl "), false);
      assert.equal(existsSync(w.install), false);
      assert.equal(existsSync(join(w.home, "Library")), false);
    });
  });

  it("a build older than the take-over is refused before any download", () => {
    inWorld({ lowest: 6 }, (w) => {
      let r = w.run([...LINE, "--build", "5", "--zip", sha256Of(kit.zip5)]);
      ends(r, 1, [SAY.cannot(5)]);
      assert.equal(zipFetched(w), false);
      assert.equal(handedOver(w), false);
      // Without --build, the newest proven build is 5, below the lowest.
      r = w.run(LINE);
      ends(r, 1, [SAY.noRelease]);
      assert.equal(zipFetched(w), false);
      assert.equal(handedOver(w), false);
      assert.deepEqual(w.runFolders(), []);
      assert.deepEqual(leftIn(w), []);
    });
  });

  it("a home whose name holds XML's characters, a backslash or a new line takes the line as any other", () => {
    // &, <, >, ' and " reach the job file through the script's own escape, and launchd reads them back as they are.
    inWorld({ homeName: `home & <one> 'two' "three"` }, (w) => {
      const r = w.run(LINE);
      ends(r, 0, wholeRun(5));
      const [folder] = w.runFolders();
      const job = plistOf(join(w.root, "job.plist"));
      assert.deepEqual(job.ProgramArguments, [`${join(w.install, folder)}/${APP}/Contents/MacOS/BRIMM Video Studio`, "--take-over"]);
      assert.equal(job.StandardOutPath, join(w.install, "take-over.log"));
      assert.equal(job.StandardErrorPath, join(w.install, "take-over.log"));
    });
    // shasum writes the name of a file whose name holds a backslash or a new line escaped, its line starting with a backslash: the
    // zip a line names is still found to be the one, through to the hand-over.
    for (const homeName of ["home\\one", "home\none"]) {
      inWorld({ homeName }, (w) => {
        const r = w.run([...LINE, "--build", "6", "--zip", sha256Of(kit.zip6)], { JOB_SAYS: says(6) });
        ends(r, 0, wholeRun(6));
        assert.ok(handedOver(w), JSON.stringify(homeName));
        const [folder] = w.runFolders();
        const job = plistOf(join(w.root, "job.plist"));
        assert.deepEqual(job.ProgramArguments, [`${join(w.install, folder)}/${APP}/Contents/MacOS/BRIMM Video Studio`, "--take-over"]);
      });
    }
  });

  it("a download that holds no take-over is never started", () => {
    inWorld({ zips: { 5: kit.zipOf("5-without", { version: "5", takeOver: false }), 6: kit.zip6 } }, (w) => {
      const r = w.run(LINE);
      ends(r, 1, [SAY.downloading(5), SAY.cannot(5)]);
      assert.deepEqual(w.runFolders(), []);
      assert.equal(w.ranAny("spctl "), false);
      assert.equal(handedOver(w), false);
      assert.deepEqual(leftIn(w), []);
    });
  });

  it("a newer copy in Applications stops before the download, and one whose build is not a number is passed over, its command never run", () => {
    inWorld({}, (w) => {
      makeApp(join(w.apps, APP), { version: "7" });
      const r = w.run(LINE);
      ends(r, 0, [TAKE_OVER_SAY.newer(7, 5)]);
      assert.equal(zipFetched(w), false);
      assert.equal(handedOver(w), false);
      assert.deepEqual(w.runFolders(), []);
      // The feed it read goes too.
      assert.deepEqual(leftIn(w), []);
    });
    // The highest of the copies in either folder decides, whatever a copy's name, so long as it holds "brimm" in any case, as the
    // take-over's own look has it (findCopies): no other app's Info.plist is read.
    inWorld({}, (w) => {
      makeApp(join(w.apps, APP), { version: "4" });
      makeApp(join(w.apps, "Brimm Old.app"), { version: "8" });
      makeApp(join(w.home, "Applications", "BRIMM Video Studio 2.app"), { version: "7" });
      makeApp(join(w.apps, "Video Studio.app"), { version: "9" });
      const r = w.run(LINE);
      ends(r, 0, [TAKE_OVER_SAY.newer(8, 5)]);
      assert.equal(zipFetched(w), false);
    });
    // A copy with Studio's identifier whose build holds a command: in the subscript of an array that is always set, the form zsh's
    // arithmetic runs, or after a digit. Its build is not a number, so it is passed over, and the line goes on to the hand-over.
    for (const hidden of [(root) => `path[$(touch ${root}/ran-it)]`, (root) => `7$(touch ${root}/ran-it)`]) {
      inWorld({}, (w) => {
        makeApp(join(w.apps, "Brimm Other.app"), { version: hidden(w.root) });
        const r = w.run(LINE);
        assert.equal(existsSync(join(w.root, "ran-it")), false, `the command in ${hidden("<root>")} ran`);
        ends(r, 0, wholeRun(5));
        assert.ok(handedOver(w), hidden("<root>"));
      });
    }
  });

  it("a copy whose build is a command of nine characters or fewer is passed over too, and makes nothing in the working folder", () => {
    // Two copies with Studio's identifier, one for each short command, and a working folder of the run's own, made new and empty.
    assert.ok(SHORT.every((value) => value.length <= 9), SHORT.join(" "));
    inWorld({}, (w) => {
      SHORT.forEach((version, at) => makeApp(join(w.apps, `Brimm Short ${at + 1}.app`), { version }));
      const here = mkdtempSync(join(w.root, "here-"));
      const r = w.run(LINE, {}, here);
      assert.deepEqual(readdirSync(here), [], "a command in a copy's build made a file in the working folder");
      ends(r, 0, wholeRun(5));
      assert.ok(handedOver(w));
    });
  });

  it("a feed that cannot be read, no proven build, an unknown build, a stranger's url or a number that is not digits change nothing", () => {
    const zips = { 5: kit.zip5, 6: kit.zip6 };
    const feed = feedOf(zips);
    const zip5 = `${RELEASES_URL}BRIMM-Video-Studio-1.0.5.zip`;
    // Items a stranger could write, each holding a command where the build's number goes, and no tag: after a digit, and in the
    // subscript of an array that is always set, the form zsh's arithmetic runs.
    const hidden = (w) =>
      [`7$(touch ${w.root}/ran-it)`, `path[$(touch ${w.root}/ran-it)]`]
        .map((version) => `        <item>\n            <sparkle:version>${version}</sparkle:version>\n            <enclosure url="${RELEASES_URL}BRIMM-Video-Studio-1.0.7.zip" length="9" type="application/octet-stream"/>\n        </item>\n`)
        .join("");
    const cases = [
      [{}, { CURL_FAIL: FEED }, LINE, SAY.host],
      [{ feed: feedOf(zips, { betaFrom: 1 }) }, {}, LINE, SAY.noRelease],
      [{}, {}, [...LINE, "--build", "9", "--zip", sha256Of(kit.zip6)], SAY.notThere(9)],
      [{ feed: feed.replace(zip5, "https://example.com/BRIMM-Video-Studio-1.0.5.zip") }, {}, LINE, SAY.stranger],
      [{ feed: feed.replace(zip5, `${RELEASES_URL}BRIMM-Video-Studio-1.0.5.dmg`) }, {}, LINE, SAY.stranger],
      [{ feed: feed.replace(zip5, `${RELEASES_URL}other/BRIMM-Video-Studio-1.0.5.zip`) }, {}, LINE, SAY.stranger],
      [{ feed: feed.replace(zip5, `${RELEASES_URL}{BRIMM-Video-Studio-1.0.5,other}.zip`) }, {}, LINE, SAY.stranger],
      [{ feed: feed.replace(`1.0.5.zip" length="${statSync(kit.zip5).size}"`, '1.0.5.zip" length="1+1"') }, {}, LINE, SAY.stranger]
    ];
    for (const [options, env, args, say] of cases) {
      inWorld({ zips, ...options }, (w) => {
        const r = w.run(args, env);
        ends(r, 1, [say]);
        assert.equal(zipFetched(w), false, say);
        assert.equal(handedOver(w), false, say);
        assert.deepEqual(w.runFolders(), [], say);
        assert.deepEqual(leftIn(w), [], say);
      });
    }
    // The stranger's items are passed over, and the command in them never runs.
    const world7 = world({ zips });
    try {
      writeFileSync(world7.feedFile, feedOf(zips, { betaFrom: 1 }).replace("    </channel>", `${hidden(world7)}    </channel>`));
      const r = world7.run(LINE);
      assert.equal(existsSync(join(world7.root, "ran-it")), false, "a command hidden in the feed ran");
      ends(r, 1, [SAY.noRelease]);
      assert.equal(zipFetched(world7), false);
      assert.deepEqual(leftIn(world7), []);
    } finally {
      world7.cleanup();
    }
  });

  it("a download that is not whole, or not trusted, is removed and nothing is started", () => {
    const zips = { 5: kit.zip5, 6: kit.zip6 };
    const short = feedOf(zips).replace(`1.0.5.zip" length="${statSync(kit.zip5).size}"`, '1.0.5.zip" length="2"');
    const cases = [
      [{ zips, feed: short }, {}, SAY.notWhole],
      [{ zips }, { FAIL_CODESIGN: "1" }, SAY.untrusted("its signature")],
      [{ zips }, { TEAM_SAYS: "OTHERTEAM1" }, SAY.untrusted("its signature")],
      [{ zips: { 5: kit.zipOf("5-named-otherwise", { version: "5", id: "com.example.other" }), 6: kit.zip6 } }, {}, SAY.untrusted("its name")],
      [{ zips: { 5: kit.zipOf("5-says-4", { version: "4" }), 6: kit.zip6 } }, {}, SAY.untrusted("its build")],
      [{ zips }, { SPCTL_SAYS: "source=Developer ID" }, SAY.untrusted("its notarization")]
    ];
    for (const [options, env, say] of cases) {
      inWorld(options, (w) => {
        const r = w.run(LINE, env);
        ends(r, 1, [SAY.downloading(5), say]);
        assert.deepEqual(w.runFolders(), [], say);
        assert.equal(handedOver(w), false, say);
        // The assessment is the last check, so only a copy that failed it was assessed.
        assert.equal(w.ranAny("spctl "), say === SAY.untrusted("its notarization"), say);
        assert.deepEqual(leftIn(w), [], say);
      });
    }
  });

  it("a stop or a signal before the hand-over leaves only the install folder, its lock let go", async () => {
    // Control-C, or the window closed, while the zip comes down: the run folder with its part of the zip goes, and the feed, and the
    // lock is let go; nothing is handed over.
    for (const signal of ["SIGINT", "SIGHUP"]) {
      const w = world();
      try {
        const r = await signalled(w, LINE, { CURL_STALL: "1" }, join(w.root, "stalled"), signal);
        assert.equal(r.status, 1, `${signal}: ${said(r)}`);
        assert.equal(r.stdout, `${SAY.downloading(5)}\n`, `${signal}: ${said(r)}`);
        assert.equal(r.stderr, "", `${signal}: ${said(r)}`);
        assert.ok(existsSync(join(w.root, "stalled")), signal);
        assert.deepEqual(leftIn(w), [], signal);
        assert.equal(handedOver(w), false, signal);
      } finally {
        w.cleanup();
      }
    }
  });

  it("a copy in Applications signed by another team stops it before the hand-over", () => {
    const otherTeam = 'designated => anchor apple generic and identifier "com.thebrimm.video-studio" and (certificate leaf[field.1.2.840.113635.100.6.1.9] /* exists */ or certificate 1[field.1.2.840.113635.100.6.2.6] /* exists */ and certificate leaf[field.1.2.840.113635.100.6.1.13] /* exists */ and certificate leaf[subject.OU] = OTHERTEAM1)';
    for (const [where, place, env] of [
      ["apps", "Applications", { OLD_TEAM: "OTHERTEAM1" }],
      ["home", "your own Applications folder", { OLD_TEAM: "OTHERTEAM1" }],
      ["apps", "Applications", { OLD_REQ: `# ${otherTeam}` }]
    ]) {
      inWorld({}, (w) => {
        const old = where === "apps" ? join(w.apps, APP) : join(w.home, "Applications", APP);
        makeApp(old, { version: "4" });
        const r = w.run(LINE, env);
        ends(r, 1, [SAY.downloading(5), TAKE_OVER_SAY.unlike(place)]);
        assert.ok(w.ranLines().includes(`codesign -d -r- ${old}`), w.ranLines().join("\n"));
        assert.deepEqual(w.runFolders(), []);
        assert.equal(w.ranAny("spctl "), false);
        assert.equal(handedOver(w), false);
        assert.deepEqual(leftIn(w), []);
      });
    }
    // A copy whose requirement names no team has no grant to keep, and is passed over.
    inWorld({}, (w) => {
      makeApp(join(w.apps, APP), { version: "4" });
      const r = w.run(LINE, { OLD_REQ: 'designated => identifier "com.thebrimm.video-studio" and anchor apple generic and certificate leaf[subject.CN] = "Apple Development: Made Up (ABCDE12345)"' });
      ends(r, 0, wholeRun(5));
      assert.ok(handedOver(w));
    });
  });

  it("a job still running is not disturbed; one left loaded is booted out first, and an earlier run's folder is left where it is", () => {
    inWorld({}, (w) => {
      for (const name of ["4-1-1", "5-1-1"]) {
        mkdirSync(join(w.install, name), { recursive: true });
        writeFileSync(join(w.install, name, "left.txt"), "left by an earlier run\n");
      }
      writeFileSync(join(w.root, "job-pid"), `${process.pid}\n`);
      let r = w.run(LINE);
      ends(r, 1, [SAY.already]);
      assert.equal(w.ranAny("curl "), false);
      assert.equal(w.ranAny("launchctl bootout "), false);
      assert.deepEqual(w.runFolders(), ["4-1-1", "5-1-1"]);
      for (const name of ["4-1-1", "5-1-1"]) assert.equal(readFileSync(join(w.install, name, "left.txt"), "utf8"), "left by an earlier run\n");

      rmSync(join(w.root, "job-pid"));
      writeFileSync(join(w.root, "job-loaded"), "");
      rmSync(w.ran);
      r = w.run(LINE);
      ends(r, 0, wholeRun(5));
      const lines = w.ranLines();
      const bootout = lines.indexOf(`launchctl bootout gui/${process.getuid()}/${LABEL}`);
      const feed = lines.findIndex((line) => line.startsWith("curl ") && line.endsWith(` ${FEED}`));
      assert.ok(bootout >= 0 && feed > bootout, lines.join("\n"));
      const fresh = w.runFolders().filter((name) => name !== "4-1-1" && name !== "5-1-1");
      assert.equal(fresh.length, 1, w.runFolders().join(", "));
      assert.ok(fresh[0].startsWith("5-"), fresh[0]);
      for (const name of ["4-1-1", "5-1-1"]) assert.equal(readFileSync(join(w.install, name, "left.txt"), "utf8"), "left by an earlier run\n");
    });
  });

  it("an install folder that cannot be made ready says so, and nothing is downloaded or loaded", () => {
    // The install folder cannot be made (a file stands where its parent goes); its lock cannot be made (the folder cannot be
    // written); or the lock's process number cannot be written (mkdir's stand-in makes the lock a folder that cannot be written).
    const mkdir = `#!/bin/zsh -f\nif [[ $argv[-1] == */get-studio.lock ]]; then exec /bin/mkdir -m 0555 "$@"; fi\nexec /bin/mkdir "$@"\n`;
    const support = (w) => join(w.home, "Library", "Application Support");
    for (const [why, options, make] of [
      [
        "the install folder",
        {},
        (w) => {
          mkdirSync(support(w), { recursive: true });
          writeFileSync(join(support(w), "BRIMM Video"), "a file, not a folder\n");
        }
      ],
      [
        "its lock",
        {},
        (w) => {
          mkdirSync(w.install, { recursive: true });
          chmodSync(w.install, 0o555);
        }
      ],
      ["the lock's process number", { standIns: { mkdir } }, () => {}]
    ]) {
      inWorld(options, (w) => {
        make(w);
        try {
          const r = w.run(LINE);
          ends(r, 1, [SAY.notReady]);
          assert.equal(w.ranAny("curl "), false, why);
          assert.equal(w.ranAny("launchctl "), false, why);
          assert.equal(existsSync(join(w.install, "get-studio.lock")), false, why);
        } finally {
          if (existsSync(w.install)) chmodSync(w.install, 0o755);
        }
      });
    }
  });

  it("a run folder that cannot be made says the install folder could not be made ready, and nothing is downloaded or loaded", () => {
    // mkdir's stand-in refuses this run's folder, as on a full disk, in mkdir's own words, which the script sends away; it makes the
    // install folder and the lock as mkdir does.
    const mkdir = `#!/bin/zsh -f\nif [[ $argv[-1] == */install/<->-<->-<-> ]]; then print -u2 -r -- "mkdir: $argv[-1]: No space left on device"; exit 1; fi\nexec /bin/mkdir "$@"\n`;
    inWorld({ standIns: { mkdir } }, (w) => {
      const r = w.run(LINE);
      ends(r, 1, [SAY.downloading(5), SAY.notReady]);
      assert.equal(zipFetched(w), false);
      assert.equal(handedOver(w), false);
      // What the stop leaves: the install folder, with nothing in it. No run folder was made, the feed goes, and the lock is let go.
      assert.deepEqual(leftIn(w), []);
    });
  });

  it("a job counts as ended only once launchd says it is not running and has run: one about to start is never booted out", () => {
    // At step 4: a job loaded and about to start (state = spawn scheduled, runs = 0), or loaded and not yet run (not running,
    // runs = 0), is an install under way, as one running is.
    for (const [why, env, make] of [
      ["spawn scheduled", {}, (w) => writeFileSync(join(w.root, "spawn-left"), "1\n")],
      ["not yet run", { JOB_RUNS: "0" }, () => {}]
    ]) {
      inWorld({}, (w) => {
        writeFileSync(join(w.root, "job-loaded"), "");
        make(w);
        const r = w.run(LINE, env);
        ends(r, 1, [SAY.already]);
        assert.equal(w.ranAny("launchctl bootout "), false, why);
        assert.equal(w.ranAny("curl "), false, why);
      });
    }
    // At step 11: the job just handed over is about to start at the first look, then runs, then ends; its lines are all read, and it
    // is booted out once, after its END.
    inWorld({ job: jobWith({ first: "/bin/sleep 1" }) }, (w) => {
      const r = w.run(LINE, { SPAWN_LOOKS: "1" });
      ends(r, 0, wholeRun(5));
      assert.equal(readFileSync(join(w.root, "spawn-left"), "utf8"), "0\n", "the first look found the job about to start");
      const lines = w.ranLines();
      const bootstrap = lines.findIndex((line) => line.startsWith("launchctl bootstrap "));
      const bootouts = lines.flatMap((line, at) => (line.startsWith("launchctl bootout ") ? [at] : []));
      assert.equal(bootouts.length, 1, lines.join("\n"));
      assert.ok(bootstrap >= 0 && bootouts[0] > bootstrap, lines.join("\n"));
    });
  });

  it("two lines pasted at once: the second says the install is under way and changes nothing", () => {
    inWorld({}, (w) => {
      const lock = join(w.install, "get-studio.lock");
      mkdirSync(join(w.install, "5-1-1"), { recursive: true });
      writeFileSync(join(w.install, "5-1-1", "left.txt"), "left by an earlier run\n");
      mkdirSync(lock);
      writeFileSync(join(lock, "pid"), `${process.pid}\n`);
      let r = w.run(LINE);
      ends(r, 1, [SAY.already]);
      assert.equal(w.ranAny("curl "), false);
      assert.equal(readFileSync(join(lock, "pid"), "utf8"), `${process.pid}\n`);
      assert.equal(readFileSync(join(w.install, "5-1-1", "left.txt"), "utf8"), "left by an earlier run\n");

      // A lock made a moment ago, whose maker has not yet written its number into it.
      rmSync(lock, { recursive: true });
      mkdirSync(lock);
      r = w.run(LINE);
      ends(r, 1, [SAY.already]);
      assert.equal(w.ranAny("curl "), false);
      assert.equal(existsSync(lock), true);

      // A holder that has ended, a lock with no number long after it was made, and a live number in a lock older than the script's
      // longest run, which a later process took: each lock is taken, and let go at the end.
      const ended = spawnSync("/usr/bin/true").pid;
      const seconds = (ago) => (Date.now() - ago) / 1000;
      for (const [why, make] of [
        ["a holder that has ended", () => writeFileSync(join(lock, "pid"), `${ended}\n`)],
        ["no number, 20 s old", () => utimesSync(lock, seconds(20000), seconds(20000))],
        [
          "a live number, four hours old",
          () => {
            writeFileSync(join(lock, "pid"), `${process.pid}\n`);
            utimesSync(lock, seconds(4 * 3600000), seconds(4 * 3600000));
          }
        ]
      ]) {
        rmSync(lock, { recursive: true, force: true });
        mkdirSync(lock);
        make();
        rmSync(w.ran, { force: true });
        rmSync(join(w.root, "lock-at-curl"), { force: true });
        r = w.run(LINE, { CURL_FAIL: FEED });
        ends(r, 1, [SAY.host]);
        assert.equal(readFileSync(join(w.root, "lock-at-curl"), "utf8"), `${r.pid}\n`, why);
        assert.equal(existsSync(lock), false, why);
      }
      assert.equal(readFileSync(join(w.install, "5-1-1", "left.txt"), "utf8"), "left by an earlier run\n");
    });
  });

  it("a job that ends without END says what Applications now holds", () => {
    const app = `"$BRIMM_GET_APPLICATIONS/${APP}"`;
    // Each case: what the job does before it stops, what the script then says, and the build of the copy in Applications before the
    // run, if there is one.
    for (const [first, say, before] of [
      [`mv -- ${app} "$BRIMM_GET_APPLICATIONS/.${APP}.old"`, SAY.hidden("Applications"), "4"],
      [`plutil -replace CFBundleVersion -string 5 -- ${app.slice(0, -1)}/Contents/Info.plist"`, SAY.stopped(5, "Applications"), "4"],
      ["", SAY.unsaid, "4"],
      // The copy that was there is gone, and none is in its place: something was changed.
      [`rm -rf -- ${app}`, SAY.unsaid, "4"],
      // A Mac with no copy, which has none still; and one with something in the person's own Applications folder now.
      ["", SAY.notPut, undefined],
      [`mkdir -p -- "$HOME/Applications/${APP}"`, SAY.unsaid, undefined]
    ]) {
      inWorld({ job: jobWith({ first }) }, (w) => {
        if (before) makeApp(join(w.apps, APP), { version: before });
        const r = w.run(LINE, { JOB_SAYS: TAKE_OVER_SAY.putting });
        ends(r, 1, [SAY.downloading(5), SAY.handing, TAKE_OVER_SAY.putting, say]);
        const lines = w.ranLines();
        const bootstrap = lines.findIndex((line) => line.startsWith("launchctl bootstrap "));
        assert.ok(bootstrap >= 0 && lines.indexOf(`launchctl bootout gui/${process.getuid()}/${LABEL}`) > bootstrap, lines.join("\n"));
        assert.equal(existsSync(join(w.install, JOB_FILE)), false);
        assert.equal(w.runFolders().length, 1);
        assert.equal(existsSync(join(w.install, "take-over.log")), true);
      });
    }
    // A link at the hidden old name, to a folder that holds a copy, and nothing at the app's name: the take-over leaves a link there
    // where it is, so the line never says that pasting it again puts the older copy back.
    inWorld({}, (w) => {
      const elsewhere = join(w.root, "elsewhere", APP);
      makeApp(elsewhere, { version: "4" });
      symlinkSync(elsewhere, join(w.apps, `.${APP}.old`));
      const r = w.run(LINE, { JOB_SAYS: TAKE_OVER_SAY.putting });
      assert.doesNotMatch(r.stdout, /which puts it back/, said(r));
      ends(r, 1, [SAY.downloading(5), SAY.handing, TAKE_OVER_SAY.putting, SAY.notPut]);
    });
  });

  it("an END that is not a success ends with 1, and the log stays for failed, unfinished and refused", () => {
    for (const [code, status, logKept] of [
      ["window", 0, false],
      ["failed", 1, true],
      ["busy", 1, false]
    ]) {
      inWorld({}, (w) => {
        const r = w.run(LINE, { JOB_SAYS: `${TAKE_OVER_SAY.putting}\nEND ${code}` });
        ends(r, status, [SAY.downloading(5), SAY.handing, TAKE_OVER_SAY.putting]);
        assert.equal(existsSync(join(w.install, "take-over.log")), logKept, code);
        assert.equal(existsSync(join(w.install, JOB_FILE)), false, code);
        assert.equal(existsSync(join(w.install, "take-over.txt")), false, code);
        assert.equal(existsSync(join(w.install, "appcast.xml")), false, code);
      });
    }
  });

  it("a bootstrap that fails says so, and leaves the checked copy for the take-over", () => {
    inWorld({}, (w) => {
      const r = w.run(LINE, { BOOTSTRAP_FAILS: "1" });
      ends(r, 1, [SAY.downloading(5), SAY.handing, SAY.notStarted]);
      assert.equal(existsSync(join(w.install, JOB_FILE)), false);
      const folders = w.runFolders();
      assert.equal(folders.length, 1);
      assert.equal(existsSync(join(w.install, folders[0], APP, "Contents", "Info.plist")), true);
      // The run folder is all that is left: the job file and the feed are gone, and the lock is let go.
      assert.deepEqual(leftIn(w), folders);
    });
  });

  it("a limit that passes leaves the job running", () => {
    const w = world({ job: jobWith({ last: "exec sleep 5" }) });
    let job;
    try {
      // Two seconds, not one: a look every tenth of a second could find a limit of one second passed before the job's first line.
      const r = w.run(LINE, { BRIMM_GET_LIMIT: "2", JOB_SAYS: TAKE_OVER_SAY.putting });
      ends(r, 1, [SAY.downloading(5), SAY.handing, TAKE_OVER_SAY.putting, SAY.still]);
      assert.equal(w.ranAny("launchctl bootout "), false);
      assert.equal(existsSync(join(w.install, JOB_FILE)), true);
      assert.equal(w.runFolders().length, 1);
      const pid = readFileSync(join(w.root, "job-pid"), "utf8").trim();
      job = { pid, start: startsOf([pid]).get(pid) };
      assert.ok(job.start, `the job, ${pid}, runs on after the script`);
    } finally {
      w.cleanup();
    }
    // The world's cleanup stops it: its pid is gone within two seconds, though its sleep had three or more to go.
    assert.ok(goneWithin(job.pid, 2000, job.start), `the job, ${job.pid}, is gone after the world's cleanup`);
  });

  it("a job still running after its END is left loaded, with its folder", () => {
    inWorld({ job: jobWith({ last: "exec sleep 5" }) }, (w) => {
      const r = w.run(LINE, { BRIMM_GET_END_WAIT: "1" });
      ends(r, 0, wholeRun(5));
      assert.equal(w.ranAny("launchctl bootout "), false);
      assert.equal(existsSync(join(w.install, JOB_FILE)), true);
      assert.equal(w.runFolders().length, 1);
    });
  });

  it("the world's cleanup stops a job only while one ps lists its pid with the start time recorded at bootstrap", () => {
    // A whole run's job ends before the script does, so the pid the launchctl stand-in recorded for it is one that has ended. Lines
    // are added as if more jobs had been started: three processes of the test's own, `reused` with a start time not its own (its pid
    // taken again since), `unrecorded` with none (a job gone by its bootstrap) and `running` with its own; then numbers that are not
    // positive whole numbers. The cleanup is given a stand-in kill, so that nothing is signalled for real: it asks for `running` alone.
    const w = world();
    const own = [];
    try {
      ends(w.run(LINE), 0, wholeRun(5));
      const jobs = join(w.root, "jobs");
      const recorded = readFileSync(jobs, "utf8");
      const job = recorded.split(/\s/)[0];
      assert.ok(goneWithin(job, 10000), `the run's job, ${job}, has ended`);
      const sleeper = () => {
        const child = spawn("/bin/sleep", ["60"], { stdio: "ignore" });
        own.push(child);
        return String(child.pid);
      };
      const [reused, unrecorded, running] = [sleeper(), sleeper(), sleeper()];
      const starts = startsOf([reused, unrecorded, running]);
      assert.equal(starts.size, 3, "ps lists the test's own three processes");
      const started = starts.get(running);
      const added = [`${reused} Mon Jan  1 00:00:00 2001`, unrecorded, `${running} ${started}`];
      for (const number of ["0", "-1", `-${running}`, `0${running}`, `+${running}`, `${running}.0`, "x"]) added.push(`${number} ${started}`);
      appendFileSync(jobs, added.map((line) => `${line}\n`).join(""));
      const asked = [];
      w.cleanup({ kill: (pid, signal) => asked.push([pid, signal]) });
      assert.deepEqual(asked, [[Number(running), "SIGKILL"]]);
      // The stand-in recorded the job's start time beside its pid, as the Mac's own ps says it.
      assert.match(recorded, /^[1-9]\d* [A-Z][a-z]{2} [A-Z][a-z]{2} +\d{1,2} \d\d:\d\d:\d\d \d{4} *\n$/, recorded);
    } finally {
      for (const child of own) child.kill("SIGKILL");
      rmSync(w.root, { recursive: true, force: true });
    }
  });

  it("looks at the job every BRIMM_GET_EVERY tenths of a second, two seconds unless that is a number above 0", () => {
    // The take-over's stand-in sleeps by /bin/sleep, so sleep's stand-in writes only the script's sleeps: its looks for the job's
    // lines, then, after the END line, its looks for the job's end, twice as often (a second by default).
    for (const [every, look, end] of [
      [undefined, "2.0", "1.0"],
      ["15", "1.5", "0.8"],
      ["0", "2.0", "1.0"],
      ["1.5", "2.0", "1.0"]
    ]) {
      inWorld({ standIns: { sleep: tellingSleep }, job: jobWith({ last: "/bin/sleep 0.3" }) }, (w) => {
        const r = w.run(LINE, { BRIMM_GET_EVERY: every, JOB_SAYS: "END installed" });
        ends(r, 0, [SAY.downloading(5), SAY.handing]);
        const sleeps = readFileSync(join(w.root, "sleeps"), "utf8").split("\n").filter(Boolean);
        const why = `BRIMM_GET_EVERY ${every}: ${sleeps.join(", ")}`;
        assert.equal(sleeps[0], look, why);
        assert.equal(sleeps.at(-1), end, why);
        assert.ok(sleeps.every((asked) => asked === look || asked === end), why);
      });
    }
  });

  it("a command hidden in a test hook never runs: the hook is not taken, and its default is", () => {
    // BRIMM_GET_LIMIT and BRIMM_GET_EVERY hold a command in the subscript of an array that is always set, the form zsh's arithmetic
    // runs, and BRIMM_GET_END_WAIT one after a digit. sleep's stand-in keeps the looks quick, and says each was meant to be the
    // default's two seconds, then one after the END line.
    inWorld({ standIns: { sleep: tellingSleep } }, (w) => {
      const subscript = `path[$(touch ${w.root}/ran-it)]`;
      const r = w.run(LINE, { BRIMM_GET_LIMIT: subscript, BRIMM_GET_END_WAIT: `7$(touch ${w.root}/ran-it)`, BRIMM_GET_EVERY: subscript });
      assert.equal(existsSync(join(w.root, "ran-it")), false, "a command hidden in a hook ran");
      ends(r, 0, wholeRun(5));
      const sleeps = readFileSync(join(w.root, "sleeps"), "utf8").split("\n").filter(Boolean);
      assert.equal(sleeps[0], "2.0", sleeps.join(", "));
      assert.ok(sleeps.every((asked) => asked === "2.0" || asked === "1.0"), sleeps.join(", "));
    });
  });

  it("a command of nine characters or fewer in a test hook is not taken either, and makes nothing in the working folder", () => {
    // Each short command in all three hooks at once, each run in a working folder of its own, made new and empty: each hook's
    // default is taken, as sleep's stand-in shows, and the run is whole.
    assert.ok(SHORT.every((value) => value.length <= 9), SHORT.join(" "));
    for (const value of SHORT) {
      inWorld({ standIns: { sleep: tellingSleep } }, (w) => {
        const here = mkdtempSync(join(w.root, "here-"));
        const r = w.run(LINE, { BRIMM_GET_LIMIT: value, BRIMM_GET_END_WAIT: value, BRIMM_GET_EVERY: value }, here);
        assert.deepEqual(readdirSync(here), [], `${value} in the hooks made a file in the working folder`);
        ends(r, 0, wholeRun(5));
        const sleeps = readFileSync(join(w.root, "sleeps"), "utf8").split("\n").filter(Boolean);
        assert.equal(sleeps[0], "2.0", `${value}: ${sleeps.join(", ")}`);
        assert.ok(sleeps.every((asked) => asked === "2.0" || asked === "1.0"), `${value}: ${sleeps.join(", ")}`);
      });
    }
  });

  it("any other words say how it is called", () => {
    inWorld({}, (w) => {
      const sha = sha256Of(kit.zip6);
      for (const args of [
        [],
        ["--team", "teamtest01"],
        ["--team", "TEAMTEST1"],
        ["--team", TEAM, "--team", TEAM],
        [...LINE, "--build", "0", "--zip", sha],
        [...LINE, "--build", "06", "--zip", sha],
        [...LINE, "--build", "6"],
        [...LINE, "--zip", sha],
        [...LINE, "--build", "6", "--zip", sha.slice(1)],
        [...LINE, "--build", "6", "--zip", sha.toUpperCase()],
        [...LINE, "--updates", "proven"],
        [...LINE, "--updates"],
        [...LINE, "--x"]
      ]) {
        const r = w.run(args);
        ends(r, 2, [SAY.usage]);
        assert.deepEqual(w.ranLines(), [], args.join(" "));
        assert.equal(existsSync(w.install), false, args.join(" "));
      }
    });
  });
});

/** The script's lines that are code, not comments. */
const codeOf = (text) => text.split("\n").filter((line) => line.trim() !== "" && !line.trim().startsWith("#"));

/** The script's functions, by name, each with its text from the brace after its name to the brace that closes it. */
function functionsOf(text) {
  const found = new Map();
  for (const head of text.matchAll(/^([A-Za-z_][A-Za-z0-9_]*)\(\) \{/gm)) {
    let depth = 0;
    let at = head.index + head[0].length - 1;
    for (; at < text.length; at++) {
      if (text[at] === "{") depth++;
      else if (text[at] === "}" && --depth === 0) break;
    }
    found.set(head[1], text.slice(head.index + head[0].length, at));
  }
  return found;
}

/** The programs the script may run, as the plan's Global Constraints list them. */
const PROGRAMS = ["curl", "ditto", "codesign", "spctl", "plutil", "launchctl", "shasum", "stat", "id", "uname", "mkdir", "rm", "sleep"];
/** The zsh builtins it may use: none that runs a program or code it is handed (eval, exec, command, builtin, source, ., noglob), or
    that changes what a command's name finds (alias, hash, enable, disable, autoload). */
const BUILTINS = [":", "break", "cd", "continue", "echo", "emulate", "exit", "export", "false", "getopts", "integer", "kill", "let", "local", "print", "printf", "pwd", "read", "readonly", "return", "set", "setopt", "shift", "test", "trap", "true", "typeset", "umask", "unset", "unsetopt", "wait", "zmodload"];

/**
 * What the zsh text `text` runs, read as zsh reads it: `words`, the command word of each simple command, in the order they stand,
 * wherever one stands (in a list or a pipeline, after !, in a brace group, a subshell or a function's body, in the branches of if,
 * while, until, for and case, in a command substitution, be it in a word, in double quotes, in ${…}, in [[ … ]] or in arithmetic,
 * and in trap's code), the assignments and redirections before it passed over, and both a precommand modifier, such as exec, and
 * the word after it; and `functions`, the names of the functions it defines. What it cannot read throws: a backquote, a
 * here-document, a process substitution, select, repeat, foreach, coproc, for's short form with ( … ), trap's code in any quotes
 * but plain '…' or "…", and a text that ends inside something it opened.
 */
function commandsOf(text) {
  const words = [];
  const functions = [];
  let i = 0;
  const fail = (what) => {
    throw new Error(`${what}, at ${JSON.stringify(text.slice(i, i + 40))}`);
  };
  const ahead = (start) => text.startsWith(start, i);
  // Whether a word that reaches `at` ends there.
  const endsAt = (at) => at >= text.length || " \t\n;&|()<>".includes(text[at]);
  // zsh's <->, <1-9> and the like: a glob of numbers, not a redirection.
  const numbersAt = (at) => /^<\d*-\d*>/.exec(text.slice(at, at + 40));
  const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*(\[[^\]]*\])?\+?=/;
  const FUNCTION = /^\(\s*\)/;
  // What a word at i is: where a command starts; an argument; or after a command that takes none (]], )), fi, done, esac, } or a
  // subshell's closing ), where zsh takes only a reserved word.
  const COMMAND = "command";
  const ARGUMENT = "argument";
  const ENDED = "ended";

  // Blanks, a backslash and new line, and a comment: a # where a word starts, to the end of its line.
  function blanks() {
    for (;;) {
      if (text[i] === " " || text[i] === "\t") i++;
      else if (ahead("\\\n")) i += 2;
      else if (text[i] === "#" && (i === 0 || " \t\n;&|".includes(text[i - 1]))) while (i < text.length && text[i] !== "\n") i++;
      else return;
    }
  }
  function lines() {
    for (blanks(); text[i] === "\n"; blanks()) i++;
  }
  // A part of a word at i that quotes or expands: a backslash and the character after it, '…', "…", or a $ and what follows it.
  // Returns whether there was one. In "…" (`quoted`), ' and " are not quotes, nor $'.
  function part(quoted = false) {
    const c = text[i];
    if (c === "`") fail("a backquote");
    if (c === "\\") i += 2;
    else if (c === "'" && !quoted) single();
    else if (c === '"' && !quoted) double();
    else if (c === "$") dollar(quoted);
    else return false;
    return true;
  }
  function single() {
    const close = text.indexOf("'", i + 1);
    if (close < 0) fail("a ' never closed");
    i = close + 1;
  }
  function ansi() {
    for (i += 2; text[i] !== "'"; i += text[i] === "\\" ? 2 : 1) if (i >= text.length) fail("a $' never closed");
    i++;
  }
  function double() {
    for (i++; text[i] !== '"'; ) {
      if (i >= text.length) fail('a " never closed');
      if (!part(true)) i++;
    }
    i++;
  }
  function dollar(quoted) {
    if (ahead("$((")) arithmetic(3);
    else if (ahead("$(")) {
      i += 2;
      list(true);
      i++;
    } else if (ahead("${")) {
      for (i += 2; text[i] !== "}"; ) {
        if (i >= text.length) fail("a ${ never closed");
        if (!part()) i++;
      }
      i++;
    } else if (ahead("$'") && !quoted) ansi();
    else i++;
  }
  // From (( or $(( to the )) that closes it, `skip` the length of its opening: its words are not commands, but the command
  // substitutions in them are read.
  function arithmetic(skip) {
    i += skip;
    for (let depth = 0; ; ) {
      if (i >= text.length) fail("arithmetic never closed");
      if (part()) continue;
      const c = text[i++];
      if (c === "(") depth++;
      else if (c === ")" && depth > 0) depth--;
      else if (c === ")") {
        if (text[i] !== ")") fail("arithmetic closed by one )");
        i++;
        return;
      }
    }
  }
  // From after [[ to the ]] that closes it, a ]] that is a word of its own: its words are not commands, but the command
  // substitutions in them are read.
  function conditional() {
    for (;;) {
      lines();
      if (i >= text.length) fail("a [[ never closed");
      if (ahead("]]") && endsAt(i + 2)) {
        i += 2;
        return;
      }
      while (i < text.length && !" \t\n".includes(text[i])) if (!part()) i++;
    }
  }
  // A word at i, its quotes and expansions read; returns its text. A ( in it opens an array's values after name= or name+=, ends
  // it before (), a function's name, and otherwise is a glob's group or qualifiers, read to the ) that closes it.
  function word() {
    const start = i;
    if (ahead("=(")) fail("a process substitution");
    while (i < text.length) {
      if (part()) continue;
      const numbers = text[i] === "<" && numbersAt(i);
      if (numbers) i += numbers[0].length;
      else if (text[i] === "(" && ASSIGNMENT.exec(text.slice(start, i))?.[0] === text.slice(start, i)) values();
      else if (text[i] === "(" && i > start && FUNCTION.test(text.slice(i))) break;
      else if (text[i] === "(") group();
      else if (endsAt(i)) break;
      else i++;
    }
    return text.slice(start, i);
  }
  function values() {
    for (i++; ; ) {
      lines();
      if (text[i] === ")") {
        i++;
        return;
      }
      if (i >= text.length || word() === "") fail("an array never closed");
    }
  }
  function group() {
    let depth = 0;
    do {
      if (i >= text.length) fail("a ( never closed");
      if (part()) continue;
      if (text[i] === "(") depth++;
      else if (text[i] === ")") depth--;
      i++;
    } while (depth > 0);
  }
  // A redirection at i: its operator, and the word it names.
  function redirection() {
    const op = /^\d*(&>>|&>|<<<|<<-|<<|<>|<&|>>\||>>!|>>&|>>|>&\||>&!|>&|>\||>!|>|<)/.exec(text.slice(i, i + 16));
    if (!op) fail("a redirection it cannot read");
    if (op[1] === "<<" || op[1] === "<<-") fail("a here-document");
    i += op[0].length;
    blanks();
    if (text[i] === "(") fail("a process substitution");
    if (word() === "") fail("a redirection that names nothing");
  }
  // A case's next pattern, after its in or a ;;, through the ) that ends it, after which a command starts; or its esac.
  function pattern(open) {
    lines();
    if (ahead("esac") && endsAt(i + 4)) {
      i += 4;
      open.pop();
      return ENDED;
    }
    if (text[i] === "(") i++;
    for (let depth = 0; ; ) {
      if (i >= text.length) fail("a case's pattern never closed");
      if (part()) continue;
      const c = text[i++];
      if (c === "(") depth++;
      else if (c === ")" && depth > 0) depth--;
      else if (c === ")") return COMMAND;
    }
  }
  // After for: arithmetic's three parts, or the names and the words after in, to the ; or new line before its body.
  function forHead() {
    blanks();
    if (ahead("((")) return arithmetic(2);
    for (; i < text.length && !"\n;".includes(text[i]); blanks()) if (text[i] === "(" || word() === "") fail("a for it cannot read");
  }
  // trap's first word: its code, quoted '…' or "…", read as the text's own; the name of a function or a command, a command word;
  // or nothing, for - or a flag.
  function trapCode() {
    blanks();
    const code = word();
    if (/^'[^']*'$/.test(code) || /^"[^"$\\`]*"$/.test(code)) {
      const inner = commandsOf(code.slice(1, -1));
      words.push(...inner.words);
      functions.push(...inner.functions);
    } else if (/['"$\\]/.test(code)) fail("trap's code in quotes it cannot read");
    else if (code !== "" && !code.startsWith("-")) words.push(code);
  }
  // The word at i where a command starts: a reserved word, with what it opens; an assignment; a function's name; or a command word.
  // Returns what may stand after it.
  function commandAt(open) {
    const w = word();
    if (w === "") fail("a command it cannot read");
    if (["if", "then", "elif", "else", "while", "until", "do", "!", "{", "time"].includes(w)) return COMMAND;
    if (["fi", "done", "}"].includes(w)) return ENDED;
    if (w === "esac") {
      if (open.pop() !== "case") fail("an esac outside a case");
      return ENDED;
    }
    if (w === "[[") {
      conditional();
      return ENDED;
    }
    if (w === "for") {
      forHead();
      return COMMAND;
    }
    if (w === "case") {
      blanks();
      if (word() === "") fail("a case with no word");
      lines();
      if (!(ahead("in") && endsAt(i + 2))) fail("a case with no in");
      i += 2;
      open.push("case");
      return pattern(open);
    }
    if (["select", "repeat", "foreach", "coproc"].includes(w)) fail(`${w}, which is not read here`);
    if (w === "function") {
      blanks();
      const name = word();
      if (name === "") fail("a function with no name");
      functions.push(name);
      blanks();
      if (FUNCTION.test(text.slice(i))) i = text.indexOf(")", i) + 1;
      return COMMAND;
    }
    if (ASSIGNMENT.test(w)) return COMMAND;
    blanks();
    if (FUNCTION.test(text.slice(i))) {
      functions.push(w);
      i = text.indexOf(")", i) + 1;
      return COMMAND;
    }
    words.push(w);
    if (["exec", "command", "builtin", "noglob", "nocorrect", "-"].includes(w)) return COMMAND;
    if (w === "trap") trapCode();
    return ARGUMENT;
  }
  // Commands from i, to the ) that closes the command substitution they are in (`inner`), which is left for the caller, or to the
  // text's end.
  function list(inner = false) {
    const open = []; // what is open in it since: "(" for a subshell, "case" for a case
    let now = COMMAND; // what a word at i is
    for (;;) {
      blanks();
      if (i >= text.length) {
        if (inner || open.length) fail("a text that ends inside something it opened");
        return;
      }
      const c = text[i];
      if (c === "\n") {
        i++;
        now = COMMAND;
      } else if (ahead(";;") || ahead(";&") || ahead(";|")) {
        if (open.at(-1) !== "case") fail("a ;; outside a case");
        i += 2;
        now = pattern(open);
      } else if (ahead("&>")) redirection();
      else if (["&&", "||", "|&", "&!", "&|"].some((op) => ahead(op))) {
        i += 2;
        now = COMMAND;
      } else if (";&|".includes(c)) {
        i++;
        now = COMMAND;
      } else if (c === ")") {
        if (open.at(-1) !== "(") {
          if (inner && !open.length) return;
          fail("a ) that closes nothing");
        }
        open.pop();
        i++;
        now = ENDED;
      } else if (c === ">" || (c === "<" && !numbersAt(i)) || /^\d+[<>]/.test(text.slice(i, i + 16))) redirection();
      else if (now === ARGUMENT) {
        // A } of its own closes a brace group here too, as zsh reads it.
        const w = word();
        if (w === "") fail("a word it cannot read");
        if (w === "}") now = ENDED;
      } else if (now === ENDED) {
        // zsh takes a reserved word here, such as then after ]], or the { of while's short form after )), and no other word.
        const at = i;
        const next = word();
        i = at;
        if (!["then", "elif", "else", "fi", "do", "done", "esac", "{", "}"].includes(next)) fail("a word where zsh takes none");
        now = commandAt(open);
      } else if (ahead("((")) {
        arithmetic(2);
        now = ENDED;
      } else if (c === "(") {
        open.push("(");
        i++;
      } else now = commandAt(open);
    }
  }
  list();
  return { words, functions };
}

describe("get-studio.sh's text", () => {
  it("names the update host's addresses as release.js and build-info.js have them, and asks nothing of a developer's tools", () => {
    const text = scriptText();
    for (const words of [FEED, RELEASES_URL, TAKE_OVER_SAY.dev, TAKE_OVER_SAY.settings, TAKE_OVER_SAY.unlike("${place}")]) assert.ok(text.includes(words), words);
    assert.match(text, /^lowest=[1-9]\d*$/m);
    const code = codeOf(text);
    for (const line of code) {
      for (const curl of line.matchAll(/\bcurl\b/g)) assert.equal(line.slice(curl.index, curl.index + 8), "curl -q ", line);
      for (const proto of line.matchAll(/--proto\b/g)) assert.equal(line.slice(proto.index, proto.index + 16), "--proto '=https'", line);
      assert.doesNotMatch(line, /\b(xcrun|stapler|python3|sed)\b/, line);
    }
    // No line after the one that runs launchctl bootstrap removes the run folder or anything in it (Jason's ruling of 15:45): every rm
    // there names only the job file, the result file, the feed or the job's log; nothing there moves, copies or unpacks; and no
    // function that removes the run folder, itself or by another such function, is called there.
    const boot = code.findIndex((line) => /\blaunchctl bootstrap\b/.test(line));
    assert.ok(boot >= 0, "a line runs launchctl bootstrap");
    const functions = functionsOf(text);
    const removers = new Set([...functions].filter(([, body]) => /\brm\b[^\n]*"\$\{?dir\b/.test(body)).map(([name]) => name));
    assert.ok(removers.size > 0, "a function removes the run folder, before the hand-over");
    for (let more = true; more; ) {
      more = false;
      for (const [name, body] of functions) {
        if (!removers.has(name) && [...removers].some((remover) => new RegExp(`\\b${remover}\\b`).test(body))) {
          removers.add(name);
          more = true;
        }
      }
    }
    const allowed = new Set(['"$job"', '"$result"', '"$root/appcast.xml"', '"$root/take-over.log"']);
    for (const line of code.slice(boot + 1)) {
      const rm = /\brm -f -- (.*)$/.exec(line.trim());
      if (/\brm\b/.test(line)) {
        assert.ok(rm, line);
        for (const named of rm[1].split(" ")) assert.ok(allowed.has(named), line);
      }
      assert.doesNotMatch(line, /\b(mv|cp|ditto)\b/, line);
      for (const remover of removers) assert.doesNotMatch(line, new RegExp(`\\b${remover}\\b`), line);
    }
    // Every stop ends by way of the exit trap, which removes the run folder only while own_run is 1, and nothing but the lock once
    // handed_over is 1: own_run is set once, on the line after the one that makes the run folder, and put back to 0 after the
    // assessment and before the bootstrap; handed_over is set once, after the bootstrap.
    assert.ok(removers.has("tidy"), "the exit trap removes the run folder");
    const made = code.findIndex((line) => /^mkdir -- "\$dir"/.test(line));
    const assessed = code.findIndex((line) => /\bspctl\b/.test(line));
    const at = (pattern) => code.flatMap((line, i) => (pattern.test(line) ? [i] : []));
    assert.deepEqual(at(/\bown_run=1\b/), [made + 1], "own_run is set right after the run folder is made");
    const cleared = at(/\bown_run=0\b/).at(-1);
    assert.ok(made >= 0 && assessed > made && cleared > assessed && cleared < boot, "own_run is put back to 0 after the assessment, before the bootstrap");
    const handed = at(/\bhanded_over=1\b/);
    assert.ok(handed.length === 1 && handed[0] > boot, "handed_over is set once, after the bootstrap");
  });

  it("hashes the zip from standard input, in braces that send zsh's own words for a file it cannot open away with shasum's", () => {
    // A 2>/dev/null after the < would come too late: zsh opens the file first, and says it cannot, with its path, on the window.
    const hashing = codeOf(scriptText()).filter((line) => /\bshasum\b/.test(line)).map((line) => line.trim());
    assert.deepEqual(hashing, ['{ sum=$(shasum -a 256 < "$download") } 2>/dev/null']);
  });

  it("runs only the programs the plan allows and zsh's own builtins, wherever a command stands", () => {
    // The reader first, on a text with a command in each place one can stand: it finds each, p1 to p65, and the builtins, and none of
    // the sed that stands where no command does (an argument, a comment, a pattern, a quote).
    const sample = [
      "#!/bin/zsh -f",
      "# p0 sed: a comment",
      "p1 sed -n",
      "p2; p3 && p4 || p5 | p6 |& p7 & p8 &! p9 &| p10",
      "! p11 sed",
      "if p12; then p13; elif p14; then p15; else p16; fi",
      "while p17; do p18; done; until p19; do p20; done",
      'for x in $(p21) "$(p22 sed)" ${y:-$(p23)}; do p24; done',
      "for (( i = $(p25); i < 2; i++ )); do p26; done",
      "for x y in a b c d; p27",
      "case $(p28) in (a|b) p29 ;; c) p30 ;& *) p31 ;| esac",
      "f() { p32 sed }",
      "function g { p33; }",
      "{ p34 } 2>/dev/null; ( p35 sed ); (p36)",
      "X=1 Y=$(p37) Z[1]+=2 p38 sed",
      "2>/dev/null p39 >/dev/null; >x p40 <y",
      '[[ $(p41) == "$(p42)" && -n ${z:-$(p43)} && $w == *[[:space:]]sed ]] && p44',
      "(( $(p45) > 1 )) || p46",
      `w=$(( $(p47) + (1) )) v=( $(p48) "two" sed ) p49 $'it\\'s sed' "sed $(p50 "$(p51)") sed" 'sed $(sed)'`,
      "trap 'p52; p53' INT; trap p54 EXIT; trap - HUP",
      "exec p55; noglob p56; command p57",
      'print $# ${#y} "${y#"# sed"}"; p58 <-> 2>&1 >>z &>/dev/null',
      "x=$(<f) p59",
      "until [[ $(p60) ]] do p61; done; while (( 0 )) { p62 }",
      "if [[ $(p63) ]] { p64 sed } else { p65 }",
      ""
    ].join("\n");
    const numbered = Array.from({ length: 51 }, (_, n) => `p${n + 1}`);
    assert.deepEqual(commandsOf(sample), {
      words: [...numbered, "trap", "p52", "p53", "trap", "p54", "trap", "exec", "p55", "noglob", "p56", "command", "p57", "print", "p58", "p59", "p60", "p61", "p62", "p63", "p64", "p65"],
      functions: ["f", "g"]
    });
    // What it cannot read, or zsh would not take, throws, so that a script it cannot read never passes.
    for (const unread of ["a `sed`", "cat <<END\nsed\nEND\n", "diff <(sed) x", "repeat 3 sed", "a $(sed", "for x (a b) sed", 'trap "$x" INT', "[[ a ]] sed"]) {
      assert.throws(() => commandsOf(unread), Error, JSON.stringify(unread));
    }
    // Then the script: every command word in it is a program the plan allows, a builtin that runs nothing it is handed, or one of its
    // own functions; and each of those programs and functions is run somewhere, so the reader saw every place a command stands in it.
    const { words, functions } = commandsOf(scriptText());
    const allowed = new Set([...PROGRAMS, ...BUILTINS, ...functions]);
    assert.deepEqual([...new Set(words)].filter((name) => !allowed.has(name)), []);
    for (const name of [...PROGRAMS, ...functions]) assert.ok(words.includes(name), name);
  });
});

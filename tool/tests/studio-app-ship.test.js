// A release with one command: tool/studio-app/ship.sh (Phase 1, Tasks 10 to 13), its options, the limit on each step, the first four
// steps, steps 5 to 7: the build, notarizing with a kept submission, and the zip's seven checks, and steps 8 to 10: the appcast, each
// file put and read back with the appcast last, the releases folder put back when publishing stops before it, and the record; and
// --promote (Task 13): its gates, its one-line edit of the appcast, its put and its record.
// Each test runs the script in a made-up world: a temporary git repository holding copies of the files ship.sh needs, committed, with
// refs/remotes/origin/main set by hand, a sealed vendor folder of copies of /usr/bin/true, and a releases folder whose appcast, like the
// made-up bucket's, holds builds 1 to 4. A promotion's world differs there: its appcasts hold builds 1 to 5 with only build 5 tagged
// beta, and its releases folder holds shipped.json, as shipWorld's comment says. Stand-ins come first on PATH: git does nothing for a fetch but write its line into the `ran`
// file, and hands everything else to the real git, inside the world's own repository; curl copies a file out of the made-up bucket.
// The repository's build-app.sh is a stand-in that makes a small app and its zip, and its release.sh one that writes the appcast of
// builds 1 to 5; cf copies a file into the made-up bucket; xcrun's notarytool and stapler, codesign, spctl,
// syspolicy_check and gktool are stand-ins on PATH that write their lines into `ran` and say what the real ones would.
// The repository's one test, tool/tests/ok.test.js, writes its line into `ran` too, naming the commit it was run from. Nothing is
// fetched, built, signed, sent to Apple or published. The environment is built from nothing, so that this test runner's own
// NODE_TEST_CONTEXT never reaches the `node --test` of step 2. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASES_URL } from "../studio-app/release.js";
import { feedsDiffer, launchWordsSentence, lockChanged, notProved, notShipped, promotedAlready, tooSoon } from "../studio-app/ship.js";

const TOOL = fileURLToPath(new URL("..", import.meta.url));
const VENDOR_JS = join(TOOL, "studio-app", "vendor.js");
const notAMac = process.platform !== "darwin" || !existsSync("/bin/zsh") ? "a release is made on a Mac, which has zsh" : false;
const VERSION = "1.0.5";
const SIG = `${"QUJD".repeat(21)}QU==`;
const STEPS = ["a clean source", "the tests", "the vendored programs", "the number", "build and sign", "notarize", "the zip's checks", "the appcast", "publish", "the record"];
const stopped = (n) => `The release stopped at step ${n}, ${STEPS[n - 1]}.`;
const timedOut = (n) =>
  `Step ${n}, ${STEPS[n - 1]}, ran out of time. A question may be waiting on the Mac Studio's screen, such as macOS asking whether a program may use the keychain. Nothing more was done.`;
const NOT_ON_MAIN = "That commit is not on origin/main, so it is not released. Merge it first.";
const NO_SHIP_THERE = "That commit has no ship.sh of its own, so this one does not release it.";
const TESTS_FAILED = "The tests did not all pass in a clean copy of that commit, so nothing was built.";
const NOTARY_ID = "aaaaaaaa-1111-2222-3333-444444444444";
const notaryWaiting = (n) => `Apple has not finished with build ${n} yet. Run the same command again later: it waits on the same submission and sends nothing again.`;
const notaryRejected = (n) => `Apple did not accept build ${n}. What it said is above.`;
const runZipChanged = (run, file) =>
  `${run}/${file} was kept for another zip than the one in ${run}/out, so this run neither waits on Apple nor sends anything again. Remove ${run} and run the same command again.`;
const LOG_NOT_FETCHED = "Apple's log could not be fetched.";
const checkFailed = (check) => `The zip's app did not pass ${check}.`;
const otherCommit = (run, kept) => `${run} is a release of ${kept} that Apple has been asked about. Remove ${run} to release another commit as ${VERSION}.`;
const worktreeStuck = (run, c) => `The worktree in ${run} is not at ${c} and could not be taken away. Remove ${run}/source and run the same command again.`;
const worktreeNotAt = (run, c) => `The worktree in ${run} is not at ${c}, so nothing was tested or built. Remove ${run}/source and run the same command again.`;
const goingOn = (kept) => `Going on with the release of ${kept} begun before.`;
const APP = "BRIMM Video Studio.app";
const ZIP = `BRIMM-Video-Studio-${VERSION}.zip`;
const sha256Of = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const unfinishedThere = (said) =>
  `An earlier release here did not finish (${said}). Put the folder right first: take that release's zip and deltas out, put appcast.xml.before back as appcast.xml, or remove appcast.xml when there is no appcast.xml.before, then remove unfinished-release.txt.`;
const putFailed = (name) => `${name} could not be put on the update host. The appcast was not put, and the releases folder is as it was before this run.`;
const cameBack = (name) => `${name} came back from the update host different from the one put. The appcast was not put, and the releases folder is as it was before this run.`;
const FEED_MOVED = "The live feed changed while this release was made, so the appcast was not put. The releases folder is as it was before this run.";
const RELEASE_FAILED = "release.sh did not make the appcast, so nothing was put. The releases folder is as it was before this run.";
const APPCAST_FAILED = "appcast.xml could not be put, or came back different. Look at the live feed before anything else: the releases folder keeps this release's appcast.";
const putNotRecorded = (n) =>
  `appcast.xml was put, so build ${n} may be live to the early Macs, but shipped.json does not record it. Once the live feed is the releases folder's appcast, record it by hand:`;
const recordFailed = (n) => `Build ${n} is published, but shipped.json does not record it, so it cannot be promoted yet. Record it by hand, then check the live feed:`;
const literally = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The ship.js record command a run gives to record build 5 by hand, ready to paste, for the world `w`. */
const recordCommand = (w) =>
  new RegExp(
    `^node tool/studio-app/ship\\.js record "${literally(w.releases)}/shipped\\.json" 5 ${literally(VERSION)} ${w.main} ${literally(ZIP)} ${sha256Of(join(w.run, "out", ZIP))} \\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.000Z$`,
  );
/** Runs a command line a run gave, from the world's repository, as a person pasting it would. */
const pasted = (w, line) => spawnSync("/bin/sh", ["-c", line], { cwd: w.repo, encoding: "utf8", env: { PATH: `${dirname(process.execPath)}:/usr/bin:/bin` } });
const NOT_PUT_BACK = "The releases folder could not be put back as it was before this run. Look at it, and at the live feed, before anything else.";
const noItemHere = (n) => `The appcast holds no item for build ${n}, so nothing was put. The releases folder is as it was before this run.`;
const lockHeld = (releases, pid, what) =>
  `Another release or promotion is using ${releases} (process ${pid}), so ${what}. Its lock is ${releases}/.ship-lock, which may be removed by hand when no release or promotion is running.`;
const lockNotTaken = (releases, what) => `The lock ${releases}/.ship-lock could not be taken, though no running release or promotion holds it, so ${what}.`;
const noReleasesFolder = (path) => `There is no releases folder at ${path}.`;
/** The name of the source zip this checkout's vendor pins name, which the world's copy of vendor.pin.json names too. */
const SOURCE_NAME = spawnSync(process.execPath, [VENDOR_JS, "source-name"], { encoding: "utf8" }).stdout.trim();
const sourceMissing = (name) => `The source zip this build's licences name, ${name}, is not on the update host. Put it there first: release.sh's --source prints the command.`;
const NOT_SAME_FEED =
  "The releases folder's appcast is not the live feed, though they agree on the newest build. They must be the same before a release: when a promotion did not finish, run it again with zsh tool/studio-app/ship.sh --promote <its build>; otherwise find out why first.";
const APPCAST_NOT_PUT = "appcast.xml could not be put: the live feed is as it was. The releases folder is as it was before this run, so the same command can be run again.";
const cfEndedRelease = (code) => `cf ended with ${code}, but the live feed is this release's appcast, so the release goes on.`;
const PUT_TIMED_OUT = "The put of appcast.xml ran out of time, so the live feed is read back to see whether it landed.";
const worktreeChanged = (run) => `The worktree in ${run} has changes of its own and could not be taken away. Remove ${run}/source and run the same command again.`;
const lockTaken = (releases, pid) => `An earlier run left its lock in ${releases}, and its process ${pid} has ended, so this run takes the lock over.`;
const done = (v, n) => `Published BRIMM Video Studio ${v}, build ${n}, to the early Macs. To promote it: zsh tool/studio-app/ship.sh --promote ${n}`;
const MADE = (releases) => `Made ${releases}/appcast.xml for BRIMM Video Studio ${VERSION}, build 5, tagged for the early Macs.`;
const BY_HAND = "Publishing is a by-hand step, on Jason's yes. In this order, each only when the line before it answered:";
const PROMOTED = (n) => `Build ${n} is promoted: every Mac on the proven channel is offered it now.`;
const PROMOTE_PUT_FAILED = (n) => `The promoted appcast could not be put, so build ${n} is not promoted. The releases folder's appcast is as it was.`;
const PROMOTE_CAME_BACK = (n, releases, at) =>
  `The live feed came back different from the promoted appcast, and the releases folder's appcast is promoted already, so nothing was recorded. Look at the live feed before anything else: when it is the releases folder's appcast, record the promotion by hand with node tool/studio-app/ship.js promoted ${releases}/shipped.json ${n} ${at} and the flags given.`;
const worktreeLeft = (run) =>
  `The release is published and recorded, but its worktree in ${run}/source could not be taken away. Remove it with git worktree remove --force when nothing is using it.`;
const FEED_UNREAD = "The live feed could not be read again, so the appcast was not put. The releases folder is as it was before this run.";
const PROMOTE_NOT_READ = (n, releases, at) =>
  `The live feed could not be read after the promoted appcast was put, and the releases folder's appcast is promoted already, so nothing was recorded. Look at the live feed before anything else: when it is the releases folder's appcast, record the promotion by hand with node tool/studio-app/ship.js promoted ${releases}/shipped.json ${n} ${at} and the flags given.`;
const cfEndedPromote = (code) => `cf ended with ${code}, but the live feed is the promoted appcast, so the promotion goes on.`;
const MAY_HAVE_BEEN_PUT =
  "The promoted appcast may have been put: the live feed could not be read, or is neither the appcast as it was nor the promoted one. Look at the live feed before anything else. Nothing was recorded, and the releases folder's appcast is as it was.";
const alreadyPromotedLive = (n) => `The live feed already has build ${n} promoted, from a promotion that did not finish, so this run goes on to record it.`;
const promotedNotRecorded = (n) =>
  `The live feed offers build ${n} to the proven Macs now, but shipped.json does not record it. Do not run --promote again: record it by hand:`;
/** The ship.js promoted command a promotion gives to record build `n` by hand, ready to paste; its first group is the time. */
const promotedCommand = (w, n, flags) =>
  new RegExp(`^node tool/studio-app/ship\\.js promoted "${literally(w.releases)}/shipped\\.json" ${n} (\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.000Z)${flags.map((f) => ` ${f}`).join("")}$`);
const shipJsUnasked = (n) => `ship.js could not be asked, so build ${n} was not promoted.`;
const liveNotRead = (n) => `The live feed could not be read, so build ${n} was not promoted.`;
const notTheLiveFeed = (n) => `The releases folder's appcast is not the live feed, so build ${n} was not promoted. They must agree before a promotion: find out why first.`;
/** When this file's tests began, and a time that many milliseconds before it, as shipped.json keeps times. */
const START = Date.now();
const HOUR = 3600000;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(Math.floor((START - ms) / 1000) * 1000).toISOString();
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/;

/** The files of this checkout's tool/ that the world's repository holds, as paths from tool/. */
const COPIED = [
  "package.json",
  "is-main.js",
  "build.js",
  "update-check.js",
  ...["ship.sh", "ship.js", "release.js", "vendor.js", "vendor.pin.json", "common.zsh", "sparkle.js", "sparkle.pin.json", "Sources/Core.swift"].map((p) => `studio-app/${p}`),
];

/** One item as generate_appcast writes it: one element a line, twelve spaces before each, tagged beta when `beta`. */
const item = (build, beta = true) =>
  [
    "        <item>\n",
    `            <title>1.0.${build}</title>\n`,
    "            <pubDate>Sat, 05 Dec 2026 14:03:22 +0000</pubDate>\n",
    `            <sparkle:version>${build}</sparkle:version>\n`,
    `            <sparkle:shortVersionString>1.0.${build}</sparkle:shortVersionString>\n`,
    "            <sparkle:minimumSystemVersion>13.0</sparkle:minimumSystemVersion>\n",
    beta ? "            <sparkle:channel>beta</sparkle:channel>\n" : "",
    `            <enclosure url="${RELEASES_URL}BRIMM-Video-Studio-1.0.${build}.zip" length="1" type="application/octet-stream" sparkle:edSignature="${SIG}"/>\n`,
    "        </item>\n",
  ].join("");
/** An appcast of builds 1 to `newest`, as generate_appcast writes it, each build from `betaFrom` on tagged beta. */
const appcastTo = (newest, { betaFrom = 1 } = {}) =>
  `<?xml version="1.0" standalone="yes"?>\n<rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle" version="2.0">\n    <channel>\n        <title>BRIMM Video Studio</title>\n${Array.from({ length: newest }, (_, i) => item(i + 1, i + 1 >= betaFrom)).join("")}    </channel>\n</rss>\n`;
/** A release as shipped.json records it. */
const releaseRecord = (build, commit, published, promoted = null, flags = []) => ({
  build,
  app: `1.0.${build}`,
  commit,
  zip: `BRIMM-Video-Studio-1.0.${build}.zip`,
  sha256: "0".repeat(64),
  published,
  promoted,
  flags,
});

/** The repository's one test: it writes `ok.test.js <mark>` into $RAN, then passes. */
const okTest = (mark) => `import { appendFileSync } from "node:fs";\nimport { test } from "node:test";\nappendFileSync(process.env.RAN, "ok.test.js ${mark}\\n");\ntest("ok", () => {});\n`;

function standIn(bin, name, body) {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}`);
  chmodSync(join(bin, name), 0o755);
}

/** A made-up world. Its repository's history, oldest first: `early`, a good commit whose test says `early`; `noShip`, without ship.sh;
    `badWords`, whose Core.swift's launchOf knows "--agents" in place of "--agent"; and `main`, a good commit whose test says `main`,
    which refs/remotes/origin/main names. `commit(message, change)` makes one more commit on top, and `setMain(c)` moves origin/main.
    With `promoted`, the world is one for a promotion: its releases folder's appcast, like the bucket's, holds builds 1 to 5 with only
    build 5 tagged beta, and its shipped.json holds build 4 (the first commit, promoted) and build 5 (origin/main's commit, published two
    days before the tests began, not promoted). */
function shipWorld({ promoted = false } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "studio-ship-")));
  try {
    return madeIn(root, { promoted });
  } catch (e) {
    rmSync(root, { recursive: true, force: true });
    throw e;
  }
}

/** shipWorld's world, made in the folder `root`. */
function madeIn(root, { promoted }) {
  const repo = join(root, "repo");
  const bin = join(root, "bin");
  const home = join(root, "home");
  const tmp = join(root, "tmp");
  const bucket = join(root, "bucket");
  const releases = join(root, "releases");
  const builds = join(root, "builds");
  for (const dir of [repo, bin, home, tmp, bucket, releases]) mkdirSync(dir);
  const tool = join(repo, "tool");
  for (const path of COPIED) {
    mkdirSync(dirname(join(tool, path)), { recursive: true });
    copyFileSync(join(TOOL, path), join(tool, path));
  }
  mkdirSync(join(tool, "tests"));
  // build-app.sh's stand-in, committed in place of the real one: it writes its line into $RAN, makes a small app in --out, with a file
  // in each of its folders and one link, and zips it beside as build-app.sh does.
  writeFileSync(
    join(tool, "studio-app", "build-app.sh"),
    `#!/bin/sh
echo "build-app.sh $*" >> "$RAN"
out= version=
while [ $# -gt 0 ]; do
  case $1 in
    --out) out=$2; shift 2 ;;
    --version) version=$2; shift 2 ;;
    *) shift ;;
  esac
done
app="$out/${APP}"
zip="$out/BRIMM-Video-Studio-$version.zip"
rm -rf "$app" "$zip"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" || exit 1
echo "a made-up Info.plist" > "$app/Contents/Info.plist"
echo "a made-up program" > "$app/Contents/MacOS/BRIMM Video Studio"
echo "x" > "$app/Contents/Resources/x.txt"
ln -s x.txt "$app/Contents/Resources/link"
ditto -c -k --norsrc --noextattr --keepParent "$app" "$zip"
`,
  );
  // release.sh's stand-in, committed in place of the real one: it writes its line into $RAN, keeps the appcast as appcast.xml.before,
  // copies $APPCAST_SAYS over appcast.xml and the zip beside --app into --releases, and says what release.sh says. With RELEASE_FAIL
  // set it leaves unfinished-release.txt too, as a release.sh stopped part way does, and ends with 1. With EMPTIES set it empties that
  // file, and with DELTA set it writes a delta of that name into --releases.
  writeFileSync(
    join(tool, "studio-app", "release.sh"),
    `#!/bin/sh
echo "release.sh $*" >> "$RAN"
app= releases=
while [ $# -gt 0 ]; do
  case $1 in
    --app) app=$2; shift 2 ;;
    --releases) releases=$2; shift 2 ;;
    *) shift ;;
  esac
done
cp "$releases/appcast.xml" "$releases/appcast.xml.before" || exit 1
if [ -n "\${RELEASE_FAIL:-}" ]; then echo "${VERSION}" > "$releases/unfinished-release.txt"; fi
cp "$APPCAST_SAYS" "$releases/appcast.xml" || exit 1
cp "$(dirname "$app")/${ZIP}" "$releases/${ZIP}" || exit 1
if [ -n "\${EMPTIES:-}" ]; then : > "$EMPTIES"; fi
if [ -n "\${DELTA:-}" ]; then echo "a made-up delta" > "$releases/$DELTA"; fi
if [ -n "\${RELEASE_FAIL:-}" ]; then echo "release.sh failed here"; exit 1; fi
rm -f "$releases/appcast.xml.before"
echo "Made $releases/appcast.xml for BRIMM Video Studio ${VERSION}, build 5, tagged for the early Macs."
echo ""
echo "Publishing is a by-hand step, on Jason's yes. In this order, each only when the line before it answered:"
echo "cf r2 objects put \\"releases/${ZIP}\\" --bucket-name brimm-studio-updates"
`,
  );

  // The vendor folder, as vendorFolder in studio-app-build.test.js makes it, and the four programs as built pinned to /usr/bin/true.
  const vendor = join(root, "vendor");
  mkdirSync(join(vendor, "node", "bin"), { recursive: true });
  mkdirSync(join(vendor, "node", "lib"));
  mkdirSync(join(vendor, "licenses"));
  for (const name of ["node", "npm", "ffmpeg", "ffprobe", "whisper-cli"]) copyFileSync("/usr/bin/true", join(vendor, "node", "bin", name));
  writeFileSync(join(vendor, "node", "lib", "x.js"), "export {};\n");
  writeFileSync(join(vendor, "node", "LICENSE"), "node's licence.\n");
  writeFileSync(join(vendor, "licenses", "ffmpeg-COPYING.GPLv3"), "A licence.\n");
  const reseal = () => assert.equal(spawnSync(process.execPath, [VENDOR_JS, "seal", vendor]).status, 0);
  reseal();
  const truth = createHash("sha256").update(readFileSync("/usr/bin/true")).digest("hex");
  const programs = Object.fromEntries(["node/bin/node", "node/bin/ffmpeg", "node/bin/ffprobe", "node/bin/whisper-cli"].map((path) => [path, truth]));
  writeFileSync(join(tool, "studio-app", "vendor-built.pin.json"), `${JSON.stringify({ version: 1, programs }, null, 2)}\n`);

  const git = (...args) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-C", repo, ...args], {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin", HOME: home },
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const commit = (message, change) => {
    change();
    git("add", "-A", ".");
    git("commit", "-q", "-m", message);
    return git("rev-parse", "HEAD");
  };
  const setMain = (c) => git("update-ref", "refs/remotes/origin/main", c);
  const shipSh = join(tool, "studio-app", "ship.sh");
  const coreSwift = join(tool, "studio-app", "Sources", "Core.swift");
  const shipText = readFileSync(shipSh, "utf8");
  const coreText = readFileSync(coreSwift, "utf8");
  git("init", "-q", "-b", "main");
  const early = commit("early", () => writeFileSync(join(tool, "tests", "ok.test.js"), okTest("early")));
  const noShip = commit("no ship.sh", () => rmSync(shipSh));
  const badWords = commit("launch words", () => {
    writeFileSync(shipSh, shipText);
    assert.ok(coreText.includes('arguments.first == "--agent"'));
    writeFileSync(coreSwift, coreText.replace('arguments.first == "--agent"', 'arguments.first == "--agents"'));
  });
  const main = commit("main", () => {
    writeFileSync(coreSwift, coreText);
    writeFileSync(join(tool, "tests", "ok.test.js"), okTest("main"));
  });
  setMain(main);

  const ran = join(root, "ran");
  writeFileSync(ran, "");
  // git's stand-in fails `worktree remove` when WORKTREE_REMOVE_FAILS is set, and sleeps when WORKTREE_REMOVE_SLEEPS is; rm's fails for a path ending in /source when RM_KEEPS is.
  standIn(
    bin,
    "git",
    `if [ "$1" = -C ] && [ "$3" = fetch ]; then echo "git $*" >> "$RAN"; exit 0; fi
if [ -n "\${WORKTREE_REMOVE_FAILS:-}" ] && [ "$3" = worktree ] && [ "$4" = remove ]; then exit 1; fi
if [ -n "\${WORKTREE_REMOVE_SLEEPS:-}" ] && [ "$3" = worktree ] && [ "$4" = remove ]; then echo $$ >> "$SLEEPERS"; exec sleep 300; fi
exec /usr/bin/git "$@"
`,
  );
  standIn(bin, "rm", `if [ -n "\${RM_KEEPS:-}" ]; then for a; do case $a in */source) exit 1 ;; esac; done; fi\nexec /bin/rm "$@"\n`);
  standIn(
    bin,
    "curl",
    `echo "curl $*" >> "$RAN"
out= url=
while [ $# -gt 0 ]; do
  case $1 in
    -o) out=$2; shift 2 ;;
    --max-time) shift 2 ;;
    -*) shift ;;
    *) url=$1; shift ;;
  esac
done
case $url in
  */appcast.xml)
    if [ -n "\${CURL_SLEEP:-}" ]; then date +%s > "$SLEEPERS.started"; echo $$ >> "$SLEEPERS"; exec sleep 300; fi
    if [ -n "\${CURL_GRANDCHILD:-}" ]; then date +%s > "$SLEEPERS.started"; sleep 300 & echo $! >> "$SLEEPERS"; wait; exit 0; fi
    feeds=$(grep -c '^curl .*/appcast\\.xml$' "$RAN")
    [ "$feeds" = "\${CURL_FEED_FAILS:-}" ] && exit 22
    if [ "$feeds" = "\${CURL_FEED_SLEEPS:-}" ]; then echo $$ >> "$SLEEPERS"; exec sleep 300; fi
    if [ "$feeds" = "\${CURL_FEED_OTHER:-}" ]; then printf 'other bytes' > "$out"; exit 0; fi ;;
  */releases/*.zip)
    if [ -n "\${CURL_ZIP_SLEEPS:-}" ]; then echo $$ >> "$SLEEPERS"; exec sleep 300; fi ;;
esac
path=\${url#https://*/}
[ -f "$BUCKET/$path" ] || exit 22
cp "$BUCKET/$path" "$out"
`,
  );
  // notarytool answers with NOTARY_STATUS (Accepted unless said); stapler staple puts Contents/CodeResources into the app, and stapler
  // validate passes only when it is there. NOTARY_WARNS, when set, is a line notarytool submit and wait also write on stderr;
  // FAIL_NOTARY_LOG fails notarytool log; FAIL_STAPLER_COPY fails stapler validate of the zip's copy; and STAPLER_ADDS, file or link,
  // has stapler validate of the built app add one more of those to it, after the zip was made.
  standIn(
    bin,
    "xcrun",
    `echo "xcrun $*" >> "$RAN"
case "$1 $2" in
  "notarytool submit"|"notarytool wait") [ -n "\${NOTARY_WARNS:-}" ] && echo "$NOTARY_WARNS" >&2; printf '{"id":"${NOTARY_ID}","status":"%s","message":"x"}\\n' "\${NOTARY_STATUS:-Accepted}"; exit 0 ;;
  "notarytool log") [ -n "\${FAIL_NOTARY_LOG:-}" ] && exit 1; echo "a made-up log"; exit 0 ;;
  "stapler staple") : > "$3/Contents/CodeResources"; exit 0 ;;
  "stapler validate")
    case $3 in
      */check/*) [ -z "\${FAIL_STAPLER_COPY:-}" ] || exit 1 ;;
      *)
        [ "\${STAPLER_ADDS:-}" = file ] && : > "$3/Contents/Resources/extra.txt"
        [ "\${STAPLER_ADDS:-}" = link ] && ln -s x.txt "$3/Contents/Resources/extra-link" ;;
    esac
    [ -f "$3/Contents/CodeResources" ]; exit $? ;;
esac
exit 1
`,
  );
  // codesign, syspolicy_check and gktool pass unless their FAIL_ variable is set; spctl says what SPCTL_SAYS says, on stderr.
  for (const [name, fail] of [
    ["codesign", "FAIL_CODESIGN"],
    ["syspolicy_check", "FAIL_SYSPOLICY_CHECK"],
    ["gktool", "FAIL_GKTOOL"],
  ]) {
    standIn(bin, name, `echo "${name} $*" >> "$RAN"\n[ -z "\${${fail}:-}" ]\n`);
  }
  standIn(bin, "spctl", `echo "spctl $*" >> "$RAN"\necho "$5: accepted" >&2\necho "\${SPCTL_SAYS:-source=Notarized Developer ID}" >&2\n`);
  // cf r2 objects put <key> … --file <file> … copies the file to $BUCKET/<key>. It writes other bytes there in its place when the key
  // ends with $CF_CORRUPT, and ends with 1 when it ends with $CF_FAIL. When the key ends with $CF_FAIL_AFTER it copies the file and then
  // ends with 1, and when it ends with $CF_SLEEPS it copies the file and then sleeps, as a cf whose object landed before it failed. With CF_MOVE_FEED set, putting the zip also copies that file over
  // the bucket's appcast.xml, as a release put by hand during the run would.
  standIn(
    bin,
    "cf",
    `echo "cf $*" >> "$RAN"
key=$4 file=
shift 4
while [ $# -gt 0 ]; do
  case $1 in
    --file) file=$2; shift 2 ;;
    *) shift ;;
  esac
done
if [ -n "\${CF_FAIL:-}" ]; then case $key in *"$CF_FAIL") exit 1 ;; esac; fi
mkdir -p "$(dirname "$BUCKET/$key")" || exit 1
if [ -n "\${CF_FAIL_AFTER:-}" ]; then case $key in *"$CF_FAIL_AFTER") cp "$file" "$BUCKET/$key"; exit 1 ;; esac; fi
if [ -n "\${CF_SLEEPS:-}" ]; then case $key in *"$CF_SLEEPS") cp "$file" "$BUCKET/$key"; echo $$ >> "$SLEEPERS"; exec sleep 300 ;; esac; fi
corrupt=
if [ -n "\${CF_CORRUPT:-}" ]; then case $key in *"$CF_CORRUPT") corrupt=1 ;; esac; fi
if [ -n "$corrupt" ]; then printf 'other bytes' > "$BUCKET/$key"; else cp "$file" "$BUCKET/$key" || exit 1; fi
if [ -n "\${CF_MOVE_FEED:-}" ] && [ "$key" = "releases/${ZIP}" ]; then cp "$CF_MOVE_FEED" "$BUCKET/appcast.xml"; fi
exit 0
`,
  );
  writeFileSync(join(releases, "appcast.xml"), promoted ? appcastTo(5, { betaFrom: 5 }) : appcastTo(4));
  writeFileSync(join(bucket, "appcast.xml"), promoted ? appcastTo(5, { betaFrom: 5 }) : appcastTo(4));
  // The source zip the vendor pins name is on the made-up update host, as today's is on the real one.
  mkdirSync(join(bucket, "source"));
  writeFileSync(join(bucket, "source", SOURCE_NAME), "a made-up source zip\n");
  const shippedFile = join(releases, "shipped.json");
  const promoted4 = ago(4 * DAY);
  // Writes shipped.json with build 4 of `commit4` and build 5 of `commit5`, build 5 published at `published5`.
  const writeShipped = ({ commit4 = early, commit5 = main, published5 = ago(2 * DAY) } = {}) =>
    writeFileSync(
      shippedFile,
      `${JSON.stringify({ version: 1, releases: [releaseRecord(4, commit4, ago(5 * DAY), promoted4), releaseRecord(5, commit5, published5)] }, null, 2)}\n`,
    );
  if (promoted) writeShipped();
  // fleet.js's stand-in, beside the copy's ship.sh: it writes its line into $RAN, prints $FLEET_SAYS, and ends with 0 only when that is ok.
  const addFleet = () =>
    writeFileSync(
      join(tool, "studio-app", "fleet.js"),
      `import { appendFileSync } from "node:fs";\nappendFileSync(process.env.RAN, \`fleet.js \${process.argv.slice(2).join(" ")}\\n\`);\nconst says = process.env.FLEET_SAYS ?? "";\nprocess.stdout.write(\`\${says}\\n\`);\nprocess.exitCode = says === "ok" ? 0 : 1;\n`,
    );
  const appcastSays = join(root, "appcast-5.xml");
  writeFileSync(appcastSays, appcastTo(5));
  const movedFeed = join(root, "appcast-6.xml");
  writeFileSync(movedFeed, appcastTo(6));
  const sparkle = join(root, "Sparkle-made-up.tar.xz");
  writeFileSync(sparkle, "a made-up archive\n");

  // Each stand-in that sleeps writes the sleeping process's id here, so that cleanup ends it whether the test passed or not.
  const sleepers = join(root, "sleepers");
  const env = (more = {}) => ({
    HOME: home,
    TMPDIR: tmp,
    RAN: ran,
    SLEEPERS: sleepers,
    BUCKET: bucket,
    APPCAST_SAYS: appcastSays,
    PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin:${dirname(process.execPath)}`,
    ...more,
  });
  // A run on a Mac busy with many test files at once can take a minute or more with nothing wrong, so a run is ended only after 300
  // seconds, or `timeout` when given.
  const ship = (args, more = {}, timeout = 300000) =>
    spawnSync("/bin/zsh", [shipSh, "--builds", builds, "--releases", releases, "--vendor", vendor, "--sparkle", sparkle, ...args], {
      encoding: "utf8",
      env: env(more),
      cwd: root,
      timeout,
    });
  /** When the stand-in that sleeps began, in milliseconds, or null when none did. */
  const sleepStarted = () => (existsSync(`${sleepers}.started`) ? Number(readFileSync(`${sleepers}.started`, "utf8")) * 1000 : null);
  return {
    root,
    repo,
    tool,
    bucket,
    releases,
    builds,
    vendor,
    sparkle,
    run: join(builds, `release-${VERSION}`),
    movedFeed,
    git,
    early,
    noShip,
    badWords,
    main,
    commit,
    setMain,
    reseal,
    ship,
    shippedFile,
    promoted4,
    writeShipped,
    addFleet,
    env,
    sleepStarted,
    shipped: () => JSON.parse(readFileSync(shippedFile, "utf8")),
    ranText: () => readFileSync(ran, "utf8"),
    clearRan: () => writeFileSync(ran, ""),
    cleanup: () => {
      const pids = existsSync(sleepers) ? linesOf(readFileSync(sleepers, "utf8")) : [];
      for (const pid of pids) {
        try {
          process.kill(Number(pid), "SIGKILL");
        } catch {
          // It has ended already, as it should have.
        }
      }
      rmSync(root, { recursive: true, force: true });
    },
  };
}

/** The lines of what a run printed, without the empty last one. */
const linesOf = (text) => text.split("\n").filter((line, i, all) => !(i === all.length - 1 && line === ""));
const lastTwo = (r) => linesOf(r.stdout).slice(-2);
const said = (r) => `${r.stdout}${r.stderr}`;
/** The cf lines a world's `ran` file holds. */
const cfLines = (w) => linesOf(w.ranText()).filter((l) => l.startsWith("cf "));
/** Whether a run went on past step 7: nothing stopped it at steps 1 to 7. */
const pastStep7 = (r) => [1, 2, 3, 4, 5, 6, 7].every((n) => !r.stdout.includes(stopped(n)) && !r.stdout.includes(timedOut(n)));
/** What the releases folder `dir` holds: its names, sorted, and its appcast's bytes. */
const folderOf = (dir) => ({ names: readdirSync(dir).sort(), appcast: readFileSync(join(dir, "appcast.xml"), "utf8") });
/** Changes one byte of a file. */
function changeAByte(file) {
  const bytes = readFileSync(file);
  bytes[bytes.length - 1] ^= 1;
  writeFileSync(file, bytes);
}

/** Runs `test` in a new world, made with shipWorld's `options`, removed after it. */
function inWorld(test, options) {
  const w = shipWorld(options);
  try {
    test(w);
  } finally {
    w.cleanup();
  }
}

describe("ship.sh", { skip: notAMac }, () => {
  it("--print says the ten steps and runs nothing", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--print"]);
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout);
      assert.equal(lines.at(-1), "Nothing was done.");
      assert.equal(lines.length, 11, "the ten steps, then that nothing was done");
      let at = -1;
      for (const name of STEPS) {
        const found = lines.findIndex((line, i) => i > at && line.includes(name));
        assert.ok(found > at, `${name} is said, after the step before it`);
        at = found;
      }
      assert.equal(w.ranText(), "");
      assert.equal(existsSync(w.builds), false);
    }));

  it("the first four steps, from a worktree of its own, within minutes though each limit is half an hour", () =>
    inWorld((w) => {
      // Each step's limit is 1800 seconds, so a limit that held the run would hold it far beyond the bound of 240 seconds, which a busy
      // Mac's run keeps well within.
      const limits = Array.from({ length: 10 }, (_, i) => ["--step-limit", `${i + 1}=1800`]).flat();
      const started = Date.now();
      const r = w.ship(["--version", VERSION, ...limits], {}, 900000);
      assert.ok(Date.now() - started < 240000, "it ends within 240 seconds");
      const ran = linesOf(w.ranText());
      assert.equal(ran[0], `git -C ${w.repo} fetch origin main`);
      assert.ok(ran.indexOf("ok.test.js main") > 0, said(r) + w.ranText());
      assert.equal(readFileSync(join(w.run, "commit.txt"), "utf8").trim(), w.main);
      assert.equal(readFileSync(join(w.run, "build.txt"), "utf8").trim(), "5");
      // Run again, Apple not yet asked: the earlier run's worktree and files are taken away and it starts afresh.
      w.clearRan();
      const again = w.ship(["--version", VERSION]);
      assert.ok(linesOf(w.ranText()).includes("ok.test.js main"), said(again) + w.ranText());
      assert.equal(readFileSync(join(w.run, "build.txt"), "utf8").trim(), "5");
    }));

  it("a step that runs out of time says a question may be waiting", () =>
    inWorld((w) => {
      // Only the step that runs out of time is timed: from when its 300-second stand-in began to when the run ended.
      const r = w.ship(["--version", VERSION, "--step-limit", "4=2"], { CURL_SLEEP: "1" });
      assert.ok(w.sleepStarted() !== null, said(r));
      assert.ok(Date.now() - w.sleepStarted() < 60000, "it ends within 60 seconds of the step's start");
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [timedOut(4), stopped(4)]);
    }));

  it("a step that runs out of time stops the command's own children too, so its caller is not held", () =>
    inWorld((w) => {
      // The stand-in waits on a sleep of its own, which holds the run's output open as node --test's files or codesign would.
      const r = w.ship(["--version", VERSION, "--step-limit", "4=2"], { CURL_GRANDCHILD: "1" });
      assert.ok(w.sleepStarted() !== null, said(r));
      assert.ok(Date.now() - w.sleepStarted() < 60000, "it ends within 60 seconds of the step's start, not when the 300-second sleep does");
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [timedOut(4), stopped(4)]);
    }));

  it("a builds folder whose name holds a pattern's characters is taken as it is", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--builds", join(w.root, "builds [1]")]);
      assert.equal(r.status, 0, said(r));
      assert.equal(linesOf(r.stdout).at(-1), done(VERSION, 5));
    }));

  it("a releases folder that disagrees with the live feed stops at step 4", () =>
    inWorld((w) => {
      writeFileSync(join(w.bucket, "appcast.xml"), appcastTo(3));
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [feedsDiffer(4, 3), stopped(4)]);
      assert.equal(existsSync(join(w.run, "build.txt")), false);
    }));

  it("a releases folder whose appcast agrees with the live feed on the newest build but is not the same bytes stops at step 4", () =>
    inWorld((w) => {
      // A promotion whose put landed and was not recorded leaves the live feed with a tag fewer than the releases folder's appcast.
      writeFileSync(join(w.bucket, "appcast.xml"), appcastTo(4, { betaFrom: 2 }));
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [NOT_SAME_FEED, stopped(4)]);
      assert.equal(existsSync(join(w.run, "build.txt")), false);
      assert.ok(!w.ranText().includes("build-app.sh"), w.ranText());
    }));

  it("a source zip that is not on the update host stops at step 3", () =>
    inWorld((w) => {
      rmSync(join(w.bucket, "source", SOURCE_NAME));
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [sourceMissing(SOURCE_NAME), stopped(3)]);
      assert.ok(linesOf(w.ranText()).includes(`curl -sfI --max-time 60 -o /dev/null https://updates.thebrimminsights.com/source/${SOURCE_NAME}`), w.ranText());
      assert.ok(!w.ranText().includes("build-app.sh"), w.ranText());
    }));

  it("a releases folder that is not a folder stops at step 4, before the lock", () =>
    inWorld((w) => {
      rmSync(w.releases, { recursive: true });
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [noReleasesFolder(w.releases), stopped(4)]);
      writeFileSync(w.releases, "a file\n");
      const file = w.ship(["--version", VERSION]);
      assert.equal(file.status, 1, said(file));
      assert.deepEqual(lastTwo(file), [noReleasesFolder(w.releases), stopped(4)]);
    }));

  it("a lock that cannot be taken, though no run holds it, is said plainly", () =>
    inWorld((w) => {
      chmodSync(w.releases, 0o555);
      try {
        const r = w.ship(["--version", VERSION]);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [lockNotTaken(w.releases, "nothing was built"), stopped(4)]);
        assert.ok(!r.stdout.includes("process )"), said(r));
      } finally {
        chmodSync(w.releases, 0o755);
      }
    }));

  it("an unfinished release in the releases folder stops at step 4 with release.sh's own sentence", () =>
    inWorld((w) => {
      writeFileSync(join(w.releases, "unfinished-release.txt"), "1.0.5\n");
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [unfinishedThere("1.0.5"), stopped(4)]);
      assert.equal(existsSync(join(w.run, "build.txt")), false);
    }));

  it("--commit refuses a commit not on origin/main, one with no ship.sh, and one whose app does not know the launch words", () =>
    inWorld((w) => {
      const after = w.commit("after", () => writeFileSync(join(w.repo, "after.txt"), "after\n"));
      for (const [c, sentence] of [
        [after, NOT_ON_MAIN],
        [w.noShip, NO_SHIP_THERE],
        [w.badWords, launchWordsSentence(["--agent"])],
      ]) {
        w.clearRan();
        const r = w.ship(["--version", VERSION, "--commit", c]);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [sentence, stopped(1)]);
        assert.equal(existsSync(join(w.run, "source")), false);
        assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
      }
      w.clearRan();
      const r = w.ship(["--version", VERSION, "--commit", w.early]);
      const ran = linesOf(w.ranText());
      assert.ok(ran.includes("ok.test.js early"), said(r) + w.ranText());
      assert.ok(!ran.includes("ok.test.js main"));
      assert.equal(readFileSync(join(w.run, "commit.txt"), "utf8").trim(), w.early);
    }));

  it("a commit whose tests fail stops at step 2", () =>
    inWorld((w) => {
      const bad = w.commit("bad", () => writeFileSync(join(w.tool, "tests", "bad.test.js"), 'import { test } from "node:test";\ntest("bad", () => {\n  throw new Error("bad");\n});\n'));
      w.setMain(bad);
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [TESTS_FAILED, stopped(2)]);
    }));

  it("a vendored program not pinned as built stops at step 3", () =>
    inWorld((w) => {
      const ffprobe = join(w.vendor, "node", "bin", "ffprobe");
      const bytes = readFileSync(ffprobe);
      bytes[bytes.length - 1] ^= 1;
      writeFileSync(ffprobe, bytes);
      w.reseal();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), ["node/bin/ffprobe is not the program vendor-built.pin.json names, so no app is built from it.", stopped(3)]);
    }));

  it("an unknown option, no --version, a step limit it does not take, or --in-worktree from outside a run's folder ends with 2", () =>
    inWorld((w) => {
      for (const args of [
        ["--version", VERSION, "--colour"],
        [],
        ["--version", VERSION, "--step-limit", "12=5"],
        ["--version", VERSION, "--step-limit", "4=soon"],
        ["--version", VERSION, "--in-worktree", w.main],
        // A version a Mac's status cannot carry (health-status.js APP_VERSION).
        ["--version", "1.1.0-beta"],
        ["--version", "1.0.1-rc1"],
        ["--version", "1.0.0-RC.1"],
      ]) {
        const r = w.ship(args);
        assert.equal(r.status, 2, `${args.join(" ")}: ${said(r)}`);
        assert.equal(w.ranText(), "", args.join(" "));
      }
      // A pre-release a Mac's status can carry is still taken (1.0.5 is taken by every other test here).
      const beta = w.ship(["--version", "1.0.0-beta.4", "--print"]);
      assert.equal(beta.status, 0, said(beta));
    }));

  it("build, notarize and check, in order", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION]);
      assert.ok(pastStep7(r), said(r));
      const out = join(w.run, "out");
      const zip = join(out, ZIP);
      const app = join(out, APP);
      const copy = join(w.run, "check", APP);
      const ran = linesOf(w.ranText());
      let at = ran.indexOf("ok.test.js main");
      assert.ok(at > 0, said(r) + w.ranText());
      for (const line of [
        `build-app.sh --out ${out} --version ${VERSION} --build 5 --vendor ${w.vendor} --sparkle ${w.sparkle} --sign`,
        `xcrun notarytool submit ${zip} --keychain-profile BRIMM notary --wait --timeout 30m --output-format json`,
        `xcrun stapler staple ${app}`,
        `xcrun stapler validate ${app}`,
        `codesign --verify --deep --strict ${copy}`,
        `xcrun stapler validate ${copy}`,
        `spctl -a -t exec -vv ${copy}`,
        `syspolicy_check distribution ${copy}`,
        `gktool scan ${copy}`,
      ]) {
        const found = ran.findIndex((l, i) => i > at && l === line);
        assert.ok(found > at, `${line} is run, after the line before it\n${said(r)}${w.ranText()}`);
        at = found;
      }
      assert.ok(!ran.some((l) => l.includes("--any-commit")), w.ranText());
      assert.equal(readFileSync(join(w.run, "notarized.txt"), "utf8").trim(), `${NOTARY_ID}\t${sha256Of(zip)}`);
      assert.equal(existsSync(join(w.run, "notary-id.txt")), false);
      // The zip is the stapled app's: the copy that came out of it holds what stapler put in.
      assert.ok(existsSync(join(copy, "Contents", "CodeResources")));
    }));

  it("what notarytool writes on stderr is shown, and kept out of its answer", () =>
    inWorld((w) => {
      const warning = "notarytool: a made-up warning";
      const r = w.ship(["--version", VERSION], { NOTARY_WARNS: warning });
      assert.ok(pastStep7(r), said(r));
      assert.ok(linesOf(said(r)).includes(warning), said(r));
      assert.ok(!readFileSync(join(w.run, "notary.json"), "utf8").includes(warning));
    }));

  it("a notarization still in progress is waited on by the next run, never submitted again", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { NOTARY_STATUS: "In Progress" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [notaryWaiting(5), stopped(6)]);
      const zip = join(w.run, "out", ZIP);
      assert.equal(readFileSync(join(w.run, "notary-id.txt"), "utf8").trim(), `${NOTARY_ID}\t${sha256Of(zip)}`);
      assert.equal(existsSync(join(w.run, "notarized.txt")), false);
      // A newer commit on origin/main changes nothing: the run goes on with the commit Apple was asked about.
      w.setMain(w.commit("newer", () => writeFileSync(join(w.repo, "newer.txt"), "newer\n")));
      w.clearRan();
      const again = w.ship(["--version", VERSION], { NOTARY_STATUS: "Accepted" });
      assert.ok(linesOf(again.stdout).includes(goingOn(w.main)), said(again));
      const ran = linesOf(w.ranText());
      assert.ok(ran.includes(`xcrun notarytool wait ${NOTARY_ID} --keychain-profile BRIMM notary --timeout 30m --output-format json`), w.ranText());
      assert.ok(!ran.some((l) => l.includes("notarytool submit")), w.ranText());
      assert.ok(!ran.some((l) => l.startsWith("build-app.sh")), w.ranText());
      assert.ok(ran.some((l) => l.startsWith("gktool scan")), w.ranText());
      assert.ok(pastStep7(again), said(again));
      assert.equal(readFileSync(join(w.run, "notarized.txt"), "utf8").trim(), `${NOTARY_ID}\t${sha256Of(zip)}`);
      assert.equal(existsSync(join(w.run, "notary-id.txt")), false);
    }));

  it("a kept submission whose zip has changed is neither waited on nor sent again", () => {
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { NOTARY_STATUS: "In Progress" });
      assert.deepEqual(lastTwo(first), [notaryWaiting(5), stopped(6)]);
      changeAByte(join(w.run, "out", ZIP));
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [runZipChanged(w.run, "notary-id.txt"), stopped(6)]);
      assert.ok(!w.ranText().includes("notarytool"), w.ranText());
    });
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      changeAByte(join(w.run, "out", ZIP));
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [runZipChanged(w.run, "notarized.txt"), stopped(6)]);
      assert.ok(!w.ranText().includes("notarytool"), w.ranText());
    });
  });

  it("a run stopped after notarizing goes on from the zip's checks", () =>
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.equal(first.status, 1, said(first));
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      w.clearRan();
      const r = w.ship(["--version", VERSION]);
      const ran = linesOf(w.ranText());
      assert.ok(!ran.some((l) => l.startsWith("build-app.sh")), w.ranText());
      assert.ok(!ran.some((l) => l.includes("notarytool")), w.ranText());
      assert.ok(ran.some((l) => l.startsWith("gktool scan")), w.ranText());
      assert.ok(pastStep7(r), said(r));
    }));

  it("--commit with another commit than the one Apple was asked about is refused", () =>
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { NOTARY_STATUS: "In Progress" });
      assert.deepEqual(lastTwo(first), [notaryWaiting(5), stopped(6)]);
      w.clearRan();
      const r = w.ship(["--version", VERSION, "--commit", w.early]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [otherCommit(w.run, w.main), stopped(1)]);
      assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
    }));

  it("a kept worktree at another commit that cannot be taken away stops at step 1", () =>
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      const source = join(w.run, "source");
      assert.equal(spawnSync("/usr/bin/git", ["-C", source, "checkout", "-q", "--detach", w.early]).status, 0);
      w.clearRan();
      const r = w.ship(["--version", VERSION], { WORKTREE_REMOVE_FAILS: "1", RM_KEEPS: "1" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [worktreeStuck(w.run, w.main), stopped(1)]);
      assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
    }));

  it("a kept worktree with changes of its own is made again, and one that cannot be taken away stops at step 1", () => {
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      const stray = join(w.run, "source", "tool", "stray.txt");
      writeFileSync(stray, "left in the worktree\n");
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 0, said(r));
      assert.equal(existsSync(stray), false, "the worktree was made again");
    });
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      writeFileSync(join(w.run, "source", "tool", "stray.txt"), "left in the worktree\n");
      w.clearRan();
      const r = w.ship(["--version", VERSION], { WORKTREE_REMOVE_FAILS: "1", RM_KEEPS: "1" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [worktreeChanged(w.run), stopped(1)]);
      assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
    });
  });

  it("the worktree's own copy stops before step 2 when its worktree is not at the commit it was given", () =>
    inWorld((w) => {
      const first = w.ship(["--version", VERSION], { FAIL_GKTOOL: "1" });
      assert.deepEqual(lastTwo(first), [checkFailed("gktool scan"), stopped(7)]);
      const source = join(w.run, "source");
      assert.equal(spawnSync("/usr/bin/git", ["-C", source, "checkout", "-q", "--detach", w.early]).status, 0);
      w.clearRan();
      const r = spawnSync(
        "/bin/zsh",
        [join(source, "tool", "studio-app", "ship.sh"), "--in-worktree", w.main, "--version", VERSION, "--builds", w.builds, "--releases", w.releases, "--vendor", w.vendor, "--sparkle", w.sparkle],
        { encoding: "utf8", env: w.env(), cwd: w.root, timeout: 120000 },
      );
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [worktreeNotAt(w.run, w.main), stopped(1)]);
      assert.ok(!w.ranText().includes("ok.test.js"), w.ranText());
    }));

  it("a rejected notarization prints Apple's log and stops", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { NOTARY_STATUS: "Invalid" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      const log = lines.indexOf("a made-up log");
      assert.ok(log >= 0, said(r));
      assert.deepEqual(lines.slice(log + 1), [notaryRejected(5), stopped(6)]);
      assert.ok(w.ranText().includes(`xcrun notarytool log ${NOTARY_ID} --keychain-profile BRIMM notary\n`), w.ranText());
      assert.equal(existsSync(join(w.run, "notary-id.txt")), false);
      assert.equal(existsSync(join(w.run, "notarized.txt")), false);
    }));

  it("a rejected notarization whose log cannot be fetched says so", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { NOTARY_STATUS: "Invalid", FAIL_NOTARY_LOG: "1" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-3), [LOG_NOT_FETCHED, notaryRejected(5), stopped(6)]);
    }));

  it("each of the zip's checks stops the release", () => {
    for (const [more, check] of [
      [{ FAIL_CODESIGN: "1" }, "codesign --verify --deep --strict"],
      [{ SPCTL_SAYS: "source=Developer ID" }, "spctl, which must say Notarized Developer ID"],
      [{ FAIL_SYSPOLICY_CHECK: "1" }, "syspolicy_check distribution"],
      [{ FAIL_GKTOOL: "1" }, "gktool scan"],
      [{ FAIL_STAPLER_COPY: "1" }, "stapler validate"],
      [{ STAPLER_ADDS: "file" }, "the count of its files"],
      [{ STAPLER_ADDS: "link" }, "the count of its links"],
    ]) {
      inWorld((w) => {
        const r = w.ship(["--version", VERSION], more);
        assert.equal(r.status, 1, `${check}: ${said(r)}`);
        assert.deepEqual(lastTwo(r), [checkFailed(check), stopped(7)], said(r));
      });
    }
  });

  it("a release, in order, from a worktree of its own", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 0, said(r));
      assert.equal(linesOf(r.stdout).at(-1), done(VERSION, 5));
      const out = join(w.run, "out");
      const zipPut = `cf r2 objects put releases/${ZIP} --bucket-name brimm-studio-updates --file ${w.releases}/${ZIP} --content-type application/zip`;
      const appcastPut = `cf r2 objects put appcast.xml --bucket-name brimm-studio-updates --file ${w.releases}/appcast.xml --content-type application/xml`;
      const ran = linesOf(w.ranText());
      let at = ran.findIndex((l) => l.startsWith("gktool scan"));
      assert.ok(at > 0, said(r) + w.ranText());
      for (const line of [`release.sh --app ${out}/${APP} --releases ${w.releases} --sparkle ${w.sparkle}`, zipPut, appcastPut]) {
        const found = ran.findIndex((l, i) => i > at && l === line);
        assert.ok(found > at, `${line} is run, after the line before it\n${said(r)}${w.ranText()}`);
        at = found;
      }
      assert.equal(ran.filter((l) => l.startsWith("cf ")).at(-1), appcastPut, w.ranText());
      assert.ok(!ran.some((l) => l.includes("--any-commit") || l.includes("--first-release")), w.ranText());
      assert.ok(linesOf(r.stdout).includes(MADE(w.releases)), said(r));
      assert.ok(!r.stdout.includes(BY_HAND), said(r));
      const shipped = JSON.parse(readFileSync(join(w.releases, "shipped.json"), "utf8"));
      assert.equal(shipped.releases.length, 1);
      const [release] = shipped.releases;
      assert.match(release.published, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/);
      assert.deepEqual(release, {
        build: 5,
        app: VERSION,
        commit: w.main,
        zip: ZIP,
        sha256: sha256Of(join(out, ZIP)),
        published: release.published,
        promoted: null,
        flags: [],
      });
      assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), readFileSync(join(w.releases, "appcast.xml")));
      assert.deepEqual(readFileSync(join(w.bucket, "releases", ZIP)), readFileSync(join(out, ZIP)));
      assert.equal(existsSync(join(w.run, "source")), false);
      const worktrees = linesOf(w.git("worktree", "list", "--porcelain")).filter((l) => l.startsWith("worktree "));
      assert.deepEqual(worktrees, [`worktree ${w.repo}`]);
    }));

  it("a worktree that cannot be taken away after the release is recorded, or runs out of time, is a note, and the run ends with 0", () => {
    for (const [args, more] of [
      [[], { WORKTREE_REMOVE_FAILS: "1" }],
      [["--step-limit", "10=20"], { WORKTREE_REMOVE_SLEEPS: "1" }],
    ]) {
      inWorld((w) => {
        const r = w.ship(["--version", VERSION, ...args], more);
        assert.equal(r.status, 0, said(r));
        assert.deepEqual(lastTwo(r), [done(VERSION, 5), worktreeLeft(w.run)]);
        assert.equal(w.shipped().releases[0].build, 5);
      });
    }
  });

  it("a delta is put as application/octet-stream, after the zip and before the appcast", () =>
    inWorld((w) => {
      const delta = "BRIMM-Video-Studio5-4.delta";
      const withDelta = join(w.root, "appcast-5-delta.xml");
      const zipEnclosure = `${ZIP}" length="1" type="application/octet-stream" sparkle:edSignature="${SIG}"/>\n`;
      const text = appcastTo(5).replace(
        zipEnclosure,
        `$&            <sparkle:deltas>\n                <enclosure url="${RELEASES_URL}${delta}" sparkle:deltaFrom="4" length="1" type="application/octet-stream" sparkle:edSignature="${SIG}"/>\n            </sparkle:deltas>\n`,
      );
      assert.notEqual(text, appcastTo(5));
      writeFileSync(withDelta, text);
      const r = w.ship(["--version", VERSION], { APPCAST_SAYS: withDelta, DELTA: delta });
      assert.equal(r.status, 0, said(r));
      const put = (key, file, type) => `cf r2 objects put ${key} --bucket-name brimm-studio-updates --file ${file} --content-type ${type}`;
      assert.deepEqual(cfLines(w), [
        put(`releases/${ZIP}`, `${w.releases}/${ZIP}`, "application/zip"),
        put(`releases/${delta}`, `${w.releases}/${delta}`, "application/octet-stream"),
        put("appcast.xml", `${w.releases}/appcast.xml`, "application/xml"),
      ]);
      assert.deepEqual(readFileSync(join(w.bucket, "releases", delta)), readFileSync(join(w.releases, delta)));
    }));

  it("a put that runs out of time in step 9 puts the releases folder back", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CURL_ZIP_SLEEPS: "1" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [timedOut(9), stopped(9)]);
      assert.ok(!cfLines(w).some((l) => l.includes("appcast.xml")), w.ranText());
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(w.shippedFile), false);
    }));

  it("a put that runs out of time in step 9, whose releases folder cannot be put back, says so", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CURL_ZIP_SLEEPS: "1", EMPTIES: join(w.run, "releases-before.txt") });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(linesOf(r.stdout).slice(-3), [timedOut(9), NOT_PUT_BACK, stopped(9)]);
    }));

  it("a file that comes back different stops before the appcast is put, and the releases folder is put back", () => {
    for (const [more, sentence] of [
      [{ CF_CORRUPT: ".zip" }, cameBack(ZIP)],
      [{ CF_FAIL: ".zip" }, putFailed(ZIP)],
    ]) {
      inWorld((w) => {
        const before = folderOf(w.releases);
        const live = readFileSync(join(w.bucket, "appcast.xml"));
        const r = w.ship(["--version", VERSION], more);
        assert.equal(r.status, 1, said(r));
        assert.deepEqual(lastTwo(r), [sentence, stopped(9)]);
        assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("cf ") && l.includes("appcast.xml")), w.ranText());
        assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), live);
        assert.deepEqual(folderOf(w.releases), before);
        assert.equal(existsSync(join(w.releases, "shipped.json")), false);
      });
    }
  });

  it("a live feed that moved during the run stops before the appcast is put", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION], { CF_MOVE_FEED: w.movedFeed });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [FEED_MOVED, stopped(9)]);
      assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("cf ") && l.includes("appcast.xml")), w.ranText());
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
    }));

  it("a live feed that cannot be read again stops before the appcast is put, and says so", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION], { CURL_FEED_FAILS: "2" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [FEED_UNREAD, stopped(9)]);
      assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("cf ") && l.includes("appcast.xml")), w.ranText());
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
    }));

  it("a live feed whose newest build is the same but whose tags changed during the run stops before the appcast is put", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const retagged = join(w.root, "appcast-4-untagged.xml");
      writeFileSync(retagged, appcastTo(4, { betaFrom: 5 }));
      const r = w.ship(["--version", VERSION], { CF_MOVE_FEED: retagged });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [FEED_MOVED, stopped(9)]);
      assert.ok(!linesOf(w.ranText()).some((l) => l.startsWith("cf ") && l.includes("appcast.xml")), w.ranText());
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
    }));

  it("an appcast that holds no item for the build puts nothing and records nothing", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const without = join(w.root, "appcast-without-5.xml");
      writeFileSync(without, appcastTo(4));
      const r = w.ship(["--version", VERSION], { APPCAST_SAYS: without });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [noItemHere(5), stopped(9)]);
      assert.deepEqual(cfLines(w), []);
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
    }));

  it("a release is refused while another run holds the releases folder's lock, and takes over a lock whose run has ended", () =>
    inWorld((w) => {
      const lock = join(w.releases, ".ship-lock");
      symlinkSync(String(process.pid), lock);
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [lockHeld(w.releases, process.pid, "nothing was built"), stopped(4)]);
      assert.equal(readlinkSync(lock), String(process.pid));
      assert.deepEqual(folderOf(w.releases), before);
      assert.ok(!w.ranText().includes("build-app.sh"), w.ranText());
      rmSync(lock);
      const ended = spawnSync("/usr/bin/true").pid;
      symlinkSync(String(ended), lock);
      const again = w.ship(["--version", VERSION]);
      assert.equal(again.status, 0, said(again));
      assert.ok(linesOf(again.stdout).includes(lockTaken(w.releases, ended)), said(again));
      assert.equal(linesOf(again.stdout).at(-1), done(VERSION, 5));
      assert.throws(() => lstatSync(lock), "the lock is let go when the run ends");
    }));

  it("release.sh that fails leaves the releases folder as it was", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const r = w.ship(["--version", VERSION], { RELEASE_FAIL: "1" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      const failed = lines.indexOf("release.sh failed here");
      assert.ok(failed >= 0, said(r));
      assert.deepEqual(lines.slice(failed + 1), [RELEASE_FAILED, stopped(8)]);
      assert.equal(existsSync(join(w.releases, "unfinished-release.txt")), false);
      assert.deepEqual(folderOf(w.releases), before);
      assert.ok(!w.ranText().includes("cf "), w.ranText());
      const again = w.ship(["--version", VERSION]);
      assert.ok(!again.stdout.includes(feedsDiffer(5, 4)) && !again.stdout.includes(stopped(4)), said(again));
      assert.equal(again.status, 0, said(again));
      assert.equal(linesOf(again.stdout).at(-1), done(VERSION, 5));
    }));

  it("a put back whose list of the folder's names is empty removes nothing", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { RELEASE_FAIL: "1", EMPTIES: join(w.run, "releases-before.txt") });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [NOT_PUT_BACK, stopped(8)]);
      assert.deepEqual(readdirSync(w.releases).sort(), ["appcast.xml", "appcast.xml.before", ZIP, "unfinished-release.txt"].sort());
      assert.equal(readFileSync(join(w.releases, "appcast.xml"), "utf8"), appcastTo(5));
    }));

  it("an appcast that could not be put, the live feed as it was, puts the releases folder back, and the same command runs again", () =>
    inWorld((w) => {
      const before = folderOf(w.releases);
      const live = readFileSync(join(w.bucket, "appcast.xml"));
      const r = w.ship(["--version", VERSION], { CF_FAIL: "appcast.xml" });
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [APPCAST_NOT_PUT, stopped(9)]);
      assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), live);
      assert.deepEqual(folderOf(w.releases), before);
      assert.equal(existsSync(join(w.releases, "shipped.json")), false);
      assert.ok(!r.stdout.includes("ship.js record"), "a put that failed put nothing live, so there is nothing to record");
      const again = w.ship(["--version", VERSION]);
      assert.equal(again.status, 0, said(again));
      assert.equal(linesOf(again.stdout).at(-1), done(VERSION, 5));
      assert.equal(w.shipped().releases[0].build, 5);
    }));

  it("an appcast put by a cf that then ends with 1 is judged by the live feed, and the release goes on", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION], { CF_FAIL_AFTER: "appcast.xml" });
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout);
      assert.ok(lines.includes(cfEndedRelease(1)), said(r));
      assert.equal(lines.at(-1), done(VERSION, 5));
      assert.equal(w.shipped().releases[0].build, 5);
      assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), readFileSync(join(w.releases, "appcast.xml")));
    }));

  it("an appcast put that runs out of time after the object landed is judged by the live feed, and the release goes on", () =>
    inWorld((w) => {
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CF_SLEEPS: "appcast.xml" });
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout);
      const timed = lines.indexOf(PUT_TIMED_OUT);
      assert.ok(timed >= 0, said(r));
      assert.equal(lines[timed + 1], cfEndedRelease(124), said(r));
      assert.equal(lines.at(-1), done(VERSION, 5));
      assert.equal(w.shipped().releases[0].build, 5);
    }));

  it("an appcast put that comes back different, or cannot be read back, says how to record the build by hand", () => {
    for (const more of [{ CF_CORRUPT: "appcast.xml" }, { CURL_FEED_FAILS: "3" }, { CF_FAIL: "appcast.xml", CURL_FEED_FAILS: "3" }]) {
      inWorld((w) => {
        const r = w.ship(["--version", VERSION], more);
        assert.equal(r.status, 1, said(r));
        const lines = linesOf(r.stdout);
        assert.deepEqual(lines.slice(-2), [APPCAST_FAILED, stopped(9)], said(r));
        assert.equal(lines.at(-4), putNotRecorded(5), said(r));
        assert.match(lines.at(-3), recordCommand(w));
        assert.equal(existsSync(w.shippedFile), false);
        // Once the live feed is the releases folder's appcast, the line given records the build, and it can be promoted.
        copyFileSync(join(w.releases, "appcast.xml"), join(w.bucket, "appcast.xml"));
        const recorded = pasted(w, lines.at(-3));
        assert.equal(recorded.status, 0, said(recorded));
        assert.equal(w.shipped().releases[0].build, 5);
        const promoting = w.ship(["--promote", "5", "--without-canary"]);
        assert.equal(linesOf(promoting.stdout).at(-1), tooSoon(5, 0), said(promoting));
      });
    }
  });

  it("an appcast read back that runs out of time says how to record the build by hand", () =>
    inWorld((w) => {
      // Step 9's other commands are quick stand-ins, well within 20 seconds; the read back's sleeps 300.
      const r = w.ship(["--version", VERSION, "--step-limit", "9=20"], { CURL_FEED_SLEEPS: "3" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      assert.deepEqual(lines.slice(-2), [timedOut(9), stopped(9)], said(r));
      assert.equal(lines.at(-4), putNotRecorded(5), said(r));
      assert.match(lines.at(-3), recordCommand(w));
      assert.equal(existsSync(w.shippedFile), false);
    }));

  it("a release published but not recorded says what ship.js said and the command that records it", () =>
    inWorld((w) => {
      writeFileSync(w.shippedFile, "not shipped.json\n");
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      assert.deepEqual(lines.slice(-4, -1), ["shipped.json cannot be read.", recordFailed(5), lines.at(-2)], said(r));
      assert.match(lines.at(-2), recordCommand(w));
      assert.equal(lines.at(-1), stopped(10));
      assert.deepEqual(readFileSync(join(w.bucket, "appcast.xml")), readFileSync(join(w.releases, "appcast.xml")));
      rmSync(w.shippedFile);
      const recorded = pasted(w, lines.at(-2));
      assert.equal(recorded.status, 0, said(recorded));
      assert.equal(w.shipped().releases[0].build, 5);
      assert.equal(w.shipped().releases[0].sha256, sha256Of(join(w.run, "out", ZIP)));
    }));
});

describe("ship.sh --promote", { skip: notAMac }, () => {
  const TAGGED = appcastTo(5, { betaFrom: 5 });
  const UNTAGGED = appcastTo(5, { betaFrom: 6 });
  const inPromoteWorld = (test) => inWorld(test, { promoted: true });
  const promote = (w, args, more) => w.ship(["--promote", ...args], more);
  const appcastOf = (dir) => readFileSync(join(dir, "appcast.xml"), "utf8");

  it("--print says what a promotion would do and runs nothing", () =>
    inPromoteWorld((w) => {
      const shipped = readFileSync(w.shippedFile);
      for (const build of ["5", "99"]) {
        const r = promote(w, [build, "--print"]);
        assert.equal(r.status, 0, said(r));
        const lines = linesOf(r.stdout);
        assert.equal(lines.at(-1), "Nothing was done.");
        assert.ok(lines.length > 1, said(r));
        // The verdict, then the edit written to appcast.xml.promoting, then the live feed read once, then the move and the record.
        const order = ["ship.js verdict", "ship.js promote:", "curl the live feed once", "moved over appcast.xml", "ship.js promoted:"].map((part) =>
          lines.findIndex((l) => l.includes(part)),
        );
        assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), said(r));
        assert.equal(w.ranText(), "", build);
        assert.deepEqual(readFileSync(w.shippedFile), shipped);
        assert.equal(appcastOf(w.releases), TAGGED);
        assert.equal(existsSync(w.builds), false);
      }
    }));

  it("with no fleet.js, a promotion is not proved without --without-canary", () =>
    inPromoteWorld((w) => {
      const shipped = readFileSync(w.shippedFile);
      const r = promote(w, ["5"]);
      assert.equal(r.status, 1, said(r));
      assert.equal(linesOf(r.stdout).at(-1), notProved(5, "fleet.js could not be asked."));
      assert.equal(appcastOf(w.releases), TAGGED);
      assert.deepEqual(readFileSync(w.shippedFile), shipped);
      assert.deepEqual(cfLines(w), []);
    }));

  it("--without-canary still waits the day, and --now as well promotes", () =>
    inPromoteWorld((w) => {
      w.writeShipped({ published5: ago(HOUR) });
      const soon = promote(w, ["5", "--without-canary"]);
      assert.equal(soon.status, 1, said(soon));
      assert.equal(linesOf(soon.stdout).at(-1), tooSoon(5, 1));
      assert.deepEqual(cfLines(w), []);
      const r = promote(w, ["5", "--without-canary", "--now"]);
      assert.equal(r.status, 0, said(r));
      assert.equal(linesOf(r.stdout).at(-1), PROMOTED(5));
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.equal(appcastOf(w.bucket), UNTAGGED);
      assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
      const five = w.shipped().releases.find((x) => x.build === 5);
      assert.match(five.promoted, TIME);
      assert.deepEqual(five.flags, ["now", "without-canary"]);
      assert.deepEqual(cfLines(w), [
        `cf r2 objects put appcast.xml --bucket-name brimm-studio-updates --file ${w.releases}/appcast.xml.promoting --content-type application/xml`,
      ]);
    }));

  it("the canary is asked with the build, its commit and when it was published", () =>
    inPromoteWorld((w) => {
      w.addFleet();
      const published = w.shipped().releases.find((x) => x.build === 5).published;
      const asked = `fleet.js canary --build 5 --commit ${w.main} --published ${published} --releases ${w.releases}`;
      const reason = "Jason's MacBook has not reported build 5.";
      const no = promote(w, ["5"], { FLEET_SAYS: reason });
      assert.equal(no.status, 1, said(no));
      assert.equal(linesOf(no.stdout).at(-1), notProved(5, reason));
      assert.ok(linesOf(w.ranText()).includes(asked), w.ranText());
      assert.equal(appcastOf(w.releases), TAGGED);
      w.clearRan();
      const r = promote(w, ["5"], { FLEET_SAYS: "ok" });
      assert.equal(r.status, 0, said(r));
      assert.equal(linesOf(r.stdout).at(-1), PROMOTED(5));
      assert.ok(linesOf(w.ranText()).includes(asked), w.ranText());
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.deepEqual(w.shipped().releases.find((x) => x.build === 5).flags, []);
    }));

  it("a change to the lock's files needs --lock-checked", () =>
    inPromoteWorld((w) => {
      const changed = w.commit("lock", () => writeFileSync(join(w.tool, "settings.js"), "export {};\n"));
      w.setMain(changed);
      w.writeShipped({ commit5: changed });
      const refused = promote(w, ["5", "--without-canary"]);
      assert.equal(refused.status, 1, said(refused));
      assert.equal(linesOf(refused.stdout).at(-1), lockChanged(5, ["tool/settings.js"]));
      assert.deepEqual(cfLines(w), []);
      const r = promote(w, ["5", "--without-canary", "--lock-checked"]);
      assert.equal(r.status, 0, said(r));
      assert.equal(linesOf(r.stdout).at(-1), PROMOTED(5));
      assert.deepEqual(w.shipped().releases.find((x) => x.build === 5).flags, ["without-canary", "lock-checked"]);
    }));

  it("a lock's file moved out of the lock needs --lock-checked too", () =>
    inPromoteWorld((w) => {
      // git sees the move as a rename, and lists only its new name unless renames are turned off.
      const guard = `#!/bin/sh\n${"echo a made-up guard\n".repeat(20)}`;
      const base = w.commit("guard", () => {
        mkdirSync(join(w.tool, "studio"));
        writeFileSync(join(w.tool, "studio", "guard.sh"), guard);
      });
      const moved = w.commit("moved", () => w.git("mv", "tool/studio/guard.sh", "tool/guard.sh"));
      w.setMain(moved);
      w.writeShipped({ commit4: base, commit5: moved });
      const refused = promote(w, ["5", "--without-canary"]);
      assert.equal(refused.status, 1, said(refused));
      assert.equal(linesOf(refused.stdout).at(-1), lockChanged(5, ["tool/studio/guard.sh"]));
      assert.deepEqual(cfLines(w), []);
      const r = promote(w, ["5", "--without-canary", "--lock-checked"]);
      assert.equal(r.status, 0, said(r));
      assert.equal(linesOf(r.stdout).at(-1), PROMOTED(5));
    }));

  it("an appcast that cannot be put leaves the build unpromoted", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--without-canary"], { CF_FAIL: "appcast.xml" });
      assert.equal(r.status, 1, said(r));
      assert.equal(linesOf(r.stdout).at(-1), PROMOTE_PUT_FAILED(5));
      assert.equal(appcastOf(w.releases), TAGGED);
      assert.equal(appcastOf(w.bucket), TAGGED);
      assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
      assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
    }));

  it("a put whose live feed is neither the appcast as it was nor the promoted one, or cannot be read, may have been put", () => {
    for (const more of [{ CF_CORRUPT: "appcast.xml" }, { CURL_FEED_FAILS: "2" }]) {
      inPromoteWorld((w) => {
        const r = promote(w, ["5", "--without-canary"], more);
        assert.equal(r.status, 1, said(r));
        assert.equal(linesOf(r.stdout).at(-1), MAY_HAVE_BEEN_PUT);
        assert.equal(appcastOf(w.releases), TAGGED);
        assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
        assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
      });
    }
  });

  it("a put by a cf that then ends with 1 is judged by the live feed, and the promotion is recorded", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--without-canary"], { CF_FAIL_AFTER: "appcast.xml" });
      assert.equal(r.status, 0, said(r));
      assert.ok(linesOf(r.stdout).includes(cfEndedPromote(1)), said(r));
      assert.equal(linesOf(r.stdout).at(-1), PROMOTED(5));
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.equal(appcastOf(w.bucket), UNTAGGED);
      assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
      assert.match(w.shipped().releases.find((x) => x.build === 5).promoted, TIME);
    }));

  it("a promotion run again after one whose put landed and then stopped records it, with no second put", () =>
    inPromoteWorld((w) => {
      const first = promote(w, ["5", "--without-canary"], { CF_FAIL_AFTER: "appcast.xml", CURL_FEED_FAILS: "2" });
      assert.equal(first.status, 1, said(first));
      assert.equal(linesOf(first.stdout).at(-1), MAY_HAVE_BEEN_PUT);
      assert.equal(appcastOf(w.bucket), UNTAGGED);
      assert.equal(appcastOf(w.releases), TAGGED);
      w.clearRan();
      const r = promote(w, ["5", "--without-canary"]);
      assert.equal(r.status, 0, said(r));
      assert.ok(linesOf(r.stdout).includes(alreadyPromotedLive(5)), said(r));
      assert.equal(linesOf(r.stdout).at(-1), PROMOTED(5));
      assert.deepEqual(cfLines(w), []);
      assert.equal(appcastOf(w.releases), UNTAGGED);
      const five = w.shipped().releases.find((x) => x.build === 5);
      assert.match(five.promoted, TIME);
      assert.deepEqual(five.flags, ["without-canary"]);
    }));

  it("a live feed that comes back different after the move says how to record by hand, with the command ready", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--without-canary"], { CURL_FEED_OTHER: "3" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      const [, at] = lines.at(-1).match(promotedCommand(w, 5, ["without-canary"])) ?? [];
      assert.ok(at, said(r));
      assert.equal(lines.at(-2), PROMOTE_CAME_BACK(5, w.releases, at));
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
      const recorded = pasted(w, lines.at(-1));
      assert.equal(recorded.status, 0, said(recorded));
      const five = w.shipped().releases.find((x) => x.build === 5);
      assert.equal(five.promoted, at);
      assert.deepEqual(five.flags, ["without-canary"]);
    }));

  it("a record that fails after the live feed is promoted says what ship.js said and the command that records it", () =>
    inPromoteWorld((w) => {
      const shipJs = join(w.tool, "studio-app", "ship.js");
      const real = join(w.tool, "studio-app", "ship-real.js");
      copyFileSync(shipJs, real);
      // ship.js answers every command but promoted, which it refuses as a shipped.json it cannot write would be.
      writeFileSync(
        shipJs,
        `import { spawnSync } from "node:child_process";\nconst args = process.argv.slice(2);\nif (args[0] === "promoted") {\n  process.stdout.write("shipped.json could not be written.\\n");\n  process.exitCode = 1;\n} else {\n  process.exitCode = spawnSync(process.execPath, [new URL("./ship-real.js", import.meta.url).pathname, ...args], { stdio: "inherit" }).status;\n}\n`,
      );
      const r = promote(w, ["5", "--without-canary", "--now"]);
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      assert.equal(lines.at(-3), "shipped.json could not be written.", said(r));
      assert.equal(lines.at(-2), promotedNotRecorded(5));
      const [, at] = lines.at(-1).match(promotedCommand(w, 5, ["now", "without-canary"])) ?? [];
      assert.ok(at, said(r));
      assert.equal(appcastOf(w.bucket), UNTAGGED);
      assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
      copyFileSync(real, shipJs);
      const recorded = pasted(w, lines.at(-1));
      assert.equal(recorded.status, 0, said(recorded));
      const five = w.shipped().releases.find((x) => x.build === 5);
      assert.equal(five.promoted, at);
      assert.deepEqual(five.flags, ["now", "without-canary"]);
    }));

  it("a promotion with no releases folder, or whose lock cannot be taken though no run holds it, says so plainly", () =>
    inPromoteWorld((w) => {
      chmodSync(w.releases, 0o555);
      try {
        const r = promote(w, ["5", "--without-canary"]);
        assert.equal(r.status, 1, said(r));
        assert.equal(linesOf(r.stdout).at(-1), lockNotTaken(w.releases, "build 5 was not promoted"));
        assert.ok(!r.stdout.includes("process )"), said(r));
      } finally {
        chmodSync(w.releases, 0o755);
      }
      rmSync(w.releases, { recursive: true });
      const none = promote(w, ["5", "--without-canary"]);
      assert.equal(none.status, 1, said(none));
      assert.equal(linesOf(none.stdout).at(-1), noReleasesFolder(w.releases));
      assert.equal(w.ranText(), "");
    }));

  it("a promotion is refused while another run holds the releases folder's lock", () =>
    inPromoteWorld((w) => {
      const lock = join(w.releases, ".ship-lock");
      symlinkSync(String(process.pid), lock);
      const shipped = readFileSync(w.shippedFile);
      const r = promote(w, ["5", "--without-canary"]);
      assert.equal(r.status, 1, said(r));
      assert.equal(linesOf(r.stdout).at(-1), lockHeld(w.releases, process.pid, "build 5 was not promoted"));
      assert.equal(readlinkSync(lock), String(process.pid));
      assert.equal(w.ranText(), "");
      assert.equal(appcastOf(w.releases), TAGGED);
      assert.deepEqual(readFileSync(w.shippedFile), shipped);
      rmSync(lock);
      const ended = spawnSync("/usr/bin/true").pid;
      symlinkSync(String(ended), lock);
      const again = promote(w, ["5", "--without-canary"]);
      assert.equal(again.status, 0, said(again));
      assert.ok(linesOf(again.stdout).includes(lockTaken(w.releases, ended)), said(again));
      assert.equal(linesOf(again.stdout).at(-1), PROMOTED(5));
      assert.throws(() => lstatSync(lock));
    }));

  it("a promotion needs the releases folder's appcast to be the live feed, and writes and puts nothing otherwise", () => {
    for (const [more, setUp, sentence] of [
      [{}, (w) => writeFileSync(join(w.bucket, "appcast.xml"), appcastTo(5)), notTheLiveFeed(5)],
      [{ CURL_FEED_FAILS: "1" }, () => {}, liveNotRead(5)],
    ]) {
      inPromoteWorld((w) => {
        setUp(w);
        const shipped = readFileSync(w.shippedFile);
        const r = promote(w, ["5", "--without-canary"], more);
        assert.equal(r.status, 1, said(r));
        assert.equal(linesOf(r.stdout).at(-1), sentence);
        assert.deepEqual(cfLines(w), []);
        assert.equal(appcastOf(w.releases), TAGGED);
        assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
        assert.deepEqual(readFileSync(w.shippedFile), shipped);
      });
    }
  });

  it("a live feed that cannot be read after the move says so, and how to record by hand", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--without-canary"], { CURL_FEED_FAILS: "3" });
      assert.equal(r.status, 1, said(r));
      const lines = linesOf(r.stdout);
      const [, at] = lines.at(-1).match(promotedCommand(w, 5, ["without-canary"])) ?? [];
      assert.ok(at, said(r));
      assert.equal(lines.at(-2), PROMOTE_NOT_READ(5, w.releases, at));
      assert.equal(appcastOf(w.releases), UNTAGGED);
      assert.equal(w.shipped().releases.find((x) => x.build === 5).promoted, null);
    }));

  it("a promotion takes away an appcast.xml.promoting an earlier run left", () =>
    inPromoteWorld((w) => {
      writeFileSync(join(w.releases, "appcast.xml.promoting"), "left by a promotion that ran out of time\n");
      const r = promote(w, ["5"]);
      assert.equal(linesOf(r.stdout).at(-1), notProved(5, "fleet.js could not be asked."), said(r));
      assert.equal(existsSync(join(w.releases, "appcast.xml.promoting")), false);
    }));

  it("ship.js that says nothing, or ends with another code than 1, is refused in the run's own words", () => {
    for (const code of ["1", "2"]) {
      inPromoteWorld((w) => {
        writeFileSync(join(w.tool, "studio-app", "ship.js"), `process.exitCode = ${code};\n`);
        const r = promote(w, ["5", "--without-canary"]);
        assert.equal(r.status, 1, said(r));
        assert.equal(linesOf(r.stdout).at(-1), shipJsUnasked(5));
        assert.deepEqual(cfLines(w), []);
      });
    }
  });

  it("--step-limit gives the promotion's step a limit of its own", () =>
    inPromoteWorld((w) => {
      const r = promote(w, ["5", "--print", "--step-limit", "11=7"]);
      assert.equal(r.status, 0, said(r));
      const lines = linesOf(r.stdout).slice(0, -1);
      assert.ok(lines.every((l) => l.endsWith("at most 7 seconds a command")), said(r));
    }));

  it("a build promoted already, or not in shipped.json, is refused", () =>
    inPromoteWorld((w) => {
      for (const [build, sentence] of [
        ["4", promotedAlready(4, w.promoted4)],
        ["6", notShipped(6)],
      ]) {
        const r = promote(w, [build]);
        assert.equal(r.status, 1, `${build}: ${said(r)}`);
        assert.equal(linesOf(r.stdout).at(-1), sentence);
        assert.deepEqual(cfLines(w), []);
        assert.equal(appcastOf(w.releases), TAGGED);
      }
    }));

  it("--promote with --version or --commit, a build that is not a number, or a promotion's flag without --promote ends with 2", () =>
    inPromoteWorld((w) => {
      const shipped = readFileSync(w.shippedFile);
      for (const args of [
        ["--promote", "5", "--version", VERSION],
        ["--promote", "5", "--commit", w.main],
        ["--promote", "five"],
        ["--version", VERSION, "--now"],
        ["--version", VERSION, "--without-canary"],
        ["--version", VERSION, "--lock-checked"],
      ]) {
        const r = w.ship(args);
        assert.equal(r.status, 2, `${args.join(" ")}: ${said(r)}`);
        assert.equal(w.ranText(), "", args.join(" "));
        assert.deepEqual(readFileSync(w.shippedFile), shipped);
      }
    }));
});

// The made-up world that the tests of tool/studio-app/ship.sh share: studio-app-ship.test.js, studio-app-ship-build.test.js,
// studio-app-ship-publish.test.js, studio-app-ship-appcast.test.js, studio-app-ship-limits.test.js and
// studio-app-ship-promote.test.js. The tests are split into
// those files so that node --test runs them side by side; this module holds what they share, moved here as it was.
// Each test runs the script in a made-up world: a temporary git repository holding copies of the files ship.sh needs, committed, with
// refs/remotes/origin/main set by hand, a sealed vendor folder of copies of /usr/bin/true, and a releases folder whose appcast, like the
// made-up bucket's, holds builds 1 to 4. A promotion's world differs there: its appcasts hold builds 1 to 5 with only build 5 tagged
// beta, and its releases folder holds shipped.json, as shipWorld's comment says. Stand-ins come first on PATH: git does nothing for a fetch but write its line into the `ran`
// file, and hands everything else to the real git, inside the world's own repository; curl copies a file out of the made-up bucket.
// The repository's design-sync.js is a stand-in that writes its line into `ran` and finds the starting style in step unless a test says
// otherwise (DESIGN_SYNC_ENDS, DESIGN_SYNC_SAYS). The repository's build-app.sh is a stand-in that makes a small app and its zip, and its release.sh one that writes the appcast of
// builds 1 to 5; its get-studio.sh is a copy of this checkout's whose lowest= line says 1, or the world's `lowest`. cf copies a file
// into the made-up bucket; xcrun's notarytool and stapler, codesign (whose -dv says the team TEAMTEST01), spctl,
// syspolicy_check and gktool are stand-ins on PATH that write their lines into `ran` and say what the real ones would.
// The repository's one test, tool/tests/ok.test.js, writes its line into `ran` too, naming the commit it was run from. Nothing is
// fetched, built, signed, sent to Apple or published. The environment is built from nothing, so that this test runner's own
// NODE_TEST_CONTEXT never reaches the `node --test` of step 2. The tests need a Mac (zsh); anywhere else they skip themselves and say
// why, with the reason notAMac gives. Not a test: node --test runs only *.test.js.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASES_URL } from "../studio-app/release.js";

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
/** What step 1 says of a commit with no tool/deleted-note.js (plan L4c, Task 7): its code would copy a deleted recording back. */
const NO_DELETED_MARK = "That commit is from before Delete from Dropbox…, and would put a deleted recording back, so it is not released.";
/** What step 1 says when the copy of ship.sh that was started is not origin/main's, its ship.js judged by its git blob. */
const NOT_MAIN_COPY = "The ship.sh that was started is not origin/main's (its ship.js differs), so nothing was built: start ship.sh from a copy at origin/main.";
const TESTS_FAILED = "The tests did not all pass in a clean copy of that commit, so nothing was built.";
// Step 1's line when --without-design-check is given, on Jason's word: the check of Reel Kit's starting style is skipped, and the run says so.
const DESIGN_UNCHECKED =
  "Reel Kit's starting style was not checked against the design file, on Jason's word (--without-design-check).";
const NOTARY_ID = "aaaaaaaa-1111-2222-3333-444444444444";
const notaryWaiting = (n) => `Apple has not finished with build ${n} yet. Run the same command again later: it waits on the same submission and sends nothing again.`;
const notaryRejected = (n) => `Apple did not accept build ${n}. What it said is above.`;
const runZipChanged = (run, file) =>
  `${run}/${file} was kept for another zip than the one in ${run}/out, so this run neither waits on Apple nor sends anything again. Remove ${run} and run the same command again.`;
const LOG_NOT_FETCHED = "Apple's log could not be fetched.";
const checkFailed = (check) => `The zip's app did not pass ${check}.`;
/** The made-up identity that signed the copy, as spctl's stand-in names it: never printed by a run. */
const SIGNER = "Developer ID Application: Made Up (ABCDE12345)";
/** The made-up identity build-app.sh's stand-in says it signed with, as the real one's "Signed as" line does: never printed by a run. */
const BUILD_SIGNER = "Developer ID Application: Test Person (TEAMTEST01)";
/** What build-app.sh says after its Version line with --sign, as its stand-in says it: by-hand notarizing, which a release does itself. */
const NOT_NOTARIZED = "Not notarized yet. That sends the app to Apple, so it is a by-hand step, on Jason's yes. The commands:";
/** What a run says when step 5's build-app.sh fails: where its whole words are kept. */
const buildKept = (run) => `What build-app.sh said is in ${run}/build-said.txt.`;
/** What a run says when spctl refuses the zip's app: where spctl's own words are kept, never the words. */
const spctlKept = (run) => `What spctl said is in ${run}/spctl.txt.`;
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
/** What a run stopped by a signal while it changed the releases folder says once it has put the folder back. */
const SIGNAL_PUT_BACK = "The run was stopped, so the releases folder was put back as it was before this run.";
/** What a run again says when the live feed holds build `n` of a release an earlier run of it published, which shipped.json lacks. */
const liveUnrecorded = (n) =>
  `Build ${n} is on the live feed from an earlier run of this release that stopped before its record, and shipped.json does not record it, so the release is not run again. Record it by hand, then check the live feed:`;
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
/** The last line of a release that ends well, and of a promotion: the releases folder changed, so its backup is refreshed. */
const BACKUP = "Refresh the releases folder's backup now.";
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

/** The files of this checkout's tool/ that the world's repository holds, as paths from tool/: storyboard-opening.js for step 1, which
    reads its kinds of page from each commit, deleted-note.js, which step 1 looks for in each, and Reel Kit's starting style's style.json,
    which step 1 holds to the design file. */
const COPIED = [
  "package.json",
  "is-main.js",
  "build.js",
  "update-check.js",
  "storyboard-opening.js",
  "deleted-note.js",
  "brand/reel-kit/style.json",
  ...["ship.sh", "ship.js", "release.js", "vendor.js", "vendor.pin.json", "common.zsh", "sparkle.js", "sparkle.pin.json", "Sources/Core.swift", "get-studio.sh"].map(
    (p) => `studio-app/${p}`,
  ),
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
    days before the tests began, not promoted). Its get-studio.sh's lowest= line says `lowest`, 1 unless a test says otherwise. */
function shipWorld({ promoted = false, lowest = 1 } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "studio-ship-")));
  try {
    return madeIn(root, { promoted, lowest });
  } catch (e) {
    rmSync(root, { recursive: true, force: true });
    throw e;
  }
}

/** shipWorld's world, made in the folder `root`. */
function madeIn(root, { promoted, lowest }) {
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
  // get-studio.sh's lowest= line says the world's lowest build, which a release of build 5 is above unless a test says otherwise.
  const getStudio = join(tool, "studio-app", "get-studio.sh");
  const getStudioText = readFileSync(getStudio, "utf8");
  assert.match(getStudioText, /^lowest=\d+$/m, "get-studio.sh's lowest= line");
  writeFileSync(getStudio, getStudioText.replace(/^lowest=\d+$/m, `lowest=${lowest}`));
  mkdirSync(join(tool, "tests"));
  // design-sync.js's stand-in, committed in place of the real one, which reads this Mac's settings and the design file in Dropbox: it
  // writes its line into $RAN, says $DESIGN_SYNC_SAYS when that is set, and ends with $DESIGN_SYNC_ENDS, 0 unless a test says otherwise,
  // as the real one ends with 0 and says nothing when the starting style is in step with the design file.
  writeFileSync(
    join(tool, "design-sync.js"),
    `import { appendFileSync } from "node:fs";\nappendFileSync(process.env.RAN, \`design-sync.js \${process.argv.slice(2).join(" ")}\\n\`);\nif (process.env.DESIGN_SYNC_SAYS) process.stdout.write(\`\${process.env.DESIGN_SYNC_SAYS}\\n\`);\nprocess.exitCode = Number(process.env.DESIGN_SYNC_ENDS ?? 0);\n`,
  );
  // build-app.sh's stand-in, committed in place of the real one: it writes its line into $RAN, makes a small app in --out, with a file
  // in each of its folders and one link, and zips it beside as build-app.sh does. It says what build-app.sh --sign says: its Made
  // lines, its Version line, "Signed as" and the identity (BUILD_SIGNER), and the by-hand notarizing (NOT_NOTARIZED). With BUILD_FAILS
  // set it says a warning on stderr, its Signed as line and a failure, and ends with 1.
  writeFileSync(
    join(tool, "studio-app", "build-app.sh"),
    `#!/bin/sh
echo "build-app.sh $*" >> "$RAN"
out= version= build=
while [ $# -gt 0 ]; do
  case $1 in
    --out) out=$2; shift 2 ;;
    --version) version=$2; shift 2 ;;
    --build) build=$2; shift 2 ;;
    *) shift ;;
  esac
done
app="$out/${APP}"
zip="$out/BRIMM-Video-Studio-$version.zip"
if [ -n "\${BUILD_FAILS:-}" ]; then
  echo "a made-up warning" >&2
  echo "Signed as ${BUILD_SIGNER}."
  echo "codesign could not sign the app."
  exit 1
fi
rm -rf "$app" "$zip"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" || exit 1
echo "a made-up Info.plist" > "$app/Contents/Info.plist"
echo "a made-up program" > "$app/Contents/MacOS/BRIMM Video Studio"
echo "x" > "$app/Contents/Resources/x.txt"
ln -s x.txt "$app/Contents/Resources/link"
ditto -c -k --norsrc --noextattr --keepParent "$app" "$zip"
echo "Made $app"
echo "Made $zip"
echo "At commit a made-up commit"
echo "Version $version, build $build."
echo "Signed as ${BUILD_SIGNER}."
echo ""
echo "${NOT_NOTARIZED}"
echo "  xcrun notarytool submit \\"$zip\\" --keychain-profile \\"BRIMM notary\\" --wait"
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
  // No automatic maintenance: once a world held enough loose objects, git would repack it in the background, and the cleanup would find
  // the folder written to as it was removed.
  git("config", "maintenance.auto", "false");
  git("config", "gc.auto", "0");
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
  // codesign, syspolicy_check and gktool pass unless their FAIL_ variable is set. spctl says on stderr, as the real one given -vv does,
  // that the copy is accepted, what SPCTL_SAYS says, and the identity that signed it (`origin=` and SIGNER); with SPCTL_REFUSES set, it
  // says the copy is rejected and ends with 3. codesign, given -dv, says the signature's team on stderr as the real one does:
  // TEAMTEST01, or what TEAM_SAYS says.
  standIn(bin, "codesign", `echo "codesign $*" >> "$RAN"\n[ "$1" = -dv ] && echo "TeamIdentifier=\${TEAM_SAYS:-TEAMTEST01}" >&2\n[ -z "\${FAIL_CODESIGN:-}" ]\n`);
  for (const [name, fail] of [
    ["syspolicy_check", "FAIL_SYSPOLICY_CHECK"],
    ["gktool", "FAIL_GKTOOL"],
  ]) {
    standIn(bin, name, `echo "${name} $*" >> "$RAN"\n[ -z "\${${fail}:-}" ]\n`);
  }
  standIn(
    bin,
    "spctl",
    `echo "spctl $*" >> "$RAN"
if [ -n "\${SPCTL_REFUSES:-}" ]; then echo "$5: rejected" >&2; else echo "$5: accepted" >&2; fi
echo "\${SPCTL_SAYS:-source=Notarized Developer ID}" >&2
echo "origin=${SIGNER}" >&2
[ -z "\${SPCTL_REFUSES:-}" ] || exit 3
`,
  );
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
  /** Runs ship.sh as `ship` does, but in a process group of its own and without waiting: once the file `ready` is there, it sends
      `signal` to the whole group, as Control-C does, or a background task's stop. A stand-in in a process group of its own (limited's)
      is not sent it, but with SIGKILL each stand-in that sleeps is ended too, as a power loss would end it. Resolves to { status, signal, stdout, stderr }; a run that has not ended 240 seconds after it began is killed. */
  const shipSignalled = (args, more, ready, signal) =>
    new Promise((resolve, reject) => {
      const child = spawn("/bin/zsh", [shipSh, "--builds", builds, "--releases", releases, "--vendor", vendor, "--sparkle", sparkle, ...args], {
        env: env(more),
        cwd: root,
        detached: true,
      });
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
          // A killed run's stand-ins in groups of their own would hold its output open as long as they sleep.
          if (signal === "SIGKILL") endSleepers();
        } else if (Date.now() - began > 240000) {
          clearInterval(look);
          send("SIGKILL");
        }
      }, 50);
      child.on("error", (error) => {
        clearInterval(look);
        reject(error);
      });
      child.on("close", (status, killedBy) => {
        clearInterval(look);
        resolve({ status, signal: killedBy, stdout, stderr });
      });
    });
  /** Ends each stand-in that sleeps, now, and forgets it. */
  const endSleepers = () => {
    for (const pid of existsSync(sleepers) ? linesOf(readFileSync(sleepers, "utf8")) : []) {
      try {
        process.kill(Number(pid), "SIGKILL");
      } catch {
        // It has ended already.
      }
    }
    rmSync(sleepers, { force: true });
  };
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
    shipSignalled,
    sleepers,
    endSleepers,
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

/** Runs the async `test` in a new world, made with shipWorld's `options`, removed after it. */
async function inWorldAsync(test, options) {
  const w = shipWorld(options);
  try {
    await test(w);
  } finally {
    w.cleanup();
  }
}

export {
  TOOL,
  VENDOR_JS,
  notAMac,
  VERSION,
  SIG,
  STEPS,
  stopped,
  timedOut,
  NOT_ON_MAIN,
  NO_SHIP_THERE,
  NO_DELETED_MARK,
  NOT_MAIN_COPY,
  TESTS_FAILED,
  DESIGN_UNCHECKED,
  NOTARY_ID,
  notaryWaiting,
  notaryRejected,
  runZipChanged,
  LOG_NOT_FETCHED,
  checkFailed,
  SIGNER,
  BUILD_SIGNER,
  NOT_NOTARIZED,
  buildKept,
  spctlKept,
  otherCommit,
  worktreeStuck,
  worktreeNotAt,
  goingOn,
  APP,
  ZIP,
  sha256Of,
  unfinishedThere,
  putFailed,
  cameBack,
  FEED_MOVED,
  RELEASE_FAILED,
  APPCAST_FAILED,
  putNotRecorded,
  recordFailed,
  literally,
  recordCommand,
  pasted,
  NOT_PUT_BACK,
  SIGNAL_PUT_BACK,
  liveUnrecorded,
  noItemHere,
  lockHeld,
  lockNotTaken,
  noReleasesFolder,
  SOURCE_NAME,
  sourceMissing,
  NOT_SAME_FEED,
  APPCAST_NOT_PUT,
  cfEndedRelease,
  PUT_TIMED_OUT,
  worktreeChanged,
  lockTaken,
  done,
  BACKUP,
  MADE,
  BY_HAND,
  PROMOTED,
  PROMOTE_PUT_FAILED,
  PROMOTE_CAME_BACK,
  worktreeLeft,
  FEED_UNREAD,
  PROMOTE_NOT_READ,
  cfEndedPromote,
  MAY_HAVE_BEEN_PUT,
  alreadyPromotedLive,
  promotedNotRecorded,
  promotedCommand,
  shipJsUnasked,
  liveNotRead,
  notTheLiveFeed,
  START,
  HOUR,
  DAY,
  ago,
  TIME,
  COPIED,
  item,
  appcastTo,
  releaseRecord,
  okTest,
  standIn,
  shipWorld,
  linesOf,
  lastTwo,
  said,
  cfLines,
  pastStep7,
  folderOf,
  changeAByte,
  inWorld,
  inWorldAsync,
};

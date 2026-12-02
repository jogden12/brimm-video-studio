// A release with one command: tool/studio-app/ship.sh (Phase 1, Task 10), its options, the limit on each step and the first four steps.
// Each test runs the script in a made-up world: a temporary git repository holding copies of the files ship.sh needs, committed, with
// refs/remotes/origin/main set by hand, a sealed vendor folder of copies of /usr/bin/true, and a releases folder whose appcast, like the
// made-up bucket's, holds builds 1 to 4. Stand-ins come first on PATH: git does nothing for a fetch but write its line into the `ran`
// file, and hands everything else to the real git, inside the world's own repository; curl copies a file out of the made-up bucket.
// The repository's one test, tool/tests/ok.test.js, writes its line into `ran` too, naming the commit it was run from. Nothing is
// fetched, built, signed, sent to Apple or published. The environment is built from nothing, so that this test runner's own
// NODE_TEST_CONTEXT never reaches the `node --test` of step 2. The tests need a Mac (zsh); anywhere else they skip themselves and say why.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASES_URL } from "../studio-app/release.js";
import { feedsDiffer, launchWordsSentence } from "../studio-app/ship.js";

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
const unfinishedThere = (said) =>
  `An earlier release here did not finish (${said}). Put the folder right first: take that release's zip and deltas out, put appcast.xml.before back as appcast.xml, or remove appcast.xml when there is no appcast.xml.before, then remove unfinished-release.txt.`;

/** The files of this checkout's tool/ that the world's repository holds, as paths from tool/. */
const COPIED = [
  "package.json",
  "is-main.js",
  "build.js",
  "update-check.js",
  ...["ship.sh", "ship.js", "release.js", "vendor.js", "vendor.pin.json", "common.zsh", "sparkle.js", "sparkle.pin.json", "Sources/Core.swift"].map((p) => `studio-app/${p}`),
];

/** One item as generate_appcast writes it: one element a line, twelve spaces before each. */
const item = (build) =>
  [
    "        <item>\n",
    `            <title>1.0.${build}</title>\n`,
    "            <pubDate>Sat, 05 Dec 2026 14:03:22 +0000</pubDate>\n",
    `            <sparkle:version>${build}</sparkle:version>\n`,
    `            <sparkle:shortVersionString>1.0.${build}</sparkle:shortVersionString>\n`,
    "            <sparkle:minimumSystemVersion>13.0</sparkle:minimumSystemVersion>\n",
    "            <sparkle:channel>beta</sparkle:channel>\n",
    `            <enclosure url="${RELEASES_URL}BRIMM-Video-Studio-1.0.${build}.zip" length="1" type="application/octet-stream" sparkle:edSignature="${SIG}"/>\n`,
    "        </item>\n",
  ].join("");
/** An appcast of builds 1 to `newest`, as generate_appcast writes it. */
const appcastTo = (newest) =>
  `<?xml version="1.0" standalone="yes"?>\n<rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle" version="2.0">\n    <channel>\n        <title>BRIMM Video Studio</title>\n${Array.from({ length: newest }, (_, i) => item(i + 1)).join("")}    </channel>\n</rss>\n`;

/** The repository's one test: it writes `ok.test.js <mark>` into $RAN, then passes. */
const okTest = (mark) => `import { appendFileSync } from "node:fs";\nimport { test } from "node:test";\nappendFileSync(process.env.RAN, "ok.test.js ${mark}\\n");\ntest("ok", () => {});\n`;

function standIn(bin, name, body) {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}`);
  chmodSync(join(bin, name), 0o755);
}

/** A made-up world. Its repository's history, oldest first: `early`, a good commit whose test says `early`; `noShip`, without ship.sh;
    `badWords`, whose Core.swift's launchOf knows "--agents" in place of "--agent"; and `main`, a good commit whose test says `main`,
    which refs/remotes/origin/main names. `commit(message, change)` makes one more commit on top, and `setMain(c)` moves origin/main. */
function shipWorld() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "studio-ship-")));
  try {
    return madeIn(root);
  } catch (e) {
    rmSync(root, { recursive: true, force: true });
    throw e;
  }
}

/** shipWorld's world, made in the folder `root`. */
function madeIn(root) {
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
  standIn(bin, "git", `if [ "$1" = -C ] && [ "$3" = fetch ]; then echo "git $*" >> "$RAN"; exit 0; fi\nexec /usr/bin/git "$@"\n`);
  standIn(
    bin,
    "curl",
    `echo "curl $*" >> "$RAN"
if [ -n "\${CURL_SLEEP:-}" ]; then exec sleep 30; fi
if [ -n "\${CURL_GRANDCHILD:-}" ]; then sleep 30 & wait; exit 0; fi
out= url=
while [ $# -gt 0 ]; do
  case $1 in
    -o) out=$2; shift 2 ;;
    --max-time) shift 2 ;;
    -*) shift ;;
    *) url=$1; shift ;;
  esac
done
path=\${url#https://*/}
[ -f "$BUCKET/$path" ] || exit 22
cp "$BUCKET/$path" "$out"
`,
  );
  writeFileSync(join(releases, "appcast.xml"), appcastTo(4));
  writeFileSync(join(bucket, "appcast.xml"), appcastTo(4));
  const sparkle = join(root, "Sparkle-made-up.tar.xz");
  writeFileSync(sparkle, "a made-up archive\n");

  const env = (more = {}) => ({ HOME: home, TMPDIR: tmp, RAN: ran, BUCKET: bucket, PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin:${dirname(process.execPath)}`, ...more });
  const ship = (args, more = {}) =>
    spawnSync("/bin/zsh", [shipSh, "--builds", builds, "--releases", releases, "--vendor", vendor, "--sparkle", sparkle, ...args], {
      encoding: "utf8",
      env: env(more),
      cwd: root,
      timeout: 120000,
    });
  return {
    root,
    repo,
    tool,
    bucket,
    releases,
    builds,
    vendor,
    run: join(builds, `release-${VERSION}`),
    early,
    noShip,
    badWords,
    main,
    commit,
    setMain,
    reseal,
    ship,
    ranText: () => readFileSync(ran, "utf8"),
    clearRan: () => writeFileSync(ran, ""),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

/** The lines of what a run printed, without the empty last one. */
const linesOf = (text) => text.split("\n").filter((line, i, all) => !(i === all.length - 1 && line === ""));
const lastTwo = (r) => linesOf(r.stdout).slice(-2);
const said = (r) => `${r.stdout}${r.stderr}`;

/** Runs `test` in a new world, removed after it. */
function inWorld(test) {
  const w = shipWorld();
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

  it("the first four steps, from a worktree of its own, within seconds though each limit is minutes", () =>
    inWorld((w) => {
      const started = Date.now();
      const r = w.ship(["--version", VERSION]);
      assert.ok(Date.now() - started < 20000, "it ends within 20 seconds");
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
      const started = Date.now();
      const r = w.ship(["--version", VERSION, "--step-limit", "4=2"], { CURL_SLEEP: "1" });
      assert.ok(Date.now() - started < 20000, "it ends within 20 seconds");
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [timedOut(4), stopped(4)]);
    }));

  it("a step that runs out of time stops the command's own children too, so its caller is not held", () =>
    inWorld((w) => {
      // The stand-in waits on a sleep of its own, which holds the run's output open as node --test's files or codesign would.
      const started = Date.now();
      const r = w.ship(["--version", VERSION, "--step-limit", "4=2"], { CURL_GRANDCHILD: "1" });
      assert.ok(Date.now() - started < 20000, "it ends within 20 seconds, not when the sleep does");
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [timedOut(4), stopped(4)]);
    }));

  it("a releases folder that disagrees with the live feed stops at step 4", () =>
    inWorld((w) => {
      writeFileSync(join(w.bucket, "appcast.xml"), appcastTo(3));
      const r = w.ship(["--version", VERSION]);
      assert.equal(r.status, 1, said(r));
      assert.deepEqual(lastTwo(r), [feedsDiffer(4, 3), stopped(4)]);
      assert.equal(existsSync(join(w.run, "build.txt")), false);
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
        ["--version", VERSION, "--step-limit", "11=5"],
        ["--version", VERSION, "--step-limit", "4=soon"],
        ["--version", VERSION, "--in-worktree", w.main],
      ]) {
        const r = w.ship(args);
        assert.equal(r.status, 2, `${args.join(" ")}: ${said(r)}`);
        assert.equal(w.ranText(), "", args.join(" "));
      }
    }));
});

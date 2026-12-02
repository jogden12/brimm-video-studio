// The release's and the promotion's decisions: tool/studio-app/ship.js (Phase 1, Task 9). None of this needs a Mac: it never starts zsh.
// The appcasts here are written as generate_appcast writes them, one element a line with twelve spaces before it, so that the promotion's
// edit is tried on the layout it meets. The command line is run with this Node, on files in a temporary folder made for each test.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { appcastItems } from "../update-check.js";
import { FEED_SIGNED, RELEASES_URL } from "../studio-app/release.js";
import { APP_VERSION as STATUS_APP_VERSION } from "../health-status.js";
import {
  APP_VERSION,
  FLAGS,
  LAUNCH_WORDS,
  LOCK_FILES,
  LOCK_FOLDER,
  NO_LIVE,
  PROMOTE_WAIT_MS,
  SHIPPED_FILE,
  emptyShipped,
  feedsDiffer,
  lastPromoted,
  launchWordsMissing,
  launchWordsSentence,
  lockChanged,
  lockPathsIn,
  nextBuild,
  notaryAnswer,
  noBase,
  noItem,
  notProved,
  notShipped,
  notTagged,
  onlyTagRemoved,
  promotedAlready,
  promotedAppcast,
  promotionFault,
  readShipped,
  releaseOf,
  shippedFault,
  tooSoon,
  twoItems,
  withPromotion,
  withRelease,
  writeShipped,
} from "../studio-app/ship.js";

const TOOL = fileURLToPath(new URL("..", import.meta.url));
const SHIP_JS = join(TOOL, "studio-app", "ship.js");
const CORE_SWIFT = join(TOOL, "studio-app", "Sources", "Core.swift");
const SIG = `${"QUJD".repeat(21)}QU==`;
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const SHA = "a".repeat(64);
const PUBLISHED = "2026-12-05T14:03:22.000Z";
const zipOf = (version) => `BRIMM-Video-Studio-${version}.zip`;
const TAG_LINE = "            <sparkle:channel>beta</sparkle:channel>\n";

/** One enclosure under RELEASES_URL. */
const enc = (name) => `<enclosure url="${RELEASES_URL}${name}" length="1" type="application/octet-stream" sparkle:edSignature="${SIG}"/>`;
/** One item as generate_appcast writes it: one element a line, twelve spaces before each. */
const item = ({ build, version, channel = "" }) =>
  [
    "        <item>\n",
    `            <title>${version}</title>\n`,
    "            <pubDate>Sat, 05 Dec 2026 14:03:22 +0000</pubDate>\n",
    `            <sparkle:version>${build}</sparkle:version>\n`,
    `            <sparkle:shortVersionString>${version}</sparkle:shortVersionString>\n`,
    "            <sparkle:minimumSystemVersion>13.0</sparkle:minimumSystemVersion>\n",
    channel ? `            <sparkle:channel>${channel}</sparkle:channel>\n` : "",
    `            ${enc(zipOf(version))}\n`,
    "        </item>\n",
  ].join("");
/** One item written on one line, its tag inline. */
const inlineItem = ({ build, version, channel = "" }) =>
  `        <item><title>${version}</title><sparkle:version>${build}</sparkle:version><sparkle:shortVersionString>${version}</sparkle:shortVersionString>${channel ? `<sparkle:channel>${channel}</sparkle:channel>` : ""}${enc(zipOf(version))}</item>\n`;
const feedOf = (items, head = "") =>
  `<?xml version="1.0" standalone="yes"?>\n${head}<rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle" version="2.0">\n    <channel>\n        <title>BRIMM Video Studio</title>\n${items.join("")}    </channel>\n</rss>\n`;
const appcast = (...items) => feedOf(items.map(item));

const B3 = { build: 3, version: "1.0.3" };
const B4 = { build: 4, version: "1.0.4", channel: "beta" };
const B5 = { build: 5, version: "1.0.5", channel: "beta" };

const RELEASE5 = { build: 5, app: "1.0.0", commit: COMMIT, zip: zipOf("1.0.0"), sha256: SHA, published: PUBLISHED };
const EXAMPLE = { version: 1, releases: [{ ...RELEASE5, promoted: null, flags: [] }] };

/** A folder for one test, removed after it. */
function inFolder(prefix, run) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  try {
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const ship = (...args) => spawnSync(process.execPath, [SHIP_JS, ...args], { encoding: "utf8", timeout: 20000 });

const ROOT = join(TOOL, "..");
/** The lock's own programs, from which the chain of what the lock runs is walked: the guard, and studio.js. */
const LOCK_STARTS = ["tool/studio/guard.mjs", "tool/studio.js"];
/** A line that imports or exports from a relative path: `import … from "./x.js"`, `export … from "../x.js"`, the `} from "./x.js"` that
    ends an import of several lines, and `import "./x.js"`. A dynamic import() is not followed: settings.js's one, of switch.js, is made
    only when a Mac's drop folder changes, which the lock never does. */
const RELATIVE_IMPORT = /^\s*(?:(?:import|export)\b[^"'`]*\bfrom|[\w$,\s]*\}\s*from|import)\s*["'](\.{1,2}\/[^"']+)["']/;

/** Every module the lock runs, as a path from the repository's root, sorted: LOCK_STARTS, each file they import from a relative path,
    and what those import, through the whole chain. Node's own modules are left out, as they have no relative path. */
function lockChain() {
  const seen = new Set();
  const todo = [...LOCK_STARTS];
  while (todo.length > 0) {
    const file = todo.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const line of readFileSync(join(ROOT, file), "utf8").split("\n")) {
      const found = RELATIVE_IMPORT.exec(line);
      if (found) todo.push(posix.normalize(posix.join(posix.dirname(file), found[1])));
    }
  }
  return [...seen].sort();
}

describe("ship.js", () => {
  it("names what the phase fixes", () => {
    assert.equal(SHIPPED_FILE, "shipped.json");
    assert.deepEqual(LAUNCH_WORDS, ["--agent", "--upkeep", "--take-over"]);
    assert.equal(LOCK_FOLDER, "tool/studio/");
    assert.deepEqual(LOCK_FILES, [
      "tool/build.js",
      "tool/chain.js",
      "tool/cuts.js",
      "tool/dropbox.js",
      "tool/episode.js",
      "tool/fetchable.js",
      "tool/gate.js",
      "tool/held.js",
      "tool/helpers.js",
      "tool/home.js",
      "tool/is-main.js",
      "tool/lib.js",
      "tool/loosened.js",
      "tool/names.js",
      "tool/never.js",
      "tool/open-lock.js",
      "tool/places.js",
      "tool/run.js",
      "tool/scan.js",
      "tool/settings.js",
      "tool/shared/text.js",
      "tool/shared/transcript.js",
      "tool/storyboard-opening.js",
      "tool/studio.js",
      "tool/where.js",
    ]);
    assert.equal(PROMOTE_WAIT_MS, 86400000);
    assert.deepEqual(FLAGS, ["now", "without-canary", "lock-checked"]);
  });

  it("nextBuild needs the local appcast and the live feed to agree", () => {
    const four = appcast(B4, B3);
    const five = appcast(B5, B4, B3);
    assert.deepEqual(nextBuild(four, four, "1.0.6"), { build: 5 });
    assert.deepEqual(nextBuild(five, four, "1.0.6"), { fault: feedsDiffer(5, 4) });
    assert.equal(feedsDiffer(5, 4), "The releases folder's appcast says build 5 is the newest, and the live feed says 4. They must agree before a release: find out why first.");
    assert.deepEqual(nextBuild(four, null, "1.0.6"), { fault: NO_LIVE });
    assert.equal(NO_LIVE, "The live feed could not be read, so the next build number is not known.");
    assert.deepEqual(nextBuild(four, four, "1.0.3"), { fault: "The feed already has 1.0.3. A release needs a new version." });
    assert.deepEqual(nextBuild(null, four, "1.0.6"), { fault: feedsDiffer(0, 4) });
  });

  it("notaryAnswer reads notarytool's answer, after any lines of progress before it", () => {
    const answer = '{"id":"aaaaaaaa-1111-2222-3333-444444444444","status":"Accepted","message":"x"}';
    const read = { id: "aaaaaaaa-1111-2222-3333-444444444444", status: "Accepted" };
    assert.deepEqual(notaryAnswer(answer), read);
    assert.deepEqual(notaryAnswer(`${JSON.stringify(JSON.parse(answer), null, 2)}\n`), read);
    assert.deepEqual(notaryAnswer(`Conducting pre-submission checks for x.zip and initiating connection to the Apple notary service...\n${answer}\n`), read);
    assert.deepEqual(notaryAnswer(`{"progress":1}\n${answer}\nnot JSON\n`), read);
    const older = '{"id":"bbbbbbbb-1111-2222-3333-444444444444","status":"In Progress"}';
    assert.deepEqual(notaryAnswer(`${older}\n${answer}\n`), read);
    assert.deepEqual(notaryAnswer('{"status":"Accepted"}'), { fault: "notarytool's answer has no id and status." });
    assert.deepEqual(notaryAnswer("Uploading...\nnot JSON at all\n"), { fault: "notarytool's answer cannot be read as JSON." });
    assert.deepEqual(notaryAnswer('Uploading...\n{"status":"Accepted"}\n'), { fault: "notarytool's answer cannot be read as JSON." });
  });

  it("shipped.json is read, checked and written whole", () => {
    inFolder("studio-ship-shipped-", (root) => {
      const file = join(root, SHIPPED_FILE);
      assert.deepEqual(emptyShipped(), { version: 1, releases: [] });
      assert.deepEqual(readShipped(file), { shipped: emptyShipped() });
      assert.equal(shippedFault(EXAMPLE), "");
      assert.equal(shippedFault(emptyShipped()), "");
      const withField = (change) => ({ version: 1, releases: [{ ...EXAMPLE.releases[0], ...change }] });
      assert.equal(shippedFault(withField({ build: 0 })), "shipped.json will not do: build.");
      assert.equal(shippedFault(withField({ commit: "0123456" })), "shipped.json will not do: commit.");
      assert.equal(shippedFault(withField({ zip: "BRIMM-Video-Studio-1.0.1.zip" })), "shipped.json will not do: zip.");
      assert.equal(shippedFault(withField({ published: "2026-12-05T14:03:22Z" })), "shipped.json will not do: published.");
      assert.equal(shippedFault(withField({ flags: ["soon"] })), "shipped.json will not do: flags.");
      assert.equal(shippedFault(withField({ extra: 1 })), "shipped.json will not do: extra.");
      assert.equal(shippedFault({ ...EXAMPLE, version: 2 }), "shipped.json will not do: version.");
      assert.equal(shippedFault(withField({ flags: ["lock-checked", "now"] })), "shipped.json will not do: flags.");
      assert.equal(shippedFault(withField({ flags: ["now", "now"] })), "shipped.json will not do: flags.");
      assert.equal(shippedFault(withField({ promoted: "2026-12-06T14:03:22.000Z", flags: ["now", "lock-checked"] })), "");

      const once = withRelease(emptyShipped(), RELEASE5);
      assert.deepEqual(once, { shipped: EXAMPLE });
      assert.deepEqual(withRelease(once.shipped, RELEASE5), { fault: "Build 5 is in shipped.json already." });

      writeShipped(file, EXAMPLE);
      assert.equal(readFileSync(file, "utf8"), `${JSON.stringify(EXAMPLE, null, 2)}\n`);
      assert.deepEqual(readShipped(file), { shipped: EXAMPLE });
      assert.deepEqual(readdirSync(root), [SHIPPED_FILE]);
      writeFileSync(file, JSON.stringify({ ...EXAMPLE, version: 2 }));
      assert.deepEqual(readShipped(file), { fault: "shipped.json will not do: version." });
    });
  });

  it("releaseOf and lastPromoted find the release and the latest promoted one", () => {
    const six = { ...RELEASE5, build: 6, app: "1.0.1", zip: zipOf("1.0.1") };
    const seven = { ...RELEASE5, build: 7, app: "1.0.2", zip: zipOf("1.0.2") };
    let shipped = emptyShipped();
    for (const r of [RELEASE5, six, seven]) shipped = withRelease(shipped, r).shipped;
    assert.equal(releaseOf(shipped, 6).app, "1.0.1");
    assert.equal(releaseOf(shipped, 8), null);
    assert.equal(lastPromoted(shipped), null);
    shipped = withPromotion(shipped, 6, { at: "2026-12-07T10:00:00.000Z", flags: [] }).shipped;
    shipped = withPromotion(shipped, 5, { at: "2026-12-06T10:00:00.000Z", flags: ["lock-checked", "now"] }).shipped;
    assert.deepEqual(releaseOf(shipped, 5).flags, ["now", "lock-checked"]);
    assert.equal(lastPromoted(shipped).build, 6);
    shipped = withPromotion(shipped, 7, { at: "2026-12-07T10:00:00.000Z", flags: [] }).shipped;
    assert.equal(lastPromoted(shipped).build, 7);
    assert.deepEqual(withPromotion(shipped, 7, { at: "2026-12-08T10:00:00.000Z", flags: [] }), { fault: promotedAlready(7, "2026-12-07T10:00:00.000Z") });
    assert.deepEqual(withPromotion(shipped, 9, { at: "2026-12-08T10:00:00.000Z", flags: [] }), { fault: notShipped(9) });
  });

  it("the lock's files are those of the list", () => {
    assert.deepEqual(lockPathsIn(["tool/studio/guard.sh", "tool/studio.js", "tool/edit.js", "tool/settings.js", "tool/studio-app/ship.sh", "tool/studiox.js"]), [
      "tool/studio/guard.sh",
      "tool/studio.js",
      "tool/settings.js",
    ]);
    // A module the lock imports is one of the lock's files too: never.js holds the never list, storyboard-opening.js answers every Artifact call.
    assert.deepEqual(lockPathsIn(["tool/never.js", "tool/edit.js", "tool/storyboard-opening.js"]), ["tool/never.js", "tool/storyboard-opening.js"]);
  });

  it("LOCK_FILES names every module the lock runs that is not under LOCK_FOLDER, and is kept sorted", () => {
    const chain = lockChain();
    // The reader is walking: the guard reaches open-lock.js, and open-lock.js the never list.
    for (const file of ["tool/studio/guard.mjs", "tool/open-lock.js", "tool/never.js"]) assert.ok(chain.includes(file), `the chain holds ${file}`);
    const missing = chain.filter((file) => lockPathsIn([file]).length === 0);
    assert.deepEqual(missing, [], `The lock runs modules that are neither under ${LOCK_FOLDER} nor in LOCK_FILES: ${missing.join(", ")}. Add each to LOCK_FILES in tool/studio-app/ship.js.`);
    assert.deepEqual(LOCK_FILES, [...LOCK_FILES].sort(), "LOCK_FILES is kept sorted");
  });

  it("launchWordsMissing reads launchOf in Core.swift", () => {
    const real = readFileSync(CORE_SWIFT, "utf8");
    assert.deepEqual(LAUNCH_WORDS, ["--agent", "--upkeep", "--take-over"]);
    assert.deepEqual(launchWordsMissing(real), []);
    const start = real.indexOf("func launchOf(");
    const end = real.indexOf("\n}\n", start);
    const renamed = real.slice(0, start) + real.slice(start, end).replaceAll('"--agent"', '"--agents"') + real.slice(end);
    assert.notEqual(renamed, real);
    assert.deepEqual(launchWordsMissing(renamed), ["--agent"]);
    const unkept = real.slice(0, start) + real.slice(start, end).replaceAll('"--upkeep"', '"--upkeeps"') + real.slice(end);
    assert.notEqual(unkept, real);
    assert.deepEqual(launchWordsMissing(unkept), ["--upkeep"]);
    const untaken = real.slice(0, start) + real.slice(start, end).replaceAll('"--take-over"', '"--take-overs"') + real.slice(end);
    assert.notEqual(untaken, real);
    assert.deepEqual(launchWordsMissing(untaken), ["--take-over"]);
    const commented = '// The job starts with "--agent".\nfunc launchOf(_ arguments: [String]) -> Launch {\n    return .window\n}\n\nlet word = 1\n';
    assert.deepEqual(launchWordsMissing(commented), ["--agent", "--upkeep", "--take-over"]);
    assert.deepEqual(launchWordsMissing("let nothing = 1\n"), ["--agent", "--upkeep", "--take-over"]);
    assert.deepEqual(launchWordsMissing(real, ["--agent", "--later"]), ["--later"]);
    assert.equal(
      launchWordsSentence(["--agent"]),
      "That commit's app does not know --agent, which the laptops' launch agents start it with, so it would open its window instead. Release a newer commit.",
    );
  });

  it("promotedAppcast takes the tag off that item only, when another item is tagged the same", () => {
    const xml = appcast(B5, B4, B3);
    const expected = appcast(B5, { ...B4, channel: "" }, B3);
    const at = xml.indexOf("<sparkle:version>4</sparkle:version>");
    const line = xml.indexOf(TAG_LINE, at);
    assert.equal(expected, xml.slice(0, line) + xml.slice(line + TAG_LINE.length));
    const { text } = promotedAppcast(xml, 4);
    assert.equal(text, expected);
    assert.deepEqual(
      appcastItems(text).map((it) => [it.build, it.channel]),
      [
        [5, "beta"],
        [4, ""],
        [3, ""],
      ],
    );
    assert.equal(onlyTagRemoved(xml, text, 4), true);
    assert.equal(onlyTagRemoved(xml, text, 5), false);
    assert.equal(onlyTagRemoved(xml, text.replace("1.0.3", "1.0.9"), 4), false);
    assert.equal(onlyTagRemoved(xml, xml, 4), false);

    const inline = feedOf([item(B5), inlineItem(B4), item(B3)]);
    const inlineExpected = feedOf([item(B5), inlineItem({ ...B4, channel: "" }), item(B3)]);
    assert.equal(promotedAppcast(inline, 4).text, inlineExpected);
    assert.equal(onlyTagRemoved(inline, inlineExpected, 4), true);
  });

  it("promotedAppcast refuses what it cannot promote", () => {
    const xml = appcast(B5, B4, B3);
    assert.deepEqual(promotedAppcast(xml, 9), { fault: noItem(9) });
    assert.equal(noItem(9), "The appcast has no item for build 9.");
    assert.deepEqual(promotedAppcast(xml, 3), { fault: notTagged(3) });
    assert.equal(notTagged(3), "Build 3's item is not tagged beta, so there is nothing to promote.");
    assert.deepEqual(promotedAppcast(appcast(B5, B4, B4, B3), 4), { fault: twoItems(4) });
    assert.equal(twoItems(4), "The appcast has more than one item for build 4.");
    assert.deepEqual(promotedAppcast(feedOf([item(B5), item(B4)], "<!-- sparkle-signatures:\nx\n-->\n"), 4), { fault: FEED_SIGNED });
    const twice = appcast(B5, B4, B3).replace(TAG_LINE, `${TAG_LINE}${TAG_LINE}`);
    assert.deepEqual(promotedAppcast(twice, 5), { fault: "Build 5's item is tagged beta more than once, so it was not promoted." });
  });

  it("promotionFault gives the first reason, in the design's order", () => {
    const day = Date.parse(PUBLISHED) + PROMOTE_WAIT_MS;
    const shipped = EXAMPLE;
    const ok = { ok: true };
    const at = "2026-12-06T15:00:00.000Z";
    const promoted = withPromotion(shipped, 5, { at, flags: [] }).shipped;
    const asked = (over) => promotionFault({ shipped, build: 5, now: day, flags: [], canary: ok, changed: [], ...over });
    assert.equal(asked({ build: 6 }), notShipped(6));
    assert.equal(notShipped(6), "Build 6 is not in shipped.json, so ship.sh did not publish it.");
    assert.equal(asked({ shipped: promoted }), promotedAlready(5, at));
    assert.equal(promotedAlready(5, at), `Build 5 was promoted already, at ${at}.`);
    assert.equal(asked({ canary: null }), notProved(5, ""));
    assert.equal(notProved(5, ""), "No early Mac has proved build 5 yet: fleet.js gave no reason.");
    assert.equal(asked({ canary: { ok: false, said: "Jason's MacBook has not reported build 5.\n" } }), notProved(5, "Jason's MacBook has not reported build 5."));
    assert.equal(notProved(5, "Jason's MacBook has not reported build 5."), "No early Mac has proved build 5 yet: Jason's MacBook has not reported build 5.");
    assert.equal(notProved(5, "  one\n two \n"), "No early Mac has proved build 5 yet: one two");
    assert.equal(notProved(5, "\n"), "No early Mac has proved build 5 yet: fleet.js gave no reason.");
    assert.equal(asked({ now: day - 1 }), tooSoon(5, 23));
    // A time before the build was published (a clock that is wrong) is never said as hours below 0.
    assert.equal(asked({ now: Date.parse(PUBLISHED) - 3600000 }), tooSoon(5, 0));
    assert.equal(tooSoon(5, 23), "Build 5 was published 23 hours ago. It is promoted a day after it was published, or with --now on Jason's word.");
    assert.equal(asked({ changed: ["tool/settings.js"] }), lockChanged(5, ["tool/settings.js"]));
    assert.equal(
      lockChanged(5, ["tool/studio/guard.sh", "tool/settings.js"]),
      "Build 5 changes the lock's files since the last promoted build: tool/studio/guard.sh, tool/settings.js. It is promoted once Jason has done the by-hand pass on the MacBook, with --lock-checked.",
    );
    assert.equal(asked({ changed: null }), noBase(5));
    assert.equal(noBase(5), "No build was promoted before build 5, so its lock's files cannot be compared. It is promoted once Jason has done the by-hand pass on the MacBook, with --lock-checked.");
    assert.equal(asked({ changed: ["tool/edit.js"] }), "");
    assert.equal(asked({ flags: ["lock-checked"], changed: null }), "");
    assert.equal(asked({ canary: null, flags: ["without-canary"], now: day - 1 }), tooSoon(5, 23));
    assert.equal(asked({ canary: null, flags: ["without-canary", "now"], now: day - 1, changed: [] }), "");
  });

  it("the command line does the same, and refuses a faulty call with 2", () => {
    inFolder("studio-ship-cli-", (root) => {
      const local = join(root, "appcast.xml");
      const live = join(root, "live.xml");
      writeFileSync(local, appcast(B5, B4, B3));
      writeFileSync(live, appcast(B5, B4, B3));
      const next = ship("next", local, live, "1.0.6");
      assert.equal(next.status, 0, `${next.stdout}${next.stderr}`);
      assert.equal(next.stdout, "6\n");
      writeFileSync(live, appcast(B4, B3));
      const differ = ship("next", local, live, "1.0.6");
      assert.equal(differ.status, 1);
      assert.equal(differ.stdout, `${feedsDiffer(5, 4)}\n`);
      const noLive = ship("next", local, join(root, "none.xml"), "1.0.6");
      assert.equal(noLive.status, 1);
      assert.equal(noLive.stdout, `${NO_LIVE}\n`);

      const shipped = join(root, SHIPPED_FILE);
      const record = ship("record", shipped, "5", "1.0.0", COMMIT, zipOf("1.0.0"), SHA, PUBLISHED);
      assert.equal(record.status, 0, `${record.stdout}${record.stderr}`);
      assert.deepEqual(JSON.parse(readFileSync(shipped, "utf8")), EXAMPLE);
      const again = ship("record", shipped, "5", "1.0.0", COMMIT, zipOf("1.0.0"), SHA, PUBLISHED);
      assert.equal(again.status, 1);
      assert.equal(again.stdout, "Build 5 is in shipped.json already.\n");
      const release = ship("release", shipped, "5");
      assert.equal(release.status, 0);
      assert.equal(release.stdout, `${COMMIT}\t${PUBLISHED}\n`);
      const missing = ship("release", shipped, "6");
      assert.equal(missing.status, 1);
      assert.equal(missing.stdout, `${notShipped(6)}\n`);

      const none = ship("last-promoted", shipped);
      assert.equal(none.status, 0);
      assert.equal(none.stdout, "");

      const day = new Date(Date.parse(PUBLISHED) + PROMOTE_WAIT_MS).toISOString();
      const said = join(root, "said.txt");
      const changed = join(root, "changed.txt");
      writeFileSync(said, "Jason's MacBook has not reported build 5.\n");
      writeFileSync(changed, "tool/edit.js\ntool/settings.js\n");
      const notYet = ship("verdict", shipped, "5", day, "no", said, changed);
      assert.equal(notYet.status, 1);
      assert.equal(notYet.stdout, `${notProved(5, "Jason's MacBook has not reported build 5.")}\n`);
      const unsaid = ship("verdict", shipped, "5", day, "no", join(root, "no-said.txt"), changed);
      assert.equal(unsaid.status, 1);
      assert.equal(unsaid.stdout, "What fleet.js said cannot be read.\n");
      const lock = ship("verdict", shipped, "5", day, "ok", "-", changed);
      assert.equal(lock.status, 1);
      assert.equal(lock.stdout, `${lockChanged(5, ["tool/settings.js"])}\n`);
      const noBaseYet = ship("verdict", shipped, "5", day, "ok", "-", "-");
      assert.equal(noBaseYet.status, 1);
      assert.equal(noBaseYet.stdout, `${noBase(5)}\n`);
      const checked = ship("verdict", shipped, "5", day, "ok", "-", changed, "lock-checked");
      assert.equal(checked.status, 0, `${checked.stdout}${checked.stderr}`);
      assert.equal(checked.stdout, "");
      const fleetless = ship("verdict", shipped, "5", day, "none", "-", "-", "without-canary", "lock-checked");
      assert.equal(fleetless.status, 0, `${fleetless.stdout}${fleetless.stderr}`);

      const out = join(root, "promoted.xml");
      const promote = ship("promote", local, "4", out);
      assert.equal(promote.status, 0, `${promote.stdout}${promote.stderr}`);
      assert.equal(readFileSync(out, "utf8"), appcast(B5, { ...B4, channel: "" }, B3));
      const untagged = ship("promote", local, "3", join(root, "never.xml"));
      assert.equal(untagged.status, 1);
      assert.equal(untagged.stdout, `${notTagged(3)}\n`);
      assert.equal(existsSync(join(root, "never.xml")), false);

      const promoted = ship("promoted", shipped, "5", day, "now", "lock-checked");
      assert.equal(promoted.status, 0, `${promoted.stdout}${promoted.stderr}`);
      assert.deepEqual(readShipped(shipped).shipped.releases[0], { ...EXAMPLE.releases[0], promoted: day, flags: ["now", "lock-checked"] });
      const last = ship("last-promoted", shipped);
      assert.equal(last.status, 0);
      assert.equal(last.stdout, `${COMMIT}\n`);

      const words = ship("launch-words", CORE_SWIFT);
      assert.equal(words.status, 0, `${words.stdout}${words.stderr}`);
      assert.equal(words.stdout, "");
      const oldCore = join(root, "Core.swift");
      writeFileSync(oldCore, "func launchOf(_ arguments: [String]) -> Launch {\n    return .window\n}\n");
      const old = ship("launch-words", oldCore);
      assert.equal(old.status, 1);
      assert.equal(old.stdout, `${launchWordsSentence(["--agent", "--upkeep", "--take-over"])}\n`);
      const unread = ship("launch-words", join(root, "no-Core.swift"));
      assert.equal(unread.status, 1);
      assert.equal(unread.stdout, "That commit's Core.swift could not be read, so whether its app knows the launch words is not known.\n");

      const answer = join(root, "notary.json");
      writeFileSync(answer, '{"id":"aaaaaaaa-1111-2222-3333-444444444444","status":"In Progress","message":"x"}');
      const notary = ship("notary", answer);
      assert.equal(notary.status, 0, `${notary.stdout}${notary.stderr}`);
      assert.equal(notary.stdout, "aaaaaaaa-1111-2222-3333-444444444444\tIn Progress\n");
      writeFileSync(answer, 'Uploading...\n{"id":"aaaaaaaa-1111-2222-3333-444444444444","status":"Accepted","message":"x"}\n');
      const progress = ship("notary", answer);
      assert.equal(progress.status, 0, `${progress.stdout}${progress.stderr}`);
      assert.equal(progress.stdout, "aaaaaaaa-1111-2222-3333-444444444444\tAccepted\n");
      writeFileSync(answer, '{"status":"Accepted"}');
      assert.equal(ship("notary", answer).status, 2);

      assert.equal(ship("publish", shipped).status, 2);
      assert.equal(ship("release", shipped).status, 2);
      assert.equal(ship().status, 2);
      assert.equal(ship("verdict", shipped, "5", day, "maybe", "-", "-").status, 2);
      assert.equal(ship("verdict", shipped, "5", day, "ok", "-", "-", "soon").status, 2);

      // next takes only a version a Mac's status can carry (health-status.js APP_VERSION, which ship.js keeps the same).
      assert.equal(APP_VERSION.source, STATUS_APP_VERSION.source);
      assert.equal(APP_VERSION.flags, STATUS_APP_VERSION.flags);
      writeFileSync(live, appcast(B5, B4, B3));
      for (const version of ["1.1.0-beta", "1.0.1-rc1", "1.0.0-RC.1"]) assert.equal(ship("next", local, live, version).status, 2, version);
      for (const version of ["1.0.6", "1.0.6-beta.4"]) assert.equal(ship("next", local, live, version).status, 0, version);
    });
  });
});

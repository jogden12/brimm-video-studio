// fleet.js's pure half: the list of Macs in fleet.json, whether an early Mac's status proves a build, what promotion waits for,
// each Mac's standing and the lines Jason reads.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHECKS, statusFault } from "../health-status.js";
import { WORD_SOON_DAYS, WORD_WORDS } from "../dropbox-word.js";
import { fleetFault, linesOf, proves, promoteOf, report, standing, wordNote } from "../studio-app/fleet.js";

/** A status file as a laptop on build 10 (1.4.0) writes it, before the advisory checks: the thirteen checks and no others. */
const BUILD_10 = JSON.parse(readFileSync(new URL("./fixtures/status/build-10.json", import.meta.url), "utf8"));

const NOW = Date.UTC(2026, 11, 8, 12);
const LIST = { version: 1, macs: [{ machine: "Jason's MacBook", updates: "early" }, { machine: "Sallie's laptop", updates: "proven" }] };
const ITEMS = [{ build: 5, version: "1.0.0", channel: "", minimumSystemVersion: "" }, { build: 6, version: "1.0.1", channel: "beta", minimumSystemVersion: "" }];
const SHIPPED = [{ build: 5, commit: "a".repeat(40), published: "2026-12-01T10:00:00.000Z", promoted: "2026-12-03T09:00:00.000Z" }, { build: 6, commit: "b".repeat(40), published: "2026-12-07T13:30:00.000Z", promoted: null }];
const status = (over = {}) => ({ schema: 1, machine: "Jason's MacBook", written: "2026-12-08T11", macos: "27.0.1", app: { version: "1.0.1", build: 6, commit: "bbbbbbb" }, setUp: 6, updates: "early", claudeCode: "2.1.300", claudeApp: "2.1.312", checks: Object.fromEntries(CHECKS.map((c) => [c, "ok"])), ...over });
const sallie = (over = {}) => status({ machine: "Sallie's laptop", updates: "proven", app: { version: "1.0.0", build: 5, commit: "aaaaaaa" }, setUp: 5, ...over });
/** The checks of `status()`, each ok, with the advisory checks `design` and `kit` and the others `over` gives. */
const advised = (design, kit, over = {}) => ({ ...status().checks, design, kit, ...over });

describe("fleetFault", () => {
  it("takes the index's shape and refuses anything else", () => {
    assert.equal(fleetFault(LIST), "");
    assert.equal(fleetFault({ ...LIST, version: 2 }), "fleet.json is not version 1 with a list of Macs.");
    assert.equal(fleetFault({ version: 1, macs: [] }), "fleet.json is not version 1 with a list of Macs.");
    assert.equal(fleetFault({ version: 1, macs: [{ machine: "A", updates: "beta" }] }), "A Mac in fleet.json is not a name and early or proven.");
    assert.equal(fleetFault({ version: 1, macs: [{ machine: "A", updates: "early", note: "x" }] }), "A Mac in fleet.json is not a name and early or proven.");
    assert.equal(fleetFault({ version: 1, macs: [{ machine: "a\nb", updates: "early" }] }), "A Mac in fleet.json is not a name and early or proven.");
    assert.equal(fleetFault({ version: 1, macs: [{ machine: "Mac A", updates: "early" }, { machine: "mac-a", updates: "proven" }] }), "Two Macs in fleet.json have one name, or names that make one file name.");
  });
  it("refuses a list that is not an object, and macs that is not a list", () => {
    for (const list of [null, [], { version: 1, macs: {} }]) assert.equal(fleetFault(list), "fleet.json is not version 1 with a list of Macs.");
  });
});
describe("proves: an early Mac's status as the proof of a build", () => {
  it("passes on the same build and commit, every check ok, in the hour it was published", () => assert.equal(proves(status({ written: "2026-12-07T13" }), SHIPPED[1]), ""));
  it("fails for a status from before that hour", () => assert.equal(proves(status({ written: "2026-12-07T12" }), SHIPPED[1]), "hour"));
  it("fails on a skipped check, which has not passed", () => assert.equal(proves(status({ checks: { ...status().checks, pipeline: "skipped:busy" } }), SHIPPED[1]), "check"));
  it("fails on another build", () => assert.equal(proves(status({ app: { version: "1.0.0", build: 5, commit: "bbbbbbb" } }), SHIPPED[1]), "build"));
  it("fails on another commit", () => assert.equal(proves(status({ app: { version: "1.0.1", build: 6, commit: "ccccccc" } }), SHIPPED[1]), "commit"));
  // The advisory checks are told to Jason but never hold a build back: neither the canary nor promotion looks at them.
  it("passes whatever the advisory checks say: the kit behind, the design file unread or bad", () => {
    for (const [design, kit] of [["ok", "fail:behind"], ["fail:unread", "skipped:unknown"], ["fail:bad", "skipped:unknown"], ["ok", "skipped:unknown"]]) {
      const proof = status({ written: "2026-12-07T13", checks: advised(design, kit) });
      assert.equal(statusFault(proof), "", `${design} ${kit}`);
      assert.equal(proves(proof, SHIPPED[1]), "", `${design} ${kit}`);
    }
    assert.equal(proves(status({ written: "2026-12-07T13", checks: advised("ok", "fail:behind", { pipeline: "fail:whisper" }) }), SHIPPED[1]), "check");
  });
});
describe("promoteOf: which published build is ready, and what it waits for", () => {
  const given = (statuses, over = {}) => promoteOf({ list: LIST, statuses, items: ITEMS, shipped: SHIPPED, now: NOW, lowest: 1, ...over });
  it("waits for the day when the early Mac has proved it", () => assert.deepEqual(given({ "Jason's MacBook": { status: status() } }), { build: 6, ready: false, waits: ["day"], from: "2026-12-08T13" }));
  it("is ready once the day has passed", () => assert.deepEqual(given({ "Jason's MacBook": { status: status() } }, { now: NOW + 2 * 3600000 }), { build: 6, ready: true, waits: [], from: "2026-12-08T13" }));
  it("is ready all the same when the early Mac's kit is behind or its design file unread: an advisory check never holds promotion back", () => {
    for (const checks of [advised("ok", "fail:behind"), advised("fail:unread", "skipped:unknown")])
      assert.deepEqual(given({ "Jason's MacBook": { status: status({ checks }) } }, { now: NOW + 2 * 3600000 }), { build: 6, ready: true, waits: [], from: "2026-12-08T13" });
  });
  it("waits for an early Mac's report when there is none, or it cannot be read", () => {
    assert.deepEqual(given({}).waits, ["canary", "day"]);
    assert.deepEqual(given({ "Jason's MacBook": { unreadable: true } }).waits, ["canary", "day"]);
  });
  it("takes no proof from a Mac listed as proven", () => assert.deepEqual(given({ "Sallie's laptop": { status: sallie({ app: { version: "1.0.1", build: 6, commit: "bbbbbbb" }, setUp: 6 }) } }).waits, ["canary", "day"]));
  it("is null when every build in the feed is promoted, and ignores a build the feed does not hold", () => {
    assert.equal(given({}, { shipped: [SHIPPED[0], { ...SHIPPED[1], promoted: "2026-12-08T10:00:00.000Z" }] }), null);
    assert.equal(given({}, { shipped: [...SHIPPED, { build: 7, commit: "c".repeat(40), published: "2026-12-08T11:00:00.000Z", promoted: null }] }).build, 6);
  });
  it("takes the highest of two unpromoted builds the feed holds", () => {
    const seven = { build: 7, commit: "c".repeat(40), published: "2026-12-08T11:00:00.000Z", promoted: null };
    assert.equal(given({}, { shipped: [...SHIPPED, seven], items: [...ITEMS, { build: 7, version: "1.0.2", channel: "beta", minimumSystemVersion: "" }] }).build, 7);
  });
  // A build below get-studio.sh's lowest cannot install itself from the pasted line, so it is never promoted (Decided 30, review5
  // SH-4): fleet.js never calls it ready, and waits on no early Mac for it.
  it("never calls a build below get-studio.sh's lowest ready, and holds every build back while the lowest is not known", () => {
    const proved = { "Jason's MacBook": { status: status() } };
    const later = NOW + 2 * 3600000;
    assert.equal(given(proved, { now: later, lowest: 7 }), null);
    assert.deepEqual(given(proved, { now: later, lowest: 6 }), { build: 6, ready: true, waits: [], from: "2026-12-08T13" });
    const unknown = given(proved, { now: later, lowest: null });
    assert.deepEqual(unknown, { build: 6, ready: false, waits: ["lowest"], from: "2026-12-08T13" });
    assert.equal(linesOf({ macs: [], promote: unknown }).at(-1), "Build 6 waits for: get-studio.sh to name the first build that can install itself.");
    const r = report({ list: LIST, statuses: {}, items: ITEMS, shipped: SHIPPED, now: NOW, lowest: 7 });
    assert.equal(r.promote, null);
    assert.equal(r.macs[0].tell, false, "no early Mac is waited for on a build that is never promoted");
    assert.deepEqual(linesOf(r), ["Jason's MacBook: quiet, no status file.", "Sallie's laptop: quiet, no status file."]);
  });
});

const JASON = LIST.macs[0], SALLIE = LIST.macs[1];
const stand = (mac, entry, over = {}) => standing({ mac, entry, items: ITEMS, shipped: SHIPPED, waiting: null, now: NOW, ...over });
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
const lineOf = (mac, entry, over = {}) => linesOf({ macs: [stand(mac, entry, over)], promote: null })[0];

describe("standing", () => {
  it("healthy, on its channel's newest build", () => assert.deepEqual(stand(JASON, { status: status() }), { machine: "Jason's MacBook", verdict: "healthy", was: null, build: 6, setUp: 6, updates: "early", listed: "early", reasons: [], notes: [], skipped: [], since: "2026-12-08T11", newest: 6, reached: "2026-12-07T13", tell: false, week: false }));
  it("healthy with a skipped check, which it names", () => assert.deepEqual(pick(stand(JASON, { status: status({ checks: { ...status().checks, pipeline: "skipped:busy" } }) }), ["verdict", "skipped", "tell"]), { verdict: "healthy", skipped: ["pipeline"], tell: false }));
  it("unhealthy for a failed check, a wrong updates word, and a build that went down", () => {
    assert.deepEqual(pick(stand(JASON, { status: status({ checks: { ...status().checks, pipeline: "fail:whisper" } }) }), ["verdict", "reasons", "tell"]), { verdict: "unhealthy", reasons: ["pipeline:whisper"], tell: true });
    assert.deepEqual(pick(stand(JASON, { status: status({ updates: "proven" }) }), ["verdict", "reasons"]), { verdict: "unhealthy", reasons: ["updates"] });
    assert.deepEqual(pick(stand(JASON, { status: status({ app: { version: "1.0.0", build: 5, commit: "aaaaaaa" }, setUp: 6 }) }), ["verdict", "reasons", "build", "setUp"]), { verdict: "unhealthy", reasons: ["build-down"], build: 5, setUp: 6 });
  });
  it("behind, more than a day after its channel's newest build reached it", () => assert.deepEqual(stand(SALLIE, { status: sallie({ app: { version: "0.9.0", build: 4, commit: "ddddddd" }, setUp: 4 }) }), { machine: "Sallie's laptop", verdict: "behind", was: null, build: 4, setUp: 4, updates: "proven", listed: "proven", reasons: [], notes: [], skipped: [], since: "2026-12-08T11", newest: 5, reached: "2026-12-03T09", tell: true, week: false }));
  it("not behind when its channel's newest build has no record in shipped.json, since when it reached the channel is not known", () => {
    const four = { status: sallie({ app: { version: "0.9.0", build: 4, commit: "ddddddd" }, setUp: 4 }) };
    assert.deepEqual(pick(stand(SALLIE, four, { shipped: [] }), ["verdict", "tell", "newest", "reached"]), { verdict: "healthy", tell: false, newest: 5, reached: null });
    assert.equal(lineOf(SALLIE, four, { shipped: [] }), "Sallie's laptop: healthy, build 4.");
    const five = { status: status({ app: { version: "1.0.0", build: 5, commit: "aaaaaaa" }, setUp: 5 }) };
    assert.deepEqual(pick(stand(JASON, five, { shipped: [SHIPPED[0]] }), ["verdict", "tell", "newest", "reached"]), { verdict: "healthy", tell: false, newest: 6, reached: null });
  });
  it("healthy, not behind, within that day", () => assert.equal(stand(SALLIE, { status: sallie({ app: { version: "0.9.0", build: 4, commit: "ddddddd" }, setUp: 4, written: "2026-12-03T20" }) }, { now: Date.UTC(2026, 11, 3, 21) }).verdict, "healthy"));
  it("quiet after three days, said at once only when it matters", () => {
    assert.deepEqual(pick(stand(JASON, { status: status({ written: "2026-12-04T11" }) }), ["verdict", "was", "tell", "week"]), { verdict: "quiet", was: "healthy", tell: false, week: false });
    assert.deepEqual(pick(stand(JASON, { status: status({ written: "2026-12-04T11", checks: { ...status().checks, pipeline: "fail:whisper" } }) }), ["verdict", "was", "tell"]), { verdict: "quiet", was: "unhealthy", tell: true });
    assert.equal(stand(JASON, { status: status({ written: "2026-12-04T11" }) }, { waiting: 6 }).tell, true);
    assert.equal(stand(SALLIE, { status: sallie({ written: "2026-12-04T11" }) }, { waiting: 6 }).tell, false);
    assert.equal(stand(JASON, { status: status({ written: "2026-11-30T11" }) }).week, true);
  });
  it("quiet with no file, said at once when it is the early Mac a build waits for", () => {
    assert.deepEqual(stand(JASON, null), { machine: "Jason's MacBook", verdict: "quiet", was: null, build: null, setUp: null, updates: null, listed: "early", reasons: [], notes: [], skipped: [], since: null, newest: null, reached: null, tell: false, week: false });
    assert.equal(stand(JASON, null, { waiting: 6 }).tell, true);
  });
  it("unhealthy when its file cannot be read", () => assert.deepEqual(stand(JASON, { unreadable: true }), { machine: "Jason's MacBook", verdict: "unhealthy", was: null, build: null, setUp: null, updates: null, listed: "early", reasons: ["unreadable"], notes: [], skipped: [], since: null, newest: null, reached: null, tell: true, week: false }));
  // An advisory check is listed as a note (a Mac and a code) and never judges the Mac (Jason, 16 Dec 2026: "No, just list it"):
  // its verdict, and whether to say so at once, come from the thirteen checks alone. Its skip ("unknown": no kit cache) says nothing.
  it("lists a failed advisory check as a note, leaves the verdict to the other checks, and says nothing of an advisory skip", () => {
    const keys = ["verdict", "reasons", "notes", "skipped", "tell"];
    assert.deepEqual(pick(stand(JASON, { status: status({ checks: advised("ok", "fail:behind") }) }), keys), { verdict: "healthy", reasons: [], notes: ["kit:behind"], skipped: [], tell: false });
    assert.deepEqual(pick(stand(JASON, { status: status({ checks: advised("fail:unread", "skipped:unknown") }) }), keys), { verdict: "healthy", reasons: [], notes: ["design:unread"], skipped: [], tell: false });
    assert.deepEqual(pick(stand(JASON, { status: status({ checks: advised("fail:bad", "fail:behind") }) }), keys), { verdict: "healthy", reasons: [], notes: ["design:bad", "kit:behind"], skipped: [], tell: false });
    assert.deepEqual(pick(stand(JASON, { status: status({ updates: "proven", checks: advised("ok", "fail:behind", { pipeline: "fail:whisper" }) }) }), keys), { verdict: "unhealthy", reasons: ["pipeline:whisper", "updates"], notes: ["kit:behind"], skipped: [], tell: true });
    assert.deepEqual(pick(stand(JASON, { status: status({ checks: advised("ok", "skipped:unknown") }) }), keys), { verdict: "healthy", reasons: [], notes: [], skipped: [], tell: false });
    assert.deepEqual(pick(stand(JASON, { status: status({ checks: advised("ok", "ok") }) }), keys), { verdict: "healthy", reasons: [], notes: [], skipped: [], tell: false });
    assert.deepEqual(pick(stand(JASON, { status: status({ checks: advised("ok", "skipped:unknown", { pipeline: "skipped:busy" }) }) }), keys), { verdict: "healthy", reasons: [], notes: [], skipped: ["pipeline"], tell: false });
  });
  // Sallie's laptop with its design folder not shared: still "behind" when its channel has a newer build, the note beside it.
  it("keeps a Mac behind when it is, with a failed advisory check as a note, so the note never hides that", () => {
    const old = sallie({ app: { version: "0.9.0", build: 4, commit: "ddddddd" }, setUp: 4, checks: advised("fail:unread", "skipped:unknown") });
    assert.deepEqual(pick(stand(SALLIE, { status: old }), ["verdict", "reasons", "notes", "tell"]), { verdict: "behind", reasons: [], notes: ["design:unread"], tell: true });
  });
});

describe("a status file from a Mac on build 10, before the advisory checks", () => {
  const AT = Date.UTC(2026, 11, 15, 14);
  it("reads healthy, with the same reasons and skips as before, and the same line", () => {
    assert.equal(statusFault(BUILD_10), "");
    assert.deepEqual(stand(SALLIE, { status: BUILD_10 }, { now: AT }), { machine: "Sallie's laptop", verdict: "healthy", was: null, build: 10, setUp: 10, updates: "proven", listed: "proven", reasons: [], notes: [], skipped: [], since: "2026-12-15T13", newest: 5, reached: "2026-12-03T09", tell: false, week: false });
    assert.equal(lineOf(SALLIE, { status: BUILD_10 }, { now: AT }), "Sallie's laptop: healthy, build 10.");
    const low = { ...BUILD_10, checks: { ...BUILD_10.checks, disk: "fail:low", pipeline: "skipped:busy" } };
    assert.deepEqual(pick(stand(SALLIE, { status: low }, { now: AT }), ["verdict", "reasons", "skipped", "tell"]), { verdict: "unhealthy", reasons: ["disk:low"], skipped: ["pipeline"], tell: true });
    assert.equal(lineOf(SALLIE, { status: low }, { now: AT }), "Sallie's laptop: unhealthy, build 10: disk low.");
  });
  it("still proves its own build for an early Mac, with no advisory check in it", () => {
    const early = { ...BUILD_10, machine: "Jason's MacBook", updates: "early" };
    assert.equal(proves(early, { build: 10, commit: "20a10db".padEnd(40, "0"), published: "2026-12-14T18:00:00.000Z" }), "");
  });
});

describe("linesOf", () => {
  it("words each verdict as the plan gives it", () => {
    assert.equal(lineOf(JASON, { status: status() }), "Jason's MacBook: healthy, build 6.");
    assert.equal(lineOf(JASON, { status: status({ checks: { ...status().checks, pipeline: "skipped:busy" } }) }), "Jason's MacBook: healthy, build 6. Skipped: pipeline.");
    assert.equal(lineOf(JASON, { status: status({ checks: { ...status().checks, pipeline: "fail:whisper" } }) }), "Jason's MacBook: unhealthy, build 6: pipeline whisper.");
    assert.equal(lineOf(JASON, { status: status({ updates: "proven", checks: { ...status().checks, pipeline: "fail:whisper", disk: "fail:low" } }) }), "Jason's MacBook: unhealthy, build 6: pipeline whisper; disk low; updates is proven, the list says early.");
    assert.equal(lineOf(JASON, { status: status({ app: { version: "1.0.0", build: 5, commit: "aaaaaaa" }, setUp: 6 }) }), "Jason's MacBook: unhealthy, build 5: its build went down from 6.");
    assert.equal(lineOf(JASON, { unreadable: true }), "Jason's MacBook: unhealthy: its status file cannot be read.");
    assert.equal(lineOf(SALLIE, { status: sallie({ app: { version: "0.9.0", build: 4, commit: "ddddddd" }, setUp: 4 }) }), "Sallie's laptop: behind, build 4; its channel has had build 5 since 2026-12-03T09.");
    assert.equal(lineOf(JASON, { status: status({ written: "2026-12-04T11" }) }), "Jason's MacBook: quiet since 2026-12-04T11.");
    assert.equal(lineOf(JASON, { status: status({ written: "2026-12-04T11", checks: { ...status().checks, pipeline: "fail:whisper" } }) }), "Jason's MacBook: quiet since 2026-12-04T11. It was unhealthy then.");
    assert.equal(lineOf(JASON, null), "Jason's MacBook: quiet, no status file.");
  });
  it("prints a failed advisory check as a note after the line, and nothing for one that passed or was skipped", () => {
    assert.equal(lineOf(JASON, { status: status({ checks: advised("ok", "fail:behind") }) }), "Jason's MacBook: healthy, build 6. Note: kit behind.");
    assert.equal(lineOf(JASON, { status: status({ checks: advised("fail:unread", "skipped:unknown") }) }), "Jason's MacBook: healthy, build 6. Note: design unread.");
    assert.equal(lineOf(JASON, { status: status({ checks: advised("fail:bad", "fail:behind", { pipeline: "skipped:busy" }) }) }), "Jason's MacBook: healthy, build 6. Skipped: pipeline. Note: design bad; kit behind.");
    assert.equal(lineOf(JASON, { status: status({ updates: "proven", checks: advised("ok", "fail:behind", { pipeline: "fail:whisper" }) }) }), "Jason's MacBook: unhealthy, build 6: pipeline whisper; updates is proven, the list says early. Note: kit behind.");
    assert.equal(lineOf(SALLIE, { status: sallie({ app: { version: "0.9.0", build: 4, commit: "ddddddd" }, setUp: 4, checks: advised("fail:unread", "skipped:unknown") }) }), "Sallie's laptop: behind, build 4; its channel has had build 5 since 2026-12-03T09. Note: design unread.");
    assert.equal(lineOf(JASON, { status: status({ checks: advised("ok", "skipped:unknown") }) }), "Jason's MacBook: healthy, build 6.");
    assert.equal(lineOf(JASON, { status: status({ checks: advised("ok", "ok") }) }), "Jason's MacBook: healthy, build 6.");
    // The seat of the Mac's Claude plan is a note like the others, and holds nothing back.
    const seat = status({ written: "2026-12-07T13", checks: advised("ok", "ok", { seat: "fail:other" }) });
    assert.equal(statusFault(seat), "");
    assert.equal(proves(seat, SHIPPED[1]), "");
    assert.equal(lineOf(JASON, { status: { ...seat, written: "2026-12-08T11" } }), "Jason's MacBook: healthy, build 6. Note: seat other.");
    assert.equal(lineOf(JASON, { status: status({ checks: advised("ok", "ok", { seat: "skipped:unknown" }) }) }), "Jason's MacBook: healthy, build 6.");
    assert.equal(promoteOf({ list: LIST, statuses: { "Jason's MacBook": { status: seat } }, items: ITEMS, shipped: SHIPPED, now: NOW + 2 * 3600000, lowest: 1 }).ready, true);
    assert.equal(lineOf(JASON, { status: status({ written: "2026-12-04T11", checks: advised("ok", "fail:behind") }) }), "Jason's MacBook: quiet since 2026-12-04T11.");
  });
  it("says what promotion waits for, then that it is ready, and the feed's line first when the feed was not read", () => {
    const statuses = { "Jason's MacBook": { status: status() }, "Sallie's laptop": { status: sallie() } };
    const r = report({ list: LIST, statuses, items: ITEMS, shipped: SHIPPED, now: NOW, lowest: 1 });
    assert.deepEqual(linesOf(r), ["Jason's MacBook: healthy, build 6.", "Sallie's laptop: healthy, build 5.", "Build 6 waits for: the day after it was published (from 2026-12-08T13)."]);
    assert.equal(linesOf(report({ list: LIST, statuses, items: ITEMS, shipped: SHIPPED, now: NOW + 2 * 3600000, lowest: 1 })).at(-1), "Build 6 is ready to promote.");
    assert.equal(linesOf(r, { feedRead: false })[0], "The update feed could not be read, so which build is newest is not known.");
  });
  it("says shipped.json cannot be used in place of promotion's line", () => {
    const r = report({ list: LIST, statuses: {}, items: ITEMS, shipped: [], now: NOW, lowest: 1 });
    assert.deepEqual(linesOf(r, { shippedFault: "shipped.json cannot be read." }), ["Jason's MacBook: quiet, no status file.", "Sallie's laptop: quiet, no status file.", "shipped.json in the releases folder cannot be used: shipped.json cannot be read."]);
    assert.equal(linesOf(r, { shippedFault: null }).length, 2);
  });
  it("reads a Mac named constructor or __proto__ as any other name", () => {
    const list = { version: 1, macs: [{ machine: "constructor", updates: "early" }, { machine: "__proto__", updates: "proven" }, { machine: "toString", updates: "proven" }] };
    const r = report({ list, statuses: {}, items: ITEMS, shipped: SHIPPED, now: NOW, lowest: 1 });
    assert.deepEqual(r.macs.map((mac) => mac.verdict), ["quiet", "quiet", "quiet"]);
    assert.deepEqual(linesOf(r).slice(0, 3), ["constructor: quiet, no status file.", "__proto__: quiet, no status file.", "toString: quiet, no status file."]);
    assert.deepEqual(r.promote.waits, ["canary", "day"]);
  });
  it("names the early Mac a build waits for when it has not reported", () => {
    const r = report({ list: LIST, statuses: { "Sallie's laptop": { status: sallie() } }, items: ITEMS, shipped: SHIPPED, now: NOW, lowest: 1 });
    assert.equal(r.macs[0].tell, true);
    assert.deepEqual(linesOf(r), ["Jason's MacBook: quiet, no status file.", "Sallie's laptop: healthy, build 5.", "Build 6 waits for: an early Mac's report; the day after it was published (from 2026-12-08T13)."]);
  });
});

describe("wordNote: Jason's Dropbox check, when it is due", () => {
  const DAY = 86400000;
  const GIVEN = "2026-12-08T12:00:00Z";
  const word = (over = {}) => ({ word: { version: 1, given: true, aiOff: true, onlySallieAndJason: true, at: GIVEN, ...over } });
  /** The time at which the word given at GIVEN has `left` days to run (it lapses 90 days after it was given). */
  const leftOf = (left) => Date.parse(GIVEN) + (90 - left) * DAY;
  it("begins WORD_SOON_DAYS days before it lapses", () => assert.equal(WORD_SOON_DAYS, 14));
  it("says nothing with 20 days left, nor with a moment more than 14", () => {
    assert.equal(wordNote(word(), leftOf(20)), null);
    assert.equal(wordNote(word(), leftOf(14) - 1), null);
    assert.equal(wordNote(word(), Date.parse(GIVEN)), null);
  });
  it("says how many days are left from 14 days, rounded up", () => {
    assert.equal(wordNote(word(), leftOf(14)), "Note: Jason's Dropbox check lapses in 14 days.");
    assert.equal(wordNote(word(), leftOf(14) + 1), "Note: Jason's Dropbox check lapses in 14 days.");
    assert.equal(wordNote(word(), leftOf(13.5)), "Note: Jason's Dropbox check lapses in 14 days.");
    assert.equal(wordNote(word(), leftOf(2)), "Note: Jason's Dropbox check lapses in 2 days.");
    assert.equal(wordNote(word(), leftOf(14)), WORD_WORDS.noteSoon.replace("<n>", "14"));
  });
  it("says 1 day, not 1 days, with a day or less left", () => {
    assert.equal(wordNote(word(), leftOf(1)), "Note: Jason's Dropbox check lapses in 1 day.");
    assert.equal(wordNote(word(), leftOf(0.5)), WORD_WORDS.noteSoonOne);
    assert.equal(wordNote(word(), leftOf(0) - 1), WORD_WORDS.noteSoonOne);
  });
  it("says it has lapsed from the moment it lapses", () => {
    assert.equal(wordNote(word(), leftOf(0)), "Note: Jason's Dropbox check has lapsed; recordings stay on each Mac.");
    assert.equal(wordNote(word(), leftOf(-200)), WORD_WORDS.noteLapsed);
  });
  it("says it has not been given when there is none, it was taken back, or it is not whole", () => {
    const none = "Note: Jason's Dropbox check has not been given; recordings stay on each Mac.";
    assert.equal(wordNote({ fault: "none" }, leftOf(20)), none);
    assert.equal(wordNote({ word: { version: 1, given: false, at: GIVEN } }, leftOf(20)), none);
    assert.equal(wordNote(word({ aiOff: false }), leftOf(20)), none);
    assert.equal(wordNote(null, leftOf(20)), WORD_WORDS.noteNone);
  });
  it("says it has not been given when it can't be read here, has a conflicted copy beside it, or is from the future", () => {
    assert.equal(wordNote({ fault: "unread" }, leftOf(20)), WORD_WORDS.noteNone);
    assert.equal(wordNote({ fault: "conflicted" }, leftOf(20)), WORD_WORDS.noteNone);
    assert.equal(wordNote(word(), Date.parse(GIVEN) - 1), WORD_WORDS.noteNone);
  });
});

describe("linesOf with the word's note", () => {
  it("puts the note on its own line after the Macs, before promotion's, and nothing for none", () => {
    const statuses = { "Jason's MacBook": { status: status() }, "Sallie's laptop": { status: sallie() } };
    const r = report({ list: LIST, statuses, items: ITEMS, shipped: SHIPPED, now: NOW, lowest: 1 });
    assert.deepEqual(linesOf(r, { word: WORD_WORDS.noteNone }), ["Jason's MacBook: healthy, build 6.", "Sallie's laptop: healthy, build 5.", WORD_WORDS.noteNone, "Build 6 waits for: the day after it was published (from 2026-12-08T13)."]);
    assert.deepEqual(linesOf(r, { word: null }), linesOf(r));
    assert.deepEqual(linesOf(r, { word: WORD_WORDS.noteLapsed, shippedFault: "shipped.json cannot be read." }).slice(2), [WORD_WORDS.noteLapsed, "shipped.json in the releases folder cannot be used: shipped.json cannot be read."]);
  });
});

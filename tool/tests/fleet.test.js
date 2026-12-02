// fleet.js's pure half: the list of Macs in fleet.json, whether an early Mac's status proves a build, and what promotion waits for.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CHECKS } from "../health-status.js";
import { fleetFault, proves, promoteOf } from "../studio-app/fleet.js";

const NOW = Date.UTC(2026, 11, 8, 12);
const LIST = { version: 1, macs: [{ machine: "Jason's MacBook", updates: "early" }, { machine: "Sallie's laptop", updates: "proven" }] };
const ITEMS = [{ build: 5, version: "1.0.0", channel: "", minimumSystemVersion: "" }, { build: 6, version: "1.0.1", channel: "beta", minimumSystemVersion: "" }];
const SHIPPED = [{ build: 5, commit: "a".repeat(40), published: "2026-12-01T10:00:00.000Z", promoted: "2026-12-03T09:00:00.000Z" }, { build: 6, commit: "b".repeat(40), published: "2026-12-07T13:30:00.000Z", promoted: null }];
const status = (over = {}) => ({ schema: 1, machine: "Jason's MacBook", written: "2026-12-08T11", macos: "27.0.1", app: { version: "1.0.1", build: 6, commit: "bbbbbbb" }, setUp: 6, updates: "early", claudeCode: "2.1.300", claudeApp: "2.1.312", checks: Object.fromEntries(CHECKS.map((c) => [c, "ok"])), ...over });
const sallie = (over = {}) => status({ machine: "Sallie's laptop", updates: "proven", app: { version: "1.0.0", build: 5, commit: "aaaaaaa" }, setUp: 5, ...over });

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
});
describe("proves: an early Mac's status as the proof of a build", () => {
  it("passes on the same build and commit, every check ok, in the hour it was published", () => assert.equal(proves(status({ written: "2026-12-07T13" }), SHIPPED[1]), ""));
  it("fails for a status from before that hour", () => assert.equal(proves(status({ written: "2026-12-07T12" }), SHIPPED[1]), "hour"));
  it("fails on a skipped check, which has not passed", () => assert.equal(proves(status({ checks: { ...status().checks, pipeline: "skipped:busy" } }), SHIPPED[1]), "check"));
  it("fails on another build", () => assert.equal(proves(status({ app: { version: "1.0.0", build: 5, commit: "bbbbbbb" } }), SHIPPED[1]), "build"));
  it("fails on another commit", () => assert.equal(proves(status({ app: { version: "1.0.1", build: 6, commit: "ccccccc" } }), SHIPPED[1]), "commit"));
});
describe("promoteOf: which published build is ready, and what it waits for", () => {
  const given = (statuses, over = {}) => promoteOf({ list: LIST, statuses, items: ITEMS, shipped: SHIPPED, now: NOW, ...over });
  it("waits for the day when the early Mac has proved it", () => assert.deepEqual(given({ "Jason's MacBook": { status: status() } }), { build: 6, ready: false, waits: ["day"], from: "2026-12-08T13" }));
  it("is ready once the day has passed", () => assert.deepEqual(given({ "Jason's MacBook": { status: status() } }, { now: NOW + 2 * 3600000 }), { build: 6, ready: true, waits: [], from: "2026-12-08T13" }));
  it("waits for an early Mac's report when there is none, or it cannot be read", () => {
    assert.deepEqual(given({}).waits, ["canary", "day"]);
    assert.deepEqual(given({ "Jason's MacBook": { unreadable: true } }).waits, ["canary", "day"]);
  });
  it("takes no proof from a Mac listed as proven", () => assert.deepEqual(given({ "Sallie's laptop": { status: sallie({ app: { version: "1.0.1", build: 6, commit: "bbbbbbb" }, setUp: 6 }) } }).waits, ["canary", "day"]));
  it("is null when every build in the feed is promoted, and ignores a build the feed does not hold", () => {
    assert.equal(given({}, { shipped: [SHIPPED[0], { ...SHIPPED[1], promoted: "2026-12-08T10:00:00.000Z" }] }), null);
    assert.equal(given({}, { shipped: [...SHIPPED, { build: 7, commit: "c".repeat(40), published: "2026-12-08T11:00:00.000Z", promoted: null }] }).build, 6);
  });
});

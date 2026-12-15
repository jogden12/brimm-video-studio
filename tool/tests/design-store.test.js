// The design file and this Mac's last good copy of it (spec 2026-12-15-style-from-design-file-design, "The design file and its
// reader": Last good copy). currentDesign takes the design file the settings name when it passes the check, and keeps it as this
// Mac's last good copy, in Application Support; when the file fails the check or cannot be reached, the last good copy stands in, or,
// on a Mac with none, the copy built into Studio, and one line names the file and why. freshDesign is the file itself, or nothing.
// Each test makes a home and a Dropbox of its own in the temp folder; the fixture is DESIGN-2026.md as of 15 Dec 2026, 09:49.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import realFs, { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readDesign } from "../design-file.js";
import { currentDesign, designFolder, freshDesign } from "../design-store.js";
import { deadlock } from "./watched-fs.js";

const fixtureBytes = readFileSync(new URL("./fixtures/design/DESIGN-2026.md", import.meta.url));
const fixture = fixtureBytes.toString("utf8");
const FIXTURE_SHA = "d167174851b4c4d004507d381285914272b91d58692b43c368d9eee518c6117d";
const builtInBytes = readFileSync(new URL("../brand/design-builtin.md", import.meta.url));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** The fixture with the one line that is `from`, whole, made `to` (no line when `to` is null). */
function edited(from, to) {
  const lines = fixture.split("\n");
  assert.equal(lines.filter((line) => line === from).length, 1, `the fixture has one line ${from}`);
  return lines.flatMap((line) => (line !== from ? [line] : to === null ? [] : [to])).join("\n");
}
/** A design file that passes, with another accent than the fixture's. */
const deeper = edited('  accent: "#B9A6D8"', '  accent: "#A08CC8"');
/** A design file that fails the check: no accent. */
const noAccent = edited('  accent: "#B9A6D8"', null);
/** The fixture's first 100 lines, as a file Dropbox has brought only half of: its front matter does not close. */
const halfSynced = `${fixture.split("\n").slice(0, 100).join("\n")}\n`;

/** A home and a Dropbox of their own: the settings name BRIMM Video in The BRIMM DB and no design file, so the design file is
    DESIGN-2026.md in BRIMM Marketing Assets › 2026 BRIMM design, beside it (settings.js designFileOf). */
function world() {
  const base = mkdtempSync(join(tmpdir(), "brimm-design-store-"));
  const home = join(base, "home");
  const root = join(base, "Dropbox", "The BRIMM DB", "BRIMM Video");
  const file = join(base, "Dropbox", "The BRIMM DB", "BRIMM Marketing Assets", "2026 BRIMM design", "DESIGN-2026.md");
  mkdirSync(home, { recursive: true });
  mkdirSync(root, { recursive: true });
  const settings = { machine: "Mac Studio", root };
  const kept = join(designFolder(home), "DESIGN.md");
  const record = join(designFolder(home), "design.json");
  return {
    base, home, root, file, settings, kept, record,
    /** Put `content` (text or bytes) at `at`, the design file unless another is named. */
    put(content, at = file) {
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, content);
    },
    current: (more = {}) => currentDesign({ settings, home, ...more }),
    fresh: (more = {}) => freshDesign({ settings, home, ...more }),
    /** The last good copy as this Mac holds it: its bytes and its record. */
    held: () => ({ bytes: readFileSync(kept), record: JSON.parse(readFileSync(record, "utf8")) })
  };
}

/** Run `test` in a world of its own, which is taken away after. */
function inWorld(test) {
  const w = world();
  try {
    return test(w);
  } finally {
    rmSync(w.base, { recursive: true, force: true });
  }
}

/** node:fs with each call written down, `{ name, path }` (`path` when its first argument is text), and refused when `refuse` gives
    an error for it. */
function recorded(refuse = () => null) {
  const calls = [];
  const fs = new Proxy(realFs, {
    get(target, key) {
      const value = target[key];
      if (typeof value !== "function") return value;
      return (...args) => {
        const path = typeof args[0] === "string" ? args[0] : null;
        calls.push({ name: key, path });
        const error = refuse(key, path);
        if (error) throw error;
        return value.apply(target, args);
      };
    }
  });
  return { fs, calls };
}

const WRITES = ["writeFileSync", "renameSync", "mkdirSync", "rmSync", "copyFileSync", "appendFileSync", "unlinkSync", "symlinkSync"];

describe("currentDesign: the design file the settings name, or what stands in for it", () => {
  it("takes the file when it passes the check, and keeps it as this Mac's last good copy, with its sha256, name and time", () => inWorld((w) => {
    w.put(fixtureBytes);
    const before = Date.now();
    const d = w.current();
    const after = Date.now();
    assert.deepEqual(Object.keys(d), ["text", "data", "body", "sha256", "name", "source", "line", "notes", "reason"]);
    assert.equal(d.source, "file");
    assert.equal(d.line, "");
    assert.equal(d.reason, "");
    assert.equal(d.name, "DESIGN-2026.md");
    assert.equal(d.sha256, FIXTURE_SHA);
    assert.equal(d.text, fixture);
    const read = readDesign(fixture);
    assert.deepEqual(d.data, read.data);
    assert.equal(d.data.colors.primary, "#173B32");
    assert.equal(d.body, read.body);
    assert.deepEqual(d.notes, []);
    const { bytes, record } = w.held();
    assert.ok(bytes.equals(fixtureBytes), "the last good copy is the file, byte for byte");
    assert.deepEqual(Object.keys(record), ["sha256", "name", "at"]);
    assert.equal(record.sha256, FIXTURE_SHA);
    assert.equal(record.name, "DESIGN-2026.md");
    assert.equal(new Date(Date.parse(record.at)).toISOString(), record.at);
    assert.ok(Date.parse(record.at) >= before && Date.parse(record.at) <= after, "it says when it was kept");
    assert.deepEqual(readdirSync(designFolder(w.home)).sort(), ["DESIGN.md", "design.json"]);
    assert.equal(designFolder(w.home), join(w.home, "Library", "Application Support", "BRIMM Video", "design"));
  }));

  it("uses the last good copy when the file fails the check, and names the file and its first fault in one line", () => inWorld((w) => {
    w.put(deeper);
    assert.equal(w.current().source, "file");
    const kept = w.held();
    // Two faults: the line names the first.
    w.put(noAccent.replace('  notice: "#D9A992"', '  notice: "#D9A99"'));
    const d = w.current();
    assert.equal(d.source, "last-good");
    assert.equal(d.reason, "bad");
    assert.equal(d.sha256, sha256(Buffer.from(deeper)));
    assert.equal(d.text, deeper);
    assert.equal(d.data.colors.accent, "#A08CC8");
    assert.equal(d.name, "DESIGN-2026.md");
    assert.deepEqual(d.notes, []);
    assert.equal(d.line, "DESIGN-2026.md fails Studio's check (colors has no accent), so Studio uses this Mac's last good copy of it.");
    assert.deepEqual(w.held(), kept, "a file that fails is never kept");
  }));

  it("uses the last good copy when the file cannot be reached", () => inWorld((w) => {
    w.put(deeper);
    w.current();
    rmSync(w.file);
    const d = w.current();
    assert.equal(d.source, "last-good");
    assert.equal(d.reason, "unread");
    assert.equal(d.sha256, sha256(Buffer.from(deeper)));
    assert.equal(d.data.colors.accent, "#A08CC8");
    assert.equal(d.line, "DESIGN-2026.md cannot be reached, so Studio uses this Mac's last good copy of it.");
  }));

  it("uses the copy built into Studio when there is no file and no last good copy, and keeps nothing", () => inWorld((w) => {
    const d = w.current();
    assert.equal(d.source, "built-in");
    assert.equal(d.reason, "unread");
    assert.equal(d.name, "DESIGN-2026.md");
    assert.equal(d.sha256, sha256(builtInBytes));
    assert.equal(d.text, builtInBytes.toString("utf8"));
    assert.equal(d.data.colors.primary, "#173B32");
    assert.deepEqual(d.notes, []);
    assert.equal(d.line, "DESIGN-2026.md cannot be reached, so Studio uses its built-in copy.");
    assert.equal(existsSync(designFolder(w.home)), false, "nothing is written");
  }));

  it("uses the copy built into Studio when the file fails the check and there is no last good copy", () => inWorld((w) => {
    w.put(noAccent);
    const d = w.current();
    assert.equal(d.source, "built-in");
    assert.equal(d.reason, "bad");
    assert.equal(d.sha256, sha256(builtInBytes));
    assert.equal(d.line, "DESIGN-2026.md fails Studio's check (colors has no accent), so Studio uses its built-in copy.");
    assert.equal(existsSync(designFolder(w.home)), false, "nothing is written");
  }));

  it("takes a file whose front matter does not close, as one Dropbox has brought only half of, as failing the check", () => inWorld((w) => {
    w.put(deeper);
    w.current();
    w.put(halfSynced);
    const d = w.current();
    assert.equal(d.source, "last-good");
    assert.equal(d.reason, "bad");
    assert.equal(d.sha256, sha256(Buffer.from(deeper)));
    assert.equal(d.line, "DESIGN-2026.md fails Studio's check (the front matter does not close with --- before the file ends at line 100: the file may be only half synced), so Studio uses this Mac's last good copy of it.");
    // Cut off in the middle of a line.
    const cut = fixtureBytes.subarray(0, 5000);
    const lines = cut.toString("utf8").split("\n").length;
    w.put(cut);
    const e = w.current();
    assert.equal(e.source, "last-good");
    assert.equal(e.reason, "bad");
    assert.equal(e.line, `DESIGN-2026.md fails Studio's check (the front matter does not close with --- before the file ends at line ${lines}: the file may be only half synced), so Studio uses this Mac's last good copy of it.`);
    // Nothing in it yet.
    w.put("");
    const f = w.current();
    assert.equal(f.source, "last-good");
    assert.equal(f.reason, "bad");
    assert.equal(f.line, "DESIGN-2026.md fails Studio's check (the file is empty: it may be only half synced), so Studio uses this Mac's last good copy of it.");
    assert.equal(w.held().record.sha256, sha256(Buffer.from(deeper)), "none of them is kept");
  }));

  it("never reads a conflicted copy Dropbox makes beside the file, and never looks in the file's folder", () => inWorld((w) => {
    w.put(fixtureBytes);
    const conflicted = join(dirname(w.file), "DESIGN-2026 (Jason's conflicted copy).md");
    w.put(deeper, conflicted);
    const later = new Date(Date.now() + 60_000);
    utimesSync(conflicted, later, later);
    const { fs, calls } = recorded();
    const d = w.current({ fs });
    assert.equal(d.source, "file");
    assert.equal(d.sha256, FIXTURE_SHA);
    assert.equal(d.data.colors.accent, "#B9A6D8");
    assert.ok(calls.some((c) => c.path === w.file), "the file itself is read");
    assert.deepEqual(calls.filter((c) => String(c.path).includes("conflicted copy")), []);
    assert.deepEqual(calls.filter((c) => /dir/i.test(c.name) && c.name !== "mkdirSync"), [], "no folder is listed");
    assert.equal(w.held().record.sha256, FIXTURE_SHA);
  }));

  it("does not write the last good copy again while the file is the copy it holds", () => inWorld((w) => {
    w.put(fixtureBytes);
    w.current();
    const kept = w.held();
    const { fs, calls } = recorded();
    const d = w.current({ fs });
    assert.equal(d.source, "file");
    assert.deepEqual(calls.filter((c) => WRITES.includes(c.name)), []);
    assert.deepEqual(w.held(), kept);
  }));

  it("replaces the last good copy when the file changes and still passes, and the new one is what stands in after", () => inWorld((w) => {
    w.put(fixtureBytes);
    w.current();
    w.put(deeper);
    const d = w.current();
    assert.equal(d.source, "file");
    assert.equal(d.sha256, sha256(Buffer.from(deeper)));
    assert.ok(w.held().bytes.equals(Buffer.from(deeper)));
    assert.equal(w.held().record.sha256, sha256(Buffer.from(deeper)));
    w.put(noAccent);
    const e = w.current();
    assert.equal(e.source, "last-good");
    assert.equal(e.sha256, sha256(Buffer.from(deeper)));
    assert.deepEqual(readdirSync(designFolder(w.home)).sort(), ["DESIGN.md", "design.json"]);
  }));

  it("takes a placeholder Dropbox has not brought down to this Mac as a file that cannot be reached", () => inWorld((w) => {
    w.put(deeper);
    w.current();
    w.put(fixtureBytes);
    const { fs } = recorded((name, path) => (path === w.file ? deadlock(path) : null));
    const d = w.current({ fs });
    assert.equal(d.source, "last-good");
    assert.equal(d.reason, "unread");
    assert.equal(d.sha256, sha256(Buffer.from(deeper)));
    assert.equal(d.line, "DESIGN-2026.md cannot be reached, so Studio uses this Mac's last good copy of it.");
  }));

  it("takes a folder where the file should be as a file that cannot be reached", () => inWorld((w) => {
    mkdirSync(w.file, { recursive: true });
    const d = w.current();
    assert.equal(d.source, "built-in");
    assert.equal(d.reason, "unread");
    assert.equal(d.line, "DESIGN-2026.md cannot be reached, so Studio uses its built-in copy.");
  }));

  it("never waits on a pipe where the file should be, which is a file that cannot be reached", () => inWorld((w) => {
    mkdirSync(dirname(w.file), { recursive: true });
    assert.equal(spawnSync("mkfifo", [w.file]).status, 0, "mkfifo made the pipe");
    // In a program of its own, so that a read that waited would be stopped, and fail, and never hold the tests.
    const script = [
      `import { currentDesign } from ${JSON.stringify(new URL("../design-store.js", import.meta.url).href)};`,
      `const d = currentDesign({ settings: ${JSON.stringify(w.settings)}, home: ${JSON.stringify(w.home)} });`,
      "process.stdout.write(JSON.stringify({ source: d.source, reason: d.reason, line: d.line }));"
    ].join("\n");
    const ran = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 20000 });
    assert.equal(ran.error, undefined, "it did not wait on the pipe");
    assert.equal(ran.status, 0, ran.stderr);
    assert.deepEqual(JSON.parse(ran.stdout), { source: "built-in", reason: "unread", line: "DESIGN-2026.md cannot be reached, so Studio uses its built-in copy." });
  }));

  it("fails a file whose bytes are not all UTF-8 text, even where the front matter passes, so its text is always its bytes", () => inWorld((w) => {
    w.put(deeper);
    w.current();
    const bytes = Buffer.concat([fixtureBytes, Buffer.from([0xff, 0xfe, 0x0a])]);
    assert.deepEqual(readDesign(bytes.toString("utf8")).faults, [], "the front matter alone passes");
    w.put(bytes);
    const d = w.current();
    assert.equal(d.source, "last-good");
    assert.equal(d.reason, "bad");
    assert.equal(d.line, "DESIGN-2026.md fails Studio's check (the file has bytes that are not UTF-8 text), so Studio uses this Mac's last good copy of it.");
  }));

  it("hashes and gives back the file's bytes as they are: a byte order mark and CRLF line ends are kept", () => inWorld((w) => {
    const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(fixture.replace(/\n/g, "\r\n"))]);
    w.put(bytes);
    const d = w.current();
    assert.equal(d.source, "file");
    assert.equal(d.sha256, sha256(bytes));
    assert.notEqual(d.sha256, FIXTURE_SHA);
    assert.ok(Buffer.from(d.text, "utf8").equals(bytes), "the text is the bytes, byte for byte");
    assert.deepEqual(d.data, readDesign(fixture).data);
    assert.ok(w.held().bytes.equals(bytes));
  }));

  it("does not use a last good copy that its record does not vouch for", () => {
    for (const [what, spoil] of [
      ["a copy changed by hand", (w) => writeFileSync(w.kept, deeper)],
      ["no record", (w) => rmSync(w.record)],
      ["a record that is not JSON", (w) => writeFileSync(w.record, "{ sha256: ")],
      ["a record with no name", (w) => writeFileSync(w.record, JSON.stringify({ sha256: FIXTURE_SHA, at: new Date().toISOString() }))],
      ["a record whose sha256 is not one", (w) => writeFileSync(w.record, JSON.stringify({ sha256: "d1671748", name: "DESIGN-2026.md", at: new Date().toISOString() }))],
      ["no copy", (w) => rmSync(w.kept)]
    ]) {
      inWorld((w) => {
        w.put(fixtureBytes);
        w.current();
        spoil(w);
        rmSync(w.file);
        const d = w.current();
        assert.equal(d.source, "built-in", what);
        assert.equal(d.data.colors.accent, "#B9A6D8", what);
        assert.equal(d.line, "DESIGN-2026.md cannot be reached, so Studio uses its built-in copy.", what);
      });
    }
  });

  it("checks a last good copy again before it uses it", () => inWorld((w) => {
    // As an earlier build, whose check took less, might have kept it.
    mkdirSync(designFolder(w.home), { recursive: true });
    writeFileSync(w.kept, noAccent);
    writeFileSync(w.record, JSON.stringify({ sha256: sha256(Buffer.from(noAccent)), name: "DESIGN-2026.md", at: new Date().toISOString() }));
    const d = w.current();
    assert.equal(d.source, "built-in");
    assert.equal(d.line, "DESIGN-2026.md cannot be reached, so Studio uses its built-in copy.");
  }));

  it("still takes the file when its last good copy cannot be written, throwing nothing and leaving nothing half written", () => {
    inWorld((w) => {
      w.put(fixtureBytes);
      mkdirSync(dirname(designFolder(w.home)), { recursive: true });
      writeFileSync(designFolder(w.home), "a file where the folder should be");
      const d = w.current();
      assert.equal(d.source, "file");
      assert.equal(d.line, "");
      assert.equal(d.sha256, FIXTURE_SHA);
    });
    inWorld((w) => {
      w.put(fixtureBytes);
      const { fs } = recorded((name, path) => (name === "renameSync" && path.startsWith(designFolder(w.home)) ? Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" }) : null));
      const d = w.current({ fs });
      assert.equal(d.source, "file");
      assert.equal(d.sha256, FIXTURE_SHA);
      assert.deepEqual(readdirSync(designFolder(w.home)), [], "no temp file is left");
    });
  });

  it("takes the file the settings name, by its own name, and says which copy stands in when it cannot be reached", () => inWorld((w) => {
    const named = join(w.base, "Elsewhere", "DESIGN-2027.md");
    const settings = { ...w.settings, designFile: named };
    // No file of that name yet, and no last good copy.
    const none = currentDesign({ settings, home: w.home });
    assert.equal(none.source, "built-in");
    assert.equal(none.name, "DESIGN-2026.md");
    assert.equal(none.line, "DESIGN-2027.md cannot be reached, so Studio uses its built-in copy of DESIGN-2026.md.");
    // The file the settings named before is kept, then the named one cannot be reached.
    w.put(deeper);
    w.current();
    const before = currentDesign({ settings, home: w.home });
    assert.equal(before.source, "last-good");
    assert.equal(before.name, "DESIGN-2026.md", "the name is the copy's own");
    assert.equal(before.sha256, sha256(Buffer.from(deeper)));
    assert.equal(before.line, "DESIGN-2027.md cannot be reached, so Studio uses this Mac's last good copy of DESIGN-2026.md.");
    // Once it is there and passes, it is the file, and the last good copy.
    w.put(fixtureBytes, named);
    const d = currentDesign({ settings, home: w.home });
    assert.equal(d.source, "file");
    assert.equal(d.name, "DESIGN-2027.md");
    assert.equal(d.sha256, FIXTURE_SHA);
    assert.equal(w.held().record.name, "DESIGN-2027.md");
    rmSync(named);
    const after = currentDesign({ settings, home: w.home });
    assert.equal(after.source, "last-good");
    assert.equal(after.name, "DESIGN-2027.md");
    assert.equal(after.line, "DESIGN-2027.md cannot be reached, so Studio uses this Mac's last good copy of it.");
  }));

  it("keeps the copy again under the file's new name when the settings name another file with the same bytes", () => inWorld((w) => {
    w.put(fixtureBytes);
    w.current();
    const named = join(w.base, "Elsewhere", "DESIGN-2027.md");
    w.put(fixtureBytes, named);
    const settings = { ...w.settings, designFile: named };
    assert.equal(currentDesign({ settings, home: w.home }).name, "DESIGN-2027.md");
    assert.equal(w.held().record.name, "DESIGN-2027.md");
    assert.equal(w.held().record.sha256, FIXTURE_SHA);
    rmSync(named);
    assert.equal(currentDesign({ settings, home: w.home }).line, "DESIGN-2027.md cannot be reached, so Studio uses this Mac's last good copy of it.");
  }));
});

describe("freshDesign: the design file itself, only when it passes", () => {
  const cases = [
    ["a file that passes", true, (w) => w.put(fixtureBytes)],
    ["a file that fails, with a last good copy", false, (w) => (w.put(fixtureBytes), w.current(), w.put(noAccent))],
    ["no file, with a last good copy", false, (w) => (w.put(fixtureBytes), w.current(), rmSync(w.file))],
    ["a half-synced file, with a last good copy", false, (w) => (w.put(fixtureBytes), w.current(), w.put(halfSynced))],
    ["a file that fails, with no last good copy", false, (w) => w.put(noAccent)],
    ["no file and no last good copy", false, () => {}]
  ];
  for (const [what, passes, make] of cases) {
    it(`is null whenever currentDesign would not take the file, and is what it gives when it would: ${what}`, () => inWorld((w) => {
      make(w);
      const fresh = w.fresh();
      const current = w.current();
      assert.equal(current.source === "file", passes);
      assert.equal(fresh === null, current.source !== "file");
      if (fresh !== null) assert.deepEqual(fresh, current);
    }));
  }

  it("keeps the file as this Mac's last good copy when it passes, as currentDesign does", () => inWorld((w) => {
    w.put(deeper);
    assert.equal(w.fresh().source, "file");
    assert.equal(w.held().record.sha256, sha256(Buffer.from(deeper)));
    assert.ok(w.held().bytes.equals(Buffer.from(deeper)));
  }));
});

describe("the copy of the design file built into Studio", () => {
  it("is tool/brand/design-builtin.md, a byte copy of the fixture, and passes the check with no note", () => {
    assert.ok(builtInBytes.equals(fixtureBytes));
    assert.equal(sha256(builtInBytes), FIXTURE_SHA);
    const read = readDesign(builtInBytes.toString("utf8"));
    assert.deepEqual(read.faults, []);
    assert.deepEqual(read.notes, []);
  });
});

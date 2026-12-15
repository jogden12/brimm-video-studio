// Sallie's own Reel Kit style pack in BRIMM Video in Dropbox (reel-kit-style.js; spec 2026-11-23 Reel Kit in Studio; plan Task 8).
// Every test builds a temp home and a made-up BRIMM Video folder (`settings.root`) of its own: no test touches the real Dropbox.
// The shipped pack is copied into the test's own folder wherever a test changes it, so tool/brand/reel-kit is never written.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cloneFile } from "../dropbox.js";
import { folderFingerprint, reelKitHome } from "../reel-kit.js";
import {
  NOT_YET, SHIPPED_PACK, backupPack, carryPack, carryPlan, ensureHerPack, herPack, packDiff, packFault, packLines, restorePack, shippedMoved, swapMarker, syncPack
} from "../reel-kit-style.js";

const made = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** A Mac's home and a BRIMM Video folder of the test's own, with a copy of the shipped pack the test may change. */
function world({ withRoot = true } = {}) {
  const base = mkdtempSync(join(tmpdir(), "reel-kit-style-"));
  made.push(base);
  const home = join(base, "home");
  mkdirSync(home);
  const root = join(base, "Dropbox", "BRIMM Video");
  mkdirSync(join(base, "Dropbox"));
  if (withRoot) mkdirSync(root);
  const shipped = join(base, "shipped");
  cpSync(SHIPPED_PACK, shipped, { recursive: true });
  return { base, home, root, settings: { root }, shipped };
}

/** Every file under `dir`, relative, with its bytes, `before …` folders left out when `backups` is false, and the base her pack was made
    from (`.base/`, plan Task 13) when `base` is false. */
function filesOf(dir, { backups = true, base = false } = {}) {
  const out = {};
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      if (!backups && rel === "" && name.startsWith("before ")) continue;
      if (!base && rel === "" && name === ".base") continue;
      const path = join(abs, name);
      const r = rel ? `${rel}/${name}` : name;
      if (statSync(path).isDirectory()) walk(path, r);
      else out[r] = readFileSync(path).toString("base64");
    }
  };
  walk(dir, "");
  return out;
}

const styleOf = (home) => join(reelKitHome(home), "style");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const editJson = (path, change) => {
  const doc = readJson(path);
  change(doc);
  writeFileSync(path, JSON.stringify(doc, null, 2));
};

describe("her Reel Kit style pack in Dropbox", () => {
  it("makes her pack from the shipped one the first time", () => {
    const w = world();
    const first = ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped, now: Date.parse("2026-11-23T10:00:00Z") });
    assert.deepEqual(first, { made: true, why: "" });
    const her = herPack(w.settings);
    assert.equal(her, join(w.root, "Reel Kit style"));
    const fingerprint = folderFingerprint(w.shipped);
    const hers = filesOf(her);
    assert.equal(Buffer.from(hers[".made-from"], "base64").toString("utf8").trim(), fingerprint);
    delete hers[".made-from"];
    assert.deepEqual(hers, filesOf(w.shipped));
    // And the base it was made from beside it, for a later carry (plan Task 13).
    assert.deepEqual(filesOf(join(her, ".base")), filesOf(w.shipped));
    const record = readJson(join(reelKitHome(w.home), "style-made.json"));
    assert.equal(record.from, fingerprint);
    assert.equal(record.madeAt, "2026-11-23T10:00:00.000Z");

    assert.deepEqual(ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped }), { made: false, why: "" });

    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), "");
    const style = styleOf(w.home);
    for (const f of ["STYLE.md", "style.json", "brand.css", "board/index.html", "board/files.json", "board/img/hifi.jpg"]) {
      assert.ok(existsSync(join(style, f)), `${f} is not in the style Reel Kit reads`);
    }
    const fonts = ["Allison-Regular.ttf", "BodoniModa-normal-400.ttf", "BodoniModa-normal-500.ttf", "BodoniModa-normal-600.ttf", "JosefinSans-normal-400.ttf", "JosefinSans-normal-500.ttf", "JosefinSans-normal-600.ttf", "JosefinSans-normal-700.ttf", "OFL-allison.txt", "OFL-bodoni-moda.txt", "OFL-josefin-sans.txt"];
    assert.deepEqual(readdirSync(join(style, "fonts")).sort(), fonts);
    assert.deepEqual(readdirSync(join(style, "board", "fonts")).sort(), fonts);
    assert.ok(!existsSync(join(style, ".made-from")));
    assert.ok(!existsSync(`${style}.new`) && !existsSync(`${style}.old`));
  });

  it("never makes BRIMM Video's folder", () => {
    // Dropbox signed out or moved: BRIMM Video's folder is not there at all.
    const w = world({ withRoot: false });
    const ensured = ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped });
    assert.equal(ensured.made, false);
    assert.match(ensured.why, /BRIMM Video/);
    assert.doesNotMatch(ensured.why, /\//, "a line she reads holds no path");
    assert.ok(!existsSync(w.root), "BRIMM Video's folder was made");
    const synced = syncPack({ settings: w.settings, home: w.home, shipped: w.shipped });
    assert.match(synced, /BRIMM Video/);
    assert.ok(!existsSync(w.root), "BRIMM Video's folder was made");
    assert.ok(!existsSync(styleOf(w.home)), "a style was made without her pack");
    assert.throws(() => backupPack({ settings: w.settings, home: w.home }), /BRIMM Video/);
    assert.ok(!existsSync(w.root));

    // The folder goes while the pack is being put in: every write looks again, and nothing makes it again.
    const v = world();
    let clones = 0;
    const clone = (from, to) => {
      cloneFile(from, to);
      clones += 1;
      if (clones === 3) rmSync(v.root, { recursive: true, force: true });
    };
    const racing = ensureHerPack({ settings: v.settings, home: v.home, shipped: v.shipped, dropbox: { clone } });
    assert.equal(racing.made, false);
    assert.equal(racing.why, ensured.why, "the line is not the one for BRIMM Video's folder gone");
    assert.equal(clones, 3, "a file was put in after BRIMM Video's folder went");
    assert.ok(!existsSync(v.root), "BRIMM Video's folder was made again");
    assert.ok(!existsSync(join(reelKitHome(v.home), "style-made.json")), "a pack that was never made whole is recorded as made");
  });

  it("never writes into her pack on an update", () => {
    const w = world();
    assert.equal(ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped }).made, true);
    const her = herPack(w.settings);
    editJson(join(her, "style.json"), (s) => { s.captions.hifi.size = 60; });
    writeFileSync(join(her, "headshot.jpg"), "her face");
    const before = filesOf(her);

    // Jason ships a new base: the shipped pack changes.
    editJson(join(w.shipped, "style.json"), (s) => { s.captions.hifi.size = 50; s.motion = "lively"; });
    writeFileSync(join(w.shipped, "STYLE.md"), "A new base.\n");
    assert.deepEqual(ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped }), { made: false, why: "" });
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), "");
    assert.deepEqual(filesOf(her), before, "her pack was written into");

    // The style Reel Kit reads is hers, and the shipped pack is not even read while she has her own.
    const gone = join(w.base, "no shipped pack");
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: gone }), "");
    const style = styleOf(w.home);
    assert.equal(readJson(join(style, "style.json")).captions.hifi.size, 60);
    assert.equal(readJson(join(style, "style.json")).motion, "calm");
    assert.equal(readFileSync(join(style, "headshot.jpg"), "utf8"), "her face");
    assert.deepEqual(filesOf(her), before);
  });

  it("refuses a pack whose style.json does not read", () => {
    const w = world();
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), "");
    const style = styleOf(w.home);
    const was = filesOf(style);
    const her = herPack(w.settings);
    const text = readFileSync(join(her, "style.json"), "utf8");
    // Half-synced: Dropbox has brought over only part of it.
    writeFileSync(join(her, "style.json"), text.slice(0, Math.floor(text.length / 2)));
    const fault = packFault(her);
    assert.match(fault, /style\.json/);
    assert.doesNotMatch(fault, /\//);
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), fault);
    assert.deepEqual(filesOf(style), was, "the style Reel Kit reads changed");
    assert.ok(!existsSync(`${style}.new`));

    rmSync(join(her, "style.json"));
    assert.match(packFault(her), /style\.json/);
    assert.match(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), /style\.json/);
    assert.deepEqual(filesOf(style), was);
    assert.ok(!existsSync(join(her, "style.json")), "Studio put a style.json into her pack");
  });

  it("refuses to edit with the shipped pack once hers has gone", () => {
    const w = world();
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), "");
    // A second Mac that has only ever seen her pack, never made it.
    const otherHome = join(w.base, "other home");
    mkdirSync(otherHome);
    assert.equal(syncPack({ settings: w.settings, home: otherHome, shipped: w.shipped }), "");
    const was = filesOf(styleOf(w.home));

    rmSync(herPack(w.settings), { recursive: true });
    for (const home of [w.home, otherHome]) {
      const ensured = ensureHerPack({ settings: w.settings, home, shipped: w.shipped });
      assert.equal(ensured.made, false);
      assert.match(ensured.why, /Reel Kit style/);
      assert.ok(!existsSync(herPack(w.settings)), "her pack was made again from the shipped one");
      const synced = syncPack({ settings: w.settings, home, shipped: w.shipped });
      assert.match(synced, /Reel Kit style/);
      assert.doesNotMatch(synced, /\//);
      assert.ok(!existsSync(herPack(w.settings)), "her pack was made again from the shipped one");
    }
    assert.deepEqual(filesOf(styleOf(w.home)), was, "the style Reel Kit reads was replaced");
  });

  it("keeps the old pack as before <date> and can go back to it", () => {
    const w = world();
    assert.equal(ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped }).made, true);
    const her = herPack(w.settings);
    editJson(join(her, "style.json"), (s) => { s.captions.hifi.size = 58; });
    const first = filesOf(her);

    const name = backupPack({ settings: w.settings, home: w.home, now: new Date(2026, 10, 23, 14, 5) });
    assert.equal(name, "before 2026-11-23 14.05");
    assert.deepEqual(filesOf(join(her, name)), first, "the backup is not her pack as it was");
    assert.deepEqual(filesOf(her, { backups: false }), first, "her pack was moved, not copied");
    // A second backup in the same minute has a name of its own.
    const again = backupPack({ settings: w.settings, home: w.home, now: new Date(2026, 10, 23, 14, 5) });
    assert.notEqual(again, name);
    assert.match(again, /^before 2026-11-23 14\.05/);
    assert.ok(!existsSync(join(her, again, name)), "a backup holds another backup");

    editJson(join(her, "style.json"), (s) => { s.captions.hifi.size = 70; });
    const second = filesOf(her, { backups: false });
    const kept = restorePack({ settings: w.settings, home: w.home, name, now: new Date(2026, 10, 23, 14, 30) });
    assert.equal(kept, "before 2026-11-23 14.30");
    assert.deepEqual(filesOf(join(her, kept)), second, "the pack she had before going back was not kept");
    assert.deepEqual(filesOf(her, { backups: false }), first, "her pack did not go back");
    assert.ok(existsSync(join(her, name)), "the backup she went back to was used up");

    // Backups are never part of the style Reel Kit reads, nor checked as her style.
    writeFileSync(join(her, name, "STYLE.md"), "Sallie Holder\n");
    assert.equal(packFault(her), "");
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), "");
    assert.ok(!readdirSync(styleOf(w.home)).some((f) => f.startsWith("before ")));
    assert.throws(() => restorePack({ settings: w.settings, home: w.home, name: "before 1999-01-01 00.00" }), /before 1999-01-01 00\.00/);
  });

  it("says how her pack differs from the shipped one, key by key", () => {
    const w = world();
    ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped });
    assert.deepEqual(packDiff({ settings: w.settings, shipped: w.shipped }), []);
    const her = herPack(w.settings);
    editJson(join(her, "style.json"), (s) => {
      s.captions.hifi.size = 60;
      s.colors.accent = "#B09A80";
      s.type = { caption: { size: 48 } };
      delete s.grade;
    });
    writeFileSync(join(her, "STYLE.md"), `${readFileSync(join(her, "STYLE.md"), "utf8")}\nHer own line.\n`);
    mkdirSync(join(her, "before 2026-11-01 09.00"));
    writeFileSync(join(her, "before 2026-11-01 09.00", "brand.css"), "changed");
    const lines = packDiff({ settings: w.settings, shipped: w.shipped });
    assert.ok(lines.some((l) => l.startsWith("captions.hifi.size:") && l.includes("60") && l.includes("54")), lines.join("\n"));
    assert.ok(lines.some((l) => l.startsWith("colors.accent:") && l.includes("#B09A80") && l.includes("#B9A6D8")), lines.join("\n"));
    assert.ok(lines.some((l) => l.startsWith("type.caption.size:") && l.includes("48")), lines.join("\n"));
    assert.ok(lines.some((l) => l.startsWith("grade:")), lines.join("\n"));
    assert.ok(lines.some((l) => /^STYLE\.md\b/.test(l)), lines.join("\n"));
    assert.ok(!lines.some((l) => /brand\.css/.test(l)), "brand.css is the same, and a backup is not her pack");
    assert.ok(!lines.some((l) => l.startsWith("motion:")), "an unchanged key is said");
    for (const l of lines) assert.doesNotMatch(l, /\/Users|\n/);

    // Dropbox signed out: it says so, and nothing untrue about her pack.
    rmSync(w.root, { recursive: true });
    const gone = packDiff({ settings: w.settings, shipped: w.shipped });
    assert.equal(gone.length, 1);
    assert.match(gone[0], /BRIMM Video's folder/);
    mkdirSync(w.root);
    assert.match(packDiff({ settings: w.settings, shipped: w.shipped })[0], /no Reel Kit style folder/);
  });

  it("refuses a font outside the brand's Google Fonts", () => {
    const w = world();
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), "");
    const her = herPack(w.settings);
    assert.equal(packFault(her), "");
    const was = filesOf(styleOf(w.home));

    editJson(join(her, "style.json"), (s) => { s.fonts.display.family = "Comic Sans MS"; });
    assert.match(packFault(her), /Comic Sans MS/);
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), packFault(her));
    assert.deepEqual(filesOf(styleOf(w.home)), was);
    editJson(join(her, "style.json"), (s) => { s.fonts.display.family = "Allison"; });
    assert.equal(packFault(her), "", "Allison is one of the brand's Google Fonts");
    editJson(join(her, "style.json"), (s) => { s.fonts.display.family = "Bodoni Moda"; });
    assert.equal(packFault(her), "", "Bodoni Moda is the brand's headline face (version 2.0), from Google Fonts");
    editJson(join(her, "style.json"), (s) => { s.fonts.caption.family = "Bodoni Moda"; });
    assert.match(packFault(her), /keeps for headlines/, "never for captions");
    editJson(join(her, "style.json"), (s) => { s.fonts.caption.family = "Josefin Sans"; });

    const css = readFileSync(join(her, "brand.css"), "utf8");
    writeFileSync(join(her, "brand.css"), css.replace("--font-text: 'Josefin Sans'", "--font-text: 'Helvetica Neue'"));
    assert.match(packFault(her), /Helvetica Neue/);
    writeFileSync(join(her, "brand.css"), css.replace("fonts/JosefinSans-normal-400.ttf", "fonts/SweetSansPro-Regular.otf"));
    assert.match(packFault(her), /SweetSansPro-Regular\.otf/);
    writeFileSync(join(her, "brand.css"), css);
    assert.equal(packFault(her), "");
  });

  it("tells when Jason has shipped a new base", () => {
    const w = world();
    ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped });
    assert.equal(shippedMoved({ settings: w.settings, shipped: w.shipped }), false);
    // Her own changes are not a new base.
    editJson(join(herPack(w.settings), "style.json"), (s) => { s.captions.hifi.size = 60; });
    assert.equal(shippedMoved({ settings: w.settings, shipped: w.shipped }), false);
    writeFileSync(join(w.shipped, "STYLE.md"), "A new base.\n");
    assert.equal(shippedMoved({ settings: w.settings, shipped: w.shipped }), true);
    // A pack with no record of what it was made from cannot say.
    rmSync(join(herPack(w.settings), ".made-from"));
    assert.equal(shippedMoved({ settings: w.settings, shipped: w.shipped }), false);
  });

  it("refuses a pack that uses Sallie Holder as a name, or a brand colour that is not a colour", () => {
    const w = world();
    ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped });
    const her = herPack(w.settings);
    assert.equal(packFault(her), "", "the shipped pack's 'Never use \"Sallie Holder\"' line is allowed");
    const md = readFileSync(join(her, "STYLE.md"), "utf8");
    writeFileSync(join(her, "STYLE.md"), `${md}\nHosted by Sallie Holder.\n`);
    assert.match(packFault(her), /Sallie Holder/);
    assert.match(packFault(her), /Sallie Ogden/);
    // "no " inside a word is not a line saying never to use it.
    writeFileSync(join(her, "STYLE.md"), `${md}\nPiano by Sallie Holder.\n`);
    assert.match(packFault(her), /Sallie Holder/);
    writeFileSync(join(her, "STYLE.md"), md);

    // A colour she changed on purpose is hers.
    editJson(join(her, "style.json"), (s) => { s.colors.accent = "#B09A80"; });
    assert.equal(packFault(her), "");
    editJson(join(her, "style.json"), (s) => { s.colors.accent = "sandy"; });
    assert.match(packFault(her), /accent/);
    editJson(join(her, "style.json"), (s) => { s.colors.accent = "#B9A6D8"; delete s.colors.dark; });
    assert.match(packFault(her), /dark/);
  });
  it("puts the style back when a run was killed in the middle of its swap", () => {
    const w = world();
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), "");
    const style = styleOf(w.home);
    const was = filesOf(style);
    // Killed between setting the style aside and renaming the new one in: no style, only style.old (and a style.new).
    renameSync(style, `${style}.old`);
    mkdirSync(`${style}.new`);
    // And this run refuses: the style must still come back.
    const her = herPack(w.settings);
    const text = readFileSync(join(her, "style.json"), "utf8");
    writeFileSync(join(her, "style.json"), "{");
    assert.match(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), /style\.json/);
    assert.deepEqual(filesOf(style), was, "the style was not put back");
    assert.ok(!existsSync(`${style}.old`) && !existsSync(`${style}.new`));

    // Killed again, and this run succeeds: the old style is put back, then replaced, never just deleted.
    writeFileSync(join(her, "style.json"), text.replace('"size": 54', '"size": 56'));
    renameSync(style, `${style}.old`);
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), "");
    assert.equal(readJson(join(style, "style.json")).captions.hifi.size, 56);
    assert.ok(!existsSync(`${style}.old`));

    // Killed while the old one was being taken away, after the swap was whole: the new style stays.
    const now = filesOf(style);
    cpSync(style, `${style}.old`, { recursive: true });
    writeFileSync(join(`${style}.old`, "style.json"), "older");
    writeFileSync(swapMarker(w.home), "committed\n");
    writeFileSync(join(her, "style.json"), "{");
    assert.match(syncPack({ settings: w.settings, home: w.home, shipped: w.shipped }), /style\.json/);
    assert.deepEqual(filesOf(style), now);
    assert.ok(!existsSync(`${style}.old`) && !existsSync(swapMarker(w.home)));
  });

  it("names a file in the board by its name, never by a path", () => {
    const w = world();
    ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped });
    const her = herPack(w.settings);
    writeFileSync(join(her, "board", "notes.md"), "Made by Sallie Holder.\n");
    const named = packFault(her);
    assert.match(named, /notes\.md in Reel Kit style's board/);
    assert.doesNotMatch(named, /\//);
    rmSync(join(her, "board", "notes.md"));

    symlinkSync(join(w.base, "elsewhere.jpg"), join(her, "board", "img", "extra.jpg"));
    const linked = syncPack({ settings: w.settings, home: w.home, shipped: w.shipped });
    assert.match(linked, /extra\.jpg in Reel Kit style's board is a link/);
    assert.doesNotMatch(linked, /\//);
    rmSync(join(her, "board", "img", "extra.jpg"));

    const css = readFileSync(join(her, "brand.css"), "utf8");
    for (const odd of ["fonts/../../elsewhere/Odd.ttf", "https://fonts.example.com/css/Odd.woff2?v=2"]) {
      writeFileSync(join(her, "brand.css"), css.replace("fonts/JosefinSans-normal-400.ttf", odd));
      const line = packFault(her);
      assert.match(line, /Odd\.(ttf|woff2)/);
      assert.doesNotMatch(line, /\//, line);
    }
    writeFileSync(join(her, "brand.css"), css);
    assert.equal(packFault(her), "");
  });

  it("makes her pack only on the Mac Studio; an installed Mac says it is made there first, and takes it once Dropbox brings it (R2-15)", () => {
    // Before the Mac Studio has made her pack (RK6) there is none for Dropbox to bring, however long she waits: her words say where it
    // is made and to ask Jason, never that Dropbox may still be bringing it.
    assert.equal(NOT_YET, "Your Reel Kit style isn't on this Mac yet: it is made on the Mac Studio first, and Dropbox then brings it here. Ask Jason.");
    const w = world();
    const installed = { mode: "installed" };
    const laptop = join(w.base, "laptop home");
    mkdirSync(laptop);
    assert.deepEqual(ensureHerPack({ settings: w.settings, home: laptop, shipped: w.shipped, build: installed }), { made: false, why: NOT_YET });
    assert.equal(syncPack({ settings: w.settings, home: laptop, shipped: w.shipped, build: installed }), NOT_YET);
    assert.ok(!existsSync(herPack(w.settings)), "an installed Mac made her pack");
    assert.ok(!existsSync(styleOf(laptop)));
    assert.ok(!existsSync(join(reelKitHome(laptop), "style-made.json")), "an installed Mac recorded a pack it has not seen");

    // The Mac Studio (dev mode) makes it; then the installed Mac takes it as it is.
    assert.equal(ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped, build: { mode: "dev" } }).made, true);
    assert.equal(syncPack({ settings: w.settings, home: laptop, shipped: w.shipped, build: installed }), "");
    assert.equal(readJson(join(reelKitHome(laptop), "style-made.json")).from, folderFingerprint(w.shipped));
    assert.ok(existsSync(join(styleOf(laptop), "style.json")));
  });

  // The review's probe (plan Task 13, fix round 2): her pack, its base and a new base, each only a style.json.
  describe("carrying three ways, as the review probed it", () => {
    const plan = (old, hers, neu, { madeFrom = true } = {}) => {
      const w = world();
      const her = join(w.root, "Reel Kit style");
      mkdirSync(join(her, ".base"), { recursive: true });
      const shipped = join(w.base, "new-base");
      mkdirSync(shipped);
      writeFileSync(join(her, "style.json"), JSON.stringify(hers));
      writeFileSync(join(her, ".base", "style.json"), JSON.stringify(old));
      writeFileSync(join(shipped, "style.json"), JSON.stringify(neu));
      if (madeFrom) writeFileSync(join(her, ".made-from"), `${folderFingerprint(join(her, ".base"))}\n`);
      const p = carryPlan({ settings: w.settings, shipped });
      return { style: p.style, brought: p.brought, kept: p.kept, base: p.base };
    };
    it("keeps hers whole where the new base turns an object she changed inside into a value", () => {
      assert.deepEqual(plan({ x: { a: 1 } }, { x: { a: 2 } }, { x: "off" }), { style: { x: { a: 2 } }, brought: [], kept: ['x: yours {"a":2}, the new starting style\'s "off"'], base: "kept" });
    });
    it("keeps hers whole where the new base empties an object she changed inside", () => {
      assert.deepEqual(plan({ x: { a: 1, b: 1 } }, { x: { a: 2, b: 1 } }, { x: {} }), { style: { x: { a: 2, b: 1 } }, brought: [], kept: ['x: yours {"a":2,"b":1}, the new starting style\'s {}'], base: "kept" });
    });
    it("never trusts a base that is not the one .made-from names", () => {
      assert.deepEqual(plan({ m: "normal", end: true }, { m: "calm" }, { m: "normal", end: true }, { madeFrom: false }), { style: { m: "calm", end: true }, brought: ["end: true"], kept: [], base: "unchecked" });
    });
  });
});

// Her pack in Dropbox is still the version 1.0 one (navy) until she says "carry my style over" and yes (spec 2026-12-15 brand-2026
// mapping, section 4). tests/fixtures/reel-kit-v1/ is that pack's text as main shipped it at 13fce33e (style.json, brand.css, STYLE.md,
// and its board's index.html and files.json; the board's pictures are left out).
describe("carrying her version 1.0 pack onto version 2.0", () => {
  const V1 = fileURLToPath(new URL("./fixtures/reel-kit-v1/", import.meta.url));
  it("takes all of version 2.0, keeps nothing of 1.0 back, and passes the brand's check after", () => {
    const w = world();
    rmSync(w.shipped, { recursive: true, force: true });
    cpSync(V1, w.shipped, { recursive: true });
    assert.equal(ensureHerPack({ settings: w.settings, home: w.home, shipped: w.shipped }).made, true);
    const her = herPack(w.settings);
    assert.equal(readJson(join(her, "style.json")).colors.dark, "#1F2D42", "her pack starts as version 1.0");
    assert.equal(packFault(her), "", "her version 1.0 pack still passes the brand's check until it is carried");

    const plan = carryPlan({ settings: w.settings, shipped: SHIPPED_PACK });
    assert.equal(plan.base, "kept");
    assert.deepEqual(plan.kept, []);
    for (const f of ["STYLE.md", "brand.css", "board/index.html", "board/files.json"]) assert.ok(plan.take.includes(f), f);

    carryPack({ settings: w.settings, home: w.home, shipped: SHIPPED_PACK, now: new Date("2026-12-16T10:00:00Z") });
    assert.equal(packFault(her), "");
    const style = readJson(join(her, "style.json"));
    assert.deepEqual(style, readJson(join(SHIPPED_PACK, "style.json")), "her style.json is version 2.0's whole");
    assert.equal(style.fonts.display.family, "Bodoni Moda");
    assert.equal(style.colors.dark, "#173B32");
    assert.equal(style.grounds.radius, 0);
    const lines = packLines(her).join("\n");
    for (const name of ["Cream", "Evergreen", "Lavender"]) assert.ok(lines.includes(name), name);
    assert.doesNotMatch(lines, /#1F2D42|#F8F7F5|#C1AD97/);
    assert.equal(syncPack({ settings: w.settings, home: w.home, shipped: SHIPPED_PACK }), "");
  });
});

describe("Bodoni Moda only where the brand sets it (packFault)", () => {
  const pack = (change) => {
    const w = world();
    editJson(join(w.shipped, "style.json"), change);
    return w.shipped;
  };
  it("refuses Bodoni Moda for captions, text or numbers: it is for headlines alone", () => {
    for (const role of ["text", "mono", "caption"]) {
      const fault = packFault(pack((s) => { s.fonts[role].family = "Bodoni Moda"; }));
      assert.equal(fault, `Reel Kit style sets its ${role} words in Bodoni Moda, which The BRIMM keeps for headlines, so Reel Kit's style was left as it was.`, role);
    }
  });
  it("refuses a Bodoni Moda headline at a weight the brand has no file for (it uses 400, 500 and 600)", () => {
    for (const weight of [300, 700, 900, "500"]) {
      assert.equal(packFault(pack((s) => { s.fonts.display.weight = weight; })),
        `Reel Kit style sets Bodoni Moda at weight ${weight}, and The BRIMM uses it only at 400, 500 and 600, so Reel Kit's style was left as it was.`, String(weight));
    }
    for (const weight of [400, 500, 600]) assert.equal(packFault(pack((s) => { s.fonts.display.weight = weight; })), "", String(weight));
  });
  it("leaves a Josefin Sans headline as it is, as version 1.0's pack has", () => {
    assert.equal(packFault(pack((s) => { s.fonts.display = { family: "Josefin Sans", italic: false, weight: 700 }; })), "");
  });
});

// Where a dropped video really is, and whether it is moved or copied by default (spec 2026-12-16-library-window-design 5.9, plan L2 Task 4):
// add.js's sourcePlace, dropboxTop and how, and every line add.js can say, held to the approval list (tests/fixtures/library-words.json,
// `add`), both ways. Each test has a made-up home of its own (add-world.js); nothing here touches the real Downloads, Desktop, Dropbox,
// a drive or a drop folder.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { ADD_WORDS, dropboxTop, how, sourcePlace } from "../add.js";
import { realOf } from "../places.js";
import { addWorld } from "./add-world.js";

/** The approval list of the library's lines, which Jason approves word for word. */
const WORDS = JSON.parse(readFileSync(new URL("./fixtures/library-words.json", import.meta.url), "utf8"));

/** Where `path` is, and how it is added by default, with the world's own Trash. */
const placed = (t, path, ctx = t.ctx) => {
  const at = sourcePlace(path, ctx);
  return { ...at, ...how(at.place, { link: at.link, canTrash: ctx.deps.canTrash() }) };
};

describe("sourcePlace: where a file really is", () => {
  it("follows links: on the Mac Studio, Downloads is Dropbox", () => {
    const t = addWorld();
    // As on the Mac Studio (spec 5.9): ~/Downloads is a link to a folder in Dropbox.
    const inDropbox = join(t.dropboxFolder, "Downloads");
    mkdirSync(inDropbox, { recursive: true });
    renameSync(t.places.downloads, join(t.dir, "old Downloads"));
    symlinkSync(inDropbox, t.places.downloads);
    const file = t.put("downloads", "Talk.mov");
    const got = placed(t, file);
    assert.equal(got.place, "dropbox");
    assert.equal(got.real, realOf(join(inDropbox, "Talk.mov")));
    assert.equal(got.link, false, "the file itself is no link: a folder above it is");
    assert.deepEqual({ how: got.how, fixed: got.fixed }, { how: "copy", fixed: true });
    t.done();
  });

  it("knows a Dropbox kept on another volume", () => {
    const t = addWorld();
    // Dropbox kept on another disk: its folder, and BRIMM Video in it, are under a made-up volume, which is on another device.
    const volume = join(t.dir, "Volumes-Test", "X");
    const top = join(volume, "Library", "CloudStorage", "Dropbox-Test");
    const root = join(top, "The BRIMM DB", "BRIMM Video");
    mkdirSync(join(root, "Episodes"), { recursive: true });
    t.onDevice(join(t.dir, "Volumes-Test"), t.driveDev + 1);
    const ctx = { ...t.ctx, settings: { ...t.ctx.settings, root } };
    const file = t.put(join(top, "Editor"), "Talk.mov");
    assert.notEqual(ctx.deps.stat(file).dev, ctx.deps.stat(t.home).dev, "the file is on another device than the home");
    assert.equal(dropboxTop(ctx), realOf(top));
    const got = placed(t, file, ctx);
    assert.equal(got.place, "dropbox", "not a drive: it is in the Dropbox that holds BRIMM Video");
    assert.deepEqual({ how: got.how, fixed: got.fixed }, { how: "copy", fixed: true });
    t.done();
  });

  it("finds the Dropbox top folder in CloudStorage or ~/Dropbox, and none elsewhere", () => {
    const t = addWorld();
    assert.equal(dropboxTop(t.ctx), realOf(t.dropboxFolder));
    // The old place of Dropbox's folder, ~/Dropbox.
    const old = join(t.home, "Dropbox", "The BRIMM DB", "BRIMM Video");
    mkdirSync(old, { recursive: true });
    assert.equal(dropboxTop({ ...t.ctx, settings: { ...t.ctx.settings, root: old } }), realOf(join(t.home, "Dropbox")));
    t.done();
    const none = addWorld({ dropbox: false });
    assert.equal(dropboxTop(none.ctx), null);
    assert.equal(placed(none, none.put("elsewhere", "Talk.mov")).place, "other");
    none.done();
  });

  it("places Downloads and the Desktop for Move, a drive and another folder for Copy", () => {
    const t = addWorld();
    const got = (place) => {
      const { place: at, link, how: by, fixed } = placed(t, t.put(place, "Talk.mov"));
      return { at, link, how: by, fixed };
    };
    assert.deepEqual(got("downloads"), { at: "downloads", link: false, how: "move", fixed: false });
    assert.deepEqual(got("desktop"), { at: "desktop", link: false, how: "move", fixed: false });
    assert.deepEqual(got("drive"), { at: "drive", link: false, how: "copy", fixed: false });
    assert.deepEqual(got("elsewhere"), { at: "other", link: false, how: "copy", fixed: false });
    assert.deepEqual(got("dropbox"), { at: "dropbox", link: false, how: "copy", fixed: true });
    // A file in a folder in Downloads is in Downloads, however deep.
    assert.equal(placed(t, t.put("downloads", join("From the editor", "Cut 2", "Talk.mov"))).place, "downloads");
    t.done();
  });

  it("places Downloads for Move when the drop folder is on another disk", () => {
    const t = addWorld({ dropDev: 4242 });
    assert.equal(t.ctx.deps.stat(t.drop).dev, 4242);
    assert.notEqual(t.ctx.deps.stat(t.drop).dev, t.ctx.deps.stat(t.home).dev);
    const got = placed(t, t.put("downloads", "Talk.mov"));
    assert.equal(got.place, "downloads");
    assert.deepEqual({ how: got.how, fixed: got.fixed }, { how: "move", fixed: false });
    t.done();
  });

  it("reads a home under a linked parent as itself", () => {
    const t = addWorld();
    // The home reached through a link to a folder above it, as /var is /private/var on a Mac.
    const linked = join(t.dir, "linked");
    symlinkSync(t.dir, linked);
    const home = join(linked, "home");
    const ctx = { ...t.ctx, home };
    t.put("downloads", "Talk.mov");
    t.put("desktop", "Talk.mov");
    const fromDownloads = placed(t, join(home, "Downloads", "Talk.mov"), ctx);
    assert.deepEqual({ place: fromDownloads.place, link: fromDownloads.link, how: fromDownloads.how, fixed: fromDownloads.fixed }, { place: "downloads", link: false, how: "move", fixed: false });
    assert.equal(fromDownloads.real, realOf(join(t.places.downloads, "Talk.mov")));
    assert.equal(placed(t, join(home, "Desktop", "Talk.mov"), ctx).place, "desktop");
    t.done();
  });

  it("works on the real file, and never moves a link", () => {
    const t = addWorld();
    const file = t.put("downloads", "Talk.mov");
    const link = join(t.places.elsewhere, "Talk link.mov");
    symlinkSync(file, link);
    const got = placed(t, link);
    assert.equal(got.place, "downloads", "the place of the file the link leads to");
    assert.equal(got.real, realOf(file));
    assert.equal(got.link, true);
    assert.deepEqual({ how: got.how, fixed: got.fixed }, { how: "copy", fixed: true });
    t.done();
  });

  it("offers no Move from a drive whose Trash can't take it", () => {
    const t = addWorld();
    const file = t.put("drive", "Talk.mov");
    assert.equal(statSync(file).dev === t.ctx.deps.stat(file).dev, false, "the stand-in stat puts the drive on a device of its own");
    t.ctx.deps.canTrash = () => false;
    const got = placed(t, file);
    assert.equal(got.place, "drive");
    assert.deepEqual({ how: got.how, fixed: got.fixed }, { how: "copy", fixed: true });
    assert.deepEqual(how("drive", { link: false, canTrash: true }), { how: "copy", fixed: false });
    // The Trash of Downloads and the Desktop is the home's own, which always takes it.
    assert.deepEqual(how("downloads", { link: false, canTrash: false }), { how: "move", fixed: false });
    assert.deepEqual(how("desktop", { link: false, canTrash: false }), { how: "move", fixed: false });
    assert.deepEqual(how("other", { link: false, canTrash: false }), { how: "copy", fixed: false });
    assert.deepEqual(how("dropbox", { link: false, canTrash: true }), { how: "copy", fixed: true });
    t.done();
  });
});

describe("ADD_WORDS: every line add.js can say", () => {
  /** What each of ADD_WORDS' functions is called with: its markers, as the approval list holds them, and one video. */
  const CALLS = { count: [1, "<n>"], adding: ["<part>"], bringing: ["<part>"], already: ["<name>"] };

  /** Every line ADD_WORDS holds, each function called with its markers. */
  const said = (value, key = "") => {
    if (typeof value === "string") return [value];
    if (typeof value === "function") {
      assert.ok(CALLS[key], `the function ${key} has its markers here`);
      return CALLS[key].map((marker) => value(marker));
    }
    return Object.entries(value).flatMap(([k, v]) => said(v, k));
  };

  it("holds every word it can say to the approval list, both ways", () => {
    // lookFailed's settings and internal are one line, so the lines are compared as sets.
    const lines = said(ADD_WORDS);
    assert.deepEqual([...new Set(lines)].sort(), [...new Set(WORDS.add)].sort());
    // Jason approved every one word for word (18 Dec 2026): none is pending again (plan L3, Task 0).
    assert.ok(!(WORDS.pending ?? []).some((line) => WORDS.add.includes(line)));
  });

  it("gives each place its line, its Move, and each failure its words", () => {
    assert.deepEqual(Object.keys(ADD_WORDS.places).sort(), ["desktop", "downloads", "drive", "dropbox", "other"]);
    assert.deepEqual(Object.keys(ADD_WORDS.moveNote).sort(), ["desktop", "downloads", "drive", "other"], "Dropbox has no Move");
    assert.deepEqual(Object.keys(ADD_WORDS.failed).sort(), ["changed", "drop", "dropbox", "read", "room"]);
    assert.deepEqual(Object.keys(ADD_WORDS.lookFailed).sort(), ["drop", "internal", "settings"]);
    assert.equal(ADD_WORDS.lookFailed.settings, ADD_WORDS.lookFailed.internal, "nothing is hers to try in either");
    assert.equal(ADD_WORDS.count(1), "1 video");
    assert.equal(ADD_WORDS.count(3), "3 videos");
    assert.equal(ADD_WORDS.adding("1.2 of 4.2 GB"), "Adding · 1.2 of 4.2 GB");
    assert.equal(ADD_WORDS.bringing("1.2 of 4.2 GB"), "Bringing it from Dropbox · 1.2 of 4.2 GB");
    assert.equal(ADD_WORDS.already("Spring offer"), "Already in your library as “Spring offer”");
    assert.ok(Object.isFrozen(ADD_WORDS) && Object.isFrozen(ADD_WORDS.places) && Object.isFrozen(ADD_WORDS.failed), "no caller changes a line");
  });
});

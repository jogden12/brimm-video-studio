// The lock's narrow opening for Reel Kit's storyboards (storyboard-opening.js; plan Task 12; spec 2026-11-23, section 4b): her chat may
// publish a page Studio staged in her folder, and open it, and read and answer its comments, and nothing else with the Artifact and
// ArtifactComments tools. Every case is asked of both locks: today's strict guard (studio.js guardDecision) and the open guard
// (open-lock.js openDecision), on a made-up open-lock Mac (open-world.js) whose home holds the registry. The `reelkit storyboard` and
// URL a publish's own result gives, recorded by the PostToolUse hook (studio/published.sh), are run on the made-up episode of phase4.js, with Reel Kit's serve.py stood in for (tests/stand-ins/reel-kit.mjs):
// no test runs the real Artifact tools, Reel Kit's Python or a browser.
import { after, describe, it } from "node:test";
import { standInWindow } from "./chat-window.js";
import assert from "node:assert/strict";
import { appendFileSync, chmodSync, cpSync, utimesSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CAPABILITIES, NARROW, OPENING_REFUSED, PUBLISH_EXACTLY, STORYBOARDS, isArtifactUrl, openingDecision, pageOf, publishInput, readRegistry,
  STUDIO_PAGES, recordPublished, recordUrl, registryFile, stagePage, stagedPage, cleanNotes, publishLine, FOR_CLAUDE as SHARED_FOR_CLAUDE
} from "../storyboard-opening.js";
import { afterRestart } from "./restarted.js";
import { pageHtml } from "../prompts-page.js";
import { STEPS } from "../prompts.js";
import { readShow } from "../chat-page.js";
import { spawn, spawnSync } from "node:child_process";
import { lockBroken, settingsOf } from "../studio.js";
import { neverCaught, neverDenyRules } from "../never.js";
import { guardDecision, openSettingsOf, studioFolder, writeStudio } from "../studio.js";
import { openDecision } from "../open-lock.js";
import { HELD_REFUSED } from "../held.js";
import { LOCK_CHANGED, lockLoosened } from "../loosened.js";
/** The kept BRIMM Ops page on claude.ai (the first of storyboard-opening.js STUDIO_PAGES). */
const OPS_PAGE = "https://claude.ai/artifact/GCUQPLnSFWZe3VghyaKNtX";
import { gatedIndex, gatedPlaces, realOf } from "../places.js";
import { HELP, editMain } from "../edit.js";
import { kitDir, venvPython } from "../reel-kit.js";
import { markReady, standInSandbox } from "./reel-kit-ready.js";
import { bootTimeOf, EDIT_SAY, FOR_CLAUDE as KIT_FOR_CLAUDE, localHooks, notesFile, readNotes, STORYBOARD_SAY } from "../reel-kit-commands.js";
import { entryOf, readState, writeState } from "../reel-kit-project.js";
import { processStart } from "../reel-kit-worker.js";
import { episodeWork } from "../settings.js";
import { FOLDER, ID } from "./episodes.js";
import { episode } from "./phase4.js";
import { ANSWERED, CLEARED, RAW, SESSION_MARK } from "./workcopy-world.js";
import { NOT_FOR_SESSION } from "../gate.js";
import { SESSION, openWorld } from "./open-world.js";

const SLUG = "3fa9c1-reel-2-v1";
const URL_1 = "https://claude.ai/artifact/AbCdEf123456";
const URL_2 = "https://claude.ai/code/artifact/0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const FILES = ["fonts/Josefin Sans.ttf", "frames/f001.jpg", "frames/f002.jpg"];
const STAND_IN = fileURLToPath(new URL("./stand-ins/reel-kit.mjs", import.meta.url));
const CHECKOUT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
/** Studio's guard in front of Reel Kit's serve.py, in this checkout (localPage's when no other checkout is given). */
const GUARD = join(CHECKOUT, "tool", "reel-kit", "serve-guard.py");

const worlds = [];
after(() => {
  for (const w of worlds) w.done();
});

/** A Reel Kit project's storyboard folder, as storyboard.py writes it: index.html, its frames and fonts, and files.json naming them. */
function storyboardAt(dir, { files = FILES, page = "<!doctype html><title>Know your costs</title><img src=\"frames/f001.jpg\">" } = {}) {
  const sb = join(dir, "storyboard");
  mkdirSync(sb, { recursive: true });
  writeFileSync(join(sb, "index.html"), page);
  for (const rel of files) {
    mkdirSync(dirname(join(sb, rel)), { recursive: true });
    writeFileSync(join(sb, rel), `bytes of ${rel}`);
  }
  writeFileSync(join(sb, "files.json"), JSON.stringify(files, null, 1));
  return sb;
}

/** A made-up open-lock Mac with a storyboard staged in her folder, and both guards' answers to a call there. */
function lockWorld() {
  const w = openWorld();
  worlds.push(w);
  w.project = join(w.dir, "project");
  w.from = storyboardAt(w.project);
  w.ctx = { checkout: w.checkout, node: w.node, folder: w.folder, home: w.home, uid: w.uid, tmp: w.tmp, index: gatedIndex(gatedPlaces(w.facts), [join(realOf(w.root), "Assets")]), allow: w.facts.allow, web: "held", resolve: async () => [], loosened: false, held: false };
  w.stage = (more = {}) => stagePage(w.home, w.folder, { from: w.from, slug: SLUG, kind: "storyboard", episode: ID, title: "Know your costs: storyboard", ...more });
  w.call = (name, input) => ({ session_id: SESSION, transcript_path: join(w.home, ".claude", "projects", "x", `${SESSION}.jsonl`), cwd: w.folder, hook_event_name: "PreToolUse", tool_name: name, tool_input: input });
  /** Each lock's decision: [strict, open]. */
  w.both = async (name, input, more = {}) => [guardDecision(w.call(name, input), { checkout: w.checkout, node: w.node, folder: w.folder }).decision, (await openDecision(w.call(name, input), { ...w.ctx, ...more })).decision];
  return w;
}

/** The publish `reelkit storyboard` prints for the page, with `more` changed. */
const publish = (w, more = {}) => ({ ...publishInput(pageOf(w.home, SLUG)), ...more });
const ALLOW = ["allow", "allow"];
const DENY = ["deny", "deny"];

describe("the narrow opening: what never.json says", () => {
  it("keeps ArtifactData on the never list", async () => {
    assert.equal(neverCaught("ArtifactData"), true);
    assert.ok(neverDenyRules().includes("ArtifactData"));
    const w = lockWorld();
    w.stage();
    for (const input of [{ action: "list" }, { action: "get", url: URL_1, collection: "x", doc_id: "y" }, {}]) assert.deepEqual(await w.both("ArtifactData", input), DENY, JSON.stringify(input));
  });
  it("names the two tools opened narrowly, and the capability a storyboard is published with", () => {
    assert.deepEqual(NARROW, ["Artifact", "ArtifactComments"]);
    assert.deepEqual(CAPABILITIES, { comments: { composer_only: true } });
    const never = JSON.parse(readFileSync(new URL("../studio/never.json", import.meta.url), "utf8"));
    assert.deepEqual(never.narrow, NARROW);
    for (const name of NARROW) assert.ok(!never.tools.includes(name), name);
  });
});

describe("the narrow opening: publishing a staged page, in both locks", () => {
  it("allows a first publish of a staged storyboard with its files and the comments capability", async () => {
    const w = lockWorld();
    const staged = w.stage();
    assert.equal(staged.stage, join(realOf(w.folder), STORYBOARDS, SLUG, "v1"));
    assert.equal(staged.file, join(staged.stage, "index.html"));
    assert.deepEqual(staged.files, FILES);
    const input = publish(w);
    assert.deepEqual(input, {
      file_path: staged.file, files: Object.fromEntries(FILES.map((rel) => [rel, join(staged.stage, rel)])), capabilities: CAPABILITIES,
      title: "Know your costs: storyboard", description: "A Reel Kit storyboard for The BRIMM.", icon: "film"
    });
    assert.deepEqual(await w.both("Artifact", input), ALLOW);
    assert.deepEqual(await w.both("Artifact", { ...input, action: "publish" }), ALLOW);
    // A first publish makes the page, so it is exactly the printed one: with no capabilities the page has no comments, and with
    // index.html alone it has no frames. Sources relative to a root, or as { from }, the files or the words left out, are refused then.
    const { title, description, icon, files, capabilities, ...bare } = input;
    for (const other of [
      { ...input, root: staged.stage, files: Object.fromEntries(FILES.map((rel) => [rel, rel])) },
      { ...input, files: Object.fromEntries(FILES.map((rel) => [rel, { from: join(staged.stage, rel) }])) },
      { ...bare, capabilities }, { ...input, capabilities: undefined }, { file_path: input.file_path, files, title, description, icon }, bare
    ]) assert.deepEqual(await w.both("Artifact", JSON.parse(JSON.stringify(other))), DENY, JSON.stringify(other));
  });
  it("allows a later version's publish to its recorded URL with the sources given another way, or its words and files left out", async () => {
    const w = lockWorld();
    const staged = w.stage();
    recordUrl(w.home, SLUG, URL_1);
    const input = publish(w);
    assert.deepEqual(await w.both("Artifact", { ...input, root: staged.stage, files: Object.fromEntries(FILES.map((rel) => [rel, rel])) }), ALLOW);
    assert.deepEqual(await w.both("Artifact", { ...input, files: Object.fromEntries(FILES.map((rel) => [rel, { from: join(staged.stage, rel) }])) }), ALLOW);
    const { title, description, icon, files, capabilities, ...bare } = input;
    assert.deepEqual(await w.both("Artifact", bare), ALLOW);
  });
  it("allows a later version only to the URL recorded for it", async () => {
    const w = lockWorld();
    w.stage();
    assert.equal(recordUrl(w.home, SLUG, URL_1), "");
    const first = publish(w);
    assert.equal(first.url, URL_1);
    assert.deepEqual(await w.both("Artifact", first), ALLOW);
    assert.deepEqual(await w.both("Artifact", { ...first, url: `${URL_1}/` }), ALLOW);
    const { url, ...none } = first;
    assert.deepEqual(await w.both("Artifact", none), DENY, "a page with a URL is not published as a new one");
    // The next version: a new stage, the same URL; the old stage is no longer the page's.
    writeFileSync(join(w.from, "frames", "f001.jpg"), "the second version's frame");
    const second = w.stage();
    assert.equal(second.stage, join(realOf(w.folder), STORYBOARDS, SLUG, "v2"));
    assert.deepEqual(await w.both("Artifact", publish(w)), ALLOW);
    assert.equal(publish(w).url, URL_1);
    assert.deepEqual(await w.both("Artifact", first), DENY, "the old version's stage");
    assert.deepEqual(await w.both("Artifact", { ...publish(w), url: URL_2 }), DENY);
  });
  it("stages nothing new when the storyboard has not changed", () => {
    const w = lockWorld();
    const one = w.stage();
    const again = w.stage();
    assert.equal(again.stage, one.stage);
    assert.ok(!existsSync(join(realOf(w.folder), STORYBOARDS, SLUG, "v2")));
  });
  it("refuses a publish to any URL not recorded, the kept BRIMM Ops page's among them", async () => {
    const w = lockWorld();
    w.stage();
    for (const url of [OPS_PAGE, URL_1, URL_2, "https://claude.ai/artifact/other"]) assert.deepEqual(await w.both("Artifact", publish(w, { url })), DENY, url);
    recordUrl(w.home, SLUG, URL_1);
    for (const url of [OPS_PAGE, URL_2, `${URL_1}x`, "http://claude.ai/artifact/AbCdEf123456", URL_1.toLowerCase()]) assert.deepEqual(await w.both("Artifact", publish(w, { url })), DENY, url);
  });
  it("refuses read, list, delete, pin, assets and sharing", async () => {
    const w = lockWorld();
    w.stage();
    recordUrl(w.home, SLUG, URL_1);
    const p = publish(w);
    const refused = [
      { action: "list" }, { action: "list", scope: "shared" }, { action: "list", scope: "all" }, { action: "list", url: URL_1, scope: "assets" },
      { action: "read", url: URL_1 }, { action: "read", url: OPS_PAGE }, { action: "read", url: URL_1, path: "index.html" },
      { action: "delete", url: URL_1 }, { action: "pin", url: URL_1 }, { action: "unpin", url: URL_1 }, { action: "open", url: OPS_PAGE }, { action: "open", url: URL_2 }, { action: "open" },
      { action: "quickstart", intent: "document" }, { action: "quickstart", intent: "other" }, { action: "quickstart", intent: "other", design_systems: true },
      { action: "quickstart", intent: "other", design_systems: false, title: "x" }, { action: "something new", url: URL_1 },
      { ...p, pin: true }, { ...p, force: true }, { ...p, asset: true }, { ...p, asset_ids: ["0".repeat(32)] }, { ...p, from_url: OPS_PAGE }, { ...p, file_paths: [p.file_path] },
      { ...p, type_url: "https://claude.ai/artifact/type" }, { ...p, contract: "latest" }, { ...p, overwrite_unread: ["index.html"] }, { ...p, auto_open: "at_create" },
      { ...p, favicon: "x" }, { ...p, capabilities: { comments: { composer_only: true }, db: {} } }, { ...p, capabilities: {} }, { ...p, capabilities: { comments: {} } },
      { ...p, title: "Another title" }, { ...p, description: "Session words" }, { ...p, label: "v1" }, { ...p, icon: "chart" }, { ...p, somethingNew: 1 },
      { ...p, files: { ...p.files, "frames/f001.jpg": { artifact: OPS_PAGE, path: "data.json" } } }, { ...p, files: { ...p.files, "frames/f001.jpg": null } },
      { ...p, files: { ...p.files, "frames/f001.jpg": { from: p.files["frames/f001.jpg"], contentType: "text/html" } } }
    ];
    for (const input of refused) assert.deepEqual(await w.both("Artifact", input), DENY, JSON.stringify(input));
    // Opening a recorded page, and the read-only quickstart the tool asks for before a new page, are allowed.
    assert.deepEqual(await w.both("Artifact", { action: "open", url: URL_1 }), ALLOW);
    assert.deepEqual(await w.both("Artifact", { action: "open", url: `${URL_1}/` }), ALLOW);
    assert.deepEqual(await w.both("Artifact", { action: "quickstart", intent: "other", design_systems: false }), ALLOW);
    // A refusal says so in plain words, and a publish of a staged page changed says to publish it as printed.
    assert.equal(guardDecision(w.call("Artifact", { action: "list" }), { checkout: w.checkout, node: w.node, folder: w.folder }).reason, OPENING_REFUSED);
    assert.equal(OPENING_REFUSED, "That is not something this folder does with pages. Ask Jason.");
    assert.equal((await openDecision(w.call("Artifact", { ...p, title: "x" }), w.ctx)).reason, PUBLISH_EXACTLY);
  });
  it("refuses ArtifactComments on a URL not recorded, and watch on any", async () => {
    const w = lockWorld();
    w.stage();
    recordUrl(w.home, SLUG, URL_1);
    for (const url of [OPS_PAGE, URL_2, undefined]) {
      for (const input of [{ action: "read", url }, { action: "reply", url, thread_id: "t1", text: "On it." }, { action: "resolve", url, thread_id: "t1" }]) assert.deepEqual(await w.both("ArtifactComments", input), DENY, JSON.stringify(input));
    }
    for (const input of [{ action: "watch", url: URL_1 }, { action: "watch", url: URL_1, on: true }, { action: "watch", url: URL_1, on: false }, { action: "watch" }, { url: URL_1 }, {}]) assert.deepEqual(await w.both("ArtifactComments", input), DENY, JSON.stringify(input));
    for (const input of [{ action: "read", url: URL_1 }, { action: "read", url: `${URL_1}/`, thread_id: "t1" }, { action: "read", url: URL_1, cursor: "c2" }, { action: "resolve", url: URL_1, thread_id: "t1" }, { action: "reply", url: URL_1, thread_id: "t1", text: "On it." }]) assert.deepEqual(await w.both("ArtifactComments", input), ALLOW, JSON.stringify(input));
    for (const input of [{ action: "read", url: URL_1, replies: true }, { action: "resolve", url: URL_1 }, { action: "read", url: URL_1, thread_id: 7 }]) assert.deepEqual(await w.both("ArtifactComments", input), DENY, JSON.stringify(input));
    // A thread or a cursor is an id, never words.
    for (const id of ["", "a b", "t1\nmore", "x".repeat(129), "../t", "t1;", "théo"]) {
      for (const input of [{ action: "read", url: URL_1, thread_id: id }, { action: "read", url: URL_1, cursor: id }, { action: "resolve", url: URL_1, thread_id: id }, { action: "reply", url: URL_1, thread_id: id, text: "On it." }]) assert.deepEqual(await w.both("ArtifactComments", input), DENY, JSON.stringify(input));
    }
    assert.deepEqual(await w.both("ArtifactComments", { action: "read", url: URL_1, thread_id: "A-b_9".padEnd(128, "z"), cursor: "c_2-X" }), ALLOW);
  });
  it("refuses a reply that is not exactly On it.", async () => {
    const w = lockWorld();
    w.stage();
    recordUrl(w.home, SLUG, URL_1);
    for (const text of ["On it", "On it. ", "on it.", "On it.\nAnd the client's name is", "Done.", "", undefined]) assert.deepEqual(await w.both("ArtifactComments", { action: "reply", url: URL_1, thread_id: "t1", text }), DENY, JSON.stringify(text));
    assert.deepEqual(await w.both("ArtifactComments", { action: "reply", url: URL_1, text: "On it." }), DENY, "no thread");
    assert.deepEqual(await w.both("ArtifactComments", { action: "reply", url: URL_1, thread_id: "t1", text: "On it.", acknowledge_duplicate: true }), DENY);
  });
});

describe("the narrow opening: paths that try to leave the staged page (Review Focus 2), in both locks", () => {
  it("refuses a file_path that climbs out of the stage", async () => {
    const w = lockWorld();
    const { stage } = w.stage();
    mkdirSync(join(w.folder, "Pictures"), { recursive: true });
    writeFileSync(join(w.folder, "Pictures", "index.html"), "not staged");
    for (const file_path of [`${stage}/../v1/index.html`, `${stage}/frames/../index.html`, `${stage}/./index.html`, `${stage}//index.html`, join(stage, "..", "..", "..", "Pictures", "index.html"),
      join(w.folder, "Pictures", "index.html"), `${STORYBOARDS}/${SLUG}/v1/index.html`, "index.html", "~/BRIMM Video Studio/Storyboards/x/v1/index.html", join(stage, "frames", "f001.jpg"), join(w.from, "index.html"), undefined, 7]) {
      assert.deepEqual(await w.both("Artifact", publish(w, { file_path })), DENY, String(file_path));
    }
  });
  it("refuses a files source that is a link out", async () => {
    const w = lockWorld();
    const { stage } = w.stage();
    const p = publish(w);
    // A link in her folder to a staged file; a link to a file outside; a source outside her folder; a root above the stage.
    symlinkSync(join(stage, "frames", "f001.jpg"), join(w.folder, "frame.jpg"));
    writeFileSync(join(w.home, "secret.txt"), "not for a page");
    symlinkSync(join(w.home, "secret.txt"), join(w.folder, "out.jpg"));
    const bad = [
      { "frames/f001.jpg": join(w.folder, "frame.jpg") }, { "frames/f001.jpg": join(w.folder, "out.jpg") }, { "frames/f001.jpg": join(w.home, "secret.txt") },
      { "frames/f001.jpg": `${stage}/frames/../frames/f001.jpg` }, { "frames/f001.jpg": join(stage, "frames", "f002.jpg") }, { "frames/f001.jpg": join(w.from, "frames", "f001.jpg") }
    ];
    for (const change of bad) assert.deepEqual(await w.both("Artifact", { ...p, files: { ...p.files, ...change } }), DENY, JSON.stringify(change));
    const rel = Object.fromEntries(FILES.map((r) => [r, r]));
    for (const root of [dirname(stage), w.folder, join(stage, "frames"), `${stage}/`, "Storyboards"]) assert.deepEqual(await w.both("Artifact", { ...p, root, files: rel }), DENY, root);
    // Relative sources without the stage as their root; a list in place of the map; a file missing, or one added.
    assert.deepEqual(await w.both("Artifact", { ...p, files: rel }), DENY, "relative with no root");
    assert.deepEqual(await w.both("Artifact", { ...p, files: FILES.map((path) => ({ path: join(stage, path) })) }), DENY, "a list");
    const { ["frames/f002.jpg"]: gone, ...less } = p.files;
    assert.deepEqual(await w.both("Artifact", { ...p, files: less }), DENY, "a file left out");
    assert.deepEqual(await w.both("Artifact", { ...p, files: { ...p.files, "secret.txt": join(w.home, "secret.txt") } }), DENY, "a file added");
    assert.deepEqual(await w.both("Artifact", { ...p, files: { ...p.files, "index.html": p.file_path } }), DENY, "the page among its files");
  });
  it("refuses a staged file replaced by a link", async () => {
    const w = lockWorld();
    const { stage } = w.stage();
    writeFileSync(join(w.home, "secret.txt"), "bytes of frames/f001.jpg");
    unlinkSync(join(stage, "frames", "f001.jpg"));
    symlinkSync(join(w.home, "secret.txt"), join(stage, "frames", "f001.jpg"));
    assert.deepEqual(await w.both("Artifact", publish(w)), DENY);
    const { files, ...bare } = publish(w);
    assert.deepEqual(await w.both("Artifact", bare), DENY, "every staged file is checked, named or not");
  });
  it("refuses a staged folder replaced by a link, a staged file edited or replaced, and the page itself replaced", async () => {
    const cases = [
      ["a folder made a link", (stage, w) => { renameSync(join(stage, "frames"), join(w.home, "frames")); symlinkSync(join(w.home, "frames"), join(stage, "frames")); }],
      ["a file edited in place", (stage) => writeFileSync(join(stage, "frames", "f002.jpg"), "bytes of frames/f00X.jpg")],
      // The old file is kept elsewhere, so that the one put in its place is another file: on Linux a freed inode is given again at once.
      ["a file replaced by another", (stage, w) => { renameSync(join(stage, "frames", "f002.jpg"), join(w.home, "old-f002.jpg")); writeFileSync(join(stage, "frames", "f002.jpg"), "bytes of frames/f002.jpg"); }],
      ["the page made a link", (stage, w) => { writeFileSync(join(w.home, "page.html"), "x"); rmSync(join(stage, "index.html")); symlinkSync(join(w.home, "page.html"), join(stage, "index.html")); }],
      ["the stage made a link", (stage, w) => { renameSync(stage, join(w.home, "v1")); symlinkSync(join(w.home, "v1"), stage); }],
      ["a file taken away", (stage) => rmSync(join(stage, "fonts", "Josefin Sans.ttf"))]
    ];
    for (const [what, change] of cases) {
      const w = lockWorld();
      const { stage } = w.stage();
      const p = publish(w);
      assert.deepEqual(await w.both("Artifact", p), ALLOW, what);
      change(stage, w);
      assert.deepEqual(await w.both("Artifact", p), DENY, what);
    }
  });
  it("refuses every call when the registry cannot be read whole as Studio's, or its page is not in her folder", async () => {
    const w = lockWorld();
    w.stage();
    recordUrl(w.home, SLUG, URL_1);
    const p = publish(w);
    const kept = readFileSync(registryFile(w.home), "utf8");
    for (const [what, make] of [
      ["not JSON", () => writeFileSync(registryFile(w.home), "{")],
      ["no pages", () => writeFileSync(registryFile(w.home), "{}")],
      ["a link", () => { writeFileSync(join(w.home, "elsewhere.json"), kept); rmSync(registryFile(w.home)); symlinkSync(join(w.home, "elsewhere.json"), registryFile(w.home)); }],
      ["a page outside her folder", () => {
        const registry = JSON.parse(kept);
        const outside = join(w.home, "Outside");
        renameSync(dirname(registry.pages[0].stage), outside);
        registry.pages[0].stage = join(outside, "v1");
        registry.pages[0].file = join(outside, "v1", "index.html");
        writeFileSync(registryFile(w.home), JSON.stringify(registry));
      }]
    ]) {
      make();
      assert.deepEqual(await w.both("ArtifactComments", { action: "read", url: URL_1 }), DENY, what);
      assert.deepEqual(await w.both("Artifact", what === "a page outside her folder" ? { ...p, file_path: join(w.home, "Outside", "v1", "index.html"), files: undefined } : p), DENY, what);
      rmSync(registryFile(w.home), { force: true });
      writeFileSync(registryFile(w.home), kept);
    }
    rmSync(registryFile(w.home));
    assert.deepEqual(readRegistry(w.home), { pages: [] });
    assert.deepEqual(await w.both("Artifact", p), DENY, "no registry");
  });
});

describe("the narrow opening: what each lock does around it", () => {
  it("lets her chat Read the staged files first, as the Artifact tool asks, in both locks", async () => {
    const w = lockWorld();
    const { stage } = w.stage();
    for (const rel of ["index.html", ...FILES]) {
      assert.equal(guardDecision(w.call("Read", { file_path: join(stage, rel) }), { checkout: w.checkout, node: w.node, folder: w.folder }).decision, "pass", rel);
      assert.equal((await openDecision(w.call("Read", { file_path: join(stage, rel) }), w.ctx)).decision, "allow", rel);
    }
  });
  it("refuses the opening to a chat that holds a session's words, and asks today's guard while the lock is loosened", async () => {
    const w = lockWorld();
    w.stage();
    recordUrl(w.home, SLUG, URL_1);
    const p = publish(w);
    assert.deepEqual(await openDecision(w.call("Artifact", p), { ...w.ctx, held: true }), { decision: "deny", reason: HELD_REFUSED });
    assert.deepEqual(await openDecision(w.call("ArtifactComments", { action: "read", url: URL_1 }), { ...w.ctx, held: true }), { decision: "deny", reason: HELD_REFUSED });
    assert.deepEqual(await openDecision(w.call("Artifact", p), { ...w.ctx, held: true, loosened: true }), { decision: "deny", reason: LOCK_CHANGED });
    assert.equal((await openDecision(w.call("Artifact", p), { ...w.ctx, loosened: true })).decision, "allow");
    assert.deepEqual(await openDecision(w.call("Artifact", { action: "list" }), { ...w.ctx, loosened: true }), { decision: "deny", reason: LOCK_CHANGED });
  });
  it("leaves the open lock's settings with no deny rule for the two tools, and keeps ArtifactData's", () => {
    const w = lockWorld();
    const { deny } = openSettingsOf({ checkout: w.checkout, node: w.node, folder: w.folder, facts: w.facts }).permissions;
    for (const name of NARROW) assert.ok(!deny.includes(name), name);
    assert.ok(deny.includes("ArtifactData"));
  });
  it("does not take a Storyboards folder in her folder for a loosened strict lock", () => {
    const w = openWorld();
    worlds.push(w);
    const home = join(w.dir, "strict home");
    mkdirSync(home, { recursive: true });
    const folder = writeStudio(home, { checkout: w.checkout, node: "/opt/homebrew/bin/node" });
    const deps = { cwd: folder, env: {}, managedDir: join(w.dir, "managed"), managedPrefs: join(w.dir, "managed-preferences"), user: "sallie" };
    assert.deepEqual(lockLoosened({ home, checkout: w.checkout, deps }), []);
    storyboardAt(join(w.dir, "p2"));
    stagePage(home, folder, { from: join(w.dir, "p2", "storyboard"), slug: SLUG, kind: "storyboard", episode: ID, title: "x" });
    assert.ok(lstatSync(join(folder, STORYBOARDS, SLUG, "v1", "index.html")).isFile());
    assert.deepEqual(lockLoosened({ home, checkout: w.checkout, deps }), []);
  });
});

describe("staging a page", () => {
  it("copies only the files files.json names, each a regular file, and registers each one's size, identity and hash", () => {
    const w = lockWorld();
    writeFileSync(join(w.from, "notes.json"), "[]");
    writeFileSync(join(w.from, "frames", "f999.jpg"), "not named");
    const staged = w.stage();
    assert.ok(!existsSync(join(staged.stage, "notes.json")) && !existsSync(join(staged.stage, "frames", "f999.jpg")) && !existsSync(join(staged.stage, "files.json")));
    const page = pageOf(w.home, SLUG);
    assert.deepEqual(Object.keys(page).sort(), ["description", "episode", "file", "files", "icon", "id", "kind", "slug", "stage", "title", "url", "version"]);
    assert.equal(page.url, null);
    assert.deepEqual(page.files.map((f) => f.rel), ["index.html", ...FILES]);
    for (const f of page.files) {
      const at = lstatSync(join(staged.stage, f.rel), { bigint: true });
      assert.deepEqual([f.size, f.dev, f.ino], [Number(at.size), String(at.dev), String(at.ino)], f.rel);
      assert.match(f.sha256, /^[0-9a-f]{64}$/);
    }
    assert.equal(registryFile(w.home), join(w.home, "Library", "Application Support", "BRIMM Video", "storyboards.json"));
  });
  it("stages a font's licence text with its fonts, as every Reel Kit storyboard carries the brand's (4 December, RK7)", () => {
    const w = lockWorld();
    const files = [...FILES, "fonts/OFL-allison.txt", "fonts/OFL-josefin-sans.txt"];
    w.from = storyboardAt(join(w.dir, "with licences"), { files });
    const staged = w.stage();
    assert.deepEqual(pageOf(w.home, SLUG).files.map((f) => f.rel), ["index.html", ...[...files].sort()]);
    assert.equal(readFileSync(join(staged.stage, "fonts", "OFL-allison.txt"), "utf8"), "bytes of fonts/OFL-allison.txt");
    assert.ok(Object.keys(publishInput(pageOf(w.home, SLUG)).files).includes("fonts/OFL-josefin-sans.txt"));
  });
  it("refuses a name that climbs, is absolute, starts with a dot or is not a page's file, and a link or a folder in the source, and stages nothing", () => {
    const names = [["../x.jpg"], ["/etc/x.jpg"], ["frames/../../x.jpg"], [".claude/settings.json"], ["CLAUDE.md"], ["frames/.hidden.jpg"], ["a.jpg", "A.jpg"], ["frames"], ["x.html"], ["notes.json"], "not a list", [7]];
    for (const files of names) {
      const w = lockWorld();
      writeFileSync(join(w.from, "files.json"), JSON.stringify(files));
      assert.throws(() => w.stage(), undefined, JSON.stringify(files));
      assert.ok(!existsSync(join(w.folder, STORYBOARDS, SLUG, "v1")), JSON.stringify(files));
      assert.equal(pageOf(w.home, SLUG), null);
    }
    for (const [what, make] of [
      ["a named file that is a link", (w) => { rmSync(join(w.from, "frames", "f001.jpg")); writeFileSync(join(w.home, "secret.txt"), "x"); symlinkSync(join(w.home, "secret.txt"), join(w.from, "frames", "f001.jpg")); }],
      ["a folder on the way that is a link", (w) => { renameSync(join(w.from, "frames"), join(w.home, "frames")); symlinkSync(join(w.home, "frames"), join(w.from, "frames")); }],
      ["the page a link", (w) => { writeFileSync(join(w.home, "p.html"), "x"); rmSync(join(w.from, "index.html")); symlinkSync(join(w.home, "p.html"), join(w.from, "index.html")); }],
      ["the storyboard folder a link", (w) => { renameSync(w.from, join(w.home, "sb")); symlinkSync(join(w.home, "sb"), w.from); }],
      ["files.json a link", (w) => { writeFileSync(join(w.home, "f.json"), JSON.stringify(FILES)); rmSync(join(w.from, "files.json")); symlinkSync(join(w.home, "f.json"), join(w.from, "files.json")); }],
      ["a named file missing", (w) => rmSync(join(w.from, "frames", "f002.jpg"))],
      ["Storyboards a link out of her folder", (w) => { mkdirSync(join(w.home, "Elsewhere")); symlinkSync(join(w.home, "Elsewhere"), join(w.folder, STORYBOARDS)); }]
    ]) {
      const w = lockWorld();
      make(w);
      assert.throws(() => w.stage(), undefined, what);
      assert.equal(pageOf(w.home, SLUG), null, what);
      assert.ok(!existsSync(join(w.home, "Elsewhere", SLUG)), what);
    }
  });
});

describe("a page's URL", () => {
  it("records a page's URL once and never changes it", () => {
    const w = lockWorld();
    assert.equal(recordUrl(w.home, SLUG, URL_1), "none", "no page staged yet");
    w.stage();
    for (const bad of ["http://claude.ai/artifact/x", "https://claude.ai/artifact/", "https://claude.ai/artifact/a/b", "https://claude.ai.evil/artifact/x", "https://claude.ai/code/artifact/not-a-uuid", "https://claude.ai/chat/abc", " https://claude.ai/artifact/x", 7]) {
      assert.equal(recordUrl(w.home, SLUG, bad), "url", String(bad));
      assert.equal(isArtifactUrl(bad), false, String(bad));
    }
    assert.ok(isArtifactUrl(URL_1) && isArtifactUrl(URL_2) && isArtifactUrl(`${URL_1}/`));
    assert.equal(recordUrl(w.home, SLUG, OPS_PAGE, { refused: [OPS_PAGE] }), "kept");
    // Studio's own pages are never a storyboard's, whatever `refused` is given: the kept BRIMM Ops page, her guide, the By-Hand pages.
    assert.ok(STUDIO_PAGES.some((id) => OPS_PAGE.endsWith(`/${id}`)));
    for (const id of ["GCUQPLnSFWZe3VghyaKNtX", "Vu5JmADhftiEsPz4KYN4e4", "TmFpCY7GfR1KWw9hcftzrT", "VQVsatRKKwwYpzKW3GZPdA"]) {
      assert.ok(STUDIO_PAGES.includes(id), id);
      for (const url of [`https://claude.ai/artifact/${id}`, `https://claude.ai/artifact/${id}/`, `https://claude.ai/artifact/${id.toLowerCase()}`]) assert.equal(recordUrl(w.home, SLUG, url), "kept", url);
    }
    assert.equal(recordUrl(w.home, SLUG, `${URL_1}/`), "");
    assert.equal(pageOf(w.home, SLUG).url, URL_1);
    assert.equal(recordUrl(w.home, SLUG, URL_1), "same");
    assert.equal(recordUrl(w.home, SLUG, URL_2), "changed");
    assert.equal(pageOf(w.home, SLUG).url, URL_1);
    // A later version keeps it.
    writeFileSync(join(w.from, "frames", "f002.jpg"), "v2");
    w.stage();
    assert.equal(pageOf(w.home, SLUG).url, URL_1);
    // Another page may not take a URL already another's.
    storyboardAt(join(w.dir, "other"));
    stagePage(w.home, w.folder, { from: join(w.dir, "other", "storyboard"), slug: "3fa9c1-main-v1", kind: "storyboard", episode: ID, title: "x" });
    assert.equal(recordUrl(w.home, "3fa9c1-main-v1", URL_1), "other");
  });
});

// --- The URL, from the publish's own result (the PostToolUse hook) ---

/** The PostToolUse hook's input for an Artifact call `input`, its result holding `url` somewhere inside it. */
const posted = (input, given = {}) => ({
  session_id: SESSION, hook_event_name: "PostToolUse", tool_name: "Artifact", tool_input: input,
  tool_response: Object.hasOwn(given, "response") ? given.response : { content: [{ type: "text", text: `Published. Your page is at ${given.url} (private).` }], meta: { again: `${given.url}/` } }
});
const PUBLISHED_SH = fileURLToPath(new URL("../studio/published.sh", import.meta.url));
const OPENING = new URL("../storyboard-opening.js", import.meta.url).href;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Run `code` in a node of its own, with storyboard-opening.js as `m`: what it printed, once it ends. */
function runner(w, code) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", `import * as m from ${JSON.stringify(OPENING)};\n${code}`], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => (code === 0 ? done(out) : fail(new Error(err))));
  });
}

describe("the URL a storyboard's first publish gives, recorded by the hook", () => {
  it("records the URL the result of a publish of a staged page gives, the one artifact it names, however often", () => {
    const w = lockWorld();
    w.stage();
    assert.equal(recordPublished(w.home, posted(publish(w), { url: URL_1 }), { folder: w.folder }), "");
    assert.equal(pageOf(w.home, SLUG).url, URL_1);
    // Also a result that is only a string, or holds the URL deep in a list, with a slash after it.
    const v = lockWorld();
    v.stage();
    assert.equal(recordPublished(v.home, posted(publish(v), { response: [{ a: { b: [`see ${URL_2}/.`] } }] }), { folder: v.folder }), "");
    assert.equal(pageOf(v.home, SLUG).url, URL_2);
    const u = lockWorld();
    u.stage();
    assert.equal(recordPublished(u.home, posted({ ...publish(u), action: "publish" }, { response: URL_1 }), { folder: u.folder }), "");
    assert.equal(pageOf(u.home, SLUG).url, URL_1);
  });
  it("records nothing for a publish of anything else", () => {
    const w = lockWorld();
    w.stage();
    const p = publish(w);
    const { title, ...untitled } = p;
    for (const [what, input] of [
      ["another title", { ...p, title: "x" }], ["the title left out", untitled], ["the root form", { ...p, root: dirname(p.file_path), files: Object.fromEntries(Object.keys(p.files).map((r) => [r, r])) }],
      ["another file", { ...p, file_path: join(w.folder, "Pictures", "index.html") }], ["a url given", { ...p, url: URL_2 }], ["another action", { action: "open", url: URL_1 }], ["no input", undefined]
    ]) assert.equal(recordPublished(w.home, posted(input, { url: URL_1 }), { folder: w.folder }), "input", what);
    for (const [what, call] of [["another tool", { ...posted(p, { url: URL_1 }), tool_name: "ArtifactComments" }], ["another event", { ...posted(p, { url: URL_1 }), hook_event_name: "PreToolUse" }], ["not an object", "x"]]) {
      assert.equal(recordPublished(w.home, call, { folder: w.folder }), "input", what);
    }
    // Her folder must hold the page.
    assert.equal(recordPublished(w.home, posted(p, { url: URL_1 }), { folder: join(w.home, "Elsewhere") }), "input");
    assert.equal(pageOf(w.home, SLUG).url, null);
  });
  it("records nothing for a result with no URL of an artifact's shape, or one of Studio's own pages", () => {
    const w = lockWorld();
    w.stage();
    const p = publish(w);
    for (const response of [{}, "Published.", { url: "https://example.com/artifact/x" }, { url: "https://claude.ai/chat/abc" }, `${" ".repeat(70 * 1024)}${URL_1}`, null, 7]) {
      assert.equal(recordPublished(w.home, posted(p, { response }), { folder: w.folder }), "no url", JSON.stringify(response)?.slice(0, 60));
    }
    assert.equal(recordPublished(w.home, posted(p, { response: { text: OPS_PAGE } }), { folder: w.folder }), "kept");
    assert.equal(recordPublished(w.home, posted(p, { response: { text: "https://claude.ai/artifact/Vu5JmADhftiEsPz4KYN4e4" } }), { folder: w.folder }), "kept");
    assert.equal(pageOf(w.home, SLUG).url, null);
  });
  it("never changes a URL once recorded: a second publish's result is let go", () => {
    const w = lockWorld();
    w.stage();
    assert.equal(recordPublished(w.home, posted(publish(w), { url: URL_1 }), { folder: w.folder }), "");
    // The next publish names the URL (publishInput gives it now), so it is no first publish; and one without it is no longer the page's.
    assert.equal(recordPublished(w.home, posted(publish(w), { url: URL_2 }), { folder: w.folder }), "input");
    const { url, ...first } = publish(w);
    assert.equal(recordPublished(w.home, posted(first, { url: URL_2 }), { folder: w.folder }), "input");
    assert.equal(pageOf(w.home, SLUG).url, URL_1);
  });
  it("runs as Claude Code runs it, in exec form, never blocking, and logs what it let go", () => {
    const w = lockWorld();
    w.stage();
    const run = (input, node = process.execPath) => spawnSync("/bin/sh", [PUBLISHED_SH, node, w.folder], { input: typeof input === "string" ? input : JSON.stringify(input), encoding: "utf8" });
    for (const [input, node] of [["not json", process.execPath], [JSON.stringify(posted(publish(w), { response: {} })), process.execPath], [JSON.stringify(posted(publish(w), { url: URL_1 })), "/nonexistent/node"]]) {
      const ran = run(input, node);
      assert.deepEqual([ran.status, ran.stdout], [0, ""], input.slice(0, 40));
    }
    assert.equal(pageOf(w.home, SLUG).url, null);
    assert.match(readFileSync(join(w.home, "Library", "Application Support", "BRIMM Video", "storyboards.log"), "utf8"), /no url/);
    const ran = run(posted(publish(w), { url: URL_1 }));
    assert.deepEqual([ran.status, ran.stdout], [0, ""]);
    assert.equal(pageOf(w.home, SLUG).url, URL_1);
  });
  it("is in both locks' settings, after an Artifact call, and the open lock takes it as part of its shape", () => {
    const w = lockWorld();
    const hook = { matcher: "Artifact", hooks: [{ type: "command", command: "/bin/sh", args: [`${w.checkout}/tool/studio/published.sh`, w.node, w.folder] }] };
    assert.deepEqual(settingsOf({ checkout: w.checkout, node: w.node, folder: w.folder }).hooks.PostToolUse, [hook]);
    const open = openSettingsOf({ checkout: w.checkout, node: w.node, folder: w.folder, facts: w.facts });
    assert.deepEqual(open.hooks.PostToolUse.map((e) => e.matcher), ["AskUserQuestion", "Artifact"]);
    assert.deepEqual(open.hooks.PostToolUse[1], hook);
    const args = { checkout: w.checkout, folder: w.folder, lock: "open", facts: w.facts, node: w.node };
    assert.deepEqual(lockBroken(JSON.parse(JSON.stringify(open)), args), []);
    const without = JSON.parse(JSON.stringify(open));
    without.hooks.PostToolUse.pop();
    assert.deepEqual(lockBroken(without, args), ["published"]);
    const twice = JSON.parse(JSON.stringify(open));
    twice.hooks.PostToolUse.push(hook);
    assert.ok(lockBroken(twice, args).includes("other-hooks"));
    // The strict lock's check looks only at the guard: its folder without the hook is only out of date.
    const strict = settingsOf({ checkout: w.checkout, node: w.node, folder: w.folder });
    delete strict.hooks.PostToolUse;
    assert.deepEqual(lockBroken(strict, { checkout: w.checkout, folder: w.folder }), []);
  });
  it("loses neither a URL nor a staged version when the two write the registry at once, and waits for the registry's lock", () => {
    const w = lockWorld();
    w.stage();
    const lock = `${registryFile(w.home)}.lock`;
    // A lock a run that is gone left: taken over.
    writeFileSync(lock, JSON.stringify({ pid: 999999, at: 0 }));
    assert.equal(recordUrl(w.home, SLUG, URL_1), "");
    assert.ok(!existsSync(lock));
    // A lock a live run holds: the write waits, then gives up, changing nothing.
    const v = lockWorld();
    v.stage();
    writeFileSync(`${registryFile(v.home)}.lock`, JSON.stringify({ pid: process.pid, at: Date.now() }));
    assert.equal(recordUrl(v.home, SLUG, URL_1, { lockWaitMs: 200 }), "unread");
    assert.equal(pageOf(v.home, SLUG).url, null);
    rmSync(`${registryFile(v.home)}.lock`);
    // An empty lock is one being made (its holder has not written it yet): held while young, taken over once old.
    const y = lockWorld();
    y.stage();
    const empty = `${registryFile(y.home)}.lock`;
    writeFileSync(empty, "");
    assert.equal(recordUrl(y.home, SLUG, URL_1, { lockWaitMs: 100 }), "unread");
    utimesSync(empty, new Date(Date.now() - 60000), new Date(Date.now() - 60000));
    assert.equal(recordUrl(y.home, SLUG, URL_1), "");
  });
  it("stages under the registry's lock from the version it picks to the page it writes: a URL recorded meanwhile waits and is kept, and the same storyboard staged twice at once is one version", async () => {
    const x = lockWorld();
    x.stage();
    writeFileSync(join(x.from, "frames", "f001.jpg"), "v2");
    let child;
    const staged = stagePage(x.home, x.folder, { from: x.from, slug: SLUG, kind: "storyboard", episode: ID, title: "Know your costs: storyboard", beforeWrite: () => { child = runner(x, `console.log(m.recordUrl(${JSON.stringify(x.home)}, ${JSON.stringify(SLUG)}, ${JSON.stringify(URL_2)}, { lockWaitMs: 10000 }));`); pause(300); } });
    assert.equal(staged.version, 2);
    assert.equal((await child).trim(), "");
    assert.equal(pageOf(x.home, SLUG).url, URL_2);
    assert.equal(pageOf(x.home, SLUG).version, 2);
    // Two stagings of one new storyboard at once: the second finds the first's and stages nothing new.
    const z = lockWorld();
    const stageIt = `const s = m.stagePage(${JSON.stringify(z.home)}, ${JSON.stringify(z.folder)}, { from: ${JSON.stringify(z.from)}, slug: ${JSON.stringify(SLUG)}, kind: "storyboard", episode: "e", title: "t", beforeWrite: () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300) }); console.log(s.stage);`;
    const both = await Promise.all([runner(z, stageIt), runner(z, stageIt)]);
    assert.equal(both[0].trim(), both[1].trim());
    assert.ok(!existsSync(join(realOf(z.folder), STORYBOARDS, SLUG, "v2")));
    assert.equal(pageOf(z.home, SLUG).version, 1);
  });
  it("records nothing when the result names two artifacts, even one her chat put in the title, or is larger than it looks through", () => {
    const w = lockWorld();
    w.stage();
    const p = publish(w);
    for (const response of [
      { content: [{ text: "https://claude.ai/artifact/AnotherOfHers" }, { text: `Published at ${URL_1}` }] },
      { input: { title: `see ${URL_2}` }, url: URL_1 },
      [URL_1, `${URL_1}/`, URL_2],
      { text: `${URL_1} ${"x".repeat(70 * 1024)}` }
    ]) assert.equal(recordPublished(w.home, posted(p, { response }), { folder: w.folder }), "no url", JSON.stringify(response).slice(0, 80));
    assert.equal(pageOf(w.home, SLUG).url, null);
  });
  it("never stages a title that names a link: the page is called Storyboard", async () => {
    for (const title of ["https://claude.ai/artifact/AnotherOfHers", "see claude.ai/artifact/x", "Costs: ftp://x", "CLAUDE.AI pricing"]) {
      const w = lockWorld();
      w.stage({ title });
      assert.equal(pageOf(w.home, SLUG).title, "Storyboard", title);
      assert.equal(publish(w).title, "Storyboard", title);
    }
    const w = lockWorld();
    w.stage({ title: "Know your costs: storyboard" });
    assert.equal(pageOf(w.home, SLUG).title, "Know your costs: storyboard");
  });
});

// --- After a restart ---

// macOS gives a volume its device number when it mounts it, so a staged file can report another number after a restart than the
// registry holds for it, though nothing of the file has changed (tests/restarted.js: measured on the Mac Studio, 25 Dec 2026). A
// restart alone must never make a staged page count as changed.
describe("a staged page after the Mac restarts: its disk has another device number, and nothing of the page has changed", () => {
  it("is still as staged, whatever number the registry holds for each file: shown, published in both locks, and never staged as a new version", async () => {
    for (const each of [false, true]) {
      const w = lockWorld();
      const first = w.stage();
      const kept = afterRestart(w.home, { each });
      // The registry as the restart left it: every file recorded on another number than it reports now, and in every other way as it is.
      const page = pageOf(w.home, SLUG);
      assert.deepEqual(page.files.map((f) => f.rel), ["index.html", ...FILES]);
      for (const f of page.files) {
        const at = lstatSync(join(first.stage, f.rel), { bigint: true });
        assert.notEqual(f.dev, String(at.dev), f.rel);
        assert.deepEqual([f.size, f.ino], [Number(at.size), String(at.ino)], f.rel);
      }
      assert.equal(new Set(page.files.map((f) => f.dev)).size, each ? page.files.length : 1);
      assert.equal(stagedPage(w.home, w.folder, SLUG)?.file, first.file, "still as staged");
      const input = publish(w);
      assert.deepEqual(await w.both("Artifact", input), ALLOW, "its first publish, as it was printed before the restart");
      // Shown again: the version staged before the restart is still the page's, nothing new is staged, and the registry is not written.
      const again = w.stage();
      assert.deepEqual([again.stage, again.file, again.version, again.reused], [first.stage, first.file, 1, true]);
      assert.deepEqual(readdirSync(join(realOf(w.folder), STORYBOARDS, SLUG)), ["v1"]);
      assert.equal(readFileSync(registryFile(w.home), "utf8"), kept, "a registry from before is read as it is, and is not written again");
      // Its URL, from its first publish's own result, and a later publish to it in each of its forms.
      assert.equal(recordPublished(w.home, posted(input, { url: URL_1 }), { folder: w.folder }), "");
      const later = publish(w);
      assert.equal(later.url, URL_1);
      const { title, description, icon, files, capabilities, ...bare } = later;
      for (const form of [later, bare, { ...later, root: first.stage, files: Object.fromEntries(FILES.map((rel) => [rel, rel])) }]) assert.deepEqual(await w.both("Artifact", form), ALLOW, JSON.stringify(form));
      assert.deepEqual([w.stage().reused, readdirSync(join(realOf(w.folder), STORYBOARDS, SLUG))], [true, ["v1"]], "and still the one version once it has its URL");
    }
  });

  it("is still refused once anything of it has changed: a byte, its size, another file in a file's place, a link, a file gone", async () => {
    const frame = (stage) => join(stage, "frames", "f002.jpg");
    /** What of the file at `path`, links followed, is still as the registry holds it for `rel`: its inode, its size, its bytes. */
    const asRecorded = (w, path, rel) => {
      const f = pageOf(w.home, SLUG).files.find((x) => x.rel === rel);
      const at = statSync(path, { bigint: true });
      return { ino: String(at.ino) === f.ino, size: Number(at.size) === f.size, bytes: createHash("sha256").update(readFileSync(path)).digest("hex") === f.sha256 };
    };
    // Each change, and what it leaves as the registry holds it: so that each refusal is for the one thing changed.
    const cases = [
      ["a byte of a file changed, its size kept", (stage) => writeFileSync(frame(stage), "bytes of frames/f00X.jpg"), { ino: true, size: true, bytes: false }],
      ["a file a byte longer", (stage) => appendFileSync(frame(stage), "x"), { ino: true, size: false, bytes: false }],
      // The old file is kept elsewhere, so that the one put in its place is another file: on Linux a freed inode is given again at once.
      ["another file in a file's place, with its bytes", (stage, w) => { renameSync(frame(stage), join(w.home, "old-f002.jpg")); writeFileSync(frame(stage), "bytes of frames/f002.jpg"); }, { ino: false, size: true, bytes: true }],
      ["a link in a file's place, to the file itself", (stage, w) => { renameSync(frame(stage), join(w.home, "old-f002.jpg")); symlinkSync(join(w.home, "old-f002.jpg"), frame(stage)); }, { ino: true, size: true, bytes: true }],
      ["a folder on the way made a link, to the folder itself", (stage, w) => { renameSync(join(stage, "frames"), join(w.home, "frames")); symlinkSync(join(w.home, "frames"), join(stage, "frames")); }, { ino: true, size: true, bytes: true }],
      ["the stage made a link, to the stage itself", (stage, w) => { renameSync(stage, join(w.home, "v1")); symlinkSync(join(w.home, "v1"), stage); }, { ino: true, size: true, bytes: true }],
      ["a file gone", (stage) => rmSync(frame(stage)), null]
    ];
    // A page with no URL yet is held by the first publish's rule, one with a URL by the later publish's: both look at every file.
    for (const url of [null, URL_1]) {
      for (const [what, change, left] of cases) {
        const w = lockWorld();
        const { stage } = w.stage();
        if (url) assert.equal(recordUrl(w.home, SLUG, url), "");
        afterRestart(w.home);
        const p = publish(w);
        assert.deepEqual(await w.both("Artifact", p), ALLOW, `${what}: as staged, before`);
        assert.notEqual(stagedPage(w.home, w.folder, SLUG), null, `${what}: as staged, before`);
        change(stage, w);
        if (left) assert.deepEqual(asRecorded(w, frame(stage), "frames/f002.jpg"), left, what);
        assert.deepEqual(await w.both("Artifact", p), DENY, what);
        assert.equal(stagedPage(w.home, w.folder, SLUG), null, what);
        // Shown again, it is staged anew, as the next version of the same page.
        const again = w.stage();
        assert.deepEqual([again.version, again.reused, pageOf(w.home, SLUG).url], [2, false, url], what);
      }
    }
  });

  it("is still refused when the file read is not on the device it was looked at on, though its inode, size and bytes are the record's", async () => {
    // What a device number is still for: within one look, the file opened must be the very file looked at, and both are asked in the
    // same moment. A folder that leads to another volume by the time the file is opened (no test can mount one) gives a file on
    // another device, which may hold the recorded inode number: the open file says so here.
    for (const restarted of [false, true]) {
      const w = lockWorld();
      const { stage } = w.stage();
      if (restarted) afterRestart(w.home);
      const p = publish(w);
      assert.deepEqual(await w.both("Artifact", p), ALLOW, String(restarted));
      const frame = join(stage, "frames", "f002.jpg");
      const real = { openSync: fs.openSync, fstatSync: fs.fstatSync, closeSync: fs.closeSync };
      const opened = new Set();
      let told = 0;
      fs.openSync = (path, ...rest) => {
        const fd = real.openSync(path, ...rest);
        if (path === frame) opened.add(fd);
        return fd;
      };
      fs.fstatSync = (fd, ...rest) => {
        const seen = real.fstatSync(fd, ...rest);
        if (opened.has(fd)) {
          told++;
          seen.dev += typeof seen.dev === "bigint" ? 1n : 1;
        }
        return seen;
      };
      fs.closeSync = (fd) => {
        opened.delete(fd);
        return real.closeSync(fd);
      };
      syncBuiltinESMExports();
      try {
        assert.deepEqual(await w.both("Artifact", p), DENY, String(restarted));
        assert.equal(stagedPage(w.home, w.folder, SLUG), null, String(restarted));
        assert.equal(w.stage().reused, false, String(restarted));
      } finally {
        Object.assign(fs, real);
        syncBuiltinESMExports();
      }
      assert.ok(told >= 4, "the open file was asked what it is at each look");
    }
  });
});

// --- Her words: reelkit storyboard ---

const done = [];
after(() => {
  for (const t of done) t.done();
});
const NAME_2 = "Pricing- what to charge- reel 2 3fa9c1 Reel Kit v1";
/** Nothing she reads holds a path, a flag or the name of a command; the lines for Claude are marked as such. */
const PLAIN = /\/|--|\bnpx\b|\bnode\b|edit\.js|reelkit|\.json\b/;
const FOR_CLAUDE = "For Claude: ";

/** The made-up episode with a Reel Kit edit of Reel 2 at its storyboard, and Reel Kit's kit and Python on this Mac: Python a small script
    that runs the stand-in of Reel Kit's scripts, `scenario` baked in. */
function edited({ state = "storyboard", scenario = "", record = {} } = {}) {
  const project = entryOf({ key: "reel 2", name: NAME_2, mode: "lofi", version: 1, at: "2026-11-23T10:00:00-06:00", machine: "Mac Studio", fromSuggestion: 2, from: { file: "Pricing talk.mp4", bytes: 13, modified: "2026-10-14T09:00:00-05:00" }, workingCopy: { bytes: 11, seconds: 7.907, fps: 30 } });
  const { t, found } = episode({ ...RAW, answer: { ...ANSWERED, seen: "wide, 0:23, no retakes" }, version: 4, app: { toolchain: "0.8.208", projects: [project] }, ...record });
  done.push(t);
  mkdirSync(join(kitDir(t.home), "pipeline"), { recursive: true });
  writeFileSync(join(kitDir(t.home), "pipeline", "new.py"), "# made up\n");
  mkdirSync(join(kitDir(t.home), "storyboard"), { recursive: true });
  writeFileSync(join(kitDir(t.home), "storyboard", "serve.py"), "# made up\n");
  mkdirSync(dirname(venvPython(t.home)), { recursive: true });
  const log = join(t.dir, "reel-kit.log");
  writeFileSync(venvPython(t.home), `#!/bin/sh\nREEL_KIT_STANDIN='${scenario}' REEL_KIT_STANDIN_LOG='${log}' exec '${process.execPath}' '${STAND_IN}' "$@"\n`);
  chmodSync(venvPython(t.home), 0o755);
  markReady(t.home);
  const dir = join(episodeWork(t.home, FOLDER), NAME_2);
  storyboardAt(dir);
  writeState(dir, { slug: SLUG, key: "reel 2", mode: "lofi", version: 1, title: "Know your costs", name: NAME_2, state, step: "storyboard" });
  mkdirSync(studioFolder(t.home), { recursive: true });
  // A process runs while it can be signalled: this one, and the local page's stand-in.
  t.ctx.deps.alive = (pid) => running(pid);
  const opened = [];
  // The local page is started through Studio's sandbox: a stand-in for it here, which writes each run down (its words and its profile).
  const sandboxLog = join(t.home, "sandbox-exec.log");
  const sandboxRuns = () => (existsSync(sandboxLog) ? readFileSync(sandboxLog, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);
  // This Mac last started a day ago, as far as these tests go (never `sysctl` itself): every record they write is newer.
  return { t, found, dir, log, opened, sandboxRuns, reelKit: { open: (url) => opened.push(url), serveWaitMs: 5000, sandboxExec: standInSandbox(t.home), bootedAt: () => Date.now() - 24 * 3600 * 1000 } };
}
async function reelkit(w, words) {
  const said = [];
  const code = await editMain(["reelkit", ...words], { ...w.t.ctx.deps, reelKit: w.reelKit, say: (line) => said.push(line) });
  return { code, said };
}
const hers = (said) => said.filter((line) => !line.startsWith(FOR_CLAUDE));
const publishOf = (said) => JSON.parse(said.find((line) => line.startsWith(`${FOR_CLAUDE}publish`)).replace(/^[^{]*/, ""));

describe("reelkit storyboard in her chat in the Mac app: it opens beside the chat (L5, part 3)", () => {
  const CHAT = "0b0f4a3e-6c55-4d3a-9a4e-0c3f6d1a2b4c";
  const APP = { BRIMM_STUDIO_CHAT: "1", CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: CHAT };
  const ask = async (w, env, more = {}) => {
    const said = [];
    const code = await editMain(["reelkit", "storyboard", FOLDER, SLUG], { ...w.t.ctx.deps, env, reelKit: w.reelKit, say: (line) => said.push(line), ...more });
    return { code, said };
  };

  it("says it is open, prints nothing to publish, and holds the Mac from being quiet as before", async (t) => {
    const { shownNoteFile } = await import("../busy.js");
    const w = edited();
    standInWindow(t, w.t.home);
    const r = await ask(w, APP);
    assert.deepEqual([r.said, r.code], [[`The storyboard of Reel 2 (lo-fi, version 1) is open beside this chat. Tell me the beat and what to change, or say "go" when it's right.`], 0]);
    assert.deepEqual(readShow(w.t.home), { at: w.t.now(), chat: CHAT, page: SLUG });
    assert.ok(existsSync(shownNoteFile(w.t.home)));
  });

  it("does today's in the old chat", async () => {
    const w = edited();
    const r = await ask(w, { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: CHAT });
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.deepEqual(hers(r.said), [STORYBOARD_SAY.first("Reel 2 (lo-fi, version 1)")]);
    assert.equal(publishOf(r.said).file_path, pageOf(w.t.home, SLUG).file);
    assert.equal(readShow(w.t.home), null);
  });

  it("says it is open only when the window says it shows it", async (t) => {
    for (const shown of [false, null]) {
      const w = edited();
      if (shown !== null) standInWindow(t, w.t.home, { shown });
      const r = await ask(w, APP, { pageLimit: 100 });
      assert.deepEqual([r.code, r.said], [1, [`This page couldn't be shown. Say "open it in my browser".`]], String(shown));
    }
  });

  // A page of a session's video would show its words: none is ever asked for, so the pane's title names no more than a session's
  // label could. The gate refuses every reelkit command of a session, cleared or not.
  it("shows no page of a session's video: its storyboard is refused and nothing is asked of the window", async (t) => {
    for (const cleared of [null, CLEARED]) {
      const w = edited({ record: { kind: "session", answer: { ...ANSWERED, private: "yes" }, label: "Session, 2026-10-20", session: { ...SESSION_MARK, cleared } } });
      standInWindow(t, w.t.home);
      const r = await ask(w, APP, { pageLimit: 100 });
      assert.deepEqual([r.code, r.said], [1, [NOT_FOR_SESSION]], String(cleared));
      assert.equal(readShow(w.t.home), null);
      assert.equal(existsSync(join(studioFolder(w.t.home), STORYBOARDS)), false, "nothing staged");
    }
  });

  it("says the storyboard can't be shown where the chat's id can't be told", async () => {
    const w = edited();
    const r = await ask(w, { BRIMM_STUDIO_CHAT: "1" });
    assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.unread]]);
    assert.equal(readShow(w.t.home), null);
  });
});

describe("reelkit storyboard", () => {
  it("stages the newest storyboard and prints, for her chat, the exact publish to make; then its URL is recorded once and later versions go to it", async () => {
    const w = edited();
    const r = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.equal(r.code, 0, r.said.join("\n"));
    const input = publishOf(r.said);
    assert.deepEqual(input, publishInput(pageOf(w.t.home, SLUG)));
    assert.equal(r.said.filter((line) => line.startsWith(FOR_CLAUDE)).join("\n"), publishLine(pageOf(w.t.home, SLUG)), "the one publish line every staged page is printed with");
    assert.equal(input.file_path, join(realOf(studioFolder(w.t.home)), STORYBOARDS, SLUG, "v1", "index.html"));
    assert.equal(input.url, undefined);
    assert.deepEqual(input.capabilities, CAPABILITIES);
    assert.deepEqual(hers(r.said), [STORYBOARD_SAY.first("Reel 2 (lo-fi, version 1)")]);
    for (const line of hers(r.said)) assert.doesNotMatch(line, PLAIN, line);
    assert.ok(!r.said.some((line) => line.includes("published")), "no word for her chat to record the link: the hook does");
    // Both locks let that very publish through.
    const strict = guardDecision({ tool_name: "Artifact", tool_input: input }, { checkout: "/checkout", node: "/opt/homebrew/bin/node", folder: studioFolder(w.t.home) });
    assert.equal(strict.decision, "allow");

    // The first URL, recorded by the hook from the publish's own result; her chat has no word for it any more.
    assert.equal(recordPublished(w.t.home, posted(input, { url: URL_1 }), { folder: studioFolder(w.t.home) }), "");
    assert.equal(recordPublished(w.t.home, posted(input, { url: URL_2 }), { folder: studioFolder(w.t.home) }), "input", "the page has its URL: no first publish");
    assert.equal(pageOf(w.t.home, SLUG).url, URL_1);
    const gone = await reelkit(w, ["published", FOLDER, SLUG, URL_1]);
    assert.deepEqual([gone.code, gone.said], [2, [HELP]]);

    // The next version: staged as v2, published to the same URL.
    writeFileSync(join(w.dir, "storyboard", "frames", "f001.jpg"), "v2's frame");
    const again = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.equal(again.code, 0, again.said.join("\n"));
    const second = publishOf(again.said);
    assert.equal(second.url, URL_1);
    assert.equal(second.file_path, join(realOf(studioFolder(w.t.home)), STORYBOARDS, SLUG, "v2", "index.html"));
    assert.deepEqual(hers(again.said), [STORYBOARD_SAY.again("Reel 2 (lo-fi, version 1)")]);
    assert.ok(!again.said.some((line) => line.includes("published")));
  });
  it("stages nothing new after a restart, when the disk has another device number: the version staged before, printed again, to its same page", async () => {
    const w = edited();
    const first = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.equal(first.code, 0, first.said.join("\n"));
    const input = publishOf(first.said);
    assert.equal(recordPublished(w.t.home, posted(input, { url: URL_1 }), { folder: studioFolder(w.t.home) }), "");
    afterRestart(w.t.home);
    const again = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.equal(again.code, 0, again.said.join("\n"));
    assert.deepEqual(publishOf(again.said), { ...input, url: URL_1 }, "the version staged before the restart, to the page's own URL");
    assert.deepEqual(readdirSync(join(realOf(studioFolder(w.t.home)), STORYBOARDS, SLUG)), ["v1"], "no new version's folder");
    assert.deepEqual(hers(again.said), [STORYBOARD_SAY.again("Reel 2 (lo-fi, version 1)")]);
    assert.equal(guardDecision({ tool_name: "Artifact", tool_input: publishOf(again.said) }, { checkout: "/checkout", node: "/opt/homebrew/bin/node", folder: studioFolder(w.t.home) }).decision, "allow");
  });
  it("shows no storyboard while the edit is being made, and none of an edit it does not know", async () => {
    const w = edited({ state: "working" });
    writeState(w.dir, { slug: SLUG, key: "reel 2", mode: "lofi", version: 1, title: "Know your costs", name: NAME_2, state: "working", step: "build", pid: process.pid });
    let r = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.deepEqual([r.code, r.said], [1, [EDIT_SAY.busy]]);
    assert.equal(pageOf(w.t.home, SLUG), null);
    r = await reelkit(w, ["storyboard", FOLDER, "3fa9c1-reel-9-v1"]);
    assert.deepEqual([r.code, r.said], [1, [EDIT_SAY.noSuchEdit]]);
    r = await reelkit(w, ["storyboard", FOLDER]);
    assert.deepEqual([r.code, r.said], [2, [HELP]]);
  });
  it("gives the page no title her chat wrote a link into", async () => {
    const w = edited();
    writeState(w.dir, { slug: SLUG, key: "reel 2", mode: "lofi", version: 1, title: "https://claude.ai/artifact/AnotherOfHers", name: NAME_2, state: "storyboard", step: "storyboard" });
    const r = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.equal(publishOf(r.said).title, "Storyboard");
    assert.ok(!r.said.some((line) => line.includes("AnotherOfHers")));
  });
  it("says so in one line when the storyboard can't be made ready, and stages nothing", async () => {
    const w = edited();
    writeFileSync(join(w.dir, "storyboard", "files.json"), JSON.stringify(["../../secret.txt"]));
    const r = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.notStaged]]);
    assert.equal(pageOf(w.t.home, SLUG), null);
  });
  it("stages nothing of another folder when a folder or a link is put at the project's path between the going in and the staging", async () => {
    // The project is in the worker's write root, so a process an edit left could move it away and put another folder, or a link to one,
    // at its path. `reelkit storyboard` goes into the project and takes where it is; staging then reads the storyboard by that path.
    // Right after the path is taken, the swap: another project of hers, with a storyboard of its own, is put there.
    for (const put of ["folder", "link"]) {
      const w = edited();
      const other = join(dirname(w.dir), `Another project of hers, as a ${put}`);
      storyboardAt(other, { page: "<!doctype html><title>NOT THIS EDIT</title>" });
      const dirAt = realpathSync.native(w.dir);
      let swapped = false;
      const native = realpathSync.native;
      realpathSync.native = (path, ...rest) => {
        const at = native(path, ...rest);
        if (path === "." && at === dirAt && !swapped) {
          swapped = true;
          renameSync(w.dir, `${w.dir} away`);
          if (put === "folder") renameSync(other, w.dir);
          else symlinkSync(other, w.dir);
        }
        return at;
      };
      let r;
      try {
        r = await reelkit(w, ["storyboard", FOLDER, SLUG]);
      } finally {
        realpathSync.native = native;
      }
      assert.ok(swapped, `${put}: the swap was made inside the pin, after the path was taken`);
      assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.notStaged]], put);
      assert.equal(pageOf(w.t.home, SLUG), null, `${put}: nothing staged`);
      // The project itself, put back, is staged as itself.
      rmSync(w.dir, { recursive: true, force: true });
      renameSync(`${w.dir} away`, w.dir);
      const again = await reelkit(w, ["storyboard", FOLDER, SLUG]);
      assert.equal(again.code, 0, again.said.join("\n"));
      assert.doesNotMatch(readFileSync(join(pageOf(w.t.home, SLUG).stage, "index.html"), "utf8"), /NOT THIS EDIT/, put);
    }
  });
  it("serves the local page on 127.0.0.1 only, and its go reads as a go", async () => {
    const w = edited({ scenario: "go" });
    const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    assert.equal(r.code, 0, r.said.join("\n"));
    assert.deepEqual(r.said, [STORYBOARD_SAY.local, STORYBOARD_SAY.localHow]);
    assert.equal(STORYBOARD_SAY.local, "Your storyboard is open on this Mac.");
    for (const line of r.said) assert.doesNotMatch(line, PLAIN, line);
    assert.deepEqual(w.opened, ["http://127.0.0.1:8765/"]);
    const runs = readFileSync(w.log, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    // It is handed the storyboard folder's own real path, never the project.
    const sb = realpathSync(join(w.dir, "storyboard"));
    // Reel Kit's serve.py runs behind Studio's guard (tool/reel-kit/serve-guard.py), which the page's Python runs first, from this checkout.
    assert.deepEqual(runs.map((run) => [run.script, run.folder, run.args, run.isolated, run.guard]), [["serve.py", "storyboard", [sb, "--port", "8765"], true, GUARD]]);
    assert.equal(runs[0].env.HF_HUB_OFFLINE, "1");
    // It runs under Studio's own sandbox, never bare: the page's Python follows links, and the page it serves is the worker's making.
    const [ran] = w.sandboxRuns();
    const profileFile = join(w.t.home, "Library", "Application Support", "BRIMM Video", "storyboard-local.sb");
    assert.deepEqual(ran.args, ["-f", profileFile, venvPython(w.t.home), "-I", GUARD, join(kitDir(w.t.home), "storyboard", "serve.py"), sb, "--port", "8765"]);
    assert.ok(ran.profile.includes(`(allow file-read* (literal "${GUARD}")`), "it reads the guard, by itself");
    assert.ok(ran.profile.startsWith("(version 1)\n(deny default)\n"), "nothing is allowed that the profile does not name");
    assert.ok(ran.profile.includes(`(subpath "${sb}")`), "it reads the storyboard folder, by its real path");
    assert.ok(ran.profile.includes(`(allow file-write* (literal "${sb}/notes.json")`), "and writes its notes file alone");
    assert.ok(!ran.profile.includes(`(subpath "${realpathSync(w.dir)}")`), "not the project");
    assert.deepEqual(ran.profile.split("\n").filter((line) => /network/.test(line)), [
      "(deny network*)", '(allow network-bind (local ip "localhost:8765"))', '(allow network-inbound (local ip "localhost:8765"))'
    ], "its own port on this Mac, and no way out");
    // Its "Looks good: render it" lands in Reel Kit's notes file as a go: no change for revise, and status says to say go.
    await waitFor(() => (readNotes(w.dir) ?? []).some((n) => n.beat === "all" && n.text === "go"));
    const revise = await reelkit(w, ["revise", FOLDER, SLUG]);
    assert.deepEqual([revise.code, revise.said], [1, [EDIT_SAY.noNotes]]);
    const status = await reelkit(w, ["status", FOLDER]);
    assert.deepEqual(status.said, [`Reel 2 (lo-fi, version 1): ${EDIT_SAY.pageGo}`, `${FOR_CLAUDE}${SLUG}`]);
    // One local page at a time: a second start stops the first.
    const first = JSON.parse(readFileSync(join(w.t.home, "Library", "Application Support", "BRIMM Video", "storyboard-local.json"), "utf8")).pid;
    const again = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    assert.equal(again.code, 0, again.said.join("\n"));
    const second = JSON.parse(readFileSync(join(w.t.home, "Library", "Application Support", "BRIMM Video", "storyboard-local.json"), "utf8")).pid;
    assert.notEqual(first, second);
    await waitFor(() => !running(first));
    endGroup(second);
  });
  it("serves no local page of a storyboard that is a link, or whose notes file is not a plain file", async () => {
    const w = edited();
    const elsewhere = join(w.t.dir, "elsewhere");
    cpSync(join(w.dir, "storyboard"), elsewhere, { recursive: true });
    rmSync(join(w.dir, "storyboard"), { recursive: true });
    symlinkSync(elsewhere, join(w.dir, "storyboard"));
    let r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.localFailed]]);
    rmSync(join(w.dir, "storyboard"));
    cpSync(elsewhere, join(w.dir, "storyboard"), { recursive: true });
    rmSync(notesFile(w.dir), { force: true });
    mkdirSync(notesFile(w.dir));
    r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.localFailed]]);
    rmSync(notesFile(w.dir), { recursive: true });
    symlinkSync(join(elsewhere, "index.html"), notesFile(w.dir));
    r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.localFailed]]);
    assert.ok(!existsSync(w.log), "serve.py never ran");
    assert.deepEqual(w.opened, []);
  });
  it("serves no local page when anything in the storyboard is a link, a file with a second name, or no file or folder at all", async () => {
    const secret = (w) => {
      const file = join(w.t.dir, "outside", "a key");
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, "hers, outside the project\n");
      return file;
    };
    const plants = [
      ["a link to a file outside", (w, sb) => symlinkSync(secret(w), join(sb, "k"))],
      ["a link to a folder outside", (w, sb) => symlinkSync(dirname(secret(w)), join(sb, "h"))],
      ["a link in a folder of the page's own", (w, sb) => symlinkSync(secret(w), join(sb, "frames", "k.jpg"))],
      ["a file that is another name of a file outside", (w, sb) => linkSync(secret(w), join(sb, "k.txt"))],
      ["a pipe", (w, sb) => assert.equal(spawnSync("/usr/bin/mkfifo", [join(sb, "pipe")]).status, 0)]
    ];
    for (const [what, plant] of plants) {
      const w = edited();
      plant(w, join(w.dir, "storyboard"));
      const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
      assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.localFailed]], what);
      assert.ok(!existsSync(w.log), `${what}: serve.py never ran`);
      assert.deepEqual(w.sandboxRuns(), [], `${what}: nothing was started`);
      assert.deepEqual(w.opened, [], what);
    }
  });

  it("never gives the page another folder to read: a storyboard swapped for a link just after it was looked at is refused", async () => {
    const w = edited();
    // Another folder of hers that would pass every look by itself: plain files only.
    const other = join(w.t.dir, "Her other folder");
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, "index.html"), "<!doctype html><title>hers</title>");
    writeFileSync(join(other, "private.txt"), "hers\n");
    // Right after the storyboard folder is looked at (by its whole path, or by its own name from inside the project), it is moved
    // away and a link to that other folder is put at its path: the swap a worker's left-over process would time.
    const sb = join(w.dir, "storyboard");
    const real = fs.lstatSync;
    let swapped = false;
    fs.lstatSync = (path, ...rest) => {
      const at = real(path, ...rest);
      const here = path === sb || (path === "storyboard" && realpathSync(process.cwd()) === realpathSync(w.dir));
      if (!swapped && here) {
        swapped = true;
        renameSync(sb, `${sb} away`);
        symlinkSync(other, sb);
      }
      return at;
    };
    syncBuiltinESMExports();
    let r;
    try {
      r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    } finally {
      fs.lstatSync = real;
      syncBuiltinESMExports();
    }
    assert.ok(swapped, "the swap was made");
    assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.localFailed]]);
    assert.deepEqual(w.sandboxRuns(), [], "nothing was started");
    const profileFile = join(w.t.home, "Library", "Application Support", "BRIMM Video", "storyboard-local.sb");
    assert.ok(!existsSync(profileFile) || !readFileSync(profileFile, "utf8").includes("Her other folder"), "no profile names the other folder");
    assert.deepEqual(w.opened, []);
  });

  it("stops the edit's local page at go and at revise", async () => {
    for (const ask of ["go", "revise"]) {
      const w = edited();
      if (ask === "revise") writeFileSync(notesFile(w.dir), JSON.stringify([...(readNotes(w.dir) ?? []), { beat: "p01", text: "Shorter.", at: "2026-11-23T10:05:00-06:00" }]));
      const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
      assert.equal(r.code, 0, r.said.join("\n"));
      const pid = JSON.parse(readFileSync(join(w.t.home, "Library", "Application Support", "BRIMM Video", "storyboard-local.json"), "utf8")).pid;
      assert.ok(running(pid));
      const asked = await reelkit(w, [ask, FOLDER, SLUG]);
      assert.equal(asked.code, 0, asked.said.join("\n"));
      await waitFor(() => !running(pid));
    }
  });
  /** The processes now whose command names this made-up home's serve.py: the stand-in sandbox-exec and the page it started. */
  const pagesOf = (w) => {
    const serve = join(kitDir(w.t.home), "storyboard", "serve.py");
    const listed = spawnSync("/bin/ps", ["-A", "-o", "pid=,command="], { encoding: "utf8" });
    assert.equal(listed.status, 0, listed.stderr);
    return listed.stdout.split("\n").filter((line) => line.includes(serve)).map((line) => Number(line.trim().split(/\s+/)[0]));
  };
  const recordOf = (w) => join(w.t.home, "Library", "Application Support", "BRIMM Video", "storyboard-local.json");
  const withChange = (w) => writeFileSync(notesFile(w.dir), JSON.stringify([...(readNotes(w.dir) ?? []), { beat: "p01", text: "Shorter.", at: "2026-11-23T10:05:00-06:00" }]));
  const endGroup = (pid) => {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // gone already
    }
  };

  it("kills a local page that does not stop when it is asked, and only then starts go's or revise's job (the third list's R6)", async () => {
    for (const ask of ["go", "revise"]) {
      const w = edited({ scenario: "stubborn" });
      w.reelKit.pageGraceMs = 300;
      if (ask === "revise") withChange(w);
      const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
      assert.equal(r.code, 0, r.said.join("\n"));
      const pid = JSON.parse(readFileSync(recordOf(w), "utf8")).pid;
      try {
        await waitFor(() => pagesOf(w).length === 2);
        // What is left of the page at the very moment the job is started.
        const atStart = [];
        w.t.ctx.deps.start = () => {
          atStart.push(pagesOf(w));
          return 4242;
        };
        const asked = await reelkit(w, [ask, FOLDER, SLUG]);
        assert.equal(asked.code, 0, asked.said.join("\n"));
        assert.deepEqual(atStart, [[]], `${ask}: one job, started with nothing of the page left`);
      } finally {
        endGroup(pid);
      }
    }
  });

  it("starts no job at go or revise while the edit's local page is still up, or can't be told from another process: says so in her words", async () => {
    assert.doesNotMatch(EDIT_SAY.pageStillUp, PLAIN);
    for (const ask of ["go", "revise"]) {
      for (const how of ["no start in its record", "its start unread now", "its record unread", "signals that end nothing"]) {
        const w = edited();
        if (ask === "revise") withChange(w);
        const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
        assert.equal(r.code, 0, r.said.join("\n"));
        const kept = JSON.parse(readFileSync(recordOf(w), "utf8"));
        try {
          if (how === "no start in its record") writeFileSync(recordOf(w), JSON.stringify({ ...kept, start: null }));
          if (how === "its start unread now") w.reelKit.startOf = () => null;
          if (how === "its record unread") writeFileSync(recordOf(w), "{ no record at all");
          if (how === "signals that end nothing") Object.assign(w.reelKit, { pageKill: () => {}, pageGraceMs: 100, pageGoneMs: 200 });
          const [state, notes] = [readState(w.dir), readNotes(w.dir)];
          const asked = await reelkit(w, [ask, FOLDER, SLUG]);
          assert.deepEqual([asked.code, asked.said], [1, [EDIT_SAY.pageStillUp]], `${ask}, ${how}`);
          assert.deepEqual(w.t.started, [], `${ask}, ${how}: no job was started`);
          assert.deepEqual([readState(w.dir), readNotes(w.dir)], [state, notes], `${ask}, ${how}: nothing of the edit changed, her go not written`);
          assert.ok(running(kept.pid), `${ask}, ${how}: the page is as it was`);
        } finally {
          endGroup(kept.pid);
        }
      }
    }
  });

  it("stops at once a local page it can't keep a record of, and opens no browser: such a page could never be stopped at her go", async () => {
    for (const how of ["its start unread", "its record unwritten"]) {
      const w = edited();
      if (how === "its start unread") w.reelKit.startOf = () => null;
      // A folder under the very name the record is written under before it is put in place (this test runs Studio in its own
      // process): the write fails, and nothing is in the way of the look before the start.
      else mkdirSync(`${recordOf(w)}.${process.pid}.writing`, { recursive: true });
      const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
      assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.localFailed]], how);
      assert.deepEqual(w.opened, [], how);
      assert.equal(w.sandboxRuns().length <= 1, true, how);
      // Ended by Studio, at once: the stand-in page left alone lives 20 seconds.
      await waitFor(() => pagesOf(w).length === 0, 3000);
      assert.ok(!existsSync(recordOf(w)), `${how}: no record of a page that is not left running`);
    }
  });

  it("starts no second local page while the one before it can't be closed, and keeps its record: her go still sees that page", async () => {
    for (const how of ["its start unread now", "signals that end nothing"]) {
      const w = edited();
      const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
      assert.equal(r.code, 0, r.said.join("\n"));
      const kept = readFileSync(recordOf(w), "utf8");
      const first = JSON.parse(kept).pid;
      try {
        // The start of the page that is up can't be read (of that page alone: a new page's could be), or it can't be made to go.
        if (how === "its start unread now") w.reelKit.startOf = (pid) => (pid === first ? null : processStart(pid));
        else Object.assign(w.reelKit, { pageKill: () => {}, pageGraceMs: 100, pageGoneMs: 200 });
        const again = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
        assert.deepEqual([again.code, again.said], [1, [STORYBOARD_SAY.localFailed]], how);
        assert.equal(readFileSync(recordOf(w), "utf8"), kept, `${how}: the record still names the page that is up`);
        assert.equal(w.sandboxRuns().length, 1, `${how}: no second page was started`);
        assert.deepEqual(w.opened, ["http://127.0.0.1:8765/"], `${how}: nothing more was opened`);
        assert.ok(running(first), how);
        const refused = await reelkit(w, ["go", FOLDER, SLUG]);
        assert.deepEqual([refused.code, refused.said], [1, [EDIT_SAY.pageStillUp]], how);
        assert.deepEqual(w.t.started, [], how);
        // Once it can be told and stopped again, her go closes it, and only then starts its job.
        for (const name of ["startOf", "pageKill", "pageGraceMs", "pageGoneMs"]) delete w.reelKit[name];
        const atStart = [];
        w.t.ctx.deps.start = () => {
          atStart.push(pagesOf(w));
          return 4242;
        };
        const go = await reelkit(w, ["go", FOLDER, SLUG]);
        assert.equal(go.code, 0, go.said.join("\n"));
        assert.deepEqual(atStart, [[]], how);
      } finally {
        endGroup(first);
      }
    }
  });

  /** A record of a local page for the edit, by hand, naming a process of this test's own (a sleep, which no signal of these tests
      reaches: `pageKill` only writes down what would be sent), and a stand-in `ps` that answers from `listings`, the last one for
      every look after. */
  const recorded = (w, listings) => {
    const sleeper = spawn("/bin/sleep", ["30"], { stdio: "ignore" });
    const sent = [];
    let looks = 0;
    let rows;
    try {
      const start = processStart(sleeper.pid);
      assert.equal(typeof start, "string");
      mkdirSync(dirname(recordOf(w)), { recursive: true });
      writeFileSync(recordOf(w), `${JSON.stringify({ pid: sleeper.pid, start, dir: w.dir, at: "2026-11-23T10:00:00.000Z" })}\n`);
      rows = listings(sleeper.pid, start);
    } catch (e) {
      sleeper.kill("SIGKILL");
      throw e;
    }
    Object.assign(w.reelKit, {
      pageKill: (target, signal) => sent.push([target, signal]), pageGraceMs: 50,
      pagePs: () => ({ status: 0, stdout: rows[Math.min(looks++, rows.length - 1)].map((row) => row.join(" ")).join("\n") })
    });
    return { pid: sleeper.pid, sent, looks: () => looks, end: () => sleeper.kill("SIGKILL") };
  };
  const OTHER_START = "Mon Jan  1 00:00:00 2001";

  it("signals nothing when the page's number is another process's by the time it is stopped, and goes on", async () => {
    const w = edited();
    // The record's process is alive and started when the record says; by the listing stopping goes by, that number is another's.
    const page = recorded(w, (pid) => [[[pid, 1, pid, OTHER_START]]]);
    try {
      const go = await reelkit(w, ["go", FOLDER, SLUG]);
      assert.equal(go.code, 0, go.said.join("\n"));
      assert.deepEqual(page.sent, [], "nothing of that other process, or under it, is signalled");
      assert.equal(w.t.started.length, 1, "the page went, so the job is started");
    } finally {
      page.end();
    }
  });

  it("waits until nothing is left in the page's group before the job is started", async () => {
    const w = edited();
    // Two looks while it is stopped (it is there, with a child in its group), then three in which the child alone is left, then none.
    const page = recorded(w, (pid, start) => {
      const there = [[pid, 1, pid, start], [pid + 1, pid, pid, start]];
      const child = [[pid + 1, 1, pid, start]];
      return [there, there, child, child, child, [[1, 0, 1, start]]];
    });
    // The wait's own clock, a millisecond on at each look at it: however slow this Mac is just now, the wait is not over by then.
    let clock = 0;
    w.reelKit.pageClock = () => clock++;
    try {
      const atStart = [];
      w.t.ctx.deps.start = () => {
        atStart.push(page.looks());
        return 4242;
      };
      const go = await reelkit(w, ["go", FOLDER, SLUG]);
      assert.equal(go.code, 0, go.said.join("\n"));
      assert.deepEqual(page.sent, [[-page.pid, "SIGTERM"], [-page.pid, "SIGKILL"]], "asked, then killed: its group, and nothing else");
      assert.deepEqual(atStart, [6], "the job is started at the first look that shows nothing of the page's group");
    } finally {
      page.end();
    }
  });

  it("gives up on a page that won't go by the clock, not by the number of looks: each look may take long on a loaded Mac", async () => {
    const w = edited();
    // Its child stays in its group whatever is sent, and each look at the processes takes a second and a half of the wait's clock.
    const page = recorded(w, (pid, start) => [[[pid + 1, 1, pid, start]]]);
    let clock = 1000000;
    const looked = w.reelKit.pagePs;
    Object.assign(w.reelKit, {
      pageGoneMs: 2000, pageClock: () => clock,
      pagePs: (...args) => {
        clock += 1500;
        return looked(...args);
      }
    });
    try {
      const go = await reelkit(w, ["go", FOLDER, SLUG]);
      assert.deepEqual([go.code, go.said], [1, [EDIT_SAY.pageStillUp]]);
      assert.deepEqual(w.t.started, []);
      // Stopping looks twice; then the wait looks at 1.5 seconds, still within its 2, and at 3, past them: four in all.
      assert.equal(page.looks(), 4);
    } finally {
      page.end();
    }
  });

  it("names no page that can be up when its record can't be read, or holds no start, and was written before this Mac last started", async () => {
    for (const how of ["its record unread", "no start in its record"]) {
      for (const ask of ["go", "revise", "local"]) {
        const w = edited();
        if (ask === "revise") withChange(w);
        // The record a page left before a power cut: written two hours ago, and the Mac started again an hour ago.
        mkdirSync(dirname(recordOf(w)), { recursive: true });
        writeFileSync(recordOf(w), how === "its record unread" ? "" : `${JSON.stringify({ pid: process.pid, dir: w.dir, at: "2026-11-23T10:00:00.000Z" })}\n`);
        const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
        utimesSync(recordOf(w), twoHoursAgo, twoHoursAgo);
        w.reelKit.bootedAt = () => Date.now() - 3600 * 1000;
        try {
          const r = await reelkit(w, ask === "local" ? ["storyboard", FOLDER, SLUG, "local"] : [ask, FOLDER, SLUG]);
          assert.equal(r.code, 0, `${how}, ${ask}: ${r.said.join("\n")}`);
          if (ask === "local") {
            assert.equal(w.sandboxRuns().length, 1, `${how}: a new page is started`);
            assert.notEqual(JSON.parse(readFileSync(recordOf(w), "utf8")).pid, process.pid, `${how}: and its record takes the old one's place`);
          } else assert.equal(w.t.started.length, 1, `${how}, ${ask}: its job is started`);
        } finally {
          endPages(w);
        }
      }
    }
  });

  it("keeps such a record unknown when it was written since this Mac last started, or when that can't be read", async () => {
    for (const how of ["its record unread", "no start in its record"]) {
      for (const when of ["written since", "the last start unread"]) {
        const w = edited();
        mkdirSync(dirname(recordOf(w)), { recursive: true });
        writeFileSync(recordOf(w), how === "its record unread" ? "{ no record at all" : `${JSON.stringify({ pid: process.pid, dir: w.dir, at: "2026-11-23T10:00:00.000Z" })}\n`);
        const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
        utimesSync(recordOf(w), twoHoursAgo, twoHoursAgo);
        w.reelKit.bootedAt = when === "written since" ? () => Date.now() - 3 * 3600 * 1000 : () => null;
        const go = await reelkit(w, ["go", FOLDER, SLUG]);
        assert.deepEqual([go.code, go.said], [1, [EDIT_SAY.pageStillUp]], `${how}, ${when}`);
        assert.deepEqual(w.t.started, [], `${how}, ${when}`);
        const local = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
        assert.deepEqual([local.code, local.said], [1, [STORYBOARD_SAY.localFailed]], `${how}, ${when}`);
        assert.deepEqual(w.sandboxRuns(), [], `${how}, ${when}`);
      }
    }
  });

  it("reads when this Mac last started from what the system says of it, and nothing else", () => {
    assert.equal(bootTimeOf("{ sec = 1764650000, usec = 250000 } Tue Dec  2 05:33:20 2025\n"), 1764650000250);
    assert.equal(bootTimeOf("{ sec = 1764650000, usec = 0 }"), 1764650000000);
    for (const text of ["", "{ sec = , usec = 0 }", "sec = 1764650000", null, undefined, "{ sec = -5, usec = 0 }"]) assert.equal(bootTimeOf(text), null, String(text));
  });

  it("says in a line of its own when the lock for the page can't be made, sends her to Jason, and starts nothing", async () => {
    assert.doesNotMatch(EDIT_SAY.pageNoLock, PLAIN);
    assert.match(EDIT_SAY.pageNoLock, /ask Jason/);
    assert.notEqual(EDIT_SAY.pageNoLock, EDIT_SAY.pageBusy);
    for (const ask of ["go", "revise", "local"]) {
      const w = edited();
      if (ask === "revise") withChange(w);
      // The folder the lock is made in can be read (her settings are there), and nothing can be made in it.
      const support = dirname(recordOf(w));
      mkdirSync(support, { recursive: true });
      const [state, notes] = [readState(w.dir), readNotes(w.dir)];
      chmodSync(support, 0o555);
      let r;
      try {
        r = await reelkit(w, ask === "local" ? ["storyboard", FOLDER, SLUG, "local"] : [ask, FOLDER, SLUG]);
      } finally {
        chmodSync(support, 0o755);
        endPages(w);
      }
      assert.deepEqual([r.code, r.said], [1, [EDIT_SAY.pageNoLock]], ask);
      assert.deepEqual(w.t.started, [], ask);
      assert.deepEqual(w.sandboxRuns(), [], ask);
      assert.deepEqual([readState(w.dir), readNotes(w.dir)], [state, notes], `${ask}: nothing of the edit changed`);
    }
  });

  /** End every process of this made-up home's pages, whatever a test left. */
  const endPages = (w) => {
    for (const pid of pagesOf(w)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // gone already
      }
    }
  };

  it("makes one page of two starts at the same moment, and tells the other one to say it again", async () => {
    assert.doesNotMatch(EDIT_SAY.pageBusy, PLAIN);
    const w = edited();
    try {
      const both = await Promise.all([reelkit(w, ["storyboard", FOLDER, SLUG, "local"]), reelkit(w, ["storyboard", FOLDER, SLUG, "local"])]);
      assert.deepEqual(both.map((r) => r.code).sort(), [0, 1], JSON.stringify(both));
      assert.deepEqual(both.find((r) => r.code === 1).said, [EDIT_SAY.pageBusy]);
      assert.equal(w.sandboxRuns().length, 1, "one page was started");
      assert.deepEqual(w.opened, ["http://127.0.0.1:8765/"]);
      const pid = JSON.parse(readFileSync(recordOf(w), "utf8")).pid;
      assert.ok(running(pid), "and the record names it");
      // So her go finds it, and closes it before its job is started.
      const atStart = [];
      w.t.ctx.deps.start = () => {
        atStart.push(pagesOf(w));
        return 4242;
      };
      const go = await reelkit(w, ["go", FOLDER, SLUG]);
      assert.equal(go.code, 0, go.said.join("\n"));
      assert.deepEqual(atStart, [[]]);
    } finally {
      endPages(w);
    }
  });

  it("never leaves a page beside the job when her go, or a revise, and a start come at the same moment", async () => {
    for (const job of ["go", "revise"]) {
      for (const order of [[job, "local"], ["local", job]]) {
        const w = edited();
        if (job === "revise") withChange(w);
        const atStart = [];
        // The job's run is a live one (this process): the edit then reads as being made.
        w.t.ctx.deps.start = () => {
          atStart.push(pagesOf(w));
          return process.pid;
        };
        const asks = { [job]: () => reelkit(w, [job, FOLDER, SLUG]), local: () => reelkit(w, ["storyboard", FOLDER, SLUG, "local"]) };
        const [state, notes] = [readState(w.dir), readNotes(w.dir)];
        try {
          const [first, second] = await Promise.all(order.map((name) => asks[name]()));
          // The one that came first did its part; the other did nothing, and is told to say it again.
          assert.equal(first.code, 0, `${order}: ${first.said.join("\n")}`);
          assert.deepEqual([second.code, second.said], [1, [EDIT_SAY.pageBusy]], String(order));
          if (order[0] === job) {
            assert.deepEqual(atStart, [[]], `${order}: the job was started, with no page up`);
            assert.deepEqual(w.sandboxRuns(), [], `${order}: and no page was started beside it`);
            // Said again, the start finds the edit being made, and starts no page.
            const again = await asks.local();
            assert.deepEqual([again.code, again.said], [1, [EDIT_SAY.busy]], String(order));
            assert.deepEqual(w.sandboxRuns(), []);
          } else {
            assert.deepEqual(atStart, [], `${order}: no job was started beside the page that was being opened`);
            assert.deepEqual([readState(w.dir), readNotes(w.dir)], [state, notes], `${order}: and nothing of the edit was written`);
            // Said again, it closes that page, and then starts its job.
            const again = await asks[job]();
            assert.equal(again.code, 0, again.said.join("\n"));
            assert.deepEqual(atStart, [[]], String(order));
          }
        } finally {
          endPages(w);
        }
      }
    }
  });

  it("reads the edit only once it holds the lock: what her go did a moment before is seen by a start, a second go and a revise", async () => {
    for (const late of ["local", "go", "revise"]) {
      const w = edited();
      if (late === "revise") withChange(w);
      let jobs = 0;
      w.t.ctx.deps.start = () => {
        jobs++;
        return process.pid;
      };
      const asks = { local: ["storyboard", FOLDER, SLUG, "local"], go: ["go", FOLDER, SLUG], revise: ["revise", FOLDER, SLUG] };
      // The late one has been asked, and has not taken the lock yet: in that moment, the whole of her go.
      localHooks.beforeLock = async () => {
        localHooks.beforeLock = null;
        const go = await reelkit(w, asks.go);
        assert.equal(go.code, 0, go.said.join("\n"));
      };
      let r;
      try {
        r = await reelkit(w, asks[late]);
      } finally {
        localHooks.beforeLock = null;
        endPages(w);
      }
      assert.deepEqual([r.code, r.said], [1, [EDIT_SAY.busy]], late);
      assert.equal(jobs, 1, `${late}: the one job is her go's`);
      assert.deepEqual(w.sandboxRuns(), [], `${late}: and no page beside it`);
    }
  });

  it("takes over the lock a run that died left, also when its number is another process's by now", async () => {
    const other = spawn("/bin/sleep", ["30"], { stdio: "ignore" });
    const lockOf = (w) => join(dirname(recordOf(w)), "storyboard-local.lock");
    const left = (w) => {
      mkdirSync(dirname(lockOf(w)), { recursive: true });
      writeFileSync(lockOf(w), JSON.stringify({ pid: other.pid, command: "reelkit storyboard local", nonce: "left" }));
    };
    try {
      // Taken an hour ago, by a run that has gone since: the process at its number started only now, so it is not that run.
      const w = edited();
      left(w);
      const hourAgo = new Date(Date.now() - 3600 * 1000);
      utimesSync(lockOf(w), hourAgo, hourAgo);
      const go = await reelkit(w, ["go", FOLDER, SLUG]);
      assert.equal(go.code, 0, go.said.join("\n"));
      assert.ok(!existsSync(lockOf(w)), "taken over, and let go");
      // A lock whose holder was there before it was taken is that run's still: she is told to say it again.
      const held = edited();
      left(held);
      const busy = await reelkit(held, ["go", FOLDER, SLUG]);
      assert.deepEqual([busy.code, busy.said], [1, [EDIT_SAY.pageBusy]]);
      assert.deepEqual(held.t.started, []);
      assert.ok(existsSync(lockOf(held)), "and its lock is left to it");
    } finally {
      other.kill("SIGKILL");
    }
  });

  it("starts no local page of an edit that is being made", async () => {
    const w = edited({ state: "working" });
    writeState(w.dir, { slug: SLUG, key: "reel 2", mode: "lofi", version: 1, title: "Know your costs", name: NAME_2, state: "working", step: "build", pid: process.pid });
    const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    assert.deepEqual([r.code, r.said], [1, [EDIT_SAY.busy]]);
    assert.deepEqual(w.sandboxRuns(), []);
    assert.deepEqual(w.opened, []);
  });

  it("keeps the Mac from being quiet while its local page is up, so that no update begins under her (seam-7)", async () => {
    const { CHAT_RECENT, PAGE_OPEN, quietWhy } = await import("../busy.js");
    const w = edited();
    // This Mac's own processes, as upkeep asks: only its background job is left out.
    const quiet = () => quietWhy({ home: w.t.home, agentPid: null, temp: join(w.t.dir, "its temp"), now: Date.now() });
    assert.ok(["", CHAT_RECENT].includes(quiet()));
    const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    assert.equal(r.code, 0, r.said.join("\n"));
    const page = JSON.parse(readFileSync(join(w.t.home, "Library", "Application Support", "BRIMM Video", "storyboard-local.json"), "utf8")).pid;
    try {
      assert.equal(quiet(), PAGE_OPEN);
      // Its showing is noted too, for the hour after it (the test's clock, long past by this Mac's own).
      const { shownNoteFile } = await import("../busy.js");
      assert.equal(Date.parse(JSON.parse(readFileSync(shownNoteFile(w.t.home), "utf8")).at), w.t.now());
      process.kill(-page, "SIGKILL");
      await waitFor(() => !running(page));
      assert.ok(["", CHAT_RECENT].includes(quiet()));
    } finally {
      try {
        process.kill(-page, "SIGKILL");
      } catch {
        // gone already
      }
    }
  });

  it("holds the Mac from being quiet for an hour from each showing of a storyboard in the side panel (seam-7)", async () => {
    const { SHOWN_RECENT, noteShown, quietWhy, shownNoteFile } = await import("../busy.js");
    const w = edited();
    // No process of this Mac is asked: no background job, and no page up.
    const quietAt = (now) => quietWhy({ home: w.t.home, agentPid: null, alive: () => false, temp: join(w.t.dir, "its temp"), now });
    // One it does not show (an edit it does not know) holds nothing.
    const refused = await reelkit(w, ["storyboard", FOLDER, "3fa9c1-reel-9-v1"]);
    assert.deepEqual([refused.code, refused.said], [1, [EDIT_SAY.noSuchEdit]]);
    assert.ok(!existsSync(shownNoteFile(w.t.home)));
    const r = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.equal(r.code, 0, r.said.join("\n"));
    const shown = Date.parse(JSON.parse(readFileSync(shownNoteFile(w.t.home), "utf8")).at);
    assert.equal(shown, w.t.now());
    assert.equal(quietAt(shown + 3599999), SHOWN_RECENT);
    assert.equal(quietAt(shown + 3600000), "");
    // Shown again, to the page it already has (its first publish gave it its address), fifty minutes later: the hour runs from this
    // showing.
    assert.equal(recordUrl(w.t.home, SLUG, URL_1), "");
    assert.equal(noteShown({ home: w.t.home, now: shown - 3000000 }), true);
    const again = await reelkit(w, ["storyboard", FOLDER, SLUG]);
    assert.equal(again.code, 0, again.said.join("\n"));
    assert.ok(again.said.some((line) => line.includes("goes to its same page")), again.said.join("\n"));
    assert.equal(Date.parse(JSON.parse(readFileSync(shownNoteFile(w.t.home), "utf8")).at), w.t.now());
    assert.equal(quietAt(w.t.now() + 3599999), SHOWN_RECENT);
  });

  it("says when the local page couldn't be opened, and opens no browser", async () => {
    const w = edited({ scenario: "fail" });
    const r = await reelkit(w, ["storyboard", FOLDER, SLUG, "local"]);
    assert.deepEqual([r.code, r.said], [1, [STORYBOARD_SAY.localFailed]]);
    assert.deepEqual(w.opened, []);
  });
});

// --- Her guide in the side panel (plan 2026-12-13, Task 5): `prompts page` stages Studio's own guide page as a page of kind "guide", and
// it is published as a storyboard is. edit-prompts.test.js runs the command; here are the page's kind, its words and both locks.

/** The guide's slug, kind and title, as `prompts page` stages it. */
const GUIDE = { slug: "guide", kind: "guide", title: "Your Studio guide" };
const GUIDE_WORDS = { description: "What to say in your Studio chat, step by step.", icon: "book" };
/** The guide's folder, as `prompts page` writes it in the support folder: its page, and a files.json that names no other file. */
function guideAt(dir, html = pageHtml({ version: "1.3.0 (build 9)" })) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), html);
  writeFileSync(join(dir, "files.json"), "[]");
  return dir;
}

describe("the guide: a page of its own kind, staged and published as a storyboard is", () => {
  it("is staged in her folder as the one page of kind guide, beside a storyboard, with its own words and icon and no other file", () => {
    const w = lockWorld();
    w.stage();
    const from = guideAt(join(w.dir, "support", "guide"));
    const staged = stagePage(w.home, w.folder, { from, ...GUIDE });
    assert.deepEqual([staged.stage, staged.files, staged.version, staged.reused], [join(realOf(w.folder), STORYBOARDS, "guide", "v1"), [], 1, false]);
    assert.equal(readFileSync(staged.file, "utf8"), readFileSync(join(from, "index.html"), "utf8"), "the guide byte for byte");
    assert.deepEqual(readRegistry(w.home).pages.map((p) => [p.id, p.kind]), [[SLUG, "storyboard"], ["guide", "guide"]]);
    const page = pageOf(w.home, "guide");
    assert.deepEqual(
      [page.slug, page.kind, page.title, page.description, page.icon, page.episode, page.url, page.files.map((f) => f.rel)],
      ["guide", "guide", "Your Studio guide", GUIDE_WORDS.description, GUIDE_WORDS.icon, "", null, ["index.html"]]
    );
    assert.deepEqual(publishInput(page), { file_path: staged.file, files: {}, capabilities: CAPABILITIES, title: "Your Studio guide", ...GUIDE_WORDS });
    // The storyboard beside it is as it was.
    assert.equal(pageOf(w.home, SLUG).kind, "storyboard");
    assert.equal(pageOf(w.home, SLUG).description, "A Reel Kit storyboard for The BRIMM.");
  });
  it("is the guide byte for byte whichever step comes first: nothing in it is taken for markup a worker wrote", () => {
    for (const first of [null, ...STEPS.map((s) => s.id)]) {
      const html = pageHtml({ version: "1.3.0 (build 9)", first });
      assert.equal(cleanNotes(html), html, String(first));
    }
    const w = lockWorld();
    const html = pageHtml({ version: "1.3.0 (build 9)", first: "drop" });
    const staged = stagePage(w.home, w.folder, { from: guideAt(join(w.dir, "support", "guide"), html), ...GUIDE });
    assert.equal(readFileSync(staged.file, "utf8"), html);
  });
  it("is refused as a kind of page only by its own name", () => {
    const w = lockWorld();
    const from = guideAt(join(w.dir, "support", "guide"));
    for (const kind of ["Guide", "guides", "page", ""]) assert.throws(() => stagePage(w.home, w.folder, { from, ...GUIDE, kind }), /is not a kind of page/, kind);
    assert.equal(pageOf(w.home, "guide"), null);
  });
  it("lets its printed publish through in both locks, refuses it with any one field changed, and keeps its URL its own", async () => {
    const w = lockWorld();
    const from = guideAt(join(w.dir, "support", "guide"));
    stagePage(w.home, w.folder, { from, ...GUIDE });
    const input = publishInput(pageOf(w.home, "guide"));
    assert.deepEqual(await w.both("Artifact", input), ALLOW);
    assert.deepEqual(await w.both("Artifact", { ...input, action: "publish" }), ALLOW);
    for (const changed of [
      { file_path: join(from, "index.html") }, { files: { "more.css": join(dirname(input.file_path), "more.css") } }, { capabilities: {} }, { capabilities: undefined },
      { title: "Studio guide" }, { description: "A Reel Kit storyboard for The BRIMM." }, { icon: "film" }, { url: URL_1 }, { root: dirname(input.file_path) }
    ]) assert.deepEqual(await w.both("Artifact", JSON.parse(JSON.stringify({ ...input, ...changed }))), DENY, JSON.stringify(changed));
    // Its URL, from its first publish's own result (the hook), goes with every later version, and to no other page.
    assert.equal(recordPublished(w.home, posted(input, { url: URL_1 }), { folder: w.folder }), "");
    guideAt(from, pageHtml({ version: "1.3.0 (build 9)", first: "drop" }));
    assert.equal(stagePage(w.home, w.folder, { from, ...GUIDE }).version, 2);
    const again = publishInput(pageOf(w.home, "guide"));
    assert.equal(again.url, URL_1);
    assert.equal(again.file_path, join(realOf(w.folder), STORYBOARDS, "guide", "v2", "index.html"));
    assert.deepEqual(await w.both("Artifact", again), ALLOW);
    assert.deepEqual(await w.both("Artifact", input), DENY, "the first version's stage is no longer the page's");
    w.stage();
    assert.deepEqual(await w.both("Artifact", publish(w, { url: URL_1 })), DENY, "a storyboard never goes to the guide's page");
    assert.equal(recordUrl(w.home, SLUG, URL_1), "other");
    assert.equal(recordUrl(w.home, "guide", URL_2), "changed");
    assert.equal(pageOf(w.home, "guide").url, URL_1);
  });
  it("is printed for her chat with the one publish line every staged page has", () => {
    const w = lockWorld();
    stagePage(w.home, w.folder, { from: guideAt(join(w.dir, "support", "guide")), ...GUIDE });
    const page = pageOf(w.home, "guide");
    assert.equal(SHARED_FOR_CLAUDE, "For Claude: ");
    assert.equal(KIT_FOR_CLAUDE, SHARED_FOR_CLAUDE, "Reel Kit's lines for her chat start the same");
    assert.equal(publishLine(page), `For Claude: publish it with the Artifact tool exactly as this gives it, after reading its file_path whole: ${JSON.stringify(publishInput(page))}`);
  });
});

function running(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
/** Wait until `test()` holds, `ms` at most: by the clock, not by rounds (a round that asks `ps` takes far longer than its sleep). The
    stand-in page ends by itself after 20 seconds, so a wait that must see Studio end it is given far less. */
async function waitFor(test, ms = 10000) {
  for (const until = Date.now() + ms; Date.now() < until; ) {
    if (test()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  if (test()) return;
  assert.fail("waited too long");
}

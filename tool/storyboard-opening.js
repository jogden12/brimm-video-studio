// The lock's narrow opening for Reel Kit's storyboards (spec 2026-11-23 Reel Kit in Studio, section 4b; plan Task 12). The worker runs
// headless and can't show a storyboard, so her chat publishes it to the side panel with the Artifact tool, and reads her comments on it
// with ArtifactComments, under this opening and nothing wider, in both locks. Her guide (`prompts page`, spec 2026-12-13) goes to the side
// panel the same way, as a page of its own kind, "guide":
//
//   - Artifact: a publish (action left out, or "publish") of a page Studio staged, exactly as `reelkit storyboard` (or `prompts page`)
//     prints it (publishLine, publishInput; a first publish exactly that, a later one with its sources given relative to the stage or its
//     words left out):
//     its index.html by its real path with no link on the way, its files from its own stage and nothing else, the comments capability,
//     and the URL recorded for it once it has one (never another, the kept BRIMM Ops page's among them). `open` of a recorded URL. The
//     read-only `quickstart` the tool asks for before a new page, with intent "other" and no design systems. Nothing else: no read, list,
//     delete, pin, assets, types or sharing.
//   - ArtifactComments: read, resolve, and reply with exactly "On it.", each on a recorded URL; watch never.
//   - ArtifactData stays on the never list (never.json `tools`); these two are never.json's `narrow`: never.js still catches them, so
//     nothing else lets them through, and the open lock's settings no longer deny them, so this guard alone decides.
//
// A page is staged by Studio (stagePage), never by her chat: Reel Kit's storyboard folder (or its style board, or the guide's folder in
// Studio's support folder, `guide/`) copied into her folder,
// `Storyboards/<slug>/v<n>/`, as the Artifact tool takes files only under the chat's working folder. Only index.html, the files its
// files.json names and, on a storyboard, the worker's copy of the cut (cut.mp4, RK7) are copied, the page's notes cleaned of markup, each a regular file reached by no link, and each copy's size, identity (device and inode) and SHA-256 go
// into the registry, `~/Library/Application Support/BRIMM Video/storyboards.json`, which a sandboxed command can't write (a gated place in
// both locks). The guard reads it the safe way, and any trouble reading it refuses. At each publish it looks again at every file of the
// one page named, so a file swapped for a link, edited, or replaced after staging is refused. Of a file's identity only the inode is
// held to the registry's: the device number is another after each restart of the Mac, and is good only within one look (pageStill).
//
// A page's URL is recorded once, by the PostToolUse hook after an Artifact call (studio/published.sh, recordPublished), from the tool's own
// result, and only after a publish that is exactly the one printed for a page with none: never from words her chat says. Studio's own
// pages (STUDIO_PAGES: the kept BRIMM Ops page, the BRIMM Ops guide, the By-Hand Checks pages) are never one. The registry is written under a lock
// of its own, on the registry as it is then, so staging and the hook never lose each other's change.
//
// The registry's shape: { pages: [{ id, kind: "storyboard"|"style-board"|"guide", slug, episode, version, stage, file, files: [{ rel,
// size, dev, ino, sha256 }], title, description, icon, url }] }, one page per id (an edit's slug, a style board's, or "guide", her one
// guide page, whose episode is ""), its stage the newest version's, its url recorded once (recordUrl) and kept by every later version.
//
// This file imports only Node's own modules and never.js, as the guard loads it for every call.
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, isAbsolute, join, normalize, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { NARROW as NEVER_NARROW } from "./never.js";

/** The two tools the opening answers for, never.json's `narrow`. */
export const NARROW = Object.freeze([...NEVER_NARROW]);
/** What a storyboard is published with, as Reel Kit publishes it: inline comments, written only through the page's composer. */
export const CAPABILITIES = Object.freeze({ comments: Object.freeze({ composer_only: true }) });
/** The folder of her folder the pages are staged in. */
export const STORYBOARDS = "Storyboards";
/** What the guard says for everything else these two tools would do. */
export const OPENING_REFUSED = "That is not something this folder does with pages. Ask Jason.";
/** What it says for a publish of a staged page that isn't the one printed for it. */
export const PUBLISH_EXACTLY = "Publish the storyboard exactly as BRIMM Video Studio printed it, with nothing changed or added.";
/** The one reply her chat may leave on a comment. */
export const REPLY = "On it.";
/** What a staged page is published as, beside its title, by its kind: a style board with Reel Kit's own icon for one ("palette"); her
    guide (`prompts page`) with the first words of its own intro (prompts-page.js), words she has read on it since it was made. */
const DESCRIPTION = Object.freeze({
  storyboard: "A Reel Kit storyboard for The BRIMM.", "style-board": "The BRIMM's Reel Kit style board.", guide: "What to say in your Studio chat, step by step."
});
const ICON = Object.freeze({ storyboard: "film", "style-board": "palette", guide: "book" });

/** The kinds of page Studio stages: Reel Kit's storyboards and style boards, and her guide, Studio's own page, which holds nothing of a
    video or a session (prompts-page.js). */
const KINDS = ["storyboard", "style-board", "guide"];
const SLUG = /^[0-9a-z][0-9a-z-]{0,62}$/;
/** A name of one part of a staged file's path: no dot first, no slash. */
const PART = /^[A-Za-z0-9_][A-Za-z0-9 _.,+()-]{0,127}$/;
/** What a page's files may be: pictures, fonts, video and sound, the page's own styles and scripts, and plain text, which a font's
    licence is (the brand's OFL texts travel with its fonts into every Reel Kit storyboard: refusing them refused every page, RK7). */
const KEPT_TYPES = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif", "svg", "woff", "woff2", "ttf", "otf", "css", "js", "mp4", "webm", "mp3", "m4a", "wav", "txt"]);
/** The Artifact tool's own limits: a page and each text file 16 MB, a binary file 15 MB, 255 files and 64 MB in one publish. */
const PAGE_MOST = 16 << 20;
const FILE_MOST = 15 << 20;
const ALL_MOST = 64 << 20;
const FILES_MOST = 254;
const REGISTRY_MOST = 1 << 20;
const FILES_JSON_MOST = 1 << 20;
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
const NON_BLOCK = constants.O_NONBLOCK ?? 0;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** The registry of staged pages, in Application Support, out of the sandbox's reach. */
export const registryFile = (home) => join(home, "Library", "Application Support", "BRIMM Video", "storyboards.json");

// --- Reading files the safe way ---

/** The bytes of the plain file at `path`, of at most `most`, read with no link followed and no pipe waited on, and the identity it was
    opened as ({ bytes, dev, ino } as strings); null for anything else. */
function readPlain(path, most) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | NO_FOLLOW | NON_BLOCK);
    const opened = fstatSync(fd, { bigint: true });
    if (!opened.isFile() || opened.size > BigInt(most)) return null;
    const bytes = Buffer.alloc(Number(opened.size));
    let got = 0;
    while (got < bytes.length) {
      const read = readSync(fd, bytes, got, bytes.length - got, got);
      if (read === 0) break;
      got += read;
    }
    return got === bytes.length ? { bytes, dev: String(opened.dev), ino: String(opened.ino) } : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Whether no part of the whole path `path`, from the top down, is a link, and it is there: the folders on the way folders, and the last of
    the kind `last` ("file" or "folder"). */
function noLinkOnTheWay(path, last) {
  if (!isAbsolute(path) || normalize(path) !== path) return false;
  const parts = path.split(sep).filter(Boolean);
  let at = sep;
  for (let i = 0; i < parts.length; i++) {
    at = join(at, parts[i]);
    let seen;
    try {
      seen = lstatSync(at);
    } catch {
      return false;
    }
    if (seen.isSymbolicLink()) return false;
    const wantFile = i === parts.length - 1 && last === "file";
    if (wantFile ? !seen.isFile() : !seen.isDirectory()) return false;
  }
  return true;
}

// --- The registry ---

const HEX64 = /^[0-9a-f]{64}$/;
const DECIMAL = /^\d+$/;
const isRel = (rel) => typeof rel === "string" && rel.split("/").every((part) => PART.test(part)) && rel.split("/").length <= 4;

/** Whether `page` is one the registry may hold, in its whole shape. */
function wellMade(page) {
  if (!isObject(page)) return false;
  const { id, kind, slug, stage, file, files, url, title, description, icon, version } = page;
  if (typeof id !== "string" || !SLUG.test(id) || id !== slug || !KINDS.includes(kind) || typeof page.episode !== "string") return false;
  if (typeof stage !== "string" || !isAbsolute(stage) || normalize(stage) !== stage || file !== join(stage, "index.html")) return false;
  if (!Number.isInteger(version) || version < 1 || typeof title !== "string" || typeof description !== "string" || typeof icon !== "string") return false;
  if (url !== null && !isArtifactUrl(url)) return false;
  if (!Array.isArray(files) || !files.length || files.length > FILES_MOST + 1 || files[0]?.rel !== "index.html") return false;
  const rels = new Set();
  for (const f of files) {
    if (!isObject(f) || !isRel(f.rel) || !Number.isInteger(f.size) || f.size < 0 || !DECIMAL.test(String(f.dev)) || !DECIMAL.test(String(f.ino)) || typeof f.sha256 !== "string" || !HEX64.test(f.sha256)) return false;
    if (rels.has(f.rel)) return false;
    rels.add(f.rel);
  }
  return true;
}

/** The registry: { pages }, { pages: [] } when there is none yet, or null when what is there can't be read whole as Studio's. */
export function readRegistry(home) {
  try {
    lstatSync(registryFile(home));
  } catch (e) {
    return e.code === "ENOENT" ? { pages: [] } : null;
  }
  const read = readPlain(registryFile(home), REGISTRY_MOST);
  if (read === null) return null;
  try {
    const registry = JSON.parse(read.bytes.toString("utf8"));
    if (!isObject(registry) || !Array.isArray(registry.pages) || !registry.pages.every(wellMade)) return null;
    const ids = registry.pages.map((p) => p.id);
    const urls = registry.pages.map((p) => p.url).filter(Boolean);
    if (new Set(ids).size !== ids.length || new Set(urls).size !== urls.length) return null;
    return { pages: registry.pages };
  } catch {
    return null;
  }
}

/** The registry's lock: a file made new beside it, holding the pid of the run that holds it and when it took it. */
const lockFile = (home) => `${registryFile(home)}.lock`;
/** How old a lock may be before it is taken for one a run left. */
const LOCK_STALE_MS = 30000;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

/** How long a staging and the hook wait for the registry's lock. */
const LOCK_WAIT_MS = 10000;
const STAGE_WAIT_MS = 10000;
/** How young a lock with no holder written in it may be and still be taken as held: one being made. */
const LOCK_MAKING_MS = 1000;

/** Run `change(registry)` on the registry as it is now, under its lock, and write what it gives back whole: so that staging a page and
    recording a URL, which may run at once (her chat's command and the hook after a publish), never lose each other's change. `change`
    gives { registry, result, … }, or { result } to write nothing; `undo(done)` is run when its registry can't be written. The lock is a file
    made new (`wx`) holding its holder's pid and time; one with nothing readable in it yet and younger than a second is being made, and
    is held (no hard link is made: no-hard-link.test.js, Jason's rule). A lock a run that is gone left (its pid not running, or older than 30 seconds, or one with no holder in it older than a second) is
    taken over, only while it is still that one; a lock held longer than `waitMs` gives up, writing nothing: { result: "unread" }. A
    registry that can't be read is never written over: { result: "unread" }. Throws what `change` throws, the lock let go first. */
function underLock(home, change, waitMs = LOCK_WAIT_MS, undo = () => {}) {
  const file = lockFile(home);
  mkdirSync(join(file, ".."), { recursive: true });
  const mine = JSON.stringify({ pid: process.pid, at: Date.now(), n: Math.random() });
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      writeFileSync(file, mine, { flag: "wx", mode: 0o600 });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") return { result: "unread" };
    }
    const held = readPlain(file, 4096);
    const text = held ? held.bytes.toString("utf8") : null;
    let holder = null;
    try {
      holder = text ? JSON.parse(text) : null;
    } catch {
      holder = null;
    }
    let age = Infinity;
    try {
      age = Date.now() - lstatSync(file).mtimeMs;
    } catch {
      continue;
    }
    // `wx` makes the file and then writes it: one with no holder in it yet, and young, is being made, and so is held.
    const making = (!holder || !Number.isInteger(holder.pid)) && age < LOCK_MAKING_MS;
    const left = !making && (!holder || !Number.isInteger(holder.pid) || !alive(holder.pid) || !(Date.now() - Number(holder.at) < LOCK_STALE_MS));
    if (left) {
      // Only while it is still the lock looked at.
      const again = readPlain(file, 4096);
      if ((again ? again.bytes.toString("utf8") : null) === text) rmSync(file, { force: true });
      continue;
    }
    if (Date.now() >= until) return { result: "unread" };
    pause(25);
  }
  try {
    const registry = readRegistry(home);
    if (registry === null) return { result: "unread" };
    const done = change(registry);
    if (done.registry) {
      try {
        writeRegistry(home, done.registry);
      } catch {
        undo(done);
        return { result: "unread" };
      }
    }
    return done;
  } finally {
    const held = readPlain(file, 4096);
    if (held && held.bytes.toString("utf8") === mine) rmSync(file, { force: true });
  }
}

/** Write the registry whole: into a file of its own beside it, then renamed over it. Throws when it can't. */
function writeRegistry(home, registry) {
  const file = registryFile(home);
  mkdirSync(join(file, ".."), { recursive: true });
  const writing = `${file}.${process.pid}.${Date.now()}.writing`;
  try {
    writeFileSync(writing, `${JSON.stringify(registry, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    renameSync(writing, file);
  } catch (e) {
    rmSync(writing, { force: true });
    throw e;
  }
}

/** The page the registry holds for `id`, or null (none, or a registry that can't be read). */
export function pageOf(home, id) {
  return readRegistry(home)?.pages.find((p) => p.id === id) ?? null;
}

// --- A page's URL ---

const ARTIFACT_URL = /^https:\/\/claude\.ai\/(?:artifact\/[A-Za-z0-9_-]{1,64}|code\/artifact\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/;
/** Whether `url` is an artifact's link, as claude.ai gives one: claude.ai/artifact/<id> or claude.ai/code/artifact/<uuid>, with or without a
    slash after it. */
export const isArtifactUrl = (url) => typeof url === "string" && ARTIFACT_URL.test(url);
/** A URL as it is compared: with one slash at its end taken off. */
const plainUrl = (url) => (typeof url === "string" && url.endsWith("/") ? url.slice(0, -1) : url);

/** Studio's own pages on claude.ai, by their ids: never a storyboard's, whatever else is said. The kept BRIMM Ops page on claude.ai,
    her guide (the BRIMM Ops guide), the Studio and Mac App By-Hand Checks pages, and the other pages Studio's documents name. */
export const STUDIO_PAGES = Object.freeze([
  "GCUQPLnSFWZe3VghyaKNtX", "Vu5JmADhftiEsPz4KYN4e4", "TmFpCY7GfR1KWw9hcftzrT", "VQVsatRKKwwYpzKW3GZPdA", "5Z8GNkqKe68PcNctRWNnMv",
  "Nrv9VMy8AgX9tGG78YyHf1", "WHVePKCjhjUjtBdHvPipgC", "3KkWHoRTibNrSbtUcFEmzx", "05733dad-f4eb-41a9-8fcc-b123615b97cf"
]);
/** Whether `url` is one of Studio's own pages: its id, in any letter case, under either shape of link. */
const studioPage = (url) => {
  const id = String(plainUrl(url)).split("/").at(-1).toLowerCase();
  return STUDIO_PAGES.some((page) => page.toLowerCase() === id);
};

/** Record the URL a page's first publish gave: "" when recorded, or why not: "url" (not an artifact's link), "kept" (one of Studio's own
    pages, STUDIO_PAGES, or of `refused`), "none" (no such page staged), "same" (recorded already), "changed" (it has another: never changed),
    "other" (another page's), "unread" (the registry can't be read or written, or its lock is held longer than `lockWaitMs`). Written under
    the registry's lock, on the registry as it is then. */
export function recordUrl(home, id, url, { refused = [], lockWaitMs } = {}) {
  if (!isArtifactUrl(url)) return "url";
  const plain = plainUrl(url);
  if (studioPage(plain) || refused.map(plainUrl).includes(plain)) return "kept";
  try {
    return underLock(home, (registry) => {
      const page = registry.pages.find((p) => p.id === id);
      if (!page) return { result: "none" };
      if (page.url === plain) return { result: "same" };
      if (page.url !== null) return { result: "changed" };
      if (registry.pages.some((p) => p.url === plain)) return { result: "other" };
      return { registry: { pages: registry.pages.map((p) => (p.id === id ? { ...p, url: plain } : p)) }, result: "" };
    }, lockWaitMs).result;
  } catch {
    return "unread";
  }
}

/** How much of a publish's result is looked through for its URL. */
const RESULT_MOST = 64 * 1024;
const URL_IN = /https:\/\/claude\.ai\/(?:artifact\/[A-Za-z0-9_-]{1,64}|code\/artifact\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![A-Za-z0-9_-])/;

/** The one artifact link `response`, a tool's result, names: every string in it, at any depth, looked at whole, and their links taken
    without a slash at their end. null when it names none, or more than one, or is larger than 64 KB in all (then it is not looked
    through): a link her chat could have put in front of the page's own is never taken for it. */
function urlIn(response) {
  const URLS = new RegExp(URL_IN.source, "g");
  let size = 0;
  const found = new Set();
  const look = (v, depth) => {
    if (depth > 32) return false;
    if (typeof v === "string") {
      size += v.length;
      if (size > RESULT_MOST) return false;
      for (const m of v.match(URLS) ?? []) found.add(m);
      return true;
    }
    if (Array.isArray(v)) return v.every((x) => look(x, depth + 1));
    if (isObject(v)) return Object.values(v).every((x) => look(x, depth + 1));
    return true;
  };
  if (!look(response, 0) || found.size !== 1) return null;
  return [...found][0];
}

/** What the PostToolUse hook after an Artifact call records (studio/published.sh): the URL a page's first publish gave, taken from the
    tool's own result, never from her chat. Only for a call whose input is exactly the publish `reelkit storyboard` printed for a page in
    her folder `folder` that has no URL yet (publishInput, with `action: "publish"` or none); the one artifact link the whole result names
    is the page's (urlIn). Gives "" when recorded, "input" (not such a publish), "no url" (none, more than one, or a result over 64 KB), or recordUrl's answer
    ("kept", "changed", "other", "unread", …). A recorded URL is never changed. */
export function recordPublished(home, input, { folder } = {}) {
  if (!isObject(input) || input.hook_event_name !== "PostToolUse" || input.tool_name !== "Artifact" || !isObject(input.tool_input)) return "input";
  const { action, ...given } = input.tool_input;
  if (action !== undefined && action !== "publish") return "input";
  const pages = typeof folder === "string" && isAbsolute(folder) && typeof home === "string" && isAbsolute(home) ? pagesIn(home, folder) : null;
  const page = (pages ?? []).find((p) => p.url === null && isDeepStrictEqual(given, publishInput(p)));
  if (!page) return "input";
  const url = urlIn(input.tool_response);
  if (url === null) return "no url";
  return recordUrl(home, page.id, url);
}

/** A line for the hook's log, beside the registry: what it let go, with no URL in it. Nothing it does can fail the hook. */
export function logPublished(home, what) {
  try {
    const file = join(home, "Library", "Application Support", "BRIMM Video", "storyboards.log");
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, `${new Date().toISOString()} the storyboard link's hook: ${what === "" ? "recorded" : what}\n`, { flag: "a", mode: 0o600 });
  } catch {
    // No log line.
  }
}

/** The Artifact tool's input for publishing `page`, exactly: what `reelkit storyboard` (and her style board, and `prompts page`) prints and
    the guard lets through. */
export function publishInput(page) {
  return {
    file_path: page.file,
    files: Object.fromEntries(page.files.slice(1).map((f) => [f.rel, join(page.stage, f.rel)])),
    capabilities: CAPABILITIES,
    ...(page.url ? { url: page.url } : {}),
    title: page.title, description: page.description, icon: page.icon
  };
}

/** How a line for her chat, not for her, starts: her skill never says one to her. reel-kit-commands.js gives it on as its own FOR_CLAUDE;
    guide.js holds the same words (a test holds the two the same). */
export const FOR_CLAUDE = "For Claude: ";

/** The one line for her chat that says the exact publish of a staged page (publishInput), after reading its file whole: what
    `reelkit storyboard`, her style board and `prompts page` print, each for its own page. */
export const publishLine = (page) => `${FOR_CLAUDE}publish it with the Artifact tool exactly as this gives it, after reading its file_path whole: ${JSON.stringify(publishInput(page))}`;

// --- What Studio changes in a storyboard's page ---

/** The worker's small copy of the cut, with its sound, in a storyboard's folder (WORKER.md's storyboard step): staged with the page when it
    is there and not older than the page, so she can play the cut the beat times are on (RK7, 4 December). */
export const CUT_FILE = "cut.mp4";
/** What the page says above the cut. Words she reads: changed only with Jason's yes. */
export const CUT_WORDS = Object.freeze({ heading: "The cut so far", note: "The beat times below are on this cut.", link: "Open the cut on its own" });

/** The inline tags a worker could wrap words in, which storyboard.py's html.escape writes as `&lt;name …&gt;`. */
const INLINE = "span|font|b|i|em|strong|u|s|mark|small|sub|sup|a|div|p";
/** Escaped markup, as html.escape writes it, and nothing that reads as words: an inline tag that opens and the closing tag that pairs with
    it (its words kept), an inline tag with an attribute (`name=&quot;…`) on its own, a closing inline tag right after one, and a `br`. A
    less-than or greater-than in prose (`x &lt;y and y&gt; z`), or a tag named in words (`the &lt;video&gt; tag`), is left. */
const PAIRED = new RegExp(`&lt;(${INLINE})((?:\\s+[A-Za-z-]+=&quot;(?:(?!&quot;|&lt;|&gt;).)*&quot;)*)\\s*&gt;((?:(?!&lt;\\/?(?:${INLINE})\\b)[\\s\\S])*?)&lt;\\/\\1&gt;`, "gi");
const WITH_ATTRIBUTE = new RegExp(`&lt;(?:${INLINE})(?:\\s+[A-Za-z-]+=&quot;(?:(?!&quot;|&lt;|&gt;).)*&quot;)+\\s*\\/?&gt;`, "gi");
const BREAK = /&lt;br\s*\/?&gt;/gi;

/** A storyboard's page with escaped markup taken out of its words, the words between kept: markup the worker wrote into a caption, a
    title or a note shows on the page as text (RK7: `<span style=…>` around words), and her page never shows it. The page's own markup is
    left as it is, and so are words that only hold a less-than or a greater-than. */
export function cleanNotes(html) {
  let out = String(html);
  for (let i = 0; i < 8; i++) {
    const next = out.replace(PAIRED, "$3");
    if (next === out) break;
    out = next;
  }
  return out.replace(WITH_ATTRIBUTE, "").replace(BREAK, "");
}

/** Whether `bytes` are an mp4 that ffmpeg finished: its top boxes, each read by its size, hold an `ftyp` first and a `moov` (written last,
    and moved to the front by +faststart: a run stopped before its end has none), and reach the file's end exactly. */
export function finishedMp4(bytes) {
  let at = 0;
  const seen = [];
  while (at + 8 <= bytes.length && seen.length < 64) {
    let size = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    if (size === 1) {
      if (at + 16 > bytes.length) return false;
      size = Number(bytes.readBigUInt64BE(at + 8));
    } else if (size === 0) size = bytes.length - at;
    if (size < 8 || at + size > bytes.length) return false;
    seen.push(type);
    at += size;
  }
  return at === bytes.length && seen[0] === "ftyp" && seen.includes("moov");
}

/** A storyboard's page with a player for the cut (CUT_FILE) under its header, or at the top of its body when it has none. */
export function withCut(html) {
  const block = `<section class="studio-cut" style="margin:24px auto;max-width:420px;text-align:center">` +
    `<h2>${CUT_WORDS.heading}</h2><p>${CUT_WORDS.note}</p>` +
    `<video controls playsinline preload="metadata" src="${CUT_FILE}" style="width:100%;max-width:360px;border-radius:12px"></video>` +
    `<p><a href="${CUT_FILE}" target="_blank" rel="noopener">${CUT_WORDS.link}</a></p></section>`;
  const page = String(html);
  const header = page.indexOf("</header>");
  if (header >= 0) return `${page.slice(0, header + 9)}${block}${page.slice(header + 9)}`;
  const body = /<body\b[^>]*>/i.exec(page);
  if (body) return `${page.slice(0, body.index + body[0].length)}${block}${page.slice(body.index + body[0].length)}`;
  return `${block}${page}`;
}

/** The modified time of the plain file at `path` reached by no link, in ms, or null. */
const mtimeOf = (path) => {
  try {
    const seen = lstatSync(path);
    return seen.isFile() ? seen.mtimeMs : null;
  } catch {
    return null;
  }
};

// --- Staging ---

/** What a staged page's files are: the names its files.json gives, checked; throws for any it may not hold. */
function namesOf(from) {
  const read = readPlain(join(from, "files.json"), FILES_JSON_MOST);
  if (read === null) throw new Error("files.json can't be read as a plain file");
  const names = JSON.parse(read.bytes.toString("utf8"));
  if (!Array.isArray(names) || names.length > FILES_MOST) throw new Error("files.json is not a list of at most 254 names");
  const folded = new Set();
  for (const rel of names) {
    if (!isRel(rel)) throw new Error(`files.json names a file a page may not hold: ${JSON.stringify(rel)}`);
    const type = rel.includes(".") ? rel.slice(rel.lastIndexOf(".") + 1).toLowerCase() : "";
    if (!KEPT_TYPES.has(type)) throw new Error(`files.json names a file a page may not hold: ${JSON.stringify(rel)}`);
    // APFS folds a name as Unicode's full case folding does (gotchas, "Data and records"): no two may be one file. The names are ASCII
    // (PART), so this is only letter case, folded the disk's way all the same.
    const key = rel.normalize("NFKC").toUpperCase().toLowerCase();
    if (folded.has(key)) throw new Error(`files.json names one file twice: ${JSON.stringify(rel)}`);
    folded.add(key);
  }
  return [...names].sort();
}

/** The bytes of the file `rel` of the folder `from`, which is no link and holds no link on the way to it: looked at before it is opened
    and again after, each folder on the way the same folder both times. Throws for anything else. */
function readSource(from, rel, most) {
  const path = join(from, rel);
  const way = (p) => {
    if (!noLinkOnTheWay(p, "file")) throw new Error(`${rel} is not a plain file of the storyboard, reached by no link`);
    const parts = rel.split("/");
    return parts.map((_, i) => lstatSync(join(from, ...parts.slice(0, i + 1)), { bigint: true })).map((s) => `${s.dev}:${s.ino}`).join("/");
  };
  const before = way(path);
  const read = readPlain(path, most);
  if (read === null) throw new Error(`${rel} can't be read whole`);
  if (way(path) !== before || !before.endsWith(`${read.dev}:${read.ino}`)) throw new Error(`${rel} changed while it was read`);
  return read.bytes;
}

/** A folder of `parent` named `name`: made when it isn't there, and a folder of its own, no link, when it is. Throws otherwise. */
function ownFolder(parent, name) {
  const at = join(parent, name);
  try {
    mkdirSync(at);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  if (!lstatSync(at).isDirectory()) throw new Error(`${at} is not a folder of its own`);
  return at;
}

/** Stage the page in the folder `from` (a Reel Kit project's storyboard/, or the style board, or the guide's folder) in her folder `folder`, as
    `Storyboards/<slug>/v<version>/`, and register it: { stage, file, files, version, reused }. Only index.html and the files its files.json
    names are copied, each a plain file reached by no link; `files` are their names, index.html left out. On a storyboard, the worker's
    copy of the cut (CUT_FILE) is copied too when it is there and not older than index.html, and the page gets a player for it (withCut);
    every page's notes are cleaned of escaped markup (cleanNotes), and a page with nothing to change is staged byte for byte. A storyboard the same as the one
    staged for it (every file's name and hash) is not staged again: its stage is given back (reused). The version is `version` when given,
    else the next after the page's last. The page keeps the URL recorded for it. Throws, staging nothing, for a name files.json may not
    give, a file that is a link or not there, a Storyboards or slug folder that is not her folder's own, or a registry that can't be read.
    `holder` (optional) is the folder `from` is in, as its device and inode ("dev:ino"), from a caller that is in that folder: nothing
    is staged when the path leads to another folder by now. */
export function stagePage(home, folder, { from, slug, version, kind = "storyboard", episode = "", title = "", holder, beforeWrite = () => {} }) {
  if (typeof slug !== "string" || !SLUG.test(slug)) throw new Error(`stagePage: ${JSON.stringify(slug)} is not a slug`);
  if (!KINDS.includes(kind)) throw new Error(`stagePage: ${JSON.stringify(kind)} is not a kind of page`);
  // The storyboard folder and all in it are the worker's, and are looked at part by part. The folder it is in (an edit's project, a
  // change's style/) is in a worker's write root too, and its path is resolved here, a link at it followed: a caller that holds
  // that folder gives `holder`, and what the path leads to is then that folder or nothing is staged. (`reelkit storyboard` gives it for
  // an edit's project and `reelkit style show` for a change's style/, each from inside the folder, pinned.)
  if (typeof from !== "string" || !isAbsolute(from) || normalize(from) !== from || from === sep) throw new Error("stagePage: the storyboard is not a whole path");
  let source;
  try {
    source = join(realpathSync.native(dirname(from)), basename(from));
  } catch {
    throw new Error("stagePage: the storyboard's project is not there");
  }
  // `holder`, when it is given: the folder the storyboard's folder is in, as the caller holds it (its device and inode, taken by a
  // caller that is in that very folder). The path above was resolved a moment after the caller took it, and a link put at it in
  // between was followed without a word: what it led to is looked at here, and is that folder or nothing is staged.
  if (holder !== undefined) {
    let held;
    try {
      held = statSync(dirname(source));
    } catch {
      throw new Error("stagePage: the storyboard's project is not there");
    }
    if (`${held.dev}:${held.ino}` !== holder) throw new Error("stagePage: the storyboard is not in the folder it was taken from");
  }
  if (!noLinkOnTheWay(source, "folder")) throw new Error("stagePage: the storyboard is not a folder reached by no link");
  from = source;
  if (readRegistry(home) === null) throw new Error("stagePage: the registry can't be read");
  const names = namesOf(from);
  // The page as she sees it: its notes cleaned of markup, and a player for the cut when it has one. A page with nothing to change is
  // staged byte for byte.
  const raw = readSource(from, "index.html", PAGE_MOST);
  const text = raw.toString("utf8");
  const page = cleanNotes(text);
  const files = names.map((rel) => [rel, readSource(from, rel, FILE_MOST)]);
  const filesTotal = files.reduce((n, [, bytes]) => n + bytes.length, 0);
  // The worker's copy of the cut (CUT_FILE), on a storyboard alone (files.json is storyboard.py's, which names only frames/ and fonts/):
  // only when it is there and not older than the page (one left from an earlier version is never shown for this one), a finished mp4
  // (finishedMp4: a run stopped at its time limit leaves no moov), at most a binary file's size, and within the page's 64 MB with the
  // rest. Otherwise it is left out, with no player, and the rest is staged.
  let cut = null;
  const pageAt = mtimeOf(join(from, "index.html"));
  const cutAt = kind === "storyboard" && !names.includes(CUT_FILE) ? mtimeOf(join(from, CUT_FILE)) : null;
  if (cutAt !== null && pageAt !== null && cutAt >= pageAt) {
    try {
      cut = readSource(from, CUT_FILE, FILE_MOST);
    } catch {
      cut = null;
    }
    if (cut !== null && !finishedMp4(cut)) cut = null;
  }
  const pageText = cut === null ? page : withCut(page);
  let pageBytes = page === text && cut === null ? raw : Buffer.from(pageText, "utf8");
  if (cut !== null && (pageBytes.length > PAGE_MOST || pageBytes.length + filesTotal + cut.length > ALL_MOST)) {
    cut = null;
    pageBytes = page === text ? raw : Buffer.from(page, "utf8");
  }
  if (pageBytes.length > PAGE_MOST || pageBytes.length + filesTotal > ALL_MOST) throw new Error("stagePage: the storyboard is larger than a page may be");
  const sources = [["index.html", pageBytes], ...[...files, ...(cut === null ? [] : [[CUT_FILE, cut]])].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))];
  const staging = sources.slice(1).map(([rel]) => rel);
  const hashes = sources.map(([rel, bytes]) => [rel, sha256(bytes)]);

  const named = typeof title === "string" && title.trim() ? title.trim() : "Reel Kit storyboard";
  // A title her chat could have written a link into (the edit's title is hers to change) is never one: a link there could be taken for the
  // page's own in the publish's result.
  const pageName = /claude\.ai|:\/\//i.test(named) ? "Storyboard" : named;

  // From the version picked to the page written, under the registry's lock, on the registry as it is then: two stagings at once make one
  // version, and a URL the hook records meanwhile waits for the lock and is kept.
  const { result, staged } = underLock(home, (now) => {
    const before = now.pages.find((p) => p.id === slug) ?? null;
    if (before && version === undefined && isDeepStrictEqual(before.files.map((f) => [f.rel, f.sha256]), hashes) && pageStill(before)) {
      return { result: "written", staged: { stage: before.stage, file: before.file, files: before.files.slice(1).map((f) => f.rel), version: before.version, reused: true } };
    }
    const real = realpathSync.native(folder);
    const place = ownFolder(ownFolder(real, STORYBOARDS), slug);
    let n = Number.isInteger(version) && version >= 1 ? version : (before?.version ?? 0) + 1;
    // A version's folder left from a registry that was lost is never written into: the next free one is taken.
    if (!(Number.isInteger(version) && version >= 1)) while (lstatSync(join(place, `v${n}`), { throwIfNoEntry: false })) n++;
    const stage = join(place, `v${n}`);
    mkdirSync(stage);
    try {
      const files = sources.map(([rel, bytes], i) => {
        const parts = rel.split("/");
        let at = stage;
        for (const part of parts.slice(0, -1)) at = ownFolder(at, part);
        const to = join(at, parts.at(-1));
        writeFileSync(to, bytes, { flag: "wx", mode: 0o644 });
        const made = lstatSync(to, { bigint: true });
        return { rel, size: Number(made.size), dev: String(made.dev), ino: String(made.ino), sha256: hashes[i][1] };
      });
      beforeWrite();
      const page = {
        id: slug, kind, slug, episode: String(episode), version: n, stage, file: join(stage, "index.html"), files,
        title: pageName, description: DESCRIPTION[kind], icon: ICON[kind], url: before?.url ?? null
      };
      return { registry: { pages: [...now.pages.filter((p) => p.id !== slug), page] }, result: "written", staged: { stage, file: page.file, files: staging, version: n, reused: false }, made: stage };
    } catch (e) {
      rmSync(stage, { recursive: true, force: true });
      throw e;
    }
  }, STAGE_WAIT_MS, (done) => done.made && rmSync(done.made, { recursive: true, force: true }));
  if (result !== "written") throw new Error("stagePage: the registry can't be written now");
  return staged;
}

/** Whether every file of `page` is still as it was staged: its stage reached by no link from the top, and each file a plain file reached
    by no link, of the size, inode and SHA-256 it was staged with, and the file read the very file looked at (one device and one inode,
    both asked in this look).

    The device number the registry holds for a file (`dev`) is not compared with this look's. macOS gives a volume its device number
    when it mounts it, so the number says where the disk is since the Mac last started, and nothing lasting about the file: on the Mac
    Studio every file staged on 4-9 Dec 2026 was recorded on 16777229, and after the restart of 22 Dec the same files (by inode, size
    and SHA-256) were on 16777231. Compared with the record, it made every staged page count as changed after each restart: its
    publish refused, the page not shown beside her chat, and a whole new version staged the next time it was asked for.

    Nothing takes its place in the record. Node says nothing of a volume that a restart keeps (lstat gives this number, statfs no id
    of the volume), and this file runs no program, as the guard loads it for every call. `dev` is still written, and still part of
    the registry's shape, since a Studio from before reads the same registry and refuses all of one it can't read whole; a registry
    from before needs no change.

    What that gives up: a file on another volume, at this very path with no link on the way, with the recorded inode number, the
    recorded size and bytes of the recorded SHA-256, is no longer told from the staged one. What is read in this look is still, byte
    for byte, what Studio staged. Such a file takes a volume mounted on the stage, on a folder of it or over a folder above it, which
    writing files does not do: someone who can write in a worker's write root (its project and its temp folders) gains nothing, as a
    worker can neither read nor write her folder, and no path leads from a stage to a worker's files but a link, refused as before.
    And whoever can mount a volume there can mount it after this look, before the page is read for the publish, which the recorded
    number never stopped. The one thing it did stop, and only until the next restart, is a volume mounted before the look that gives
    other bytes after it by itself, as a share on another computer could: that takes the same mount. */
function pageStill(page) {
  if (!noLinkOnTheWay(page.stage, "folder")) return false;
  for (const f of page.files) {
    const path = join(page.stage, f.rel);
    const parts = f.rel.split("/");
    let looked;
    for (let i = 0; i < parts.length; i++) {
      try {
        looked = lstatSync(join(page.stage, ...parts.slice(0, i + 1)), { bigint: true });
      } catch {
        return false;
      }
      if (looked.isSymbolicLink() || (i < parts.length - 1 ? !looked.isDirectory() : !looked.isFile())) return false;
    }
    // The file as it was looked at, the last part: the size and inode it was staged with.
    if (Number(looked.size) !== f.size || String(looked.ino) !== f.ino) return false;
    // And the file opened is that file, on the device it was looked at on: a device number is good for as long as one look takes.
    const read = readPlain(path, f.size);
    if (read === null || read.dev !== String(looked.dev) || read.ino !== f.ino || read.bytes.length !== f.size || sha256(read.bytes) !== f.sha256) return false;
  }
  return true;
}

/** The page `id` of the registry, when its stage is in her folder `folder` and every file of it is as it was staged; null else. */
export function stagedPage(home, folder, id) {
  const page = pagesIn(home, folder)?.find((p) => p.id === id);
  return page && pageStill(page) ? page : null;
}

// --- The guard's answer ---

const allow = (reason) => ({ decision: "allow", reason });
const deny = (reason = OPENING_REFUSED) => ({ decision: "deny", reason });

/** Whether `given` holds no key but `keys`. */
const only = (given, keys) => Object.keys(given).every((key) => keys.includes(key));

/** Whether `path` is the whole path `want`, written plainly: no `.` or `..`, no doubled or last slash. */
const exactly = (path, want) => typeof path === "string" && isAbsolute(path) && normalize(path) === path && !path.endsWith("/") && path === want;

/** The pages of the registry whose stage is in her folder `folder`, by its real path; null when the registry can't be read. */
function pagesIn(home, folder) {
  const registry = readRegistry(home);
  if (registry === null) return null;
  let real;
  try {
    real = realpathSync.native(folder);
  } catch {
    return [];
  }
  const inside = join(real, STORYBOARDS) + sep;
  return registry.pages.filter((p) => p.stage.startsWith(inside));
}

const PUBLISH_KEYS = ["action", "file_path", "files", "root", "url", "capabilities", "title", "description", "icon"];

/** What a publish of `page` with `given` is answered. */
function publishOf(page, given) {
  if (!only(given, PUBLISH_KEYS)) return deny(PUBLISH_EXACTLY);
  // A first publish makes the page: exactly as printed, so it has its frames and the comments capability.
  if (page.url === null) {
    const { action, ...rest } = given;
    return isDeepStrictEqual(rest, publishInput(page)) && pageStill(page) ? allow("a storyboard BRIMM Video Studio staged") : deny(PUBLISH_EXACTLY);
  }
  if (given.capabilities !== undefined && !isDeepStrictEqual(given.capabilities, CAPABILITIES)) return deny(PUBLISH_EXACTLY);
  if (page.url === null ? given.url !== undefined : plainUrl(given.url) !== page.url) return deny(PUBLISH_EXACTLY);
  for (const key of ["title", "description", "icon"]) if (given[key] !== undefined && given[key] !== page[key]) return deny(PUBLISH_EXACTLY);
  if (given.root !== undefined && !exactly(given.root, page.stage)) return deny(PUBLISH_EXACTLY);
  if (given.files !== undefined) {
    if (!isObject(given.files)) return deny(PUBLISH_EXACTLY);
    const rels = page.files.slice(1).map((f) => f.rel);
    const keys = Object.keys(given.files);
    if (keys.length !== rels.length || !keys.every((key) => rels.includes(key))) return deny(PUBLISH_EXACTLY);
    for (const rel of rels) {
      const value = given.files[rel];
      const source = typeof value === "string" ? value : isObject(value) && only(value, ["from"]) ? value.from : undefined;
      if (typeof source !== "string" || source === "") return deny(PUBLISH_EXACTLY);
      const want = join(page.stage, rel);
      if (isAbsolute(source) ? !exactly(source, want) : !(given.root !== undefined && normalize(source) === source && source === rel)) return deny(PUBLISH_EXACTLY);
    }
  }
  if (!pageStill(page)) return deny(PUBLISH_EXACTLY);
  return allow("a storyboard BRIMM Video Studio staged");
}

/** A thread's or a cursor's id: never words. */
const COMMENT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const COMMENT_KEYS = { read: ["action", "url", "thread_id", "cursor"], resolve: ["action", "url", "thread_id"], reply: ["action", "url", "thread_id", "text"] };

/** What the opening answers to a call of Artifact or ArtifactComments, `input` as the PreToolUse hook is given it, for her folder
    `folder` in the home `home`: { decision: "allow"|"deny", reason }. Any other tool, a registry that can't be read, and anything these
    two would do but what the opening allows, are refused. */
export function openingDecision(input, { home, folder }) {
  const name = isObject(input) ? input.tool_name : undefined;
  const given = isObject(input) && isObject(input.tool_input) ? input.tool_input : null;
  if (!NARROW.includes(name) || given === null) return deny();
  const action = given.action;
  if (name === "Artifact" && action === "quickstart") {
    return only(given, ["action", "intent", "design_systems"]) && given.intent === "other" && given.design_systems === false ? allow("the read-only start of a page") : deny();
  }
  if (typeof home !== "string" || !isAbsolute(home) || typeof folder !== "string" || !isAbsolute(folder)) return deny();
  const pages = pagesIn(home, folder);
  if (pages === null) return deny();
  const recorded = (url) => (typeof url === "string" && !studioPage(url) ? pages.find((p) => p.url !== null && p.url === plainUrl(url)) ?? null : null);

  if (name === "Artifact") {
    if (action === undefined || action === "publish") {
      const page = pages.find((p) => exactly(given.file_path, p.file));
      return page ? publishOf(page, given) : deny();
    }
    if (action === "open") return only(given, ["action", "url"]) && recorded(given.url) ? allow("a storyboard's page, opened") : deny();
    return deny();
  }
  // ArtifactComments.
  if (!Object.hasOwn(COMMENT_KEYS, action) || !only(given, COMMENT_KEYS[action]) || !recorded(given.url)) return deny();
  for (const key of ["thread_id", "cursor"]) if (given[key] !== undefined && !(typeof given[key] === "string" && COMMENT_ID.test(given[key]))) return deny();
  if (action === "resolve" && given.thread_id === undefined) return deny();
  if (action === "reply" && (given.thread_id === undefined || given.text !== REPLY)) return deny();
  return allow(action === "read" ? "her notes on a storyboard" : action === "reply" ? "On it." : "a note on a storyboard, done");
}

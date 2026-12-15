// Three things Jason found in the first real Reel Kit storyboard (by-hand check RK7, 4 December 2026):
//   1. the worker judged the take's subject against the brand, and asked her in NEEDS for another take: a take may be about anything;
//   2. the beat times are on the edited timeline, and she had nothing of the cut to play: the worker makes a small copy of the cut with
//      its sound beside the storyboard (storyboard/cut.mp4), and Studio stages it with the page and puts a player on it;
//   3. the worker coloured words with an inline <span style=…>, which the storyboard's notes showed as text: the brief says never, and
//      Studio takes any markup out of a storyboard's notes before the page is staged.
// No test runs the real claude, Reel Kit's Python, ffmpeg or the Artifact tools.
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CUT_FILE, cleanNotes, pageOf, publishInput, stagePage, withCut } from "../storyboard-opening.js";
import { WORKER_TOOLS, workerDecision } from "../reel-kit-worker-tools.js";
import { binDir, kitDir, reelKitHome, venvPython } from "../reel-kit.js";

const CHECKOUT = fileURLToPath(new URL("../..", import.meta.url));
const WORKER = readFileSync(join(CHECKOUT, "tool", "reel-kit", "WORKER.md"), "utf8");
const FLAT = WORKER.replace(/\s+/g, " ");
const STYLE_MD = readFileSync(join(CHECKOUT, "tool", "brand", "reel-kit", "STYLE.md"), "utf8");

const homes = [];
after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});
const fresh = (name) => {
  const dir = mkdtempSync(join(tmpdir(), name));
  homes.push(dir);
  return dir;
};

/** The escaped markup RK7's storyboard showed in its notes, as storyboard.py wrote it (html.escape of the worker's words). */
const SPAN = "&lt;span style=&quot;color:#1F2D42;text-shadow:none&quot;&gt;RK7 upright test&lt;/span&gt;";

describe("the worker never judges what a take is about (RK7, 1)", () => {
  it("says a take may be about anything, and is edited as it is, whatever the brand note says the videos are for", () => {
    assert.match(FLAT, /Never judge what the take is about/);
    assert.match(FLAT, /a lifestyle video/);
    assert.match(FLAT, /edited as it is/);
  });
  it("keeps NEEDS for material the edit can't be made without, never the take's subject, its fit or another take", () => {
    assert.match(FLAT, /`NEEDS` is only for material you can't make this edit without/);
    assert.match(FLAT, /never a line about the take's subject, its message, its audience or its fit with the brand or the title, and never one asking for a different take/);
  });
  it("no longer tells the worker to say when the footage, the brand and the title don't line up", () => {
    assert.doesNotMatch(FLAT, /don't line up/);
  });
});

describe("no markup in the worker's words (RK7, 3)", () => {
  it("says words, titles and captions are plain words: no HTML, tag or style, colour only by Reel Kit's names", () => {
    assert.match(FLAT, /never HTML, a tag, a `style` or any other markup/);
    assert.match(FLAT, /Colour comes only by Reel Kit's own names/);
    assert.match(FLAT, /emphasis only by `\*word\*`/);
  });
  it("says what to do over a pale wall, the cause of RK7's inline navy: a kind that takes a colour name, with `ink`", () => {
    assert.match(FLAT, /a `phrase` or `number` you put over the picture is always given its `color`: `light`, or `ink` on a pale wall, never `accent`/i);
    // What the kit draws itself is said as the kit draws it: the hook's display line in Lavender (version 2.0's accent), never "white".
    assert.match(FLAT, /The kit draws the hook's display line in Lavender with its shadow: leave it so/);
    assert.match(FLAT, /never `accent` \(its default, Lavender, which the brand keeps off the picture\)/);
    assert.doesNotMatch(FLAT, /\bNavy\b|\bSand\b/);
    assert.doesNotMatch(FLAT, /as the kit draws the hook/);
  });
  it("gives the pack one rule for words over the picture, which agrees with its Never list and with the kit", () => {
    const flat = STYLE_MD.replace(/\s+/g, " ");
    assert.match(flat, /Over the picture: white words with a soft shadow; on a pale wall, Evergreen words instead\./);
    assert.match(flat, /Lavender over the picture only where the kit draws it \(the hook's display line\), never for words coloured by hand/);
    assert.doesNotMatch(flat, /whatever the colour of the wall/);
    // The Never line is about grounds (cards, plain backgrounds), not the picture.
    assert.match(flat, /Lavender, Peach, Sage or Plum words on a Cream or Lilac ground; white or Cream words on a Lavender, Peach or Sage ground; hand-coloured Lavender, Peach, Sage or Plum words over a photo/);
    assert.doesNotMatch(flat, /Accent Sand #C1AD97 on dark and footage/);
    assert.doesNotMatch(flat, /\bNavy\b|\bSand\b|\bSmoke\b/);
  });
});

describe("Studio takes markup out of a storyboard's notes (RK7, 3)", () => {
  it("leaves the words and takes the escaped tags out", () => {
    assert.equal(cleanNotes(`<li>Hook: “ / ${SPAN}”</li>`), "<li>Hook: “ / RK7 upright test”</li>");
    assert.equal(cleanNotes("<dd>&lt;b&gt;bold&lt;/b&gt; and &lt;br/&gt;&lt;i class=&quot;x&quot;&gt;it&lt;/i&gt;</dd>"), "<dd>bold and it</dd>");
  });
  it("keeps prose that holds a less-than and a greater-than, and a tag named in words", () => {
    for (const words of ["<p>x &lt;y and y&gt; z</p>", "<p>Use the &lt;video&gt; tag</p>", "<p>a &lt;b and c&gt; d</p>", "<p>&lt;a and b&gt;</p>"]) {
      assert.equal(cleanNotes(words), words);
    }
  });
  it("keeps the page's own markup and a plain less-than in the words", () => {
    const page = "<!doctype html><title>a &lt; b</title><p class=\"x\">3 &lt; 5 and &lt;3</p>";
    assert.equal(cleanNotes(page), page);
  });
  it("stages a storyboard with its notes cleaned", () => {
    const { home, folder, from } = storyboard(`<!doctype html><header class="top"><h1>t</h1></header><ul><li>${SPAN}</li></ul>`);
    const staged = stagePage(home, folder, { from, slug: "7b1319-main-v2", kind: "storyboard", episode: "e", title: "t" });
    const html = readFileSync(staged.file, "utf8");
    assert.ok(!html.includes("&lt;span"), html);
    assert.ok(html.includes("<li>RK7 upright test</li>"), html);
  });
});

/** A Reel Kit project's storyboard folder, as storyboard.py writes it, with `cut` (the worker's copy of the cut) when given; and a home and
    her folder for staging it. */
function storyboard(page, { cut = null, cutOlder = false } = {}) {
  const home = fresh("rk7 home-");
  const folder = join(home, "Studio");
  mkdirSync(folder, { recursive: true });
  const sb = join(home, "work", "RK7 v2", "storyboard");
  mkdirSync(join(sb, "frames"), { recursive: true });
  writeFileSync(join(sb, "frames", "f000.jpg"), "a frame");
  writeFileSync(join(sb, "files.json"), JSON.stringify(["frames/f000.jpg"]));
  writeFileSync(join(sb, "index.html"), page);
  if (cut !== null) {
    writeFileSync(join(sb, CUT_FILE), cut);
    const t = Date.now() / 1000;
    utimesSync(join(sb, "index.html"), t, t);
    utimesSync(join(sb, CUT_FILE), cutOlder ? t - 600 : t + 1, cutOlder ? t - 600 : t + 1);
  }
  return { home, folder, from: sb };
}

/** An mp4's top boxes as ffmpeg writes them with +faststart: ftyp, then moov, then the media; `finished` false leaves the moov out, as a
    run stopped before its end leaves it. `size` pads the media to that many bytes. */
function mp4({ finished = true, size = 64 } = {}) {
  const box = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(8 + body.length);
    head.write(type, 4, "latin1");
    return Buffer.concat([head, body]);
  };
  const parts = [box("ftyp", Buffer.from("isom\0\0\x02\0isomiso2avc1mp41", "latin1"))];
  if (finished) parts.push(box("moov", Buffer.alloc(24)));
  const used = parts.reduce((n, b) => n + b.length, 0);
  parts.push(box("mdat", Buffer.alloc(Math.max(0, size - used - 8))));
  return Buffer.concat(parts);
}

const PAGE = "<!doctype html><html><body><header class=\"top\"><h1>RK7 upright test</h1></header><main>beats</main></body></html>";

describe("a playable copy of the cut beside the storyboard (RK7, 2)", () => {
  it("puts a player for cut.mp4 under the page's header", () => {
    const html = withCut(PAGE);
    const header = html.indexOf("</header>");
    const video = html.indexOf(`<video`);
    assert.ok(header >= 0 && video > header && video < html.indexOf("<main>"), html);
    assert.match(html, new RegExp(`<video [^>]*src="${CUT_FILE}"`));
    assert.match(html, /controls/);
    assert.match(html, new RegExp(`<a href="${CUT_FILE}"`));
  });
  it("puts it at the top of the body on a page with no header", () => {
    const html = withCut("<!doctype html><body class=\"b\"><main>beats</main></body>");
    assert.ok(html.indexOf("<video") > html.indexOf("<body class=\"b\">") && html.indexOf("<video") < html.indexOf("<main>"), html);
  });
  it("stages the worker's cut.mp4 with the page, links it, and publishes it among the page's files", () => {
    const { home, folder, from } = storyboard(PAGE, { cut: mp4() });
    const staged = stagePage(home, folder, { from, slug: "7b1319-main-v2", kind: "storyboard", episode: "e", title: "t" });
    assert.ok(staged.files.includes(CUT_FILE), staged.files.join(", "));
    assert.deepEqual(readFileSync(join(staged.stage, CUT_FILE)), mp4());
    assert.match(readFileSync(staged.file, "utf8"), new RegExp(`src="${CUT_FILE}"`));
    const input = publishInput(pageOf(home, "7b1319-main-v2"));
    assert.equal(input.files[CUT_FILE], join(staged.stage, CUT_FILE));
  });
  it("leaves out a cut older than the page (one from an earlier version), and a page with none has no player", () => {
    for (const given of [{ cut: mp4(), cutOlder: true }, {}]) {
      const { home, folder, from } = storyboard(PAGE, given);
      const staged = stagePage(home, folder, { from, slug: "7b1319-main-v2", kind: "storyboard", episode: "e", title: "t" });
      assert.ok(!staged.files.includes(CUT_FILE));
      assert.doesNotMatch(readFileSync(staged.file, "utf8"), /<video/);
    }
  });
  it("leaves out a cut too large for a page, or one whose run stopped before its end, and stages the rest", () => {
    for (const cut of [mp4({ size: (15 << 20) + 1 }), mp4({ finished: false }), Buffer.from("not an mp4 at all")]) {
      const { home, folder, from } = storyboard(PAGE, { cut });
      const staged = stagePage(home, folder, { from, slug: "7b1319-main-v2", kind: "storyboard", episode: "e", title: "t" });
      assert.ok(!staged.files.includes(CUT_FILE));
      assert.ok(staged.files.includes("frames/f000.jpg"));
      assert.doesNotMatch(readFileSync(staged.file, "utf8"), /<video/);
    }
  });
  it("leaves out a cut that would take the page past 64 MB in all", () => {
    const { home, folder, from } = storyboard(PAGE, { cut: mp4({ size: 14 << 20 }) });
    const frames = [];
    for (let i = 1; i <= 4; i++) {
      writeFileSync(join(from, "frames", `big${i}.jpg`), Buffer.alloc(14 << 20));
      frames.push(`frames/big${i}.jpg`);
    }
    writeFileSync(join(from, "files.json"), JSON.stringify(["frames/f000.jpg", ...frames]));
    const staged = stagePage(home, folder, { from, slug: "7b1319-main-v2", kind: "storyboard", episode: "e", title: "t" });
    assert.ok(!staged.files.includes(CUT_FILE));
    assert.equal(staged.files.length, 5);
  });
  it("never puts a cut on a style board", () => {
    const { home, folder, from } = storyboard(PAGE, { cut: mp4() });
    const staged = stagePage(home, folder, { from, slug: "style-board", kind: "style-board", title: "t" });
    assert.ok(!staged.files.includes(CUT_FILE));
    assert.doesNotMatch(readFileSync(staged.file, "utf8"), /<video/);
  });

  it("tells the worker to make it after every storyboard, with the exact ffmpeg command, which its guard and allow list let through", () => {
    const home = fresh("rk7 worker-");
    const kit = kitDir(home);
    mkdirSync(join(kit, "pipeline"), { recursive: true });
    mkdirSync(dirname(venvPython(home)), { recursive: true });
    writeFileSync(venvPython(home), "#!/bin/sh\n");
    const bin = binDir(home);
    mkdirSync(bin, { recursive: true });
    const project = join(home, "BRIMM Video Work", "RK7", "RK7 upright test main 7b1319 Reel Kit v2");
    for (const f of ["public", "storyboard"]) mkdirSync(join(project, f), { recursive: true });
    writeFileSync(join(project, "edit.py"), "TITLE = \"RK7\"\n");
    const m = /`("BIN\/ffmpeg" -protocol_whitelist file,pipe -y -i "PROJECT\/public\/clean\.mp4"[^`]*"PROJECT\/storyboard\/cut\.mp4")`/.exec(FLAT);
    assert.ok(m, "WORKER.md gives the command for the cut");
    assert.match(m[1], /-i "PROJECT\/public\/master\.wav"/);
    assert.match(m[1], /scale=360:-2/);
    const command = m[1].replaceAll("BIN", bin).replaceAll("PROJECT", project);
    const ctx = { project, kit, rkHome: reelKitHome(home), bin };
    const said = workerDecision({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, description: "the cut" }, cwd: project, session_id: "s" }, ctx);
    assert.equal(said.decision, "pass", JSON.stringify(said));
    const { allowed } = WORKER_TOOLS(ctx);
    const listed = allowed.some((rule) => {
      const r = /^Bash\((.*)\)$/s.exec(rule);
      if (!r) return false;
      const loose = r[1].endsWith(" *");
      const body = (loose ? r[1].slice(0, -2) : r[1]).split("*").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
      return new RegExp(`^${body}${loose ? "(?: .*)?" : ""}$`).test(command);
    });
    assert.ok(listed, "the worker's settings allow it");
    // The storyboard step says when: right after storyboard.py, every version.
    assert.match(FLAT, /right after `storyboard\.py`, every version/);
  });
});

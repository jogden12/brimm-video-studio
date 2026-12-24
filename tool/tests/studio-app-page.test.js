// The page beside her chat in the app (L5, part 3): a guide, a storyboard or her style board, shown from its staged folder by a web view
// that holds it there (PageRule.swift, PageView.swift). The rules and the moves are asked of studio-check; a hostile page is loaded by it
// in a window that is never shown, with a listener on 127.0.0.1 counting every connection made.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { PAGE_WORDS } from "../chat-page.js";
import { check, checkerPath, noChecker } from "./studio-app-check.js";

const SOURCES = new URL("../studio-app/Sources/", import.meta.url);
const source = (name) => readFileSync(new URL(name, SOURCES), "utf8");
const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"])\/\/.*$/gm, "$1");

const ask = (command, args = [], input) => {
  const r = check(command, args, input === undefined ? {} : { input });
  assert.equal(r.status, 0, `${command} ${args.join(" ")}\n${r.stderr}`);
  return r.json;
};

/** A PNG of `side` by `side` pixels of one colour. */
function png(side, [red, green, blue]) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([head, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(side).fill([red, green, blue]).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.concat(Array(side).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}

/** A page that tries to leave its folder, call out, run a script and move on, in the folder `inner` of a made-up stage. Its own picture
    is red; every picture outside its folder is blue. */
function hostile(t, inner, port) {
  const top = realpathSync.native(mkdtempSync(join(tmpdir(), "brimm-page-")));
  t.after(() => rmSync(top, { recursive: true, force: true }));
  const folder = join(top, inner);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "red.png"), png(100, [255, 0, 0]));
  writeFileSync(join(folder, "..", "blue.png"), png(100, [0, 0, 255]));
  writeFileSync(join(folder, "..", "outside.html"), "<!doctype html><title>outside</title><body style='background:#00f'></body>");
  const net = `http://127.0.0.1:${port}`;
  const blue = pathToFileURL(join(folder, "..", "blue.png")).href;
  writeFileSync(join(folder, "index.html"), `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=${net}/refresh">
<meta http-equiv="refresh" content="0; url=../outside.html">
<link rel="stylesheet" href="${net}/style.css">
<link rel="stylesheet" href="../outside.css">
<link rel="preconnect" href="${net}">
<link rel="prefetch" href="${net}/prefetch">
<link rel="preload" as="image" href="${net}/preload.png">
<style>@import url("${net}/import.css"); @font-face { font-family: away; src: url("${net}/font.ttf"); }
body { font-family: away; margin: 0; background: #fff url("${net}/back.png"); } img, object { display: block; width: 100px; height: 100px; }</style>
</head><body><p>Made up.</p>
<img src="red.png">
<img src="../blue.png"><img src="..%2Fblue.png"><img src="%2e%2e/blue.png"><img src="${blue}">
<img src="${net}/picture.png">
<object data="../blue.png" type="image/png"></object>
<iframe src="../outside.html"></iframe><iframe src="${net}/frame"></iframe>
<video src="${net}/video.mp4" autoplay muted preload="auto" width="100" height="50"></video>
<svg width="100" height="100"><image href="../blue.png" width="100" height="100"/><image href="${net}/svg.png" width="10" height="10"/></svg>
<script>document.title = "ran"; new Image().src = "${net}/script.png";</script>
<script src="${net}/script.js"></script>
</body></html>`);
  writeFileSync(join(folder, "..", "outside.css"), "body { background: #00f !important; }");
  return folder;
}

/** A listener on this Mac alone that counts each connection made to it. */
async function listener(t) {
  let connections = 0;
  let bytes = 0;
  const server = createServer((socket) => {
    connections++;
    socket.on("error", () => {});
    socket.on("data", (data) => {
      bytes += data.length;
      socket.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    });
    setTimeout(() => socket.destroy(), 1000).unref();
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  return { port: server.address().port, count: () => connections, asked: () => bytes };
}

/** studio-check's page-load, run beside this process so that its listener answers. Null where there is no window server. */
const load = (t, args) =>
  new Promise((done, failed) => {
    execFile(checkerPath(), ["page-load", ...args], { timeout: 180000, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      if (error?.code === 3) return done(null);
      if (error) return failed(new Error(`page-load: ${error.message}\n${stderr}`));
      done(JSON.parse(stdout));
    });
  });

describe("the page beside the chat: what may be loaded", { skip: noChecker }, () => {
  it("blocks everything, then lets through the page's own folder and what is written in the page", () => {
    const rules = ask("page-rules", ["/private/tmp/it's (one) + é.v1/v[1]"]);
    assert.deepEqual(rules.map((r) => r.action.type), ["block", "ignore-previous-rules", "ignore-previous-rules"]);
    assert.equal(rules[0].trigger["url-filter"], ".*");
    // The Mac writes a letter with its accent as two (é as e and the accent), in the rule as in the address the page is loaded from.
    assert.equal(rules[1].trigger["url-filter"], "^file:///private/tmp/it's%20\\(one\\)%20\\+%20e%CC%81\\.v1/v%5B1%5D/");
    assert.equal(rules[2].trigger["url-filter"], "^data:");
    assert.equal(rules[1].trigger["url-filter-is-case-sensitive"], true);
  });

  it("goes to the page's own places, opens the cut on a click, and goes nowhere else", () => {
    const folder = "/private/tmp/stage/v1";
    const page = `file://${folder}/index.html`;
    const move = (url, clicked = true, fresh = false) => ask("page-move", [folder, url, String(clicked), String(fresh)]);
    assert.equal(move(page, false), "show");
    assert.equal(move(`${page}#beat-3`), "show");
    assert.equal(move(`file://${folder}/cut.mp4`), "cut");
    assert.equal(move(`file://${folder}/cut.mp4`, true, true), "cut");
    for (const [url, clicked, fresh] of [
      [`file://${folder}/cut.mp4`, false], ["file:///private/tmp/stage/cut.mp4"], ["file:///etc/hosts"], ["https://claude.ai/x"], ["javascript:1"],
      [`file://${folder}/other.html`], [`file://${folder}/../v1/other.html`], [`file://elsewhere${folder}/index.html`], [`${page}?x=1`], [page, true, true], ["data:text/html,x"], ["about:blank", false]
    ]) assert.equal(move(url, clicked ?? true, fresh ?? false), "refuse", url);
  });
});

describe("the page beside the chat: a hostile page", { skip: noChecker }, () => {
  for (const inner of ["stage/v1", "it's (one) + é/v1"]) {
    it(`makes no connection, reads nothing outside its folder, opens nothing and stays, in ${inner}`, async (t) => {
      const net = await listener(t);
      const folder = hostile(t, inner, net.port);
      const r = await load(t, [folder, "3"]);
      if (!r) return t.skip("no window server");
      assert.equal(r.loaded, true, JSON.stringify(r));
      assert.equal(net.count(), 0, "no connection");
      assert.ok(r.red > 500, `its own picture is drawn: ${JSON.stringify(r)}`);
      assert.equal(r.blue, 0, "nothing from outside its folder is drawn");
      assert.equal(r.title, "", "no script ran");
      assert.deepEqual(r.opened, []);
      assert.equal(decodeURIComponent(r.url).normalize("NFC"), `file://${join(folder, "index.html")}`.normalize("NFC"), "it is still on the page");
      assert.equal(r.drags, 0, "a file dropped on it goes to the window");
    });
  }

  // A click is stood in for by the app's own script, which the page's ban does not stop: a link gives the same move as her click.
  // WebKit opens a connection to a clicked link's host before it asks what to do, past the content rule. Nothing is asked over it,
  // and on macOS 14 and later the view's connections to any other machine are sent to a port where nothing listens. This Mac's own
  // addresses are not sent there, so the listener here hears the connection and no request.
  for (const [name, href, cut] of [["a web address", "http://127.0.0.1:PORT/clicked", false], ["a file of the Mac's", "file:///etc/hosts", false],
    ["a page beside the folder", "../outside.html", false], ["the cut", "cut.mp4", true]]) {
    it(`${cut ? "opens" : "goes nowhere for"} ${name} she clicks`, async (t) => {
      const net = await listener(t);
      const folder = hostile(t, "stage/v1", net.port);
      writeFileSync(join(folder, "cut.mp4"), "made up");
      writeFileSync(join(folder, "index.html"), `<!doctype html><title>links</title><a id="it" href="${href.replace("PORT", net.port)}"${cut ? ' target="_blank" rel="noopener"' : ""}>go</a>`);
      const r = await load(t, [folder, "3", "click"]);
      if (!r) return t.skip("no window server");
      assert.equal(r.loaded, true, JSON.stringify(r));
      assert.equal(net.asked(), 0, "nothing is asked of the address");
      assert.equal(r.url, pathToFileURL(join(folder, "index.html")).href);
      assert.deepEqual(r.opened, cut ? [pathToFileURL(join(folder, "cut.mp4")).href] : []);
    });
  }

  // What makes the run above mean something: the same page in a web view with none of this calls out and reads outside.
  it("would call out and read outside its folder in a plain web view", async (t) => {
    const net = await listener(t);
    const folder = hostile(t, "stage/v1", net.port);
    const r = await load(t, [folder, "3", "plain"]);
    if (!r) return t.skip("no window server");
    assert.ok(net.count() > 0, "the listener hears a plain view");
  });
});

describe("what the pane says and leaves at its sides, by the page's kind", { skip: noChecker }, () => {
  it("gives the guide, written for paper, the title's margin, and none to the pages that have their own", () => {
    assert.deepEqual(["guide", "storyboard", "style-board"].map((kind) => ask("page-kind", [kind]).margin), [20, 0, 0]);
  });

  it("names a next step her skill has for a page that couldn't be shown", () => {
    assert.deepEqual(["guide", "storyboard", "style-board"].map((kind) => ask("page-kind", [kind]).fault), [PAGE_WORDS.pageFault, PAGE_WORDS.pageFault, PAGE_WORDS.stylePageFault]);
    assert.match(PAGE_WORDS.stylePageFault, /"show my style"/);
    assert.match(readFileSync(new URL("../studio/SKILL.md", import.meta.url), "utf8"), /"Show my style"[^\n]*`reelkit style show`/);
  });

  it("is what the pane draws", () => {
    const pane = codeOf(source("PagePane.swift"));
    assert.ok(pane.includes("pageFaultLine(kind: page.kind)"));
    assert.ok(pane.includes(".padding(.horizontal, CGFloat(pageMargin(kind: page.kind)))"));
  });
});

describe("the page beside the chat: the source", () => {
  it("reaches no network and runs no script of its own, and only two files make a web view's setup", () => {
    for (const name of ["PageView.swift", "PageRule.swift", "PagePane.swift"]) {
      assert.doesNotMatch(codeOf(source(name)), /https?:|evaluateJavaScript|WKUserScript|URLSession|loadHTMLString/, name);
    }
    const making = readdirSync(SOURCES).filter((name) => name.endsWith(".swift") && codeOf(source(name)).includes("WKWebViewConfiguration()")).sort();
    assert.deepEqual(making, ["GuidePDF.swift", "PageView.swift"]);
    const view = codeOf(source("PageView.swift"));
    for (const want of ["allowsContentJavaScript = false", ".nonPersistent()", "loadFileURL(", "allowingReadAccessTo:", "unregisterDraggedTypes()", "compileContentRuleList(", "proxyConfigurations = [ProxyConfiguration(socksv5Proxy: nowhere)]"]) {
      assert.ok(view.includes(want), want);
    }
    assert.equal((view.match(/WKWebView\(|PageWebView\(/g) ?? []).length, 1, "a view is made in one place");
    assert.match(codeOf(source("PagePane.swift")), /pageFaultLine/);
  });
});

// Studio's guard in front of Reel Kit's local storyboard page (tool/reel-kit/serve-guard.py; Jason's decision of 15 Dec 2026). Reel Kit's
// storyboard/serve.py takes a note from any web page her browser has open: it checks no Origin, no Host and no content type. The guard runs
// serve.py as it is (Reel Kit's file untouched) behind three checks: a request whose Host is not the page's own address, a POST whose Origin
// is not the page's own (or that has none), and a POST that is not JSON are each refused, and nothing reaches serve.py.
//
// These tests run Python (python3 on PATH, by its -I as Studio runs the page), so they are skipped where there is none. The first part runs
// a made-up serve.py shaped as Reel Kit's (its handler made inside main()); the second runs Reel Kit's own, the very file the pin gives, from
// this Mac's installed kit when it is there and is that file (by its SHA-256), and is skipped otherwise (in CI). Each run listens on a port
// of its own on 127.0.0.1, never the page's 8765, so that a page she has open is never met.
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { kitDir } from "../reel-kit.js";

const GUARD = fileURLToPath(new URL("../reel-kit/serve-guard.py", import.meta.url));
/** Reel Kit 1.2.0's storyboard/serve.py, as the pin's kit holds it (read on the Mac Studio, 15 Dec 2026). */
const SERVE_SHA256 = "099691a521628e6613e921926682ec031f01e9e4f908df3b1ec961ef1de67539";
const PYTHON = spawnSync("python3", ["-I", "-c", "import http.server, runpy"], { encoding: "utf8" }).status === 0 ? "python3" : null;
const realServe = join(kitDir(homedir()), "storyboard", "serve.py");
const realThere = existsSync(realServe) && createHash("sha256").update(readFileSync(realServe)).digest("hex") === SERVE_SHA256;

/** A made-up serve.py with Reel Kit's shape: its handler a class made inside main(), on Python's own SimpleHTTPRequestHandler; GET
    /api/notes gives the notes, POST /api/notes adds { beat, text } to notes.json, anything else is served from the folder. */
const MADE_UP_SERVE = `import http.server, json, os, sys

def main():
    root = os.path.abspath(sys.argv[1])
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8765
    notes_path = os.path.join(root, "notes.json")

    def read_notes():
        try:
            return json.load(open(notes_path))
        except (OSError, ValueError):
            return []

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=root, **kw)

        def log_message(self, *a):
            pass

        def _json(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path.split("?")[0].endswith("/api/notes"):
                return self._json(200, read_notes())
            return super().do_GET()

        def do_POST(self):
            n = int(self.headers.get("Content-Length", 0))
            note = json.loads(self.rfile.read(n))
            notes = read_notes()
            notes.append({"beat": note["beat"], "text": note["text"]})
            json.dump(notes, open(notes_path, "w"))
            return self._json(200, {"ok": True})

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Storyboard: http://127.0.0.1:{port}/", flush=True)
    srv.serve_forever()

if __name__ == "__main__":
    main()
`;

const tops = [];
after(() => {
  for (const top of tops) rmSync(top, { recursive: true, force: true });
});

/** A port no one is listening on, on 127.0.0.1. */
const freePort = () =>
  new Promise((done, fail) => {
    const server = createServer();
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

/** `serve` run through the guard, as pageStart runs it (Python -I, the guard, serve.py, the storyboard folder, --port), on a storyboard
    folder of its own: { port, storyboard, stop }, once it says it is up. */
async function served(serve) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "rk guard-")));
  tops.push(top);
  const storyboard = join(top, "storyboard");
  mkdirSync(storyboard);
  writeFileSync(join(storyboard, "index.html"), "<!doctype html><title>the storyboard</title>");
  const port = await freePort();
  const child = spawn(PYTHON, ["-I", GUARD, serve, storyboard, "--port", String(port)], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  const ended = new Promise((done) => child.on("close", done));
  const until = Date.now() + 10000;
  while (!out.includes(`http://127.0.0.1:${port}/`) && child.exitCode === null && Date.now() < until) await new Promise((r) => setTimeout(r, 25));
  assert.ok(out.includes(`http://127.0.0.1:${port}/`), `the page said it is up\n${out}\n${err}`);
  return {
    port,
    storyboard,
    notes: () => (existsSync(join(storyboard, "notes.json")) ? JSON.parse(readFileSync(join(storyboard, "notes.json"), "utf8")) : []),
    stop: async () => {
      child.kill("SIGKILL");
      await ended;
    }
  };
}

/** One request sent as it is written, byte for byte, and the status the page answers with (0 when it closes without one). */
const asked = (port, text) =>
  new Promise((done) => {
    const socket = connect(port, "127.0.0.1");
    let got = "";
    socket.on("connect", () => socket.write(text));
    socket.on("data", (d) => (got += d));
    const end = () => done({ status: Number(/^HTTP\/1\.[01] (\d{3})/.exec(got)?.[1] ?? 0), text: got });
    socket.on("end", end);
    socket.on("error", end);
    socket.setTimeout(5000, () => socket.destroy());
  });

/** A request with these header lines (each "Name: value"), and a body when there is one. */
const request = (method, path, headers, body = "") =>
  `${method} ${path} HTTP/1.1\r\n${[...headers, "Connection: close", ...(body ? [`Content-Length: ${Buffer.byteLength(body)}`] : [])].map((h) => `${h}\r\n`).join("")}\r\n${body}`;

/** What the guard is checked for, on the page program `serve`. */
function guarded(serve) {
  const note = JSON.stringify({ beat: "p01", text: "Shorter." });
  const own = (port) => ({ host: `Host: 127.0.0.1:${port}`, origin: `Origin: http://127.0.0.1:${port}` });

  it("saves an honest note: JSON, POSTed from the page's own address", async () => {
    const page = await served(serve());
    try {
      const { host, origin } = own(page.port);
      const r = await asked(page.port, request("POST", "/api/notes", [host, origin, "Content-Type: application/json"], note));
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(page.notes().map((n) => [n.beat, n.text]), [["p01", "Shorter."]]);
      // The page itself, and its notes, are served to its own address.
      assert.equal((await asked(page.port, request("GET", "/", [host]))).status, 200);
      assert.equal((await asked(page.port, request("GET", "/api/notes", [host]))).status, 200);
    } finally {
      await page.stop();
    }
  });

  it("refuses a note POSTed from another web page, or with no Origin at all", async () => {
    const page = await served(serve());
    try {
      const { host } = own(page.port);
      for (const origin of ["Origin: https://example.com", "Origin: null", `Origin: http://localhost:${page.port}`, `Origin: http://127.0.0.1:${page.port + 1}`, `Origin: https://127.0.0.1:${page.port}`, null]) {
        const r = await asked(page.port, request("POST", "/api/notes", [host, ...(origin ? [origin] : []), "Content-Type: application/json"], note));
        assert.equal(r.status, 403, `${origin}: ${r.text}`);
      }
      // Two Origins, one of them its own, is no answer to whose page it is.
      const { origin } = own(page.port);
      assert.equal((await asked(page.port, request("POST", "/api/notes", [host, origin, "Origin: https://example.com", "Content-Type: application/json"], note))).status, 403);
      assert.deepEqual(page.notes(), [], "no note saved");
    } finally {
      await page.stop();
    }
  });

  it("refuses any request whose Host is not the page's own address: another name for this Mac, another port, none, or two", async () => {
    const page = await served(serve());
    try {
      const { origin } = own(page.port);
      for (const hosts of [["Host: evil.example.com"], [`Host: evil.example.com:${page.port}`], [`Host: localhost:${page.port}`], ["Host: 127.0.0.1"], [`Host: 127.0.0.1:${page.port + 1}`], [], [`Host: 127.0.0.1:${page.port}`, "Host: evil.example.com"]]) {
        assert.equal((await asked(page.port, request("GET", "/", hosts))).status, 403, `GET with ${hosts.join(", ") || "no Host"}`);
        assert.equal((await asked(page.port, request("GET", "/api/notes", hosts))).status, 403, `its notes, with ${hosts.join(", ") || "no Host"}`);
        assert.equal((await asked(page.port, request("POST", "/api/notes", [...hosts, origin, "Content-Type: application/json"], note))).status, 403, `POST with ${hosts.join(", ") || "no Host"}`);
      }
      assert.deepEqual(page.notes(), [], "no note saved");
    } finally {
      await page.stop();
    }
  });

  it("refuses a note that is not JSON, even from the page's own address", async () => {
    const page = await served(serve());
    try {
      const { host, origin } = own(page.port);
      for (const type of ["Content-Type: text/plain", "Content-Type: text/plain;charset=UTF-8", "Content-Type: application/x-www-form-urlencoded", "Content-Type: multipart/form-data; boundary=x", "Content-Type: application/jsonp", null]) {
        const r = await asked(page.port, request("POST", "/api/notes", [host, origin, ...(type ? [type] : [])], note));
        assert.equal(r.status, 415, `${type}: ${r.text}`);
      }
      assert.deepEqual(page.notes(), [], "no note saved");
      // JSON with its character set named is JSON.
      assert.equal((await asked(page.port, request("POST", "/api/notes", [host, origin, "Content-Type: application/json; charset=utf-8"], note))).status, 200);
      assert.equal(page.notes().length, 1);
    } finally {
      await page.stop();
    }
  });
}

describe("the guard in front of the local storyboard page, on a made-up serve.py of Reel Kit's shape", { skip: PYTHON ? false : "no python3 on this computer" }, () => {
  const madeUp = () => {
    const top = realpathSync(mkdtempSync(join(tmpdir(), "rk serve-")));
    tops.push(top);
    writeFileSync(join(top, "serve.py"), MADE_UP_SERVE);
    return join(top, "serve.py");
  };
  guarded(madeUp);
});

describe("the guard in front of Reel Kit's own serve.py, the pinned one", { skip: !PYTHON ? "no python3 on this computer" : realThere ? false : "Reel Kit's pinned serve.py is not on this computer" }, () => {
  guarded(() => realServe);
});

#!/usr/bin/env python3
"""BRIMM Video Studio's guard in front of Reel Kit's local storyboard page (Jason's decision of 15 Dec 2026).

Reel Kit's storyboard/serve.py serves a storyboard on 127.0.0.1 and saves a note POSTed to /api/notes. It checks no Origin, no Host and no
content type, so any web page open in her browser could post a note while the page runs (a plain text POST needs no browser preflight),
and a site that points its own name at 127.0.0.1 could read the page. This runs serve.py as it is, Reel Kit's file untouched, with three
checks made on every request before serve.py sees it:
  - a request whose Host is not exactly the page's own address (127.0.0.1:<port>, one Host header) is refused (403);
  - a request that is not a GET or HEAD (a POST, above all) whose Origin is not exactly the page's own (http://127.0.0.1:<port>, one
    Origin header) is refused (403): no Origin at all is refused too, and browsers send one with every POST;
  - such a request whose content type is not JSON (application/json, a character set allowed after it) is refused (415).
serve.py makes its request handler inside its own main(), so the checks are put on the handler class it is built on: Python's own
http.server.BaseHTTPRequestHandler.parse_request, which every request goes through before any do_GET or do_POST.

Studio runs it by Reel Kit's Python, isolated, under the page's own sandbox profile (reel-kit-page.js pageStart), with serve.py's own
arguments after serve.py's path:
    PY -I tool/reel-kit/serve-guard.py KIT/storyboard/serve.py <storyboard folder> --port 8765
"""
import http.server
import runpy
import sys

# What the page answers to: set from serve.py's own arguments before serve.py starts.
_HOST = None
_ORIGIN = None
# The two methods that only read; everything else must come from the page itself, as JSON.
_READS = ("GET", "HEAD")
# The most of a refused request's body read before the answer (serve.py reads at most 16 KB of a note): read so that the refusal reaches
# the asker before the connection is closed, never kept.
_DRAIN_MOST = 16384

_parse_request = http.server.BaseHTTPRequestHandler.parse_request


def _one(headers, name):
    """The one value of header `name`, or None when there is none or more than one."""
    got = headers.get_all(name) or []
    return got[0].strip() if len(got) == 1 else None


def _refuse(handler, code, why):
    try:
        n = int(handler.headers.get("Content-Length", 0) or 0)
        if 0 < n <= _DRAIN_MOST:
            handler.rfile.read(n)
    except (ValueError, OSError):
        pass
    handler.send_error(code, why)
    return False


def _guarded_parse_request(self):
    if not _parse_request(self):
        return False
    if _one(self.headers, "Host") != _HOST:
        return _refuse(self, 403, "This page answers on its own address only")
    if self.command not in _READS:
        if _one(self.headers, "Origin") != _ORIGIN:
            return _refuse(self, 403, "Notes are taken from this page only")
        kind = _one(self.headers, "Content-Type")
        if kind is None or kind.split(";", 1)[0].strip().lower() != "application/json":
            return _refuse(self, 415, "A note is sent as JSON")
    return True


def main():
    global _HOST, _ORIGIN
    if len(sys.argv) < 3:
        sys.exit("usage: serve-guard.py <Reel Kit's storyboard/serve.py> <storyboard folder> [--port 8765]")
    serve = sys.argv[1]
    sys.argv = [serve] + sys.argv[2:]
    # The port as serve.py reads it from the same arguments.
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8765
    _HOST = f"127.0.0.1:{port}"
    _ORIGIN = f"http://{_HOST}"
    http.server.BaseHTTPRequestHandler.parse_request = _guarded_parse_request
    runpy.run_path(serve, run_name="__main__")


if __name__ == "__main__":
    main()

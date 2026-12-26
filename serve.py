#!/usr/bin/env python3
"""Run the app locally:  python3 serve.py [port]

The browser keeps its own workout data per address, so data entered at
localhost is separate from data entered on the hosted version.
"""
import functools
import http.server
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".webmanifest": "application/manifest+json",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def make_server(port=8000, root=ROOT):
    handler = functools.partial(Handler, directory=str(root))
    return http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f"Twenty is running at http://localhost:{port}  (Ctrl+C to stop)")
    try:
        make_server(port).serve_forever()
    except KeyboardInterrupt:
        pass

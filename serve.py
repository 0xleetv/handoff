#!/usr/bin/env python3
"""Static frontend + same-origin proxy to the local PowerContext Server.
Local run: python3 serve.py  (then open http://127.0.0.1:8000)
Hosted run: PORT env sets the listen port (Hugging Face Spaces: 7860)."""
import json, os, urllib.request
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

PC = "http://127.0.0.1:18080"
PORT = int(os.environ.get("PORT", "8000"))

class Handler(SimpleHTTPRequestHandler):
    def _proxy(self):
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n) if n else b""
        req = urllib.request.Request(PC + self.path[3:], data=body,
            headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req) as r:
                data, code = r.read(), r.status
        except urllib.error.HTTPError as e:
            data, code = e.read(), e.code
        except Exception as e:
            data, code = json.dumps({"error": str(e)}).encode(), 502
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers(); self.wfile.write(data)

    def do_POST(self):
        if self.path.startswith("/pc/"): self._proxy()
        else: self.send_error(404)

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()

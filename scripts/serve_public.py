"""
Lightweight static server for D:\PhotoBookingWeb\dist-public (privacy-safe).
Supports clean SPA route /admin -> /admin.html for live public preview testing.
"""
import functools
import http.server
import socketserver
from pathlib import Path

PUBLIC_DIR = Path(r"D:\PhotoBookingWeb\dist-public")


class CleanStaticHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        clean_path = self.path.split("?", 1)[0].rstrip("/")
        if clean_path == "/admin":
            self.path = "/admin.html"
        elif clean_path == "/api/health":
            self.send_response(404)
            self.end_headers()
            return
        return super().do_GET()

    def end_headers(self):
        p = self.path.lower()
        if p.endswith((".html", ".json")) or p in ("/", "/admin"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        elif "/assets/images/" in p:
            self.send_header("Cache-Control", "public, max-age=86400")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    handler = functools.partial(CleanStaticHandler, directory=str(PUBLIC_DIR))
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", 5055), handler) as httpd:
        print("Serving sanitized dist-public at http://127.0.0.1:5055", flush=True)
        httpd.serve_forever()

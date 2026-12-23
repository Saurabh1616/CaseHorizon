"""
Live news for the published site. Vercel's network keeps each answer for 5 minutes, so
however many people are reading, the feeds are fetched at most about once in that time.
"""
import json
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))

from sync_live_intelligence import collect, load_previous  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        result = collect(load_previous())
        body = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(200 if result else 503)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400" if result else "no-store")
        self.end_headers()
        self.wfile.write(body)

"""ig-fetch: reads a public Instagram post (caption + every carousel image URL).

Runs on the Oracle VM behind Caddy, loopback only. Called by the Next.js route
/api/internal/telegram-extract with a bearer secret. Standard library HTTP
server + instaloader; no other dependencies.

Env (from /etc/compe-ig-fetch.env):
  IG_FETCH_SECRET   required, shared with Vercel
  IG_SESSION_USER   optional, instaloader session username (spare IG account)
  IG_SESSION_FILE   optional, path to that session file
  PORT              default 8790
"""

import hmac
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import instaloader

SECRET = os.environ.get("IG_FETCH_SECRET", "")
PORT = int(os.environ.get("PORT", "8790"))
CACHE_TTL = 3600
CACHE_MAX = 200
MIN_INTERVAL = 3.0  # seconds between Instagram requests, to avoid rate limits
MAX_BODY = 4096

POST_URL = re.compile(
    r"^https?://(?:www\.|m\.)?instagram\.com/(?:[A-Za-z0-9_.]+/)?(?:p|reel|reels|tv)/([A-Za-z0-9_-]{5,40})/?(?:[?#].*)?$"
)

BIO_HINT = re.compile(r"\b(bio|link\s*(in|di|pada)\s*bio)\b", re.IGNORECASE)
URL_IN_TEXT = re.compile(r"https?://|\b[a-z0-9-]+\.(id|com|org|net|io|dev|ac\.id|co\.id)\b", re.IGNORECASE)

_cache: dict[str, tuple[float, dict]] = {}
_lock = threading.Lock()
_last_call = 0.0

loader = instaloader.Instaloader(
    download_pictures=False,
    download_videos=False,
    download_video_thumbnails=False,
    save_metadata=False,
    compress_json=False,
    quiet=True,
    max_connection_attempts=1,
    request_timeout=20,
)
if os.environ.get("IG_SESSION_USER") and os.environ.get("IG_SESSION_FILE"):
    try:
        loader.load_session_from_file(os.environ["IG_SESSION_USER"], os.environ["IG_SESSION_FILE"])
    except Exception as exc:  # keep serving anonymously
        print(f"session load failed: {exc}", flush=True)


def fetch_post(shortcode: str) -> dict:
    global _last_call
    now = time.time()
    cached = _cache.get(shortcode)
    if cached and now - cached[0] < CACHE_TTL:
        return cached[1]

    with _lock:  # one Instagram request at a time
        wait = MIN_INTERVAL - (time.time() - _last_call)
        if wait > 0:
            time.sleep(wait)
        try:
            post = instaloader.Post.from_shortcode(loader.context, shortcode)
            if post.typename == "GraphSidecar":
                images = [node.display_url for node in post.get_sidecar_nodes()]
            else:
                images = [post.url]
            caption = post.caption or ""
            result = {
                "caption": caption,
                "owner": post.owner_username,
                "images": [u for u in images if u][:20],
                "bio_url": None,
            }
            # "Link di bio" is how most competition posts point to their page;
            # the profile costs one extra request, so only ask when hinted.
            if BIO_HINT.search(caption) or not URL_IN_TEXT.search(caption):
                time.sleep(MIN_INTERVAL)
                try:
                    result["bio_url"] = post.owner_profile.external_url or None
                except Exception as exc:
                    print(f"bio lookup failed {shortcode}: {type(exc).__name__}", flush=True)
        finally:
            _last_call = time.time()

    if len(_cache) >= CACHE_MAX:
        _cache.pop(min(_cache, key=lambda k: _cache[k][0]))
    _cache[shortcode] = (time.time(), result)
    return result


class Handler(BaseHTTPRequestHandler):
    server_version = "ig-fetch"
    sys_version = ""

    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send(200, {"ok": True})
        else:
            self._send(404, {"error": "not_found"})

    def do_POST(self) -> None:
        if self.path != "/fetch":
            return self._send(404, {"error": "not_found"})
        auth = self.headers.get("Authorization", "")
        if not SECRET or not hmac.compare_digest(auth.encode(), f"Bearer {SECRET}".encode()):
            return self._send(401, {"error": "unauthorized"})
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            return self._send(413, {"error": "bad_body"})
        try:
            url = json.loads(self.rfile.read(length)).get("url", "")
        except (ValueError, AttributeError):
            return self._send(400, {"error": "bad_json"})
        match = POST_URL.match(url) if isinstance(url, str) else None
        if not match:
            return self._send(400, {"error": "not_instagram_post"})
        try:
            self._send(200, fetch_post(match.group(1)))
        except instaloader.exceptions.InstaloaderException as exc:
            print(f"instagram error {match.group(1)}: {type(exc).__name__}: {exc}", flush=True)
            self._send(502, {"error": "instagram_blocked"})
        except Exception as exc:
            print(f"unexpected error: {type(exc).__name__}: {exc}", flush=True)
            self._send(500, {"error": "internal"})

    def log_message(self, fmt: str, *args) -> None:  # one line per request, no headers
        print(f"{self.command} {self.path} -> {args[1] if len(args) > 1 else ''}", flush=True)


if __name__ == "__main__":
    if len(SECRET) < 16:
        raise SystemExit("IG_FETCH_SECRET must be set (16+ chars)")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

"""
PlaylistPort Windows Desktop Application
- Bundles the static PlaylistPort frontend (index.html, style.css, js/*)
- Runs an embedded local HTTP server + built-in music platform proxy (no external CORS proxy needed)
- Supports optional sibling `playlistport.config.json` next to PlaylistPort.exe for API keys
- Opens in a native Windows Edge WebView2 window via pywebview
"""
from __future__ import annotations

import http.server
import json
import mimetypes
import socket
import ssl
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ALLOWED_HOSTS = {
    "music.163.com",
    "163cn.tv",
    "y.qq.com",
    "c.y.qq.com",
    "i.y.qq.com",
    "u.y.qq.com",
    "mobilecdnbj.kugou.com",
    "www.kugou.com",
    "m.kugou.com",
    "t.kugou.com",
    "music.apple.com",
}

DEFAULT_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)


def get_resource_root() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS) / "web"
    return Path(__file__).resolve().parent.parent


def get_exe_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


def load_user_config() -> dict:
    exe_dir = get_exe_dir()
    for name in ("listflow.config.json", "playlistport.config.json"):
        cfg_path = exe_dir / name
        if cfg_path.is_file():
            try:
                data = json.loads(cfg_path.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    return data
            except Exception:
                pass
    return {}


def is_allowed_target(raw_url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(raw_url)
        if parsed.scheme not in ("http", "https"):
            return False
        return (parsed.hostname or "").lower() in ALLOWED_HOSTS
    except Exception:
        return False


def find_free_port(preferred: int = 18765) -> int:
    for port in (preferred, 0):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
        except OSError:
            continue
    return 0


def make_handler(web_root: Path, port: int):
    ssl_ctx = ssl.create_default_context()
    # Ensure .js and .svg always map to proper MIME types on Windows
    mimetypes.add_type("application/javascript; charset=utf-8", ".js")
    mimetypes.add_type("text/css; charset=utf-8", ".css")
    mimetypes.add_type("text/html; charset=utf-8", ".html")
    mimetypes.add_type("image/svg+xml", ".svg")

    class PlaylistPortHandler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format, *args):
            # Silence console HTTP logs in windowed desktop app
            pass

        def _send_bytes(self, status: int, body: bytes, content_type: str, extra_headers=None):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            self._send_bytes(
                204,
                b"",
                "text/plain",
                {
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "GET, OPTIONS",
                    "Access-Control-Allow-Headers": "Content-Type",
                },
            )

        def do_GET(self):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path

            # Built-in local proxy (handles both /api/proxy and /api/proxy/)
            if path in ("/api/proxy", "/api/proxy/"):
                self._handle_proxy(parsed.query)
                return

            # Dynamically inject local proxy URL + optional user config for js/config.js
            if path == "/js/config.js":
                self._handle_config_js()
                return

            if path == "/" or path == "":
                rel = "index.html"
            else:
                rel = path.lstrip("/")

            try:
                target = (web_root / rel).resolve()
                target.relative_to(web_root.resolve())
            except Exception:
                self._send_bytes(403, b"Forbidden", "text/plain; charset=utf-8")
                return

            if not target.is_file():
                self._send_bytes(404, b"Not Found", "text/plain; charset=utf-8")
                return

            ctype, _ = mimetypes.guess_type(str(target))
            if not ctype:
                ctype = "application/octet-stream"
            elif ctype.startswith("text/") and "charset=" not in ctype:
                ctype += "; charset=utf-8"

            data = target.read_bytes()
            self._send_bytes(200, data, ctype)

        def _handle_config_js(self):
            user_cfg = load_user_config()
            spotify_id = str(user_cfg.get("SPOTIFY_CLIENT_ID") or "")
            apple_token = str(user_cfg.get("APPLE_DEVELOPER_TOKEN") or "")
            netease_api = str(user_cfg.get("NETEASE_API_BASE") or "")
            proxy_base = str(user_cfg.get("PROXY_BASE_URL") or f"http://127.0.0.1:{port}/api/proxy")
            js = (
                f"export const SPOTIFY_CLIENT_ID = {json.dumps(spotify_id)};\n"
                f"export const APPLE_DEVELOPER_TOKEN = {json.dumps(apple_token)};\n"
                f"export const NETEASE_API_BASE = {json.dumps(netease_api)};\n"
                f"export const PROXY_BASE_URL = {json.dumps(proxy_base)};\n"
            )
            self._send_bytes(200, js.encode("utf-8"), "application/javascript; charset=utf-8")

        def _handle_proxy(self, query_str: str):
            qs = urllib.parse.parse_qs(query_str)
            target_url = (qs.get("url") or [""])[0]
            resolve_only = (qs.get("resolve") or [""])[0] == "1"
            cors = {"Access-Control-Allow-Origin": "*"}

            if not target_url or not is_allowed_target(target_url):
                self._send_bytes(
                    400,
                    json.dumps({"error": "URL not allowed"}).encode("utf-8"),
                    "application/json; charset=utf-8",
                    cors,
                )
                return

            host = (urllib.parse.urlparse(target_url).hostname or "").lower()
            headers = {"User-Agent": DEFAULT_UA, "Accept": "*/*"}
            if host.endswith("qq.com"):
                headers["Referer"] = "https://y.qq.com/"
            elif host.endswith("163.com"):
                headers["Referer"] = "https://music.163.com/"

            req = urllib.request.Request(target_url, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=15, context=ssl_ctx) as resp:
                    if resolve_only:
                        body = json.dumps({"finalUrl": resp.geturl()}).encode("utf-8")
                        self._send_bytes(200, body, "application/json; charset=utf-8", cors)
                        return
                    body = resp.read()
                    ct = resp.headers.get("Content-Type") or "application/octet-stream"
                    self._send_bytes(resp.status, body, ct, cors)
            except urllib.error.HTTPError as e:
                body = e.read()
                ct = e.headers.get("Content-Type") or "text/plain; charset=utf-8"
                self._send_bytes(e.code, body, ct, cors)
            except Exception as e:
                body = json.dumps({"error": str(e)}).encode("utf-8")
                self._send_bytes(502, body, "application/json; charset=utf-8", cors)

    return PlaylistPortHandler


def start_local_server():
    web_root = get_resource_root()
    port = find_free_port(18765)
    handler_cls = make_handler(web_root, port)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler_cls)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def run_self_check():
    server, port = start_local_server()
    base = f"http://127.0.0.1:{port}"
    try:
        r_index = urllib.request.urlopen(f"{base}/", timeout=5)
        html = r_index.read().decode("utf-8")
        assert r_index.status == 200 and "ListFlow" in html

        r_cfg = urllib.request.urlopen(f"{base}/js/config.js", timeout=5)
        cfg_txt = r_cfg.read().decode("utf-8")
        assert r_cfg.status == 200 and f"http://127.0.0.1:{port}/api/proxy" in cfg_txt

        # Verify allowlist blocks disallowed host
        try:
            urllib.request.urlopen(f"{base}/api/proxy?url=https%3A%2F%2Fexample.com%2F", timeout=5)
            raise AssertionError("Expected HTTP 400 for disallowed host")
        except urllib.error.HTTPError as e:
            assert e.code == 400

        # Verify live QQ Music parsing via embedded local proxy
        qq_api = urllib.parse.quote(
            "https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg"
            "?type=1&json=1&utf8=1&onlysong=0&disstid=7382629476&g_tk=5381"
            "&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0"
            "&platform=yqq.json&needNewCode=0&format=json",
            safe="",
        )
        r_qq = urllib.request.urlopen(f"{base}/api/proxy/?url={qq_api}", timeout=15)
        qq_data = json.loads(r_qq.read().decode("utf-8"))
        songs = qq_data["cdlist"][0]["songlist"]
        assert len(songs) > 0

        print(f"SELF_CHECK_OK port={port} qq_songs={len(songs)}")
    finally:
        server.shutdown()
        server.server_close()


def main():
    if "--self-check" in sys.argv:
        run_self_check()
        return

    import webview

    server, port = start_local_server()
    url = f"http://127.0.0.1:{port}/"

    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True

    window = webview.create_window(
        title="ListFlow · 乐流",
        url=url,
        width=1040,
        height=820,
        min_size=(420, 620),
        background_color="#0c0e13",
        text_select=True,
    )

    try:
        webview.start(gui="edgechromium", debug=False)
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()

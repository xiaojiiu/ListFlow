"""
ListFlow Windows Desktop Application
- Bundles the static ListFlow frontend (index.html, style.css, favicon.svg, logo.png, js/*)
- Runs an embedded local HTTP server + built-in music platform proxy (no external CORS proxy needed)
- Supports Light / Dark / Follow System theme with native Windows DWM dark/light titlebar sync
- Persists WebView2 storage & theme preference across restarts in %LOCALAPPDATA%\\ListFlow
- Supports optional sibling `listflow.config.json` (or `playlistport.config.json`) next to ListFlow.exe
"""
from __future__ import annotations

import ctypes
import http.server
import json
import mimetypes
import os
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


def get_app_data_dir() -> Path:
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "ListFlow"
    base.mkdir(parents=True, exist_ok=True)
    return base


def get_windows_prefers_dark() -> bool:
    if sys.platform != "win32":
        return True
    try:
        import winreg

        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
        ) as key:
            val, _ = winreg.QueryValueEx(key, "AppsUseLightTheme")
            return int(val) == 0
    except Exception:
        return True


def load_saved_theme_pref() -> str:
    prefs_path = get_app_data_dir() / "prefs.json"
    if not prefs_path.is_file():
        return "system"
    try:
        data = json.loads(prefs_path.read_text(encoding="utf-8"))
        pref = data.get("themePref", "system")
        return pref if pref in ("light", "dark", "system") else "system"
    except Exception:
        return "system"


def save_theme_pref(pref: str) -> None:
    if pref not in ("light", "dark", "system"):
        return
    try:
        prefs_path = get_app_data_dir() / "prefs.json"
        prefs_path.write_text(json.dumps({"themePref": pref}, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


def resolve_startup_theme() -> str:
    pref = load_saved_theme_pref()
    if pref == "system":
        return "dark" if get_windows_prefers_dark() else "light"
    return pref


def apply_windows_titlebar_theme(is_dark: bool, window_title: str = "ListFlow · 乐流") -> bool:
    """Sync Windows 10/11 native titlebar dark/light chrome via DwmSetWindowAttribute."""
    if sys.platform != "win32":
        return False
    try:
        user32 = ctypes.windll.user32
        dwmapi = ctypes.windll.dwmapi
        hwnd = user32.FindWindowW(None, window_title)
        if not hwnd:
            return False
        value = ctypes.c_int(1 if is_dark else 0)
        # 20 = DWMWA_USE_IMMERSIVE_DARK_MODE (Win10 20H1+ & Win11), 19 = older Win10 fallback
        for attr in (20, 19):
            res = dwmapi.DwmSetWindowAttribute(
                ctypes.c_void_p(hwnd),
                ctypes.c_uint(attr),
                ctypes.byref(value),
                ctypes.sizeof(value),
            )
            if res == 0:
                return True
        return False
    except Exception:
        return False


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
    mimetypes.add_type("application/javascript; charset=utf-8", ".js")
    mimetypes.add_type("text/css; charset=utf-8", ".css")
    mimetypes.add_type("text/html; charset=utf-8", ".html")
    mimetypes.add_type("image/svg+xml", ".svg")

    class ListFlowHandler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format, *args):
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

            if path in ("/api/proxy", "/api/proxy/"):
                self._handle_proxy(parsed.query)
                return

            if path == "/js/config.js":
                self._handle_config_js()
                return

            rel = "index.html" if path in ("/", "") else path.lstrip("/")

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

            self._send_bytes(200, target.read_bytes(), ctype)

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

    return ListFlowHandler


def start_local_server():
    web_root = get_resource_root()
    port = find_free_port(18765)
    handler_cls = make_handler(web_root, port)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler_cls)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


class DesktopApi:
    def __init__(self, window_title: str):
        self._window_title = window_title

    def set_theme(self, pref: str, resolved: str):
        save_theme_pref(pref)
        applied = apply_windows_titlebar_theme(resolved == "dark", self._window_title)
        return {"ok": True, "pref": pref, "resolved": resolved, "titlebarSynced": applied}


def run_self_check():
    server, port = start_local_server()
    base = f"http://127.0.0.1:{port}"
    try:
        r_index = urllib.request.urlopen(f"{base}/", timeout=5)
        html = r_index.read().decode("utf-8")
        assert r_index.status == 200 and "ListFlow" in html and "themeSwitch" in html

        r_theme = urllib.request.urlopen(f"{base}/js/theme.js", timeout=5)
        assert r_theme.status == 200 and "initThemeSwitcher" in r_theme.read().decode("utf-8")

        r_cfg = urllib.request.urlopen(f"{base}/js/config.js", timeout=5)
        cfg_txt = r_cfg.read().decode("utf-8")
        assert r_cfg.status == 200 and f"http://127.0.0.1:{port}/api/proxy" in cfg_txt

        try:
            urllib.request.urlopen(f"{base}/api/proxy?url=https%3A%2F%2Fexample.com%2F", timeout=5)
            raise AssertionError("Expected HTTP 400 for disallowed host")
        except urllib.error.HTTPError as e:
            assert e.code == 400

        print(f"SELF_CHECK_OK port={port} startup_theme={resolve_startup_theme()}")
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
    window_title = "ListFlow · 乐流"
    startup_theme = resolve_startup_theme()
    bg_color = "#0c0e13" if startup_theme == "dark" else "#f4f6fb"
    storage_dir = get_app_data_dir() / "webview"
    storage_dir.mkdir(parents=True, exist_ok=True)

    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True

    api = DesktopApi(window_title)
    window = webview.create_window(
        title=window_title,
        url=url,
        width=1040,
        height=820,
        min_size=(420, 620),
        background_color=bg_color,
        text_select=True,
        js_api=api,
    )

    def on_shown():
        apply_windows_titlebar_theme(startup_theme == "dark", window_title)

    window.events.shown += on_shown

    try:
        webview.start(
            gui="edgechromium",
            debug=False,
            private_mode=False,
            storage_path=str(storage_dir),
        )
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()

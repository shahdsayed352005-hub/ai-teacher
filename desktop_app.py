import functools
import http.server
import os
import sys
import threading

import webview


def get_base_dir() -> str:
    """يرجع مسار ملفات المشروع سواء أثناء التشغيل العادي أو داخل ملف EXE."""
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return sys._MEIPASS
    return os.path.dirname(os.path.abspath(__file__))


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    """خادم محلي صامت بدون طباعة سجل الطلبات."""

    def log_message(self, format, *args):
        pass


def main():
    base_dir = get_base_dir()
    handler = functools.partial(QuietHandler, directory=base_dir)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]

    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    url = f"http://127.0.0.1:{port}/index.html"
    webview.create_window(
        title="AI Teacher — معلّمك الذكي التفاعلي",
        url=url,
        width=1100,
        height=760,
        min_size=(680, 520),
        background_color="#09090b",
    )
    try:
        webview.start()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()

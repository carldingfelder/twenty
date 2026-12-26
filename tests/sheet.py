"""Screenshot every demonstration figure to tests/shots/demos.png."""
import pathlib, sys, threading
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from playwright.sync_api import sync_playwright
from serve import make_server

srv = make_server(0)
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    page = b.new_page(viewport={"width": 1700, "height": 900})
    page.on("pageerror", lambda e: print("ERR", e))
    page.goto(f"http://127.0.0.1:{srv.server_port}/tests/demo-sheet.html")
    page.wait_for_timeout(500)
    print(page.title(), page.locator("div").count())
    page.screenshot(path="tests/shots/demos.png", full_page=True)
    b.close()

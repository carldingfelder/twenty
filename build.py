#!/usr/bin/env python3
"""Assemble a release in dist/ and stamp the offline cache version.

    python3 build.py            build dist/
    python3 build.py --icons    also redraw the PNG icons (needs Playwright and Chrome)

The version is a hash of the files, so installed copies update whenever anything changes.
"""
import hashlib
import json
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent
DIST = ROOT / "dist"
SHIP = ["index.html", "manifest.webmanifest", "css", "js", "icons"]


def draw_icons():
    from playwright.sync_api import sync_playwright

    svg = (ROOT / "icons/icon.svg").read_text()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        for size in (180, 192, 512):
            page = browser.new_page(viewport={"width": size, "height": size})
            page.set_content(f"<style>body{{margin:0}}svg{{display:block;width:{size}px}}</style>{svg}")
            page.screenshot(path=str(ROOT / f"icons/icon-{size}.png"))
        browser.close()


def build():
    shutil.rmtree(DIST, ignore_errors=True)
    DIST.mkdir()
    for name in SHIP:
        src = ROOT / name
        if src.is_dir():
            shutil.copytree(src, DIST / name, ignore=shutil.ignore_patterns(".*"))
        else:
            shutil.copy2(src, DIST / name)
    files = sorted(p for p in DIST.rglob("*") if p.is_file())
    sw = (ROOT / "sw.js").read_text()
    digest = hashlib.sha256(sw.encode())
    for f in files:
        digest.update(f.relative_to(DIST).as_posix().encode() + f.read_bytes())
    version = digest.hexdigest()[:12]
    names = ["./"] + [f.relative_to(DIST).as_posix() for f in files]
    assert "const VERSION = 'dev';" in sw and "const FILES = [];" in sw
    sw = sw.replace("const VERSION = 'dev';", f"const VERSION = '{version}';")
    sw = sw.replace("const FILES = [];", f"const FILES = {json.dumps(names)};")
    (DIST / "sw.js").write_text(sw)
    (DIST / ".nojekyll").touch()
    print(f"Built dist/ version {version}, {len(names)} files")


if __name__ == "__main__":
    if "--icons" in sys.argv:
        draw_icons()
    build()

"""Check the published site at iPhone size: loads, saves a set, installs and reopens offline."""
from playwright.sync_api import sync_playwright

URL = "https://carldingfelder.github.io/twenty/"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    ctx.set_default_timeout(15000)
    page, bad = ctx.new_page(), []
    page.on("pageerror", lambda e: bad.append(str(e)))
    page.on("response", lambda r: bad.append(f"{r.status} {r.url}") if r.status >= 400 else None)
    page.goto(URL)
    page.wait_for_selector(".hero, .card")
    # Polled from here because the app's security policy forbids evaluating strings in the page.
    for _ in range(60):
        if page.evaluate("() => !!navigator.serviceWorker.controller"):
            break
        page.wait_for_timeout(250)
    else:
        raise SystemExit("offline support never became active")
    ctx.set_offline(True)
    page.reload()
    page.wait_for_selector(".page-head")
    print("offline reload ok:", page.inner_text("h1"))
    page.goto(URL + "#/workout")
    page.locator('[data-act="start"][data-id="upperA"]').click()
    page.locator('[data-act="skip-phase"]').click()
    page.fill("#aw", "10")
    page.locator('[data-act="complete"]').click()
    page.reload()
    page.wait_for_selector(".active")
    print("set kept offline after reload:", "10 kg" in page.inner_text(".active"))
    print("problems:", bad)
    b.close()

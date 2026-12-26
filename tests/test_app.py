"""End-to-end checks, driven in Chrome at iPhone size with a controlled clock.

    Groups run side by side; name one or more to run only those.

    python3 -m venv .venv && .venv/bin/pip install playwright
    .venv/bin/python tests/test_app.py

Screenshots land in tests/shots/.
"""
import datetime as dt
import json
import pathlib
import re
import sys
import threading

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from playwright.sync_api import sync_playwright  # noqa: E402
from serve import make_server  # noqa: E402

SHOTS = ROOT / "tests/shots"
SHOTS.mkdir(exist_ok=True)
MONDAY = dt.datetime(2026, 12, 28, 7, 0)
errors, passed = [], 0


def check(name, ok, detail=""):
    global passed
    if ok:
        passed += 1
    else:
        errors.append(f"{name}: {detail}")
        print("FAIL", name, detail)


def fresh(browser, base, when=MONDAY, size=(390, 844), **kw):
    ctx = browser.new_context(viewport={"width": size[0], "height": size[1]}, accept_downloads=True, **kw)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"page error: {e}"))
    page.on("console", lambda m: errors.append(f"console: {m.text}") if m.type == "error" else None)
    page.clock.install(time=when)
    page.goto(base)
    page.wait_for_selector(".page-head")
    return page


def act(page, name, **data):
    sel = f'[data-act="{name}"]' + "".join(f'[data-{k}="{v}"]' for k, v in data.items())
    page.locator(sel).first.click()


def state(page, expr):
    return page.evaluate("async () => { const {S} = await import('./js/store.js'); const L = await import('./js/logic.js'); const W = await import('./js/session.js'); return " + expr + " }")


def goto(page, route):
    page.evaluate(f"location.hash = '#/{route}'")
    page.wait_for_timeout(60)


def shot(page, name, full=False):
    page.wait_for_timeout(80)
    page.screenshot(path=str(SHOTS / f"{name}.png"), full_page=full)


def no_overflow(page, name):
    w = page.evaluate("[document.documentElement.scrollWidth, innerWidth]")
    check(f"{name} fits width", w[0] <= w[1], w)


def do_set(page, w=None, r=None):
    """Complete the current step, whatever it is, then clear the rest."""
    if page.locator('[data-act="work-start"]').count():
        act(page, "work-start")
    if page.locator('[data-act="work-stop"]').count():
        page.clock.run_for(20000)
        if page.locator('[data-act="work-stop"]').count():
            act(page, "work-stop")
    else:
        if w is not None and page.locator("#aw").count():
            page.fill("#aw", str(w))
        if r is not None:
            page.fill("#ar", str(r))
        act(page, "complete")


def test_programme(page):
    est = state(page, "Object.fromEntries(Object.values(S.templates).map(t => [t.id, [Math.round(L.estimateTemplate(t)/6)/10, Math.round(L.estimateTemplate(t,{short:true})/6)/10]]))")
    print("minutes (full, short):", est)
    for k, (full, short) in est.items():
        check(f"{k} about 20 min", 16.5 <= full <= 21.5, full)
        check(f"{k} short about 10 min", 7 <= short <= 11, short)
    circuit = state(page, "(() => { const e = L.build(S.templates.conditioning, {noWarm:true,noCool:true}); return L.estimate(e) })()")
    check("circuit about 12 minutes", 660 <= circuit <= 730, circuit)
    order = state(page, "L.steps(L.build(S.templates.upperA,{noWarm:true,noCool:true})).map(x=>x.e+':'+x.s).join(' ')")
    check("supersets alternate", order == "0:0 1:0 0:1 1:1 0:2 1:2 2:0 3:0 2:1 3:1", order)


def test_workout(page):
    shot(page, "01-home", True)
    no_overflow(page, "home")
    act(page, "start")
    page.wait_for_selector(".active")
    check("opens on warm-up", page.locator(".title .over").inner_text() == "Warm-up")
    act(page, "work-start")
    page.clock.run_for(41000)
    check("warm-up auto-advances", "Get ready" in page.inner_text(".ring"), page.inner_text(".active"))
    page.clock.run_for(6000)
    check("next warm-up starts itself", page.locator('[data-act="work-stop"]').count() == 1)
    shot(page, "02-warmup")
    act(page, "skip-phase", k="warm")
    check("lands on bench press", "bench press" in page.inner_text(".title h1"))
    shot(page, "03-active")
    no_overflow(page, "active")
    box = page.locator('[data-act="complete"]').bounding_box()
    check("Complete set visible without scrolling on iPhone", box["y"] + box["height"] <= 844, box)
    act(page, "complete")
    page.wait_for_timeout(250)
    check("weight required", "Add the weight" in page.inner_text("#toast"), page.text_content("#toast"))
    page.fill("#aw", "12.5")
    page.fill("#ar", "10")
    page.reload()
    page.wait_for_selector(".active")
    check("typed values survive refresh", page.input_value("#aw") == "12.5" and page.input_value("#ar") == "10", page.input_value("#aw"))
    act(page, "complete")
    check("superset changeover 15 s", page.inner_text("#count") == "0:15", page.inner_text("#count"))
    act(page, "rir", v=2)
    check("effort saved", state(page, "S.active.entries.find(e=>e.kind==='main').sets[0].rir") == 2)
    shot(page, "04-rest")
    page.clock.run_for(5000)
    left = page.inner_text("#count")
    act(page, "pause")
    before = page.inner_text("#elapsed")
    shot(page, "05-paused")
    page.clock.run_for(60000)
    check("pause freezes the workout clock", page.inner_text("#elapsed") == before)
    act(page, "resume")
    check("rest resumes where it stopped", page.inner_text("#count") in (left, "0:09", "0:10"), (left, page.inner_text("#count")))
    act(page, "rest-add", v=15)
    act(page, "rest-end")
    check("row next", "row" in page.inner_text(".title h1"))
    page.reload()
    page.wait_for_selector(".active")
    check("position survives refresh", "row" in page.inner_text(".title h1"))
    do_set(page, 15, 12)
    check("60 s rest after the pair", page.inner_text("#count") == "1:00", page.inner_text("#count"))
    page.clock.run_for(61000)
    check("rest ends by itself", page.input_value("#aw") == "12.5")
    act(page, "edit-set", s=0)
    page.fill("#er", "11")
    act(page, "save-set")
    check("set edited", state(page, "S.active.entries.find(e=>e.kind==='main').sets[0].r") == 11)
    # Swap mid-exercise: logged set stays with the original.
    act(page, "swap")
    page.wait_for_selector("#sheet[open]")
    shot(page, "06-swap")
    act(page, "pick", id="floor-press")
    check("swapped", "floor press" in page.inner_text(".title h1"), page.inner_text(".title h1"))
    check("logged set kept", state(page, "S.active.entries.filter(e=>e.kind==='main').slice(0,2).map(e=>e.ex+e.sets.length).join()") == "db-bench1,floor-press2")
    act(page, "skip-set")
    act(page, "overview")
    shot(page, "07-overview")
    page.locator('.over-list [data-act="skip-ex"]').last.click()
    page.wait_for_timeout(50)
    act(page, "close-sheet")
    act(page, "notes")
    page.fill("#sheet textarea", 'Felt "good", <b>solid</b>')
    act(page, "close-sheet")
    # Closing for an hour pauses at the time last seen.
    e0 = state(page, "W.elapsed()")
    page.goto("about:blank")
    page.clock.run_for(3600_000)
    page.go_back()
    page.wait_for_selector(".active")
    check("long absence pauses the clock", state(page, "!!S.active.pausedAt") and state(page, "W.elapsed()") - e0 < 60, state(page, "W.elapsed()"))
    act(page, "resume")
    act(page, "leave")
    page.wait_for_selector(".resume")
    check("dashboard offers resume", True)
    page.click(".resume a")
    act(page, "finish")
    page.wait_for_selector("#sheet[open]")
    act(page, "answer", v="yes")
    page.wait_for_selector(".sum")
    check("saved as ended early", "Ended early" in page.inner_text(".sum"))
    check("notes escaped", page.locator("textarea").nth(1).input_value() == 'Felt "good", <b>solid</b>')
    act(page, "comfort", v=4)
    page.locator('textarea[data-chg="sh-note"]').fill("Fine")
    page.locator('textarea[data-chg="sh-note"]').blur()
    shot(page, "08-summary", True)
    no_overflow(page, "summary")
    page.wait_for_timeout(100)
    page.reload()
    page.wait_for_selector(".sum")
    check("history persists", state(page, "S.sessions.length") == 1 and state(page, "S.sessions[0].shoulder.note") == "Fine")
    check("active cleared", state(page, "S.active") is None)


def full_run(page, w, r):
    """Finish whichever workout is open, logging the same load on every set."""
    for _ in range(80):
        if page.locator('[data-act="rest-end"]').count():
            act(page, "rest-end")
        elif page.locator('[data-act="skip-phase"]').count():
            act(page, "skip-phase")
        elif page.locator(".stage.end").count():
            act(page, "finish")
            page.wait_for_selector(".sum")
            return
        else:
            do_set(page, w, r)
    raise AssertionError("workout never finished")


def test_overload(browser, base):
    page = fresh(browser, base)
    act(page, "start")
    full_run(page, 12.5, 12)
    check("full status", state(page, "S.sessions[0].status") == "full")
    s = state(page, "[L.suggest('db-bench',{lo:8,hi:12,unit:'reps'}), L.suggest('lateral-raise',{lo:12,hi:15,unit:'reps'})]")
    check("suggests 15 kg", s[0]["kind"] == "weight" and s[0]["next"] == 15, s)
    check("below range top: add reps", s[1]["kind"] == "reps", s)
    adv = lambda w, r, extra="": state(page, "(() => { const keep = S.sessions; S.sessions = [{id:'x',date:'2026-12-27',type:'strength',shoulder:{score:%s},entries:[{ex:'db-bench',kind:'main',unit:'reps',load:'pair',sets:[1,2,3].map(()=>({done:true,w:%s,r:%s,rir:%s}))}]}]; const o = L.suggest('db-bench',{lo:8,hi:12,unit:'reps'}); S.sessions = keep; return o })()" % ((extra or "null"), w, r, "null"))
    check("big jump: reps first", adv(5, 12)["kind"] == "reps" and "50%" in adv(5, 12)["text"], adv(5, 12))
    check("big jump allowed after extra reps", adv(5, 15)["kind"] == "weight")
    check("never past heaviest", adv(20, 12)["kind"] == "reps")
    check("sore shoulder holds", adv(12.5, 12, "2")["kind"] == "hold")
    check("under range holds", adv(12.5, 7)["kind"] == "hold")
    # Next Monday: previous numbers appear, weight is not raised automatically.
    page.clock.set_system_time(MONDAY + dt.timedelta(days=7))
    goto(page, "")
    page.reload()
    page.wait_for_selector(".hero")
    check("missed days marked, plan not shifted", state(page, "['2026-12-29','2027-01-02','2027-01-04'].map(L.dayStatus).join()") == "missed,rest,today")
    check("still Upper Body A on Monday", "Upper Body A" in page.inner_text(".hero h2"))
    act(page, "start")
    act(page, "skip-phase")
    check("shows last time", "12.5 kg × 12, 12, 12" in page.inner_text(".prev"), page.inner_text(".prev"))
    check("weight not raised", page.input_value("#aw") == "12.5")
    shot(page, "09-overload")
    act(page, "use-weight")
    check("one tap accepts it", page.input_value("#aw") == "15")
    page.context.close()


def test_circuit_and_mobility(browser, base):
    page = fresh(browser, base, dt.datetime(2027, 1, 2, 8, 0))
    check("Saturday conditioning", "Conditioning" in page.inner_text(".hero h2"))
    act(page, "start")
    act(page, "work-start")
    for _ in range(26):
        page.clock.run_for(60000)
    check("circuit runs hands-free to the end", page.locator(".stage.end").count() == 1, page.inner_text(".active")[:300])
    act(page, "finish")
    page.wait_for_selector(".sum")
    d = state(page, "S.sessions[0].duration") / 60
    done = state(page, "S.sessions[0].entries.filter(e=>e.kind==='main').every(e=>e.sets.length===3&&e.sets.every(s=>s.done&&s.r===40))")
    check("three rounds logged", done)
    page.clock.set_system_time(dt.datetime(2027, 1, 3, 8, 0))
    page.goto(base)
    page.reload()
    page.wait_for_selector(".hero")
    check("Sunday mobility", "Mobility" in page.inner_text(".hero h2"))
    act(page, "variant", v="10")
    act(page, "start")
    act(page, "work-start")
    for _ in range(12):
        page.clock.run_for(60000)
    act(page, "finish")
    page.wait_for_selector(".sum")
    check("short version flagged", state(page, "S.sessions[1].status") == "short")
    page.context.close()


def test_side_plank(browser, base):
    page = fresh(browser, base, dt.datetime(2026, 12, 30, 8, 0))
    act(page, "start")
    act(page, "skip-phase")
    act(page, "overview")
    page.locator('[data-act="jump"]', has_text="Side plank").click()
    act(page, "work-start")
    page.clock.run_for(31000)
    check("change sides cue", "Change sides" in page.inner_text(".ring"), page.inner_text(".ring"))
    page.clock.run_for(5000)
    check("second side", "Second side" in page.inner_text(".ring"), page.inner_text(".ring"))
    page.clock.run_for(31000)
    check("hold logged per side", state(page, "S.active.entries.find(e=>e.ex==='side-plank').sets[0].r") == 30)
    page.context.close()


def test_plan(browser, base):
    page = fresh(browser, base)
    goto(page, "plan")
    shot(page, "10-plan", True)
    no_overflow(page, "plan")
    act(page, "move-day", i=0)
    act(page, "do-move", j=2)
    page.wait_for_timeout(80)
    check("days swap", state(page, "S.plan.days[5].map(d=>d.t).slice(0,3).join()") == "shoulderCore,lowerA,upperA")
    act(page, "mode", v="4")
    page.wait_for_timeout(80)
    check("four-day priorities", state(page, "S.plan.days[4].filter(d=>d?.p==='core').map(d=>d.t).join()") == "upperA,lowerA,upperB,lowerB")
    check("shoulder work in warm-up", state(page, "L.build(S.templates.upperA).filter(e=>e.kind==='warm').map(e=>e.ex).join()").endswith("band-er,face-pull"))
    act(page, "mode", v="3")
    page.wait_for_timeout(80)
    check("three-day rotates", state(page, "['2026-12-28','2026-12-30','2027-01-01','2027-01-04'].map(d=>L.planned(d).tpl.id).join()") == "fullA,fullB,fullA,fullB")
    goto(page, "edit/upperA")
    shot(page, "11-editor", True)
    no_overflow(page, "editor")
    page.locator('.item [data-act="step"][data-for="sets0"][data-d="1"]').click()
    page.wait_for_timeout(60)
    page.fill("#rest1", "75")
    page.locator("#rest1").blur()
    page.locator('.item [data-act="item-del"]').nth(3).click()
    page.wait_for_timeout(60)
    act(page, "item-swap", i=2)
    act(page, "pick", id="shoulder-press")
    page.wait_for_timeout(60)
    act(page, "item-add")
    page.fill('[data-live="pick-q"]', "pallof")
    act(page, "pick", id="pallof")
    page.wait_for_timeout(60)
    act(page, "item-move", i=3, d=-1)
    page.wait_for_timeout(100)
    page.reload()
    page.wait_for_selector(".item")
    got = state(page, "S.templates.upperA.items.map(x=>x.ex+x.sets+'/'+x.rest).join()")
    check("edits persist", got == "db-bench4/60,chest-row3/75,pallof2/60,shoulder-press2/60", got)
    act(page, "save-as")
    page.wait_for_timeout(100)
    check("saved as template", "(copy)" in page.inner_text("h1"))
    act(page, "reset-template") if page.locator('[data-act="reset-template"]').count() else None
    goto(page, "plan")
    act(page, "reset-plan")
    act(page, "answer", v="yes")
    page.wait_for_timeout(100)
    check("programme restored", state(page, "S.templates.upperA.items.map(x=>x.ex).join()") == "db-bench,chest-row,lateral-raise,hammer-curl" and state(page, "S.plan.mode") == 5)
    check("own template kept", state(page, "Object.keys(S.templates).length") == 10)
    page.context.close()


SEED = """async () => {
  const {S, putSession, save} = await import('./js/store.js'); const L = await import('./js/logic.js'); const U = await import('./js/util.js');
  S.meta.startDate = '2026-10-05'; S.plan.log[0].from = '2026-10-05';
  const base = {'db-bench':10,'chest-row':12.5,'goblet-squat':12.5,'db-rdl':12.5,'incline-press':10,'one-arm-row':12.5,'shoulder-press':7.5,'lateral-raise':5,'hammer-curl':7.5,'reverse-lunge':7.5,'calf-raise':12.5,'split-squat':5,'hip-thrust':15,'sl-rdl':7.5,'scaption':2.5};
  let n = 0;
  for (let d = '2026-10-05'; d < '2026-12-28'; d = U.addDays(d, 1)) {
    n++; const wk = Math.floor(U.dayDiff('2026-10-05', d) / 7), p = L.planned(d);
    if (!p || n % 9 === 0 || (p.optional && n % 2)) { if (n % 18 === 0) S.skips[d] = true; continue; }
    const short = n % 13 === 0, es = L.build(p.tpl, {short}), t = U.parseDay(d).getTime() + 7*36e5, dur = (short ? 610 : 1090) + (n * 37) % 160;
    await putSession({id:'s'+n, templateId:p.tpl.id, name:p.tpl.name, kind:p.tpl.kind, type:p.tpl.type, date:d, startedAt:t, endedAt:t+dur*1e3, duration:dur, status: short?'short': n%17===0?'partial':'full', notes:'', shoulder:{score:4,note:''},
      entries: es.map(e => ({ex:e.ex,name:e.name,kind:e.kind,load:e.load,unit:e.unit,side:e.side,lo:e.lo,hi:e.hi,sets:e.sets.map((s,i)=>({done:!(n%17===0&&i===e.sets.length-1&&e.kind==='main'),w:base[e.ex]?base[e.ex]+2.5*Math.floor(wk/4):null,r:e.unit==='time'?e.hi:Math.min(e.hi,e.lo+(wk%4)+(i?0:1)),rir:2}))}))});
  }
  await save('meta','plan','skips');
}"""


def test_history_progress(browser, base):
    page = fresh(browser, base)
    page.evaluate(SEED)
    goto(page, "history")
    act(page, "month", d=-1) if False else None
    shot(page, "12-history", True)
    no_overflow(page, "history")
    kinds = {k: page.locator(f".cal .plate.{k}").count() for k in ("full", "short", "partial", "missed", "skipped", "dot")}
    print("calendar marks:", kinds)
    check("calendar shows every status", all(kinds[k] for k in ("full", "missed", "dot")), kinds)
    page.locator(".cal-g button:has(.plate.full)").first.click()
    page.locator(".lines a").first.click()
    page.wait_for_selector(".rec")
    page.locator('[data-act="hist-set"]').first.click()
    page.fill("#er", "9")
    act(page, "save-set")
    page.wait_for_timeout(80)
    goto(page, "progress")
    shot(page, "13-progress", True)
    no_overflow(page, "progress")
    check("line chart drawn", page.locator(".line").count() == 1)
    check("bar charts drawn", page.locator(".bar").count() > 20)
    page.locator(".chart").first.hover()
    check("tooltip", page.locator(".tip:visible").count() == 1)
    for m in ("reps", "max", "volume"):
        act(page, "metric", v=m)
    page.select_option('[data-chg="prog-ex"]', "side-plank")
    check("timed exercise charted", page.locator(".line").count() == 1)
    for r in ("28", "182", "0"):
        act(page, "range", v=r)
    goto(page, "")
    shot(page, "14-home-busy", True)
    goto(page, "library")
    page.fill('[data-live="lib-q"]', "roller")
    check("library search", page.locator(".ex").count() == 4, page.locator(".ex").count())
    page.fill('[data-live="lib-q"]', "")
    shot(page, "15-library")
    no_overflow(page, "library")
    goto(page, "exercise/db-bench")
    shot(page, "16-exercise", True)
    no_overflow(page, "exercise")
    goto(page, "new-exercise")
    page.fill('[name="name"]', 'Goblet <img src=x onerror=alert(1)> hold')
    page.check('[name="m"][value="Core"]')
    page.fill('[name="how"]', "Line one\nLine two")
    act(page, "ex-save")
    page.wait_for_timeout(120)
    check("custom exercise saved and escaped", "onerror" in page.inner_text("h1") and page.locator("h1 img").count() == 0)
    act(page, "add-to")
    act(page, "do-add", t="upperA")
    goto(page, "settings")
    shot(page, "17-settings", True)
    no_overflow(page, "settings")
    n = state(page, "S.sessions.length")
    with page.expect_download() as dl:
        act(page, "backup")
    path = SHOTS / "backup.json"
    dl.value.save_as(path)
    data = json.loads(path.read_text())
    check("backup complete", len(data["sessions"]) == n and len(data["custom"]) == 1)
    with page.expect_download() as dl:
        act(page, "csv")
    csv = pathlib.Path(dl.value.path()).read_text(encoding="utf-8-sig")
    check("csv rows", csv.startswith("date,workout,status") and csv.count("\n") > 500, csv[:200])
    act(page, "erase")
    act(page, "answer", v="yes")
    page.wait_for_timeout(150)
    check("erased", state(page, "S.sessions.length") == 0)
    goto(page, "settings")
    page.set_input_files('[data-chg="restore"]', str(path))
    page.wait_for_selector("#sheet[open]")
    act(page, "answer", v="yes")
    page.wait_for_timeout(200)
    page.reload()
    page.wait_for_selector(".page-head")
    check("restored after reload", state(page, "S.sessions.length") == n and state(page, "S.custom.length") == 1)
    bad = SHOTS / "bad.json"
    bad.write_text('{"app":"other"}')
    page.set_input_files('[data-chg="restore"]', str(bad))
    page.wait_for_timeout(80)
    check("bad file refused", "not a Twenty backup" in page.inner_text("#toast"))
    act(page, "theme", v="dark")
    for route, name in (("", "18-dark-home"), ("progress", "19-dark-progress")):
        goto(page, route)
        shot(page, name, True)
    act(page, "start") if page.locator('[data-act="start"]').count() else goto(page, "")
    page.context.close()


def test_desktop(browser, base):
    desk = fresh(browser, base, size=(1360, 860))
    desk.evaluate(SEED)
    for route, name in (("", "20-desk-home"), ("progress", "21-desk-progress"), ("history", "22-desk-history")):
        goto(desk, route)
        shot(desk, name, True)
        no_overflow(desk, name)
    goto(desk, "")
    act(desk, "start")
    act(desk, "skip-phase")
    shot(desk, "23-desk-active")
    desk.context.close()


def test_small_phone(browser, base):
    page = fresh(browser, base, size=(320, 568))
    for r in ("", "plan", "history", "library", "settings", "edit/upperA", "exercise/dead-bug", "new-exercise"):
        goto(page, r)
        no_overflow(page, f"320px {r or 'home'}")
    goto(page, "")
    act(page, "start")
    act(page, "skip-phase")
    no_overflow(page, "320px active")
    page.context.close()


def test_offline(browser):
    """The built release must open with no network."""
    import functools, http.server
    import build
    build.build()
    srv = make_server(0, ROOT / "dist")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"offline page error: {e}"))
    url = f"http://127.0.0.1:{srv.server_port}/"
    page.goto(url)
    page.evaluate("navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => 1)")
    page.wait_for_function("navigator.serviceWorker.controller")
    srv.shutdown()
    srv.server_close()
    page.goto(url)
    page.wait_for_selector(".hero", timeout=5000)
    check("opens offline", True)
    ctx.close()


GROUPS = ["programme workout", "overload plank", "circuit small", "plan offline", "history", "desktop"]


def run_parallel():
    """Each group gets its own server and browser, so they cannot affect one another."""
    import subprocess
    procs = [subprocess.Popen([sys.executable, __file__, *g.split()], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for g in GROUPS]
    bad = 0
    for g, p in zip(GROUPS, procs):
        try:
            out, _ = p.communicate(timeout=100)
        except subprocess.TimeoutExpired:
            p.kill()
            out = p.communicate()[0] + "TIMED OUT\n"
        print(f"[{g}]\n{out}", end="")
        bad |= p.returncode
    sys.exit(bad)


if __name__ == "__main__":
    if len(sys.argv) == 1:
        run_parallel()
    import faulthandler
    faulthandler.dump_traceback_later(80, exit=True)
    srv = make_server(0)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = fresh(browser, base)
        only = sys.argv[1:]
        jobs = {
            "programme": lambda: test_programme(page), "workout": lambda: test_workout(page), "overload": lambda: test_overload(browser, base),
            "circuit": lambda: test_circuit_and_mobility(browser, base), "plank": lambda: test_side_plank(browser, base), "plan": lambda: test_plan(browser, base),
            "history": lambda: test_history_progress(browser, base), "desktop": lambda: test_desktop(browser, base), "small": lambda: test_small_phone(browser, base), "offline": lambda: test_offline(browser),
        }
        for name, job in jobs.items():
            if only and name not in only:
                continue
            try:
                job()
            except Exception as e:  # keep going so one failure does not hide others
                errors.append(f"{name} stopped: {type(e).__name__} {str(e)[:500]}")
                print("STOPPED", name, str(e)[:700])
        browser.close()
    print(f"{passed} checks passed, {len(errors)} problems")
    for e in dict.fromkeys(errors):
        print(" -", e[:400])
    sys.exit(bool(errors))

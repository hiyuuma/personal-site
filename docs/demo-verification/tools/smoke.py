"""Local UI checks for the aws-cost-sim demo (Playwright, Chromium headless).
Usage: python smoke.py [base_url]   (default http://localhost:4321)
Writes screenshots to ../screens and prints one line per check."""
import os, sys, json
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4321"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "screens")
results = []

def check(name, ok, info=""):
    results.append((name, ok, info))
    print(("PASS " if ok else "FAIL ") + name + (f" — {info}" if info else ""))

def total(page, root="[data-demo]"):
    return page.locator(f"{root} [data-slot=total]").first.inner_text()

with sync_playwright() as p:
    b = p.chromium.launch()
    # --- standalone page, desktop
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))
    page.goto(f"{BASE}/demos/aws-cost-sim/")
    page.wait_for_selector("[data-controls]:not([disabled])")
    t0 = total(page)
    check("standalone initial total = 53.73 (ch05)", t0 == "53.73", t0)
    page.screenshot(path=f"{OUT}/page-1280-initial.png", full_page=True)
    # change parameters
    page.get_by_role("radio", name="プライベートサブネット＋NAT Gateway").check()
    t1 = total(page)
    check("private+NAT per AZ raises total to 144.25", t1 == "144.25", t1)
    page.locator("[name=db][value=multi]").check()
    t2 = total(page)
    check("+ multi-AZ DB = 186.27 (production-like)", t2 == "186.27", t2)
    check("template select recognizes 本番寄り", page.locator("[data-template]").input_value() == "prod")
    url = page.url
    check("URL updated with state", "pl=private" in url and "db=multi" in url, url)
    page.screenshot(path=f"{OUT}/page-1280-prod.png", full_page=True)
    # AZ=1 rule
    page.locator("[name=az][value='1']").check()
    alb_disabled = page.locator("[name=lb][value=alb]").is_disabled()
    reason = page.locator("[data-reason-for=lb]").inner_text()
    check("AZ=1 disables ALB with a reason", alb_disabled and "2つ以上" in reason, reason)
    check("AZ=1 coerces DB to single", page.locator("[name=db][value=single]").is_checked())
    page.screenshot(path=f"{OUT}/page-1280-az1.png", full_page=True)
    # restore from shared URL
    page.locator("[name=az][value='2']").check()
    page.locator("[name=lb][value=alb]").check()
    page.locator("select[name=instance]").select_option("t3.small")
    shared = page.url
    tshared = total(page)
    page2 = ctx.new_page()
    page2.goto(shared)
    page2.wait_for_selector("[data-controls]:not([disabled])")
    check("shared URL restores the same total", total(page2) == tshared, f"{tshared} / {total(page2)}")
    check("shared URL restores instance type", page2.locator("select[name=instance]").input_value() == "t3.small")
    check("no error line for a valid shared URL", page2.locator("[data-query-error]").is_hidden())
    # invalid query
    page2.goto(f"{BASE}/demos/aws-cost-sim/?v=1&az=9&foo=bar")
    page2.wait_for_selector("[data-controls]:not([disabled])")
    check("invalid query shows one line and falls back", page2.locator("[data-query-error]").is_visible() and total(page2) == "53.73")
    page2.screenshot(path=f"{OUT}/page-1280-invalid-query.png")
    canon = page2.evaluate("document.querySelector('link[rel=canonical]')?.href ?? ''")
    ogurl = page2.evaluate("document.querySelector('meta[property=\"og:url\"]').content")
    check("og:url / canonical has no query", "?" not in ogurl and "?" not in canon, f"canonical={canon!r} og:url={ogurl}")
    # reset
    page.locator("[data-action=reset]").click()
    check("reset returns to 53.73", total(page) == "53.73")
    # keyboard only
    page.goto(f"{BASE}/demos/aws-cost-sim/")
    page.wait_for_selector("[data-controls]:not([disabled])")
    page.locator("[name=az][value='2']").focus()
    page.keyboard.press("ArrowRight")  # radio group: move to 3
    check("keyboard: arrow key changes AZ to 3", page.locator("[name=az][value='3']").is_checked() and total(page) != "53.73", total(page))
    outline = page.evaluate("getComputedStyle(document.activeElement).outlineStyle")
    check("keyboard: focus outline visible", outline != "none", outline)
    # live region text
    live = page.locator("[data-slot=live]").inner_text()
    check("live region has one total+diff line", live.startswith("合計 ") and "差" in live, live)
    # dark mode
    ctxd = b.new_context(viewport={"width": 1280, "height": 900}, color_scheme="dark")
    pd = ctxd.new_page()
    pd.goto(f"{BASE}/demos/aws-cost-sim/")
    pd.wait_for_selector("[data-controls]:not([disabled])")
    pd.screenshot(path=f"{OUT}/page-1280-dark.png", full_page=True)
    check("no JS errors on standalone page", not errors, "; ".join(errors))

    # --- mobile 375
    ctxm = b.new_context(viewport={"width": 375, "height": 740}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pm = ctxm.new_page()
    pm.goto(f"{BASE}/demos/aws-cost-sim/")
    pm.wait_for_selector("[data-controls]:not([disabled])")
    sw = pm.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
    check("375px: no horizontal scroll (standalone)", sw[0] <= sw[1], str(sw))
    pm.screenshot(path=f"{OUT}/page-375-top.png")
    pm.screenshot(path=f"{OUT}/page-375-full.png", full_page=True)
    pm.locator("[name=dbStorageGb]").scroll_into_view_if_needed()
    pm.screenshot(path=f"{OUT}/page-375-sticky-total.png")
    sticky_visible = pm.evaluate("""(() => { const r = document.querySelector('.demo-total').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })()""")
    check("375px: total stays visible while scrolling controls", sticky_visible)
    small = pm.evaluate("""[...document.querySelectorAll('.demo input, .demo select, .demo button, .demo summary')].filter(e => e.offsetParent && e.type !== 'radio').map(e => { const r = e.getBoundingClientRect(); return [e.name || e.textContent.trim().slice(0,12), Math.round(r.height)]; }).filter(([,h]) => h < 44)""")
    check("375px: tap targets >= 44px high (non-radio)", not small, json.dumps(small, ensure_ascii=False))
    small_opts = pm.evaluate("""[...document.querySelectorAll('.demo .demo-option')].filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height)).filter(h => h < 44)""")
    check("375px: radio option labels >= 44px high", not small_opts, str(small_opts))

    # --- article embed (ch05)
    for slug, expect in (("aws-handson-ch05", "53.73"), ("aws-handson-ch06", "74.74"), ("aws-handson-ch03", "53.73")):
        pa = ctx.new_page()
        resp = pa.goto(f"{BASE}/articles/{slug}/")
        if not pa.locator("[data-demo]").count():
            check(f"{slug}: demo embedded", False, "not found")
            continue
        pa.wait_for_selector("[data-controls]:not([disabled])")
        check(f"{slug}: embedded initial total {expect}", total(pa) == expect, total(pa))
        before = pa.url
        pa.locator("[data-demo] [name=perAz][value='2']").check()
        check(f"{slug}: article URL unchanged after operating", pa.url == before)
        href = pa.locator("[data-standalone-link]").get_attribute("href")
        check(f"{slug}: standalone link carries the state", "n=2" in href, href)
        pa.locator("[data-demo]").screenshot(path=f"{OUT}/embed-{slug}-1280.png")
    pmo = ctxm.new_page()
    pmo.goto(f"{BASE}/articles/aws-handson-ch05/")
    if pmo.locator("[data-demo]").count():
        pmo.wait_for_selector("[data-controls]:not([disabled])")
        sw = pmo.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        check("375px: no horizontal scroll (ch05 article)", sw[0] <= sw[1], str(sw))
        pmo.locator("[data-demo]").screenshot(path=f"{OUT}/embed-aws-handson-ch05-375.png")

    # --- JS disabled
    ctxn = b.new_context(viewport={"width": 1280, "height": 900}, java_script_enabled=False)
    pn = ctxn.new_page()
    pn.goto(f"{BASE}/demos/aws-cost-sim/")
    check("no-JS: initial total visible", total(pn) == "53.73")
    check("no-JS: controls disabled and reason shown", pn.evaluate("document.querySelector('[data-controls]').disabled") and pn.locator("[data-nojs]").is_visible())
    check("no-JS: footnote visible", pn.locator(".demo-footnote").is_visible())
    pn.screenshot(path=f"{OUT}/page-1280-nojs.png", full_page=True)
    # SSR == first client render
    ssr = pn.locator("[data-demo] .demo-results").inner_text()
    pj = ctx.new_page(); pj.goto(f"{BASE}/demos/aws-cost-sim/"); pj.wait_for_selector("[data-controls]:not([disabled])")
    check("build-time render equals first browser render", pj.locator("[data-demo] .demo-results").inner_text() == ssr)
    b.close()

fails = [r for r in results if not r[1]]
print(f"\n{len(results) - len(fails)}/{len(results)} passed")
sys.exit(1 if fails else 0)

from playwright.sync_api import sync_playwright
def open_calc(p, path="#/addService"):
    b=p.chromium.launch(proxy={"server":"http://127.0.0.1:8899"})
    pg=b.new_page(ignore_https_errors=True, viewport={"width":1400,"height":1200})
    pg.set_default_timeout(60000)
    pg.goto("https://calculator.aws/"+path, timeout=90000, wait_until="domcontentloaded")
    return b,pg
def configure(pg, query, title):
    pg.get_by_placeholder("Search for a service").first.fill(query)
    pg.wait_for_timeout(2000)
    pg.get_by_role("button", name=f"Configure {title}").first.click()
    pg.wait_for_timeout(8000)
def start(pg, query, idx=0):
    pg.wait_for_selector("text=Find Service", timeout=90000)
    pg.get_by_placeholder("Search for a service").fill(query)
    pg.wait_for_timeout(2000)
    pg.locator("button:has-text('Configure')").nth(idx).click()
    pg.wait_for_timeout(8000)
def set_region(pg, name="Asia Pacific (Tokyo)"):
    pg.get_by_role("button", name="US East (Ohio)").first.click()
    pg.wait_for_timeout(800)
    pg.get_by_role("option", name=name).first.click()
    pg.wait_for_timeout(5000)
def dump_inputs(pg):
    for el in pg.locator("input, button[aria-haspopup]").all():
        try:
            if el.is_visible(): print("CTRL", el.evaluate("e=>e.tagName"), el.get_attribute("type"), el.get_attribute("aria-label"), el.get_attribute("placeholder"), repr(el.input_value() if el.evaluate("e=>e.tagName")=="INPUT" else el.inner_text())[:60])
        except Exception as ex: pass

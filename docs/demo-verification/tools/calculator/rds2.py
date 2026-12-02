from common import *
import re
def total(pg): return re.findall(r"Total Monthly cost: [\d.,]+ USD", pg.locator("body").inner_text())
def dd(pg, current, option, nth=0):
    pg.locator("button[aria-haspopup]").filter(has_text=re.compile("^"+re.escape(current)+"$")).nth(nth).click(timeout=10000); pg.wait_for_timeout(800)
    pg.get_by_role("option").filter(has_text=re.compile("^"+re.escape(option))).first.click(timeout=10000); pg.wait_for_timeout(2000)
with sync_playwright() as p:
    b,pg=open_calc(p); start(pg,"Amazon RDS for MySQL"); set_region(pg)
    pg.wait_for_timeout(2000)
    inst=pg.get_by_placeholder("Select an instance").first
    inst.click(); inst.fill("db.t4g.micro"); pg.wait_for_timeout(2000)
    pg.get_by_role("option", name=re.compile(r"db\.t4g\.micro")).first.click(timeout=10000); pg.wait_for_timeout(2000)
    # Yes -> No dropdowns (Proxy, Insights, Extended Support); always first remaining 'Yes'
    for _ in range(3):
        try: dd(pg,"Yes","No")
        except Exception as e: print("dd yes fail", e)
    dd(pg,"General Purpose SSD (gp2)","General Purpose SSD (gp3)")
    dump_inputs(pg)
    for el in pg.get_by_label("Storage amount Value").all():
        if el.is_visible(): el.fill("20")
    pg.keyboard.press("Tab"); pg.wait_for_timeout(2500)
    for dep in ["Single-AZ","Multi-AZ"]:
        cur = "Multi-AZ" if dep=="Single-AZ" else "Single-AZ"
        dd(pg,cur,dep)
        for t in pg.get_by_text("Show calculations").all():
            try: t.click(timeout=3000); pg.wait_for_timeout(600)
            except Exception: pass
        txt=pg.locator("body").inner_text()
        print(f"### {dep}", total(pg))
        for l in txt.splitlines():
            if ("USD" in l or "GB" in l) and "Total" not in l: print("   ", l)
        pg.screenshot(path=f"rds-{dep}.png", full_page=True)

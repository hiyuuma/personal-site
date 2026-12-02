from common import *
import re
def total(pg): return re.findall(r"Total Monthly cost: [\d.,]+ USD", pg.locator("body").inner_text())
def setv(pg,label,v):
    el=pg.get_by_label(label).first; el.fill(str(v)); pg.keyboard.press("Tab"); pg.wait_for_timeout(2500)
with sync_playwright() as p:
    b,pg=open_calc(p); start(pg,"Amazon Virtual Private Cloud"); set_region(pg)
    pg.wait_for_timeout(2000)
    for name in ["VPN Connection","Public IPv4 Address","Network Address Translation (NAT) Gateway"]:
        pg.get_by_role("checkbox", name=name, exact=True).first.evaluate("e=>e.click()"); pg.wait_for_timeout(1500)
    setv(pg,"Number of Regional NAT Gateways",0)
    setv(pg,"Number of Availability Zones Regional NAT Gateways is active in",0)
    for ip,nat in [(1,0),(4,0),(4,2)]:
        setv(pg,"Number of In-use public IPv4 addresses",ip)
        setv(pg,"Number of NAT Gateways",nat)
        if nat: setv(pg,"Data Processed per NAT Gateway Value",0)
        for t in pg.get_by_text("Show calculations").all():
            try: t.click(timeout=3000); pg.wait_for_timeout(600)
            except Exception: pass
        txt=pg.locator("body").inner_text()
        print(f"### ip={ip} nat={nat}", total(pg))
        for l in txt.splitlines():
            if "USD" in l and "Total" not in l: print("   ", l)
        pg.screenshot(path=f"vpc-ip{ip}-nat{nat}.png", full_page=True)

from common import *
import re, sys
N=int(sys.argv[1]) if len(sys.argv)>1 else 1
def total(pg): return re.findall(r"Total Monthly cost: [\d.,]+ USD", pg.locator("body").inner_text())
with sync_playwright() as p:
    b,pg=open_calc(p); start(pg,"Amazon EC2"); set_region(pg)
    pg.get_by_label("Number of instances").fill(str(N))
    pg.get_by_label("Search instance types").fill("t3.micro"); pg.wait_for_timeout(3000)
    row=pg.locator("tr:has-text('t3.micro')").first
    row.locator("input[type=radio]").evaluate("e=>e.click()"); pg.wait_for_timeout(1000)
    row.get_by_text("t3.micro", exact=True).click(); pg.wait_for_timeout(1500)
    print("selected:", pg.get_by_text("Instance type:").first.locator("xpath=..").inner_text().replace("\n"," "))
    pg.locator("#on-demand").evaluate("e=>e.click()"); pg.wait_for_timeout(2000)
    print("after OD", total(pg), pg.locator("#on-demand").is_checked())
    pg.get_by_text("Amazon Elastic Block Store (EBS) - optional").click(); pg.wait_for_timeout(2000)
    pg.get_by_label("General Purpose SSD (gp3) - IOPS").fill("3000")
    pg.get_by_label("General Purpose SSD (gp3) - Throughput Value").fill("125")
    pg.get_by_label("Storage amount Value").fill("8"); pg.keyboard.press("Tab"); pg.wait_for_timeout(2500)
    print("after EBS", total(pg))
    for t in pg.get_by_text("Show calculations").all():
        try: t.click(); pg.wait_for_timeout(800)
        except Exception: pass
    txt=pg.locator("body").inner_text()
    i=txt.find("Payment options"); print(txt[i:i+3000])
    pg.screenshot(path=f"ec2-{N}.png", full_page=True)

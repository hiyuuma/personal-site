from common import *
import re
with sync_playwright() as p:
    b,pg=open_calc(p); start(pg,"Elastic Load Balancing"); set_region(pg)
    pg.wait_for_timeout(2000)
    pg.get_by_label("Processed bytes (EC2 Instances and IP addresses as targets) Value").fill("0")
    pg.keyboard.press("Tab"); pg.wait_for_timeout(2500)
    for t in pg.get_by_text("Show calculations").all():
        try: t.click(timeout=3000); pg.wait_for_timeout(800)
        except Exception: pass
    txt=pg.locator("body").inner_text()
    i=txt.find("Number of Application Load Balancers"); print(txt[i:i+2500])
    print(re.findall(r"Total Monthly cost: [\d.,]+ USD", txt))
    pg.screenshot(path="elb2.png", full_page=True)

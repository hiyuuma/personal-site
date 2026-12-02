"""Measure rendered text contrast inside .demo in light and dark (WCAG 2.x ratio).
Usage: python contrast.py [base_url]"""
import sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4321"
JS = r"""
() => {
  const parse = s => s.match(/[\d.]+/g).map(Number);
  const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] > 0) return c; } return [255,255,255]; };
  const out = [];
  for (const el of document.querySelectorAll('.demo *')) {
    if (!el.offsetParent || el.closest('[hidden]')) continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    if (el.matches(':disabled, :disabled *, label:has(input:disabled), label:has(input:disabled) *, fieldset:disabled *, .visually-hidden')) continue; // WCAG exempts disabled controls
    const fg = parse(getComputedStyle(el).color), bg = bgOf(el);
    const [a, b] = [L(fg), L(bg)].sort((x, y) => y - x);
    out.push({ ratio: +((a + 0.05) / (b + 0.05)).toFixed(2), text: el.textContent.trim().slice(0, 24) });
  }
  out.sort((x, y) => x.ratio - y.ratio);
  return { count: out.length, worst: out.slice(0, 4) };
}"""
fail = False
with sync_playwright() as p:
    b = p.chromium.launch()
    for scheme in ("light", "dark"):
        for path in ("/demos/aws-cost-sim/", "/articles/aws-handson-ch06/"):
            pg = b.new_context(color_scheme=scheme, viewport={"width": 1280, "height": 900}).new_page()
            pg.goto(BASE + path); pg.wait_for_selector("[data-controls]:not([disabled])")
            r = pg.evaluate(JS)
            ok = r["worst"][0]["ratio"] >= 4.5
            fail |= not ok
            print(("PASS" if ok else "FAIL"), scheme, path, f"{r['count']} text nodes, lowest:", r["worst"])
    b.close()
sys.exit(1 if fail else 0)

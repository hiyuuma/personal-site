#!/usr/bin/env python3
"""Generate OGP images (design C: blue / AKS monogram) for the site.

- public/og-default.png        : generic site image
- public/og/blog-<slug>.png    : one per blog post (title in image)
- public/og/articles-<slug>.png: one per article (.md or .mdx)
- public/og/demos-<id>.png      : one per demo (id and title from src/demos/registry.ts)

Run before `npm run build` (scripts/deploy.sh does this). Generated PNGs are
committed under public/og/ so a plain build works without this script.
Requires Pillow and a Japanese font (Noto Sans CJK on this VM).
"""
import glob
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
W, H = 1200, 630
BG = (40, 87, 121)
PANEL = (30, 66, 92)
LIGHT = (160, 198, 227)
WHITE = (255, 255, 255)

FONT_CANDIDATES_BOLD = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
]
FONT_CANDIDATES_REG = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
]


def pick(cands):
    for c in cands:
        if os.path.exists(c):
            return c
    sys.exit(f"No font found in {cands}")


BOLD = pick(FONT_CANDIDATES_BOLD)
REG = pick(FONT_CANDIDATES_REG)


def font(path, size):
    return ImageFont.truetype(path, size)


def wrap(draw, text, fnt, max_width):
    lines, cur = [], ""
    for ch in text:
        trial = cur + ch
        if cur and draw.textlength(trial, font=fnt) > max_width:
            # Prefer breaking after the previous char if it is a natural break.
            lines.append(cur)
            cur = ch.lstrip()
        else:
            cur = trial
    if cur:
        lines.append(cur)
    return lines


def render(label, title, out_path):
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    # Left panel with AKS monogram
    d.rectangle([0, 0, 400, H], fill=PANEL)
    d.rounded_rectangle([72, 72, 328, 328], radius=16, outline=LIGHT, width=3)
    t = "AKS"
    tw = d.textlength(t, font=font(BOLD, 92))
    d.text((200 - tw / 2, 150), t, font=font(BOLD, 92), fill=WHITE)
    for i, line in enumerate(["Applied", "Knowledge", "Studio"]):
        d.text((84, 360 + i * 40), line, font=font(BOLD, 30), fill=WHITE)
    d.text((84, 540), "@kamsakihiyuuma", font=font(REG, 20), fill=LIGHT)
    # Right side
    d.text((448, 92), label, font=font(REG, 24), fill=LIGHT)
    max_w = 1128 - 448
    size, lines = 52, None
    for size in (52, 44, 38, 32):
        lines = wrap(d, title, font(BOLD, size), max_w)
        if len(lines) <= 4:
            break
    if len(lines) > 5:
        lines = lines[:5]
        lines[-1] = lines[-1].rstrip() + "…"
    y = 150
    lh = int(size * 1.38)
    for line in lines:
        d.text((448, y), line, font=font(BOLD, size), fill=WHITE)
        y += lh
    d.line([448, 500, 1128, 500], fill=(90, 140, 175), width=2)
    d.text((448, 524), "Azure Kamsaki oSushi", font=font(BOLD, 24), fill=WHITE)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    im.save(out_path)
    print(f"wrote {out_path} ({len(lines)} lines @ {size}px)")


def frontmatter_title(path):
    text = open(path, encoding="utf-8").read()
    m = re.search(r'^title:\s*"?([^"\n]+)"?\s*$', text, re.M)
    if not m:
        return None
    if re.search(r"^draft:\s*true\s*$", text, re.M):
        return None
    return m.group(1).strip()


def main():
    out_dir = os.path.join(ROOT, "public", "og")
    os.makedirs(out_dir, exist_ok=True)
    render("Applied Knowledge Studio", "実際にやって、確かめる。", os.path.join(ROOT, "public", "og-default.png"))
    for kind, label in (("blog", "ブログ"), ("articles", "記事")):
        files = glob.glob(os.path.join(ROOT, "src", "content", kind, "*.md"))
        files += glob.glob(os.path.join(ROOT, "src", "content", kind, "*.mdx"))
        for md in sorted(files):
            title = frontmatter_title(md)
            if not title:
                continue
            slug = os.path.splitext(os.path.basename(md))[0]
            render(label, title, os.path.join(out_dir, f"{kind}-{slug}.png"))
    for demo_id, title in demo_entries():
        render("デモ", title, os.path.join(out_dir, f"demos-{demo_id}.png"))


def demo_entries():
    """(id, title) pairs read from src/demos/registry.ts (simple pattern match, no TS runtime)."""
    text = open(os.path.join(ROOT, "src", "demos", "registry.ts"), encoding="utf-8").read()
    return re.findall(r"id:\s*'([^']+)',\s*\n\s*title:\s*'([^']+)'", text)


if __name__ == "__main__":
    main()

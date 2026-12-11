"""Lunarya brand assets for the new launcher (launcher/packages/lunarya_app).

Replaces every Polyfrost/OneClient logo, icon, illustration and background
with Lunarya artwork (the Polyfrost ones are all-rights-reserved):

  assets/logo.svg                 LUNARYA wordmark (currentColor)
  assets/icons/icon-logo.svg      crescent + sparkle mark (currentColor)
  assets/icons/onboarding-*.svg   seven onboarding illustrations, Lunarya colours
  assets/backgrounds/Lunarya.jpg  home background (from the website panorama)
  icons/*                         app/tray/store icons from assets/logo.png
  icons/Lunarya.icon/Assets/lunarya-mark.svg   macOS icon layer

Run: python tools/gen_lunarya_brand.py
"""
from __future__ import annotations

import math
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "launcher" / "packages" / "lunarya_app"
ASSETS = APP / "assets"
FONT = ASSETS / "fonts" / "Poppins" / "Poppins-Bold.ttf"

# Lunarya palette: violet tiles, lilac paper, warm gold badges (moon & stars)
VIOLET_A, VIOLET_B = "#B9A6FF", "#7357E8"
PAPER_A, PAPER_B = "#F5F2FF", "#DCD3FF"
GOLD_A, GOLD_B = "#FFE08A", "#F5A524"
LINE = "#B7A8F5"
WHITE = "#FFFFFF"


# ── text → SVG path ────────────────────────────────────────────────────
def text_path(text: str, x: float, baseline: float, size: float, tracking: float = 0.0) -> tuple[str, float]:
    """Glyph outlines of `text` as one SVG path; returns (d, advance width)."""
    font = TTFont(FONT)
    upm = font["head"].unitsPerEm
    cmap = font.getBestCmap()
    gs = font.getGlyphSet()
    hmtx = font["hmtx"]
    scale = size / upm
    pen = SVGPathPen(gs)
    cursor = x
    for ch in text:
        name = cmap[ord(ch)]
        tp = TransformPen(pen, (scale, 0, 0, -scale, cursor, baseline))
        gs[name].draw(tp)
        cursor += hmtx[name][0] * scale + tracking
    return pen.getCommands(), cursor - tracking - x


def cap_height(size: float) -> float:
    font = TTFont(FONT)
    return font["OS/2"].sCapHeight * size / font["head"].unitsPerEm


# ── shapes ─────────────────────────────────────────────────────────────
def sparkle(cx: float, cy: float, r: float, waist: float = 0.22) -> str:
    """Four-point star with concave sides."""
    w = r * waist
    return (
        f"M{cx:.2f} {cy - r:.2f} "
        f"C{cx + w * 0.35:.2f} {cy - w:.2f} {cx + w:.2f} {cy - w * 0.35:.2f} {cx + r:.2f} {cy:.2f} "
        f"C{cx + w:.2f} {cy + w * 0.35:.2f} {cx + w * 0.35:.2f} {cy + w:.2f} {cx:.2f} {cy + r:.2f} "
        f"C{cx - w * 0.35:.2f} {cy + w:.2f} {cx - w:.2f} {cy + w * 0.35:.2f} {cx - r:.2f} {cy:.2f} "
        f"C{cx - w:.2f} {cy - w * 0.35:.2f} {cx - w * 0.35:.2f} {cy - w:.2f} {cx:.2f} {cy - r:.2f}Z"
    )


def crescent(cx: float, cy: float, r: float, ox: float, oy: float, r2: float) -> str:
    """Outer circle (cx,cy,r) minus inner circle (cx+ox, cy+oy, r2)."""
    d = math.hypot(ox, oy)
    a = (r * r - r2 * r2 + d * d) / (2 * d)
    h = math.sqrt(max(r * r - a * a, 0))
    ux, uy = ox / d, oy / d
    px, py = cx + a * ux, cy + a * uy
    p1 = (px + h * uy, py - h * ux)
    p2 = (px - h * uy, py + h * ux)
    return (
        f"M{p1[0]:.2f} {p1[1]:.2f} "
        f"A{r:.2f} {r:.2f} 0 1 0 {p2[0]:.2f} {p2[1]:.2f} "
        f"A{r2:.2f} {r2:.2f} 0 0 1 {p1[0]:.2f} {p1[1]:.2f}Z"
    )


def grad(id_: str, a: str, b: str, x1=0, y1=0, x2=1, y2=1) -> str:
    return (
        f'<linearGradient id="{id_}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">'
        f'<stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>'
    )


DEFS = (
    "<defs>"
    + grad("v", VIOLET_A, VIOLET_B)
    + grad("p", PAPER_A, PAPER_B, 0, 0, 0, 1)
    + grad("g", GOLD_A, GOLD_B)
    + '<filter id="s" x="-20%" y="-20%" width="140%" height="140%">'
    '<feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#2A1B6B" flood-opacity="0.28"/></filter>'
    + "</defs>"
)


def svg(w: int, h: int, body: str) -> str:
    return (
        f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" fill="none" xmlns="http://www.w3.org/2000/svg">'
        f"{DEFS}{body}</svg>\n"
    )


def rect(x, y, w, h, r, fill, extra=""):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" {extra}/>'


def lines(x, y, widths, gap=16, h=8, color=LINE):
    return "".join(rect(x, y + i * gap, w, h, h / 2, color) for i, w in enumerate(widths))


def badge(cx, cy, r, inner: str, square=False):
    shape = (
        rect(cx - r, cy - r, 2 * r, 2 * r, r * 0.42, "url(#g)", 'filter="url(#s)"')
        if square
        else f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#g)" filter="url(#s)"/>'
    )
    return shape + inner


def stroke(d, w=9, color=WHITE):
    return f'<path d="{d}" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'


def arrow_down(cx, cy, s):
    return stroke(f"M{cx} {cy - s} V{cy + s} M{cx - s * 0.8} {cy + s * 0.2} L{cx} {cy + s} L{cx + s * 0.8} {cy + s * 0.2}")


def arrow_right(cx, cy, s):
    return stroke(f"M{cx - s} {cy} H{cx + s} M{cx + s * 0.2} {cy - s * 0.8} L{cx + s} {cy} L{cx + s * 0.2} {cy + s * 0.8}")


def check(cx, cy, s):
    return stroke(f"M{cx - s} {cy} L{cx - s * 0.3} {cy + s * 0.7} L{cx + s} {cy - s * 0.7}", w=11)


# ── illustrations (same canvases as the originals) ──────────────────────
def ill_account():
    body = rect(20, 20, 190, 190, 46, "url(#v)", 'filter="url(#s)"')
    body += f'<circle cx="115" cy="88" r="30" fill="{PAPER_A}"/>'
    body += f'<path d="M58 178 C62 140 88 124 115 124 C142 124 168 140 172 178 Z" fill="{PAPER_A}"/>'
    body += badge(236, 196, 58, arrow_right(222, 196, 20) + stroke("M252 172 H262 V220 H252", w=9), square=True)
    return svg(311, 269, body)


def ill_complete():
    body = rect(70, 12, 150, 190, 26, "url(#p)", 'filter="url(#s)"')
    body += rect(20, 52, 160, 205, 28, "url(#v)", 'filter="url(#s)"')
    body += lines(48, 96, [92, 104, 74, 88], gap=24, h=10, color=PAPER_B)
    body += badge(190, 218, 52, check(190, 218, 22))
    return svg(252, 277, body)


def ill_folder():
    body = rect(64, 30, 150, 120, 18, "url(#p)", 'filter="url(#s)"')
    body += lines(88, 58, [90, 70, 100], gap=20)
    body += f'<path d="M20 88 a20 20 0 0 1 20 -20 h62 l18 18 h120 a20 20 0 0 1 20 20 v118 a22 22 0 0 1 -22 22 h-196 a22 22 0 0 1 -22 -22 Z" fill="url(#v)" filter="url(#s)"/>'
    body += rect(48, 206, 70, 12, 6, PAPER_B)
    body += badge(240, 76, 46, arrow_down(240, 76, 20))
    return svg(300, 270, body)


def ill_language():
    body = f'<circle cx="120" cy="120" r="100" fill="url(#v)" filter="url(#s)"/>'
    body += f'<ellipse cx="120" cy="120" rx="44" ry="100" stroke="{PAPER_A}" stroke-width="8" opacity="0.85"/>'
    body += f'<path d="M24 92 H216 M24 148 H216 M120 20 V220" stroke="{PAPER_A}" stroke-width="8" opacity="0.85"/>'
    a_d, a_w = text_path("A", 0, 0, 76)
    ch = cap_height(76)
    body += rect(180, 138, 116, 116, 32, "url(#g)", 'filter="url(#s)"')
    body += f'<path d="{a_d}" fill="{WHITE}" transform="translate({238 - a_w / 2:.2f} {196 + ch / 2:.2f})"/>'
    return svg(311, 269, body)


def ill_preferences():
    cards = [("#E9E3FF", -22), ("#CFC2FF", -12), ("#AE98FF", -2), ("#8E74F5", 8), ("#F5B83D", 18)]
    body = ""
    for color, angle in cards:
        body += (
            f'<g transform="rotate({angle} 145 290)">'
            + rect(107, 30, 76, 250, 22, color, 'filter="url(#s)"')
            + "</g>"
        )
    body += '<g transform="rotate(18 145 290)">' + lines(125, 200, [40, 30, 36], gap=16, h=7, color="#FFF1CC") + "</g>"
    return svg(266, 312, body)


def ill_terms():
    body = rect(84, 14, 150, 190, 26, "url(#p)", 'filter="url(#s)"')
    body += rect(34, 50, 160, 200, 28, "url(#v)", 'filter="url(#s)"')
    body += lines(62, 92, [96, 108, 80, 100, 64], gap=24, h=10, color=PAPER_B)
    body += badge(222, 206, 50, check(222, 206, 21))
    return svg(300, 270, body)


def ill_migration():
    body = rect(18, 26, 140, 170, 24, "url(#p)", 'filter="url(#s)"')
    body += lines(42, 62, [84, 92, 64, 78], gap=22, h=9)
    body += rect(140, 84, 142, 160, 30, "url(#v)", 'filter="url(#s)"')
    body += f'<path d="{sparkle(211, 164, 44)}" fill="{WHITE}"/>'
    body += badge(140, 196, 34, arrow_right(140, 196, 14))
    return svg(300, 270, body)


# ── logo, mark, icons, background ───────────────────────────────────────
def wordmark() -> str:
    size = 25.0
    ch = cap_height(size)
    baseline = 16 + ch / 2
    d, w = text_path("LUNARYA", 0, baseline, size, tracking=2.2)
    w = math.ceil(w)
    return (
        f'<svg width="{w}" height="32" viewBox="0 0 {w} 32" fill="none" xmlns="http://www.w3.org/2000/svg">'
        f'<path d="{d}" fill="currentColor"/></svg>\n'
    )


def mark(fill="currentColor") -> str:
    moon = crescent(38, 42, 30, 15, -11, 25)
    star = sparkle(55, 25, 13)
    small = sparkle(66, 47, 6)
    return (
        '<svg width="80" height="80" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">'
        f'<path d="{moon}" fill="{fill}"/><path d="{star}" fill="{fill}"/><path d="{small}" fill="{fill}"/></svg>\n'
    )


def pixel_mark() -> str:
    """32x32 pixel-art version of the mark for the pixel icon theme."""
    def inside(x: float, y: float) -> bool:
        x, y = x * 2.5, y * 2.5  # 32 grid -> 80 grid of mark()
        moon = math.hypot(x - 38, y - 42) <= 30 and math.hypot(x - 53, y - 31) > 25
        def star(cx, cy, r):
            dx, dy = abs(x - cx) / r, abs(y - cy) / r
            return dx ** 0.7 + dy ** 0.7 <= 1
        return moon or star(56, 24, 16) or star(68, 48, 8)

    rects = []
    for row in range(32):
        col = 0
        while col < 32:
            if inside(col + 0.5, row + 0.5):
                start = col
                while col < 32 and inside(col + 0.5, row + 0.5):
                    col += 1
                rects.append(f'<rect x="{start}" y="{row}" width="{col - start}" height="1"/>')
            else:
                col += 1
    return (
        '<svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" xmlns="http://www.w3.org/2000/svg">'
        + "".join(rects) + "</svg>\n"
    )


def app_icons():
    src = Image.open(ROOT / "assets" / "logo.png").convert("RGBA")
    icons = APP / "icons"
    for name, size in [("32x32.png", 32), ("64x64.png", 64), ("128x128.png", 128), ("128x128@2x.png", 256),
                       ("512x512.png", 512), ("icon.png", 512), ("StoreLogo.png", 50), ("tray.png", 64)]:
        src.resize((size, size), Image.LANCZOS).save(icons / name)
    src.save(icons / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    src.resize((1024, 1024), Image.LANCZOS).save(icons / "icon.icns")
    (icons / "Lunarya.icon" / "Assets" / "lunarya-mark.svg").write_text(mark("#FFFFFF"), encoding="utf-8")


def background():
    im = Image.open(ROOT / "weboldal" / "public" / "img" / "panorama.webp").convert("RGB")
    w, h = im.size
    cw = int(h * 16 / 9)
    left = (w - cw) // 2
    im = im.crop((left, 0, left + cw, h)).resize((1600, 900), Image.LANCZOS)
    dest = ASSETS / "backgrounds" / "Lunarya.jpg"
    im.save(dest, quality=86, optimize=True)
    old = ASSETS / "backgrounds" / "CavesAndCliffs.jpg"
    if old.exists():
        old.unlink()


def main():
    (ASSETS / "logo.svg").write_text(wordmark(), encoding="utf-8")
    (ASSETS / "icons" / "icon-logo.svg").write_text(mark(), encoding="utf-8")
    (ASSETS / "icons" / "pixel" / "icon-logo.svg").write_text(pixel_mark(), encoding="utf-8")
    for name, fn in [("account", ill_account), ("complete", ill_complete), ("folder", ill_folder),
                     ("language", ill_language), ("preferences", ill_preferences), ("terms", ill_terms),
                     ("migration", ill_migration)]:
        (ASSETS / "icons" / f"onboarding-{name}.svg").write_text(fn(), encoding="utf-8")
    app_icons()
    background()
    print("Lunarya brand assets written to", APP.relative_to(ROOT))


if __name__ == "__main__":
    main()

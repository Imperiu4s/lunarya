"""A Lunarya modulmenü vonalas ikonjai (24×24-es rácson rajzolva, 4× túlmintavételezve).

Fehér, átlátszó hátterű 256×256-os PNG-k: a kliens futás közben a pontos
képpontméretre kicsinyíti és színezi őket, így semmi sem pixeles.
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

SS = 1024          # rajzolási felbontás
OUT = 256          # mentett méret
K = SS / 24.0      # 24-es rács → képpont
STROKE = 2.0       # vonalvastagság rácsegységben (mint a Lucide ikonoknál)


class Pen:
    def __init__(self, stroke: float = STROKE):
        self.img = Image.new("L", (SS, SS), 0)
        self.d = ImageDraw.Draw(self.img)
        self.w = stroke

    def _p(self, x, y):
        return (x * K, y * K)

    def _cap(self, x, y, w=None):
        r = (w or self.w) * K / 2
        cx, cy = self._p(x, y)
        self.d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)

    def line(self, *pts, w=None, closed=False):
        w = w or self.w
        pp = [self._p(x, y) for x, y in pts]
        if closed:
            pp = pp + [pp[0], pp[1]]
        self.d.line(pp, fill=255, width=round(w * K), joint="curve")
        if not closed:
            self._cap(*pts[0], w)
            self._cap(*pts[-1], w)
        for x, y in pts:
            self._cap(x, y, w)

    def circle(self, cx, cy, r, w=None):
        w = (w or self.w) * K
        x, y = self._p(cx, cy)
        rr = r * K + w / 2
        self.d.ellipse((x - rr, y - rr, x + rr, y + rr), outline=255, width=round(w))

    def dot(self, cx, cy, r):
        x, y = self._p(cx, cy)
        rr = r * K
        self.d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=255)

    def arc(self, cx, cy, r, start, end, w=None):
        """Ív fokban (0° = jobbra, az óramutató járásával megegyezően), kerek végekkel."""
        w = w or self.w
        pts = []
        steps = max(8, int(abs(end - start) / 3))
        for i in range(steps + 1):
            a = math.radians(start + (end - start) * i / steps)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        self.line(*pts, w=w)

    def rrect(self, x, y, w, h, r, sw=None):
        sw = (sw or self.w) * K
        x0, y0 = self._p(x, y)
        x1, y1 = self._p(x + w, y + h)
        hw = sw / 2
        self.d.rounded_rectangle((x0 - hw, y0 - hw, x1 + hw, y1 + hw), radius=r * K + hw, outline=255,
                                 width=round(sw))

    def fill_rrect(self, x, y, w, h, r):
        x0, y0 = self._p(x, y)
        x1, y1 = self._p(x + w, y + h)
        self.d.rounded_rectangle((x0, y0, x1, y1), radius=r * K, fill=255)

    def poly(self, *pts, w=None):
        self.line(*pts, w=w, closed=True)

    def fill_poly(self, *pts):
        self.d.polygon([self._p(x, y) for x, y in pts], fill=255)

    def image(self) -> Image.Image:
        alpha = self.img.resize((OUT, OUT), Image.LANCZOS)
        out = Image.new("RGBA", (OUT, OUT), (255, 255, 255, 0))
        out.putalpha(alpha)
        return out


def bezier(p0, p1, p2, n=16):
    pts = []
    for i in range(n + 1):
        t = i / n
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]
        pts.append((x, y))
    return pts


# ── Felület ikonjai ──────────────────────────────────────────────────

def close(p):
    p.line((6, 6), (18, 18))
    p.line((18, 6), (6, 18))


def chevron_left(p):
    p.line((15, 5.5), (8.5, 12), (15, 18.5))


def chevron_right(p):
    p.line((9, 5.5), (15.5, 12), (9, 18.5))


def search(p):
    p.circle(10.5, 10.5, 7)
    p.line((15.6, 15.6), (21, 21))


def sliders(p):
    p.line((3, 6), (12.5, 6))
    p.circle(15.5, 6, 2.6)
    p.line((18.5, 6), (21, 6))
    p.line((3, 12), (5.5, 12))
    p.circle(8.5, 12, 2.6)
    p.line((11.5, 12), (21, 12))
    p.line((3, 18), (10.5, 18))
    p.circle(13.5, 18, 2.6)
    p.line((16.5, 18), (21, 18))


def grid(p):
    for x, y in ((3, 3), (14, 3), (3, 14), (14, 14)):
        p.rrect(x, y, 7, 7, 1.8)


def hud(p):
    p.rrect(3, 4, 18, 16, 2.5)
    p.line((3, 9.5), (21, 9.5))
    p.line((9.5, 9.5), (9.5, 20))


def cog(p):
    pts = []
    teeth = 8
    for i in range(teeth * 4):
        a = math.radians(i * 360 / (teeth * 4) - 90 + 360 / (teeth * 8))
        r = 9.6 if (i % 4) in (0, 1) else 7.2
        pts.append((12 + r * math.cos(a), 12 + r * math.sin(a)))
    p.poly(*pts, w=1.9)
    p.circle(12, 12, 3.1)


def eye(p):
    top = [(2 + 20 * t / 24, 12 - 7.2 * math.sin(math.pi * t / 24)) for t in range(25)]
    bot = [(22 - 20 * t / 24, 12 + 7.2 * math.sin(math.pi * t / 24)) for t in range(1, 24)]
    p.poly(*(top + bot))
    p.circle(12, 12, 3.2)


def move(p):
    p.line((12, 2.5), (12, 21.5))
    p.line((2.5, 12), (21.5, 12))
    p.line((9, 5.5), (12, 2.5), (15, 5.5))
    p.line((9, 18.5), (12, 21.5), (15, 18.5))
    p.line((5.5, 9), (2.5, 12), (5.5, 15))
    p.line((18.5, 9), (21.5, 12), (18.5, 15))


def reset(p):
    p.arc(12, 12, 8.5, 200, 485)
    p.line((3.6, 4.2), (3.6, 9.6), (9, 9.6))


def check(p):
    p.line((5, 12.5), (10, 17.5), (19.5, 7))


def palette(p):
    # festőpaletta: kerek lap, rajta festékpöttyök
    p.circle(12, 12, 9.2)
    p.dot(7.8, 10.2, 1.7)
    p.dot(11.6, 6.9, 1.7)
    p.dot(16.0, 9.0, 1.7)
    p.circle(14.6, 15.4, 2.2, w=1.6)


def _star_pts(cx=12, cy=12.4, ro=9.6, ri=4.3):
    pts = []
    for i in range(10):
        r = ro if i % 2 == 0 else ri
        ang = math.radians(-90 + i * 36)
        pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return pts


def star(p):
    # üres csillag (kedvenc gomb)
    p.line(*_star_pts(), w=1.8, closed=True)


def star_fill(p):
    # teli csillag (kedvenc)
    pts = _star_pts()
    p.d.polygon([p._p(x, y) for x, y in pts], fill=255)
    p.line(*pts, w=1.8, closed=True)


def keyboard(p):
    p.line((5, 6), (19, 6))
    p.line((5, 18.5), (19, 18.5))
    p.line((2.5, 8.5), (2.5, 16))
    p.line((21.5, 8.5), (21.5, 16))
    p.arc(5, 8.5, 2.5, 180, 270)
    p.arc(19, 8.5, 2.5, 270, 360)
    p.arc(19, 16, 2.5, 0, 90)
    p.arc(5, 16, 2.5, 90, 180)
    for x in (6.5, 10, 13.5, 17.5):
        p.dot(x, 10.4, 1.05)
    for x in (8.2, 11.8, 15.6):
        p.dot(x, 13.4, 1.05)
    p.line((8.5, 16.1), (15.5, 16.1), w=1.6)


def discord(p):
    # játékvezérlő-szerű buborék (Discord-állapot)
    p.line((7.2, 6.4), (16.8, 6.4), (19.2, 8.2), (21, 15.8), (17.6, 18.6), (16, 16.4), (8, 16.4), (6.4, 18.6),
           (3, 15.8), (4.8, 8.2), closed=True)
    p.dot(9.2, 12.2, 1.6)
    p.dot(14.8, 12.2, 1.6)


def bolt(p):
    # villám (teljesítmény)
    p.line((13.5, 2.5), (5, 13.5), (12, 13.5), (10.5, 21.5), (19, 10.5), (12, 10.5), closed=True)


# ── Modulok ikonjai ──────────────────────────────────────────────────

def fps(p):
    p.arc(12, 15, 9, 180, 360)
    p.line((3, 15), (3, 15.2))
    p.line((21, 15), (21, 15.2))
    p.line((12, 15), (16.6, 9.6))
    p.dot(12, 15, 2.0)
    for a in (210, 240, 270, 300, 330):
        r1, r2 = 6.2, 7.4
        ar = math.radians(a)
        p.line((12 + r1 * math.cos(ar), 15 + r1 * math.sin(ar)), (12 + r2 * math.cos(ar), 15 + r2 * math.sin(ar)),
               w=1.5)


def cps(p):
    p.rrect(5.5, 2.5, 13, 19, 6.5)
    p.line((12, 6.5), (12, 10))


def keystrokes(p):
    p.fill_rrect(9.3, 3.6, 5.4, 5.4, 1.4)
    for x in (2.2, 9.3, 16.4):
        p.fill_rrect(x, 10.7, 5.4, 5.4, 1.4)
    p.fill_rrect(4.6, 17.8, 14.8, 3.2, 1.4)


def coords(p):
    pts = []
    for i in range(0, 41):
        a = math.radians(140 + i * (260 / 40))
        pts.append((12 + 7.3 * math.cos(a), 9.8 + 7.3 * math.sin(a)))
    pts = pts[::-1]
    p.poly(*(pts + [(12, 21.6)]))
    p.circle(12, 9.8, 2.7)


def ping(p):
    for i, x in enumerate((4.5, 9.5, 14.5, 19.5)):
        p.line((x, 20), (x, 16.5 - i * 4), w=2.6)


def armor(p):
    left = bezier((12, 21.6), (4.2, 18.8), (4.2, 12.6))
    right = bezier((19.8, 12.6), (19.8, 18.8), (12, 21.6))
    top = [(4.2, 12.6), (4.2, 5.6), (12, 2.4), (19.8, 5.6), (19.8, 12.6)]
    p.poly(*(top[1:-1] + right + left[1:] + [(4.2, 5.6)]))
    p.line((8.6, 12.2), (11, 14.6), (15.6, 9.8))


def effects(p):
    p.line((10, 2.6), (10, 9.4), (4.6, 19.6), (5.8, 21.4), (18.2, 21.4), (19.4, 19.6), (14, 9.4), (14, 2.6))
    p.line((8.4, 2.6), (15.6, 2.6))
    p.line((7, 15.6), (17, 15.6))


def clock(p):
    p.circle(12, 12, 9.5)
    p.line((12, 6.5), (12, 12), (15.8, 14.2))


def server(p):
    p.rrect(2.5, 3, 19, 7.5, 2.2)
    p.rrect(2.5, 13.5, 19, 7.5, 2.2)
    p.dot(6.8, 6.75, 1.3)
    p.dot(6.8, 17.25, 1.3)
    p.line((11, 6.75), (17.5, 6.75), w=1.6)
    p.line((11, 17.25), (17.5, 17.25), w=1.6)


def memory(p):
    p.rrect(5, 5, 14, 14, 2.2)
    p.rrect(9, 9, 6, 6, 1)
    for c in (9, 15):
        p.line((c, 2), (c, 5))
        p.line((c, 19), (c, 22))
        p.line((2, c), (5, c))
        p.line((19, c), (22, c))


def speed(p):
    p.poly((13, 2), (3.5, 13.6), (11.6, 13.6), (11, 22), (20.5, 10.4), (12.4, 10.4))


def togglesprint(p):
    p.line((4.5, 5.5), (11, 12), (4.5, 18.5))
    p.line((12.5, 5.5), (19, 12), (12.5, 18.5))


def zoom(p):
    p.circle(10.5, 10.5, 7)
    p.line((15.6, 15.6), (21, 21))
    p.line((7.5, 10.5), (13.5, 10.5))
    p.line((10.5, 7.5), (10.5, 13.5))


def fullbright(p):
    p.circle(12, 12, 4)
    for i in range(8):
        a = math.radians(i * 45)
        p.line((12 + 7.6 * math.cos(a), 12 + 7.6 * math.sin(a)), (12 + 9.8 * math.cos(a), 12 + 9.8 * math.sin(a)))


def crosshair(p):
    p.circle(12, 12, 8.6)
    p.line((12, 1.8), (12, 6.4))
    p.line((12, 17.6), (12, 22.2))
    p.line((1.8, 12), (6.4, 12))
    p.line((17.6, 12), (22.2, 12))
    p.dot(12, 12, 1.5)


def nohurtcam(p):
    p.line((7.6, 6.6), (9.4, 3.8), (14.6, 3.8), (16.4, 6.6))
    p.rrect(2.5, 6.6, 19, 13.8, 2.6)
    p.circle(12, 13.4, 3.6)


def nametags(p):
    p.rrect(3.5, 2.5, 17, 6.5, 2.2)
    p.line((7.6, 5.75), (16.4, 5.75), w=1.6)
    p.circle(12, 14.4, 2.9)
    p.arc(12, 23.6, 6.4, 200, 340)


def compass(p):
    p.circle(12, 12, 9.5)
    p.poly((12, 5.6), (14.4, 12), (12, 18.4), (9.6, 12))
    p.dot(12, 12, 1.2)


def playtime(p):
    p.line((8, 2.5), (16, 2.5))
    p.circle(12, 13.5, 8)
    p.line((12, 9.2), (12, 13.5), (15, 15.2))


def day_counter(p):
    p.rrect(3, 4.5, 18, 16.5, 2.4)
    p.line((3, 9.5), (21, 9.5))
    p.line((8, 2.2), (8, 6.4))
    p.line((16, 2.2), (16, 6.4))
    p.circle(12, 15.2, 2.6)


def block_above(p):
    p.rrect(6, 2.5, 12, 7, 1.6)
    p.line((12, 21.5), (12, 12.6))
    p.line((8.6, 16), (12, 12.6), (15.4, 16))


def freelook(p):
    p.arc(12, 12, 9.2, 200, 340)
    p.line((3.6, 9.8), (3.4, 6.2), (6.9, 7.1))
    p.circle(12, 13.5, 4.8)
    p.dot(12, 13.5, 1.6)


def block_highlight(p):
    p.poly((12, 2.5), (20.5, 7), (20.5, 17), (12, 21.5), (3.5, 17), (3.5, 7))
    p.line((3.5, 7), (12, 11.5), (20.5, 7))
    p.line((12, 11.5), (12, 21.5))


def low_fire(p):
    pts = (bezier((12, 9.5), (17.8, 14.2), (16.5, 18)) + bezier((16.5, 18), (15.2, 21.5), (12, 21.5))[1:]
           + bezier((12, 21.5), (8.8, 21.5), (7.5, 18))[1:] + bezier((7.5, 18), (6.2, 14.2), (12, 9.5))[1:])
    p.line(*pts, closed=True)
    p.line((12, 2.5), (12, 7))
    p.line((9.6, 4.8), (12, 7.2), (14.4, 4.8))


def layers(p):
    p.poly((12, 2.5), (21.5, 7.5), (12, 12.5), (2.5, 7.5))
    p.line((2.5, 12), (12, 17), (21.5, 12))
    p.line((2.5, 16.5), (12, 21.5), (21.5, 16.5))


def save(p):
    p.rrect(3, 3, 18, 18, 2.4)
    p.line((8, 3), (8, 8), (15, 8), (15, 3))
    p.line((7, 21), (7, 14), (17, 14), (17, 21))


def trash(p):
    p.line((3.5, 6), (20.5, 6))
    p.line((9, 6), (9, 3.5), (15, 3.5), (15, 6))
    p.line((5.5, 6), (6.6, 20.5), (17.4, 20.5), (18.5, 6))
    p.line((10, 10.5), (10, 16.5))
    p.line((14, 10.5), (14, 16.5))


def plus(p):
    p.line((12, 5), (12, 19))
    p.line((5, 12), (19, 12))


ICONS = {
    # felület
    "close": close,
    "chevron_left": chevron_left,
    "chevron_right": chevron_right,
    "search": search,
    "sliders": sliders,
    "grid": grid,
    "hud": hud,
    "cog": cog,
    "eye": eye,
    "move": move,
    "reset": reset,
    "check": check,
    "palette": palette,
    "star": star,
    "star_fill": star_fill,
    "keyboard": keyboard,
    "discord": discord,
    "bolt": bolt,
    "layers": layers,
    "save": save,
    "trash": trash,
    "plus": plus,
    # modulok (a modul azonosítójával)
    "fps": fps,
    "cps": cps,
    "keystrokes": keystrokes,
    "coords": coords,
    "ping": ping,
    "armor": armor,
    "effects": effects,
    "clock": clock,
    "server": server,
    "memory": memory,
    "speed": speed,
    "togglesprint": togglesprint,
    "zoom": zoom,
    "fullbright": fullbright,
    "crosshair": crosshair,
    "nohurtcam": nohurtcam,
    "nametags": nametags,
    "compass": compass,
    "playtime": playtime,
    "day_counter": day_counter,
    "block_above": block_above,
    "freelook": freelook,
    "block_highlight": block_highlight,
    "low_fire": low_fire,
}


def build(out: Path, save) -> None:
    for name, fn in ICONS.items():
        pen = Pen()
        fn(pen)
        save(pen.image(), out, f"assets/lunarya/textures/gui/icons/{name}.png")


def contact_sheet(path: Path, size: int = 48) -> None:
    """Áttekintő kép az ikonokról (fejlesztéshez)."""
    names = list(ICONS)
    cols = 8
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * (size + 24) + 24, rows * (size + 24) + 24), (18, 14, 42, 255))
    big = Image.new("RGBA", (cols * 140 + 20, rows * 140 + 20), (18, 14, 42, 255))
    for i, name in enumerate(names):
        pen = Pen()
        ICONS[name](pen)
        img = pen.image()
        x, y = 24 + (i % cols) * (size + 24), 24 + (i // cols) * (size + 24)
        sheet.alpha_composite(img.resize((size, size), Image.LANCZOS), (x, y))
        big.alpha_composite(img.resize((120, 120), Image.LANCZOS), (20 + (i % cols) * 140, 20 + (i // cols) * 140))
    sheet.save(path)
    big.save(path.with_name(path.stem + "_big.png"))


if __name__ == "__main__":
    import sys

    contact_sheet(Path(sys.argv[1]))

"""A Lunarya kliensmod grafikáinak előállítása (csak Pillow kell hozzá).

    python gen_assets.py <kimeneti_mappa>

Mindent kódból rajzol, így bármikor újragenerálható:
  * éjszakai panoráma (6 kockalap) holddal, csillagokkal, köddel, hegyekkel és várral
  * lila gombok, csúszkák, szövegmezők, jelölőnégyzetek (9-szelet sprite-ok)
  * LUNARYA felirat a játék logója és a betöltőképernyő helyére
  * menü-hátterek, elválasztók, ablakikonok
"""

from __future__ import annotations

import json
import math
import os
import random
import sys
from pathlib import Path

import gen_icons
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
LOGO = PROJECT / "assets" / "logo.png"
ICON = PROJECT / "assets" / "icon.png"

# A launcher színei (src/ui/theme.rs)
NIGHT = (9, 7, 27)
INDIGO = (30, 23, 72)
ACCENT = (143, 135, 241)
ACCENT_HI = (201, 196, 255)
ACCENT_DEEP = (92, 82, 201)

FACE = 1024  # panoráma kockalap mérete
LOW = 288  # az ég színátmenetének számítási felbontása (utána felskálázva)

rng = random.Random(0x10A4A)


# ───────────────────────────── segédek ─────────────────────────────


def lerp(a, b, t):
    return a + (b - a) * t


def mix(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(round(lerp(x, y, t))) for x, y in zip(c1, c2))


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def save(img: Image.Image, out: Path, rel: str):
    p = out / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    img.save(p, optimize=True)


def save_text(out: Path, rel: str, text: str):
    p = out / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8", newline="\n")


def nine_slice(out: Path, rel: str, w: int, h: int, border):
    save_text(
        out,
        rel + ".mcmeta",
        json.dumps({"gui": {"scaling": {"type": "nine_slice", "width": w, "height": h, "border": border}}}, indent=2)
        + "\n",
    )


def font(size: int, bold=True) -> ImageFont.FreeTypeFont:
    fonts = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    for name, variation in (("bahnschrift.ttf", b"Bold"), ("segoeuib.ttf", None), ("arialbd.ttf", None)):
        p = fonts / name
        if p.exists():
            f = ImageFont.truetype(str(p), size)
            if variation:
                try:
                    f.set_variation_by_name(variation if bold else b"SemiLight")
                except Exception:
                    pass
            return f
    return ImageFont.load_default(size)


# ───────────────────────────── panoráma ─────────────────────────────
# Kockalapok: 0 elöl, 1 jobbra, 2 hátul, 3 balra, 4 fent, 5 lent.
# Oldallapok: irány = F + u·R − v·U  (u balról jobbra, v fentről lefelé, [-1, 1])


def side_basis(k):
    yaw = k * math.pi / 2
    return (math.sin(yaw), 0.0, -math.cos(yaw)), (math.cos(yaw), 0.0, math.sin(yaw))


def face_dir(k, u, v):
    if k < 4:
        f, r = side_basis(k)
        d = (f[0] + u * r[0], -v, f[2] + u * r[2])
    elif k == 4:
        d = (u, 1.0, -v)
    else:
        d = (u, -1.0, v)
    n = math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2])
    return d[0] / n, d[1] / n, d[2] / n


def project(k, d):
    """Irányvektor → (x, y) pixel a k. lapon, vagy None, ha a lap mögött van."""
    x, y, z = d
    if k < 4:
        f, r = side_basis(k)
        t = x * f[0] + z * f[2]
        if t <= 1e-6:
            return None
        u = (x * r[0] + z * r[2]) / t
        v = -y / t
    elif k == 4:
        if y <= 1e-6:
            return None
        u, v = x / y, -z / y
    else:
        if y >= -1e-6:
            return None
        u, v = x / -y, z / -y
    return (u + 1) * 0.5 * FACE, (v + 1) * 0.5 * FACE


def direction(az_deg, el_deg):
    az, el = math.radians(az_deg), math.radians(el_deg)
    return (math.sin(az) * math.cos(el), math.sin(el), -math.cos(az) * math.cos(el))


MOON_AZ, MOON_EL = 24.0, 27.0


def sky_color(el, az):
    """Az ég alapszíne magasság (fok) és irányszög (fok) szerint."""
    zen = (7, 6, 22)
    high = (19, 14, 50)
    mid = (44, 31, 100)
    horizon = (104, 62, 150)
    if el >= 45:
        c = mix(high, zen, (el - 45) / 45)
    elif el >= 14:
        c = mix(mid, high, (el - 14) / 31)
    else:
        c = mix(horizon, mid, max(el, 0) / 14)
    # A hold felőli égbolt világosabb
    da = math.radians(az - MOON_AZ)
    glow = max(0.0, math.cos(da)) ** 3 * (1 - smoothstep(0, 60, el)) * 0.55
    return mix(c, (150, 120, 220), glow)


def nebula_map(w=1024, h=512) -> Image.Image:
    """Ekvirektanguláris köd- és tejút-térkép (RGBA, a színt adja hozzá az éghez)."""
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    def lat_y(lat):
        return (90 - lat) / 180 * h

    def blob(cx, cy, rx, ry, col, a):
        for ox in (-w, 0, w):
            d.ellipse((cx - rx + ox, cy - ry, cx + rx + ox, cy + ry), fill=col + (a,))

    # Tejút-sáv: kanyargó, sok apró folt
    for i in range(900):
        lon = rng.uniform(-180, 180)
        lat = 16 + 9 * math.sin(math.radians(lon * 2 + 40)) + rng.gauss(0, 4)
        x = (lon + 180) / 360 * w
        y = lat_y(lat)
        r = rng.uniform(6, 22)
        col = rng.choice([(120, 90, 220), (150, 110, 240), (90, 120, 230), (190, 130, 230)])
        blob(x, y, r * 1.8, r, col, rng.randint(10, 26))
    # Nagy, lágy ködfelhők
    for i in range(26):
        lon = rng.uniform(-180, 180)
        lat = rng.uniform(4, 30)
        x = (lon + 180) / 360 * w
        r = rng.uniform(30, 80)
        col = rng.choice([(110, 70, 200), (160, 80, 190), (70, 90, 200)])
        blob(x, lat_y(lat), r * 1.6, r, col, rng.randint(14, 30))
    layer = layer.filter(ImageFilter.GaussianBlur(14))
    # Sötét porsávok a tejútban
    dust = Image.new("L", (w, h), 0)
    dd = ImageDraw.Draw(dust)
    for i in range(160):
        lon = rng.uniform(-180, 180)
        lat = 16 + 9 * math.sin(math.radians(lon * 2 + 40)) + rng.gauss(0, 2.5)
        x = (lon + 180) / 360 * w
        r = rng.uniform(3, 9)
        for ox in (-w, 0, w):
            dd.ellipse((x - r * 2 + ox, lat_y(lat) - r, x + r * 2 + ox, lat_y(lat) + r), fill=rng.randint(40, 110))
    dust = dust.filter(ImageFilter.GaussianBlur(4))
    alpha = ImageChops.subtract(layer.getchannel("A"), dust)
    layer.putalpha(alpha)
    return layer


def sky_faces() -> list[Image.Image]:
    neb = nebula_map()
    npx = neb.load()
    nw, nh = neb.size
    faces = []
    for k in range(6):
        img = Image.new("RGB", (LOW, LOW))
        px = img.load()
        for j in range(LOW):
            v = (j + 0.5) / LOW * 2 - 1
            for i in range(LOW):
                u = (i + 0.5) / LOW * 2 - 1
                x, y, z = face_dir(k, u, v)
                el = math.degrees(math.asin(max(-1.0, min(1.0, y))))
                az = math.degrees(math.atan2(x, -z))
                r, g, b = sky_color(el, az)
                if -5 < el < 40:
                    fade = 1 - smoothstep(26, 38, el)
                    nx = int((az + 180) / 360 * nw) % nw
                    ny = min(nh - 1, max(0, int((90 - el) / 180 * nh)))
                    nr, ng, nb, na = npx[nx, ny]
                    a = na / 255 * fade
                    r, g, b = int(r + nr * a), int(g + ng * a), int(b + nb * a)
                px[i, j] = (min(r, 255), min(g, 255), min(b, 255))
        faces.append(img.resize((FACE, FACE), Image.BICUBIC).convert("RGBA"))
    return faces


def draw_star(draw: ImageDraw.ImageDraw, x, y, size, col, alpha):
    if size < 1.2:
        draw.point((int(x), int(y)), fill=col + (alpha,))
    else:
        r = size / 2
        draw.ellipse((x - r, y - r, x + r, y + r), fill=col + (alpha,))


def draw_sparkle(layer: Image.Image, x, y, arm, col, alpha):
    """Négyágú csillag, mint a Lunarya logón."""
    d = ImageDraw.Draw(layer)
    steps = int(arm)
    for s in range(steps):
        t = s / steps
        a = int(alpha * (1 - t) ** 1.6)
        w = max(1, int(round(2.2 * (1 - t))))
        for dx, dy in ((s, 0), (-s, 0), (0, s), (0, -s)):
            d.ellipse((x + dx - w / 2, y + dy - w / 2, x + dx + w / 2, y + dy + w / 2), fill=col + (a,))
    d.ellipse((x - 2.5, y - 2.5, x + 2.5, y + 2.5), fill=(255, 255, 255, alpha))


def stars_layers() -> list[Image.Image]:
    layers = [Image.new("RGBA", (FACE, FACE), (0, 0, 0, 0)) for _ in range(6)]
    draws = [ImageDraw.Draw(l) for l in layers]
    stars = []
    lo = math.sin(math.radians(-4))
    for i in range(3200):
        y = rng.uniform(lo, 1)
        stars.append((rng.uniform(-180, 180), math.degrees(math.asin(y))))
    for i in range(1400):  # sűrűbb a tejútban
        lon = rng.uniform(-180, 180)
        stars.append((lon, 16 + 9 * math.sin(math.radians(lon * 2 + 40)) + rng.gauss(0, 6)))
    palette = [(235, 232, 255)] * 6 + [(200, 210, 255)] * 3 + [(255, 232, 214), (214, 190, 255)]
    for az, el in stars:
        b = rng.random() ** 2.6
        size = 0.8 + b * 2.4
        alpha = int(70 + 185 * b)
        col = rng.choice(palette)
        d = direction(az, el)
        for k in range(6):
            p = project(k, d)
            if p and -4 <= p[0] <= FACE + 4 and -4 <= p[1] <= FACE + 4:
                draw_star(draws[k], p[0], p[1], size, col, alpha)
    # Néhány nagy, csillogó csillag
    for az, el, arm in ((-38, 34, 26), (62, 44, 20), (118, 22, 24), (171, 38, 18), (-122, 30, 22),
                        (-80, 52, 16), (8, 50, 14), (-160, 18, 15), (95, 60, 13)):
        d = direction(az, el)
        for k in range(6):
            p = project(k, d)
            if p and -40 <= p[0] <= FACE + 40 and -40 <= p[1] <= FACE + 40:
                draw_sparkle(layers[k], p[0], p[1], arm, (214, 206, 255), 235)
    return layers


def draw_moon(face: Image.Image):
    cx, cy = project(0, direction(MOON_AZ, MOON_EL))
    r = 62
    glow = Image.new("RGBA", face.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for i, (rr, a) in enumerate(((r * 3.4, 28), (r * 2.3, 46), (r * 1.55, 70))):
        gd.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=(170, 150, 255, a))
    glow = glow.filter(ImageFilter.GaussianBlur(26))
    face.alpha_composite(glow)
    # Glória (mint a logón)
    halo = Image.new("RGBA", face.size, (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    hd.ellipse((cx - r * 1.45, cy - r * 1.45, cx + r * 1.45, cy + r * 1.45), outline=(220, 212, 255, 90), width=3)
    face.alpha_composite(halo.filter(ImageFilter.GaussianBlur(1.2)))
    # Sarló: teljes korong mínusz eltolt korong
    mask = Image.new("L", face.size, 0)
    md = ImageDraw.Draw(mask)
    md.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
    ox, oy = r * 0.52, -r * 0.30
    md.ellipse((cx - r + ox, cy - r + oy, cx + r + ox, cy + r + oy), fill=0)
    mask = mask.filter(ImageFilter.GaussianBlur(0.8))
    moon = Image.new("RGBA", face.size, (0, 0, 0, 0))
    mdraw = ImageDraw.Draw(moon)
    # Belső árnyalás: a sarló külső íve világosabb
    for i in range(14):
        t = i / 13
        rr = r * (1 - t * 0.12)
        mdraw.ellipse((cx - rr - t * 6, cy - rr + t * 4, cx + rr - t * 6, cy + rr + t * 4),
                      fill=mix((206, 196, 255), (250, 248, 255), t) + (255,))
    moon.putalpha(ImageChops.multiply(moon.getchannel("A"), mask))
    face.alpha_composite(moon)


# Hegyvonulatok: magasság (fok) az irányszög (radián) függvényében
RIDGES = [
    # (szín, alap, [(amplitúdó, frekvencia, fázis)])
    ((54, 40, 112), 3.5, [(3.6, 3, 1.0), (2.6, 7, 2.0), (1.4, 13, 0.5), (0.7, 29, 1.3), (0.35, 57, 0.2)]),
    ((33, 24, 76), -2.5, [(3.0, 5, 4.0), (2.0, 11, 1.0), (1.1, 23, 3.0), (0.5, 41, 0.7), (0.25, 83, 2.2)]),
    ((17, 12, 40), -13.0, [(2.8, 4, 2.5), (1.8, 9, 0.3), (0.9, 19, 1.7), (0.4, 37, 2.9)]),
]


def ridge_el(layer, az):
    _, base, terms = RIDGES[layer]
    e = base
    for amp, f, ph in terms:
        e += amp * math.sin(f * az + ph)
    # Hegyesebb csúcsok
    return e + 1.2 * abs(math.sin(az * 6 + layer)) ** 3


def ridge_y(k, x, layer):
    u = (x + 0.5) / FACE * 2 - 1
    az = k * math.pi / 2 + math.atan(u)
    e = math.radians(ridge_el(layer, az))
    v = -math.tan(e) * math.sqrt(1 + u * u)
    return (v + 1) * 0.5 * FACE


def draw_ridges(face: Image.Image, k: int, upto: int, start: int = 0):
    px = face.load()
    for layer in range(start, upto):
        col = RIDGES[layer][0]
        # enyhe pára a gerinc fölött
        haze = Image.new("RGBA", face.size, (0, 0, 0, 0))
        hd = ImageDraw.Draw(haze)
        for x in range(FACE):
            y = ridge_y(k, x, layer)
            hd.line((x, y - 18, x, y), fill=(120, 96, 200, 22 if layer == 0 else 14))
        face.alpha_composite(haze.filter(ImageFilter.GaussianBlur(8)))
        px = face.load()
        d = ImageDraw.Draw(face)
        for x in range(FACE):
            y = ridge_y(k, x, layer)
            y0 = int(math.floor(y))
            frac = y - y0
            if 0 <= y0 < FACE:
                r, g, b, a = px[x, y0]
                px[x, y0] = (int(lerp(r, col[0], 1 - frac)), int(lerp(g, col[1], 1 - frac)),
                             int(lerp(b, col[2], 1 - frac)), 255)
            if y0 + 1 < FACE:
                d.line((x, max(0, y0 + 1), x, FACE - 1), fill=col + (255,))


def draw_castle(face: Image.Image):
    """Gótikus vár sziluett a középső hegyláncon, a hold alatt."""
    col = (27, 19, 62)
    lit = [(255, 214, 160), (214, 204, 255), (190, 176, 255)]
    cx = int(FACE * 0.40)
    base = int(min(ridge_y(0, x, 1) for x in range(cx - 120, cx + 120))) + 14
    d = ImageDraw.Draw(face)

    def tower(x, w, h, spire, roof_w=None):
        top = base - h
        d.rectangle((x - w // 2, top, x + w // 2, FACE), fill=col)
        rw = (roof_w or w + 6) // 2
        d.polygon([(x - rw, top + 1), (x + rw, top + 1), (x, top - spire)], fill=col)
        d.line((x, top - spire - 10, x, top - spire), fill=col, width=2)
        # ablakok
        for wy in range(top + 14, base - 6, 22):
            if rng.random() < 0.75:
                c = rng.choice(lit)
                d.rectangle((x - 1, wy, x + 1, wy + 5), fill=c)
        return top

    # falak
    d.rectangle((cx - 120, base - 46, cx + 120, FACE), fill=col)
    for x in range(cx - 120, cx + 121, 10):
        d.rectangle((x, base - 52, x + 5, base - 46), fill=col)
    for x in range(cx - 110, cx + 110, 26):
        if rng.random() < 0.55:
            d.rectangle((x, base - 30, x + 2, base - 26), fill=rng.choice(lit))
    tower(cx, 34, 168, 86, 44)
    for s in (-1, 1):
        tower(cx + s * 34, 22, 128, 62)
        tower(cx + s * 62, 18, 104, 50)
        tower(cx + s * 92, 16, 82, 40)
        tower(cx + s * 120, 20, 70, 34)
    # kapu
    d.rectangle((cx - 9, base - 22, cx + 9, base + 4), fill=(12, 8, 28))
    d.ellipse((cx - 9, base - 31, cx + 9, base - 13), fill=(12, 8, 28))
    # derengés a vár körül
    glow = Image.new("RGBA", face.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((cx - 170, base - 150, cx + 170, base + 30), fill=(150, 120, 255, 34))
    face.alpha_composite(glow.filter(ImageFilter.GaussianBlur(40)), (0, 0))


def shooting_star(face: Image.Image, x0, y0, length, angle):
    layer = Image.new("RGBA", face.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    dx, dy = math.cos(angle), math.sin(angle)
    for i in range(int(length)):
        t = i / length
        a = int(220 * t ** 1.8)
        w = 1 + 2.2 * t
        x, y = x0 + dx * i, y0 + dy * i
        d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=(235, 228, 255, a))
    face.alpha_composite(layer.filter(ImageFilter.GaussianBlur(0.6)))


def panorama(out: Path):
    print("  panoráma: ég...", flush=True)
    faces = sky_faces()
    print("  panoráma: csillagok, hold, hegyek...", flush=True)
    stars = stars_layers()
    for k in range(6):
        faces[k].alpha_composite(stars[k])
    draw_moon(faces[0])
    shooting_star(faces[2], 260, 240, 190, math.radians(152))
    shooting_star(faces[3], 700, 330, 120, math.radians(28))
    for k in range(4):
        draw_ridges(faces[k], k, 2)
        if k == 0:
            draw_castle(faces[0])
        draw_ridges(faces[k], k, 3, start=2)
    faces[5] = Image.new("RGBA", (FACE, FACE), RIDGES[2][0] + (255,))
    for k, f in enumerate(faces):
        save(f.convert("RGB"), out, f"assets/minecraft/textures/gui/title/background/panorama_{k}.png")
    # Halvány lila vignetta
    ov = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    opx = ov.load()
    for y in range(256):
        for x in range(256):
            dx, dy = (x - 127.5) / 128, (y - 127.5) / 128
            a = smoothstep(0.55, 1.45, math.sqrt(dx * dx + dy * dy))
            opx[x, y] = (12, 8, 30, int(170 * a))
    save(ov, out, "assets/minecraft/textures/gui/title/background/panorama_overlay.png")
    # Előnézet a fejlesztőnek
    strip = Image.new("RGB", (FACE * 4 // 4, FACE // 4))
    for k in range(4):
        strip.paste(faces[k].convert("RGB").resize((FACE // 4, FACE // 4)), (k * FACE // 4, 0))
    strip.save(ROOT / "build" / "panorama_preview.png")


# ───────────────────────────── widgetek ─────────────────────────────


def rounded_panel(w, h, border, fill_top, fill_bot, alpha, shine=None, shade=None, corner=1):
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(h):
        row = mix(fill_top, fill_bot, y / max(1, h - 1))
        for x in range(w):
            edge = x == 0 or y == 0 or x == w - 1 or y == h - 1
            corner_px = (x < corner or x >= w - corner) and (y < corner or y >= h - corner)
            if corner_px:
                continue
            if edge:
                px[x, y] = border + (255,)
            else:
                px[x, y] = row + (alpha,)
    if shine:
        for x in range(1 + corner, w - 1 - corner):
            px[x, 1] = shine + (alpha,)
    if shade:
        for x in range(1 + corner, w - 1 - corner):
            px[x, h - 2] = shade + (alpha,)
    if corner:
        # lekerekített sarkok: a sarok melletti szegélypixel halványabb
        for (x, y) in ((corner, 0), (0, corner), (w - 1 - corner, 0), (w - 1, corner),
                       (corner, h - 1), (0, h - 1 - corner), (w - 1 - corner, h - 1), (w - 1, h - 1 - corner)):
            r, g, b, a = px[x, y]
            px[x, y] = (r, g, b, 200)
    return img


def widgets(out: Path):
    W = "assets/minecraft/textures/gui/sprites/widget/"
    # Gombok
    # világos lila (2026-12-09: a sötétkék helyett)
    save(rounded_panel(200, 20, (160, 146, 248), (112, 96, 214), (88, 72, 186), 240, (142, 128, 238), (70, 56, 158)),
         out, W + "button.png")
    save(rounded_panel(200, 20, (240, 236, 255), (150, 136, 252), (120, 104, 232), 250, (192, 182, 255), (94, 80, 200)),
         out, W + "button_highlighted.png")
    save(rounded_panel(200, 20, (104, 96, 150), (72, 64, 120), (62, 55, 104), 215, None, None), out,
         W + "button_disabled.png")
    nine_slice(out, W + "button.png", 200, 20, 3)
    nine_slice(out, W + "button_highlighted.png", 200, 20, 3)
    nine_slice(out, W + "button_disabled.png", 200, 20, 1)
    # Csúszka
    save(rounded_panel(200, 20, (150, 136, 244), (64, 52, 140), (74, 60, 158), 232, None, None, 0), out,
         W + "slider.png")
    save(rounded_panel(200, 20, (236, 232, 255), (74, 60, 156), (86, 70, 176), 240, None, None, 0), out,
         W + "slider_highlighted.png")
    nine_slice(out, W + "slider.png", 200, 20, 1)
    nine_slice(out, W + "slider_highlighted.png", 200, 20, 1)
    for name, top, bot, border in (("slider_handle", ACCENT, ACCENT_DEEP, (60, 50, 150)),
                                   ("slider_handle_highlighted", ACCENT_HI, ACCENT, (255, 255, 255))):
        h = rounded_panel(8, 20, border, top, bot, 255, mix(top, (255, 255, 255), 0.45), mix(bot, (0, 0, 0), 0.3))
        save(h, out, W + name + ".png")
        nine_slice(out, W + name + ".png", 8, 20, {"left": 2, "top": 2, "right": 2, "bottom": 3})
    # Szövegmező
    save(rounded_panel(200, 20, (150, 136, 244), (38, 30, 88), (44, 35, 100), 240, None, None, 0), out,
         W + "text_field.png")
    save(rounded_panel(200, 20, (236, 232, 255), (42, 33, 96), (48, 38, 108), 245, None, None, 0), out,
         W + "text_field_highlighted.png")
    nine_slice(out, W + "text_field.png", 200, 20, 1)
    nine_slice(out, W + "text_field_highlighted.png", 200, 20, 1)
    # Jelölőnégyzet
    check = [(5, 10), (6, 11), (7, 12), (8, 13), (9, 12), (10, 11), (11, 10), (12, 9), (13, 8), (14, 7), (15, 6)]
    for name, border, sel in (("checkbox", (160, 146, 248), False), ("checkbox_highlighted", (240, 236, 255), False),
                              ("checkbox_selected", (160, 146, 248), True),
                              ("checkbox_selected_highlighted", (240, 236, 255), True)):
        img = rounded_panel(20, 20, border, (78, 64, 168), (62, 50, 140), 240, None, None)
        if sel:
            d = ImageDraw.Draw(img)
            for x, y in check:
                d.rectangle((x, y - 1, x + 1, y + 1), fill=(255, 255, 255, 255))
        save(img, out, W + name + ".png")
    # Görgetősáv
    save(rounded_panel(6, 32, ACCENT_HI, ACCENT, ACCENT_DEEP, 255, None, None, 0), out, W + "scroller.png")
    save(rounded_panel(6, 32, (52, 42, 116), (52, 42, 116), (52, 42, 116), 200, None, None, 0), out,
         W + "scroller_background.png")
    nine_slice(out, W + "scroller.png", 6, 32, 1)
    nine_slice(out, W + "scroller_background.png", 6, 32, 1)

    # Saját sprite-ok a Lunarya főmenühöz
    L = "assets/lunarya/textures/gui/sprites/"
    save(rounded_panel(200, 24, (226, 222, 255), (150, 140, 250), (96, 84, 206), 255, (196, 190, 255), (70, 60, 170)),
         out, L + "primary_button.png")
    save(rounded_panel(200, 24, (255, 255, 255), (176, 168, 255), (120, 108, 232), 255, (226, 222, 255), (88, 76, 196)),
         out, L + "primary_button_highlighted.png")
    nine_slice(out, L + "primary_button.png", 200, 24, 4)
    nine_slice(out, L + "primary_button_highlighted.png", 200, 24, 4)
    save(rounded_panel(32, 32, (150, 136, 244), (58, 46, 132), (46, 36, 112), 200, (86, 72, 176), None), out,
         L + "panel.png")
    nine_slice(out, L + "panel.png", 32, 32, 4)


def menu_backgrounds(out: Path):
    G = "assets/minecraft/textures/gui/"
    # Játék közben (Esc menü, beállítások) nincs színes réteg: a világ csak elmosódik
    # (a Minecraft saját elmosása), a listák mögött pedig enyhe, semleges sötétítés van.
    for name, base, alpha in (("menu_background", (64, 50, 142), 150), ("menu_list_background", (50, 38, 118), 172),
                              ("inworld_menu_background", (0, 0, 0), 0),
                              ("inworld_menu_list_background", (8, 8, 12), 96)):
        img = Image.new("RGBA", (16, 16))
        px = img.load()
        for y in range(16):
            for x in range(16):
                n = rng.randint(-5, 5) if base[0] > 20 else 0
                px[x, y] = (base[0] + n, base[1] + n, base[2] + n, alpha)
        save(img, out, G + name + ".png")
    for name, top, bottom in (("header_separator", ACCENT + (200,), (0, 0, 0, 110)),
                              ("footer_separator", (0, 0, 0, 110), ACCENT + (200,)),
                              ("inworld_header_separator", (255, 255, 255, 70), (0, 0, 0, 70)),
                              ("inworld_footer_separator", (0, 0, 0, 70), (255, 255, 255, 70))):
        img = Image.new("RGBA", (32, 2))
        for x in range(32):
            img.putpixel((x, 0), top)
            img.putpixel((x, 1), bottom)
        save(img, out, G + name + ".png")


# ───────────────────────────── feliratok, logók ─────────────────────────────


def text_image(text: str, size: int, tracking: float, fill_fn, stroke=0, stroke_fill=None, shadow=None, bold=True):
    f = font(size, bold)
    widths = [f.getlength(ch) for ch in text]
    track = size * tracking
    total = sum(widths) + track * (len(text) - 1)
    asc, desc = f.getmetrics()
    pad = stroke + 24
    w, h = int(total + pad * 2), int(asc + desc + pad * 2)
    mask = Image.new("L", (w, h), 0)
    smask = Image.new("L", (w, h), 0)
    d, sd = ImageDraw.Draw(mask), ImageDraw.Draw(smask)
    x = pad
    for ch, cw in zip(text, widths):
        d.text((x, pad), ch, font=f, fill=255)
        if stroke:
            sd.text((x, pad), ch, font=f, fill=255, stroke_width=stroke, stroke_fill=255)
        x += cw + track
    bbox = (smask if stroke else mask).getbbox()
    fill = Image.new("RGBA", (w, h))
    fpx = fill.load()
    top, bottom = bbox[1], bbox[3]
    for y in range(h):
        c = fill_fn((y - top) / max(1, bottom - top))
        for xx in range(w):
            fpx[xx, y] = c
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    if shadow:
        sh = Image.new("RGBA", (w, h), shadow)
        sh.putalpha(ImageChops.multiply(smask if stroke else mask, Image.new("L", (w, h), shadow[3])))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(6)), (0, 8))
    if stroke:
        st = Image.new("RGBA", (w, h), stroke_fill)
        st.putalpha(smask)
        img.alpha_composite(st)
    fill.putalpha(mask)
    img.alpha_composite(fill)
    return img.crop(img.getbbox())


def lavender_gradient(t):
    if t < 0.5:
        return mix((255, 255, 255), ACCENT_HI, t / 0.5) + (255,)
    return mix(ACCENT_HI, (150, 140, 246), (t - 0.5) / 0.5) + (255,)


def fit_into(img: Image.Image, w: int, h: int) -> Image.Image:
    s = min(w / img.width, h / img.height)
    return img.resize((max(1, int(img.width * s)), max(1, int(img.height * s))), Image.LANCZOS)


def logos(out: Path):
    T = "assets/minecraft/textures/gui/title/"
    word = text_image("LUNARYA", 220, 0.16, lavender_gradient, stroke=12, stroke_fill=(26, 19, 64, 255),
                      shadow=(8, 5, 24, 200))
    canvas = Image.new("RGBA", (1024, 256), (0, 0, 0, 0))
    fitted = fit_into(word, 1000, 170)
    canvas.alpha_composite(fitted, ((1024 - fitted.width) // 2, (176 - fitted.height) // 2))
    save(canvas, out, T + "minecraft.png")
    save(canvas, out, T + "minceraft.png")
    ed = text_image("KLIENS", 120, 0.6, lambda t: ACCENT_HI + (255,), stroke=8, stroke_fill=(26, 19, 64, 255))
    ecanvas = Image.new("RGBA", (512, 64), (0, 0, 0, 0))
    ef = fit_into(ed, 300, 46)
    ecanvas.alpha_composite(ef, ((512 - ef.width) // 2, (56 - ef.height) // 2 + 4))
    save(ecanvas, out, T + "edition.png")

    # Betöltőképernyő: a textúra felső fele a felirat bal, alsó fele a jobb fele
    white = text_image("LUNARYA", 230, 0.2, lambda t: (255, 255, 255, 255))
    wide = Image.new("RGBA", (1024, 256), (0, 0, 0, 0))
    wf = fit_into(white, 940, 150)
    wide.alpha_composite(wf, ((1024 - wf.width) // 2, (256 - wf.height) // 2))
    studios = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    studios.alpha_composite(wide.crop((0, 0, 512, 256)), (0, 0))
    studios.alpha_composite(wide.crop((512, 0, 1024, 256)), (0, 256))
    save(studios, out, T + "mojangstudios.png")
    save(studios, out, "assets/lunarya/textures/gui/loading_logo.png")

    # A Lunarya főmenü emblémája és fénye
    emblem = Image.open(LOGO).convert("RGBA")
    if emblem.size != (512, 512):
        emblem = emblem.resize((512, 512), Image.LANCZOS)
    save(emblem, out, "assets/lunarya/textures/gui/emblem.png")
    glow = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    gpx = glow.load()
    for y in range(128):
        for x in range(128):
            dx, dy = (x - 63.5) / 64, (y - 63.5) / 64
            a = max(0.0, 1 - math.sqrt(dx * dx + dy * dy)) ** 2.2
            gpx[x, y] = (150, 136, 255, int(200 * a))
    save(glow, out, "assets/lunarya/textures/gui/glow.png")

    icon = Image.open(ICON).convert("RGBA")
    for s in (16, 32, 48, 128, 256):
        save(icon.resize((s, s), Image.LANCZOS), out, f"assets/lunarya/icons/icon_{s}x{s}.png")
    save(icon.resize((128, 128), Image.LANCZOS), out, "assets/lunarya/icon.png")


SPLASHES = """Üdv a Lunaryán!
Holdfényben építünk!
Csillagporral turbózva!
Sodium inside!
Most még több FPS!
Szárnyalj!
A Hold is velünk van!
Lila az új zöld!
100% magyar!
Lángos > minden!
Gulyásleves a kockák között!
Ne etesd a creepert!
node.solaryn.hu
Ma is szép az éjszaka!
Ki az égből, be a bányába!
Csillag születik!
Vár a vár!
Kockák és csillagok!
Egy lépés a Hold felé!
Hajrá, Lunarya!
Gyorsabb, mint a fény!
Ennyi FPS nem létezik!
Szép álmokat, Steve!
Pálinka helyett bájital!
Hold, csillag, kocka!
Érezd a varázst!
A legszebb kliens!
Itt mindenki VIP!
Még egy chunk, és alszom!
Nincs lag, csak csillagpor!
"""

LANG_HU = {
    "lunarya.menu.join": "Csatlakozás: %s",
    "lunarya.menu.welcome": "Üdv újra, %s!",
    "lunarya.status.checking": "Szerver állapotának lekérése…",
    "lunarya.status.online": "%s / %s játékos online  ·  %s ms",
    "lunarya.status.offline": "A szerver most nem elérhető",
    "lunarya.footer": "Lunarya Kliens %s  ·  Minecraft %s",
    "lunarya.credit": "Készítők: %s és %s",
    "lunarya.menu.hint": "·  Jobb Shift: modulmenü",
    "key.category.lunarya.main": "Lunarya Kliens",
    "key.lunarya.menu": "Modulmenü",
    "key.lunarya.zoom": "Nagyítás (zoom)",
    "key.lunarya.freelook": "Szabad nézelődés",
}
LANG_EN = {
    "lunarya.menu.join": "Join %s",
    "lunarya.menu.welcome": "Welcome back, %s!",
    "lunarya.status.checking": "Checking server status…",
    "lunarya.status.online": "%s / %s players online  ·  %s ms",
    "lunarya.status.offline": "The server is unreachable right now",
    "lunarya.footer": "Lunarya Client %s  ·  Minecraft %s",
    "lunarya.credit": "Made by %s & %s",
    "lunarya.menu.hint": "·  Right Shift: mod menu",
    "key.category.lunarya.main": "Lunarya Client",
    "key.lunarya.menu": "Mod menu",
    "key.lunarya.zoom": "Zoom",
    "key.lunarya.freelook": "Freelook",
}


def texts(out: Path):
    save_text(out, "assets/minecraft/texts/splashes.txt", SPLASHES)
    save_text(out, "assets/lunarya/lang/hu_hu.json", json.dumps(LANG_HU, ensure_ascii=False, indent=2) + "\n")
    save_text(out, "assets/lunarya/lang/en_us.json", json.dumps(LANG_EN, ensure_ascii=False, indent=2) + "\n")


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "build" / "resources").resolve()
    (ROOT / "build").mkdir(exist_ok=True)
    print("Grafikák készítése ide:", out)
    widgets(out)
    gen_icons.build(out, save)
    menu_backgrounds(out)
    logos(out)
    texts(out)
    panorama(out)
    print("Kész.")


if __name__ == "__main__":
    main()

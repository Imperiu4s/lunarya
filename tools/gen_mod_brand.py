"""A Lunarya márkaelemei a OneConfig- és PolyPlus-forkhoz.

    python tools/gen_mod_brand.py

A `mods/branding/` mappába írja a Lunarya ikont és feliratot (SVG), valamint
a betöltőképernyő fehér maszkjait (PNG). A forrás a launcher saját logója
(`launcher/packages/lunarya_app/assets`), így a játékon belül ugyanaz a
Lunarya-arculat látszik, mint a launcherben. A PNG-ket a `tools/svg2png`
készíti (cargo build --release).
"""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "launcher" / "packages" / "lunarya_app" / "assets"
OUT = ROOT / "mods" / "branding"
SVG2PNG_DIR = ROOT / "tools" / "svg2png"
SVG2PNG = SVG2PNG_DIR / "target" / "release" / ("svg2png.exe" if __import__("os").name == "nt" else "svg2png")

BLUE = "#3D7BF3"  # sötét témán a felirat (a OneConfig két kékjének közepe)
BLUE_DARK = "#1731C7"  # világos témán
WHITE = "#FFFFFF"

# A hold és a csillagok a launcher ikonjából, a tartalom köré szabott kerettel
ICON_VIEWBOX = (6, 10, 68, 64)
# A „LUNARYA” felirat a launcher logójából, a betűk köré szabva
WORD_VIEWBOX = (1.55, 7.2625, 129.55, 17.725)

# 5×7-es pixelbetűk a Minecraft-stílusú (Pixel) témához
PIXEL_FONT = {
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
}


def paths_of(svg: str) -> list[str]:
    return re.findall(r'<path d="([^"]+)"', svg)


def icon_svg(fill: str, size: tuple[int, int] | None = None) -> str:
    paths = paths_of((ASSETS / "icons" / "icon-logo.svg").read_text(encoding="utf-8"))
    x, y, w, h = ICON_VIEWBOX
    width, height = size or (w * 2, h * 2)
    body = "".join(f'<path d="{d}" fill="{fill}"/>' for d in paths)
    return (
        f'<svg width="{width}" height="{height}" viewBox="{x} {y} {w} {h}" fill="none" '
        f'xmlns="http://www.w3.org/2000/svg">{body}</svg>\n'
    )


def word_svg(fill: str) -> str:
    paths = paths_of((ASSETS / "logo.svg").read_text(encoding="utf-8"))
    x, y, w, h = WORD_VIEWBOX
    height = 19
    width = round(w / h * height, 2)
    body = "".join(f'<path d="{d}" fill="{fill}"/>' for d in paths)
    return (
        f'<svg width="{width}" height="{height}" viewBox="{x} {y} {w} {h}" fill="none" '
        f'xmlns="http://www.w3.org/2000/svg">{body}</svg>\n'
    )


def pixel_word_svg(fill: str) -> str:
    rects = []
    x0 = 0
    for ch in "LUNARYA":
        for row, bits in enumerate(PIXEL_FONT[ch]):
            for col, bit in enumerate(bits):
                if bit == "1":
                    rects.append(f'<rect x="{x0 + col}" y="{row}" width="1" height="1"/>')
        x0 += 6
    width = x0 - 1
    scale = 19 / 7
    return (
        f'<svg width="{round(width * scale, 2)}" height="19" viewBox="0 0 {width} 7" '
        f'fill="{fill}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">'
        + "".join(rects)
        + "</svg>\n"
    )


def render(svg_path: Path, png_path: Path, height: int) -> None:
    subprocess.run([str(SVG2PNG), str(svg_path), str(png_path), str(height)], check=True)


def word_width(height: int) -> int:
    _, _, w, h = WORD_VIEWBOX
    return int(-(-w / h * height // 1))


def main() -> None:
    if not SVG2PNG.exists():
        subprocess.run(["cargo", "build", "--release"], cwd=SVG2PNG_DIR, check=True)
    OUT.mkdir(parents=True, exist_ok=True)
    files = {
        "lunarya-icon.svg": icon_svg(WHITE),
        "lunarya-icon-square.svg": icon_svg(WHITE, (144, 144)),
        "lunarya-word.svg": word_svg(BLUE),
        "lunarya-word-white.svg": word_svg(WHITE),
        "lunarya-word-light.svg": word_svg(BLUE_DARK),
        "lunarya-word-mc.svg": pixel_word_svg(BLUE),
        "lunarya-word-mc-light.svg": pixel_word_svg(BLUE_DARK),
    }
    for name, text in files.items():
        (OUT / name).write_text(text, encoding="utf-8")

    png = OUT / "png"
    png.mkdir(exist_ok=True)
    square = OUT / "lunarya-icon-square-tmp.svg"
    x, y, w, h = ICON_VIEWBOX
    side = max(w, h)
    paths = paths_of((ASSETS / "icons" / "icon-logo.svg").read_text(encoding="utf-8"))
    square.write_text(
        f'<svg width="{side}" height="{side}" viewBox="{x - (side - w) / 2} {y - (side - h) / 2} {side} {side}" '
        f'fill="none" xmlns="http://www.w3.org/2000/svg">'
        + "".join(f'<path d="{d}" fill="{WHITE}"/>' for d in paths)
        + "</svg>\n",
        encoding="utf-8",
    )
    for size in (16, 64, 128, 256):
        render(square, png / f"mark_{size}.png", size)
    for height in (54, 108, 216):
        render(OUT / "lunarya-word-white.svg", png / f"word_{height}.png", height)
    square.unlink()
    for height in (54, 108, 216):
        print(f"word_{height}: {word_width(height)}×{height}")
    print(f"kész: {OUT}")


if __name__ == "__main__":
    main()

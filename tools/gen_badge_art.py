"""A játékosnév melletti Lunarya-jelvény képei a PolyPlus-forkba.

    python tools/gen_badge_art.py

A régi OneClient-csillag helyére a Lunarya-ikon kerül fekete, lekerekített alapon
(`mods/branding/lunarya-badge.svg`), négy méretben:

- `textures/nameplate/badge.png` (32×32) – a névtábla jelvénye,
- `textures/nameplate/badge_outline.png` (38×38) – a körvonal fehér sziluettje,
- `textures/badge.png` (48×45) – a tablista,
- `textures/badge_font.png` (256×243) – a chat betűképe.

A hold és a csillagok #D6D6D6 színűek: a névtábla a képet a csapatszínnel szorozza,
és ezzel a tónussal számol (BADGE_ART_TONE), így a jelvény a régivel azonos fényerejű.
A PNG-ket a `tools/svg2png` készíti (cargo build --release).
"""

from __future__ import annotations

import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BADGE = ROOT / "mods" / "branding" / "lunarya-badge.svg"
OUT = ROOT / "mods" / "polyplus" / "src" / "main" / "resources" / "assets" / "polyplus" / "textures"
SVG2PNG_DIR = ROOT / "tools" / "svg2png"
SVG2PNG = SVG2PNG_DIR / "target" / "release" / ("svg2png.exe" if __import__("os").name == "nt" else "svg2png")

TONE = "#D6D6D6"
RADIUS = 18  # a 80×80-as jelvény sarka
ZOOM = 1.2  # kis méretben a hold és a csillagok nagyobbak, hogy olvashatók maradjanak


def paths() -> list[str]:
    return re.findall(r'<path d="([^"]+)"', BADGE.read_text(encoding="utf-8"))


def badge(x: float, y: float, side: float) -> str:
    """A jelvény a (x, y) pontban, side méretben (SVG-részlet)."""
    s = side / 80
    zoom = f"translate(40 40) scale({ZOOM}) translate(-40 -40)"
    marks = "".join(f'<path d="{d}" fill="{TONE}"/>' for d in paths())
    return (
        f'<g transform="translate({x} {y}) scale({s})">'
        f'<rect width="80" height="80" rx="{RADIUS}" fill="#000000"/>'
        f'<g transform="{zoom}">{marks}</g></g>'
    )


def canvas(width: int, height: int, body: str) -> str:
    return (
        f'<svg width="{width}" height="{height}" viewBox="0 0 {width} {height}" fill="none" '
        f'xmlns="http://www.w3.org/2000/svg">{body}</svg>\n'
    )


def render(svg: str, png: Path, height: int, tmp: Path) -> None:
    src = tmp / (png.stem + ".svg")
    src.write_text(svg, encoding="utf-8")
    subprocess.run([str(SVG2PNG), str(src), str(png), str(height)], check=True)


def main() -> None:
    if not SVG2PNG.exists():
        subprocess.run(["cargo", "build", "--release"], cwd=SVG2PNG_DIR, check=True)
    outline_radius = RADIUS * 32 / 80 + 3
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        render(canvas(32, 32, badge(0, 0, 32)), OUT / "nameplate" / "badge.png", 32, tmp)
        render(
            canvas(38, 38, f'<rect width="38" height="38" rx="{outline_radius:.2f}" fill="#FFFFFF"/>'),
            OUT / "nameplate" / "badge_outline.png",
            38,
            tmp,
        )
        render(canvas(48, 45, badge(1.5, 0, 45)), OUT / "badge.png", 45, tmp)
        render(canvas(256, 243, badge(6.5, 0, 243)), OUT / "badge_font.png", 243, tmp)
    print(f"kész: {OUT}")


if __name__ == "__main__":
    main()

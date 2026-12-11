"""A Lunarya Központ-mod grafikái (csak Pillow kell hozzá).

    python gen_assets.py <kimeneti_mappa>

A kliens felülete (főmenü, betöltőképernyő, gombok) a OneClient-alapú Lunarya
modokból jön, ezért itt már csak az ablakikonok és a mod ikonja készül, a
Lunarya logójából (assets/icon.png).
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
ICON = PROJECT / "assets" / "icon.png"


def save(img: Image.Image, out: Path, rel: str):
    p = out / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    img.save(p, optimize=True)


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "build" / "resources").resolve()
    print("Grafikák készítése ide:", out)
    icon = Image.open(ICON).convert("RGBA")
    for s in (16, 32, 48, 128, 256):
        save(icon.resize((s, s), Image.LANCZOS), out, f"assets/lunarya/icons/icon_{s}x{s}.png")
    save(icon.resize((128, 128), Image.LANCZOS), out, "assets/lunarya/icon.png")
    print("Kész.")


if __name__ == "__main__":
    main()

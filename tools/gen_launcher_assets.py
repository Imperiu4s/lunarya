"""A launcher beépített képi és betű-erőforrásainak előállítása.

  python tools/gen_launcher_assets.py

- assets/fonts/*.ttf  – Inter (szöveg) és Sora (címek), statikus vastagságokra bontva a Központ
  által is használt @fontsource csomagokból (SIL Open Font License, lásd assets/fonts/OFL-*.txt).
- src/ui/lucide_data.rs – a launcherben használt Lucide ikonok (ISC licenc) SVG-elemei.
- assets/hero.jpg – a Lunarya panoráma a kezdőlap hátteréhez.

Kell hozzá: pip install fonttools brotli pillow, és a kozpont/web függőségei (npm install).
"""

import io
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = ROOT / "kozpont" / "web" / "node_modules"
FONTS_OUT = ROOT / "assets" / "fonts"

# (kimeneti név, csomag, fájlnév-előtag, vastagság)
FONTS = [
    ("inter-regular", "inter", "inter", 400),
    ("inter-medium", "inter", "inter", 500),
    ("inter-semibold", "inter", "inter", 600),
    ("sora-semibold", "sora", "sora", 600),
    ("sora-bold", "sora", "sora", 700),
]
SUBSETS = ["latin", "latin-ext"]

ICONS = [
    "house", "layers", "compass", "shirt", "users", "bell", "settings", "chart-column",
    "folder-open", "folder", "log-out", "moon", "sun", "monitor", "coffee", "hard-drive", "palette",
    "key-round", "languages", "gamepad-2", "circle-user-round", "user-round", "code", "history",
    "info", "arrow-left", "arrow-right", "chevron-right", "chevron-left", "chevron-down",
    "chevron-up", "search", "x", "check", "download", "plus", "refresh-cw", "trash-2", "play",
    "image", "terminal", "puzzle", "sliders-horizontal", "minus", "square", "copy", "external-link",
    "cpu", "memory-stick", "server", "wifi", "wifi-off", "clock", "flame", "calendar-days", "trophy",
    "message-circle", "user-plus", "party-popper", "circle-check", "triangle-alert", "circle-alert",
    "sparkles", "package", "box", "globe", "rotate-ccw", "ellipsis-vertical", "layout-grid", "list",
    "star", "heart", "zap", "gauge", "shield", "pencil", "share-2", "upload", "file-text",
    "maximize-2", "minimize-2", "lock", "send", "mail", "pickaxe", "crown", "timer", "activity",
    "link", "wrench", "rocket", "store", "shopping-cart", "eye", "eye-off", "type", "square-dashed",
    "paintbrush", "pipette", "bug", "scroll-text", "badge-check", "user-check", "user-x",
    "message-square", "circle-plus", "filter", "arrow-down-up", "power", "app-window",
    "panel-right", "gift", "wand-sparkles", "mouse-pointer-2", "save", "tag", "list-filter",
    "chart-line", "hourglass", "bookmark", "circle", "circle-dot", "dot", "wallet", "ticket",
    "log-in", "circle-x", "user-minus", "arrow-up-right", "cloud", "gem", "swords", "sun-moon",
    "folder-plus", "file-archive", "camera", "rows-3", "inbox",
]


def build_fonts():
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    FONTS_OUT.mkdir(parents=True, exist_ok=True)
    for out, pkg, prefix, weight in FONTS:
        for subset in SUBSETS:
            src = NODE / "@fontsource-variable" / pkg / "files" / f"{prefix}-{subset}-wght-normal.woff2"
            font = TTFont(str(src))
            axes = {a.axisTag: a for a in font["fvar"].axes}
            pin = {"wght": weight}
            for tag, axis in axes.items():
                if tag != "wght":
                    pin[tag] = axis.defaultValue
            static = instancer.instantiateVariableFont(font, pin)
            static.flavor = None
            dest = FONTS_OUT / f"{out}-{subset}.ttf"
            static.save(str(dest))
            print(f"  {dest.relative_to(ROOT)}  {dest.stat().st_size // 1024} KB")
    for pkg in ("inter", "sora"):
        shutil.copy(NODE / "@fontsource-variable" / pkg / "LICENSE", FONTS_OUT / f"OFL-{pkg}.txt")


ELEM_RE = re.compile(r'\[\s*"(\w+)",\s*\{([^}]*)\}\s*\]')
ATTR_RE = re.compile(r'(\w+):\s*"([^"]*)"')


def build_icons():
    icons_dir = NODE / "lucide-react" / "dist" / "esm" / "icons"
    out = []
    for name in sorted(set(ICONS)):
        path = icons_dir / f"{name}.mjs"
        if not path.exists():
            print(f"  hiányzó ikon: {name}", file=sys.stderr)
            continue
        text = path.read_text(encoding="utf-8")
        # Az átnevezett ikonok fájlja csak továbbexportálja az eredetit.
        while "node:" not in text:
            target = re.search(r"from '\./([\w-]+)\.mjs'", text)
            if not target:
                break
            text = (icons_dir / f"{target.group(1)}.mjs").read_text(encoding="utf-8")
        if "node:" not in text:
            print(f"  nem értelmezhető ikon: {name}", file=sys.stderr)
            continue
        end = text.index("aliases") if "aliases" in text else len(text)
        node = text[text.index("node:"):end]
        parts = []
        for tag, attrs in ELEM_RE.findall(node):
            kv = [(k, v) for k, v in ATTR_RE.findall(attrs) if k != "key"]
            parts.append("<" + tag + "".join(f' {k}="{v}"' for k, v in kv) + "/>")
        out.append((name, "".join(parts)))
    lines = [
        "//! A launcher Lucide ikonjai (https://lucide.dev, ISC licenc).",
        "//! Generálva: tools/gen_launcher_assets.py – kézzel ne szerkeszd.",
        "",
        "pub const ICONS: &[(&str, &str)] = &[",
    ]
    for name, body in out:
        lines.append(f'    ("{name}", r#"{body}"#),')
    lines.append("];")
    dest = ROOT / "src" / "ui" / "lucide_data.rs"
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"  {dest.relative_to(ROOT)}  {len(out)} ikon")


def build_hero():
    from PIL import Image

    im = Image.open(ROOT / "weboldal" / "public" / "img" / "panorama.webp").convert("RGB")
    im = im.resize((1920, 768), Image.LANCZOS)
    dest = ROOT / "assets" / "hero.jpg"
    im.save(dest, quality=86, optimize=True, progressive=False)
    print(f"  {dest.relative_to(ROOT)}  {dest.stat().st_size // 1024} KB")


if __name__ == "__main__":
    build_fonts()
    build_icons()
    build_hero()

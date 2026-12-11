"""A Lunarya launcher adatai (data/lunarya): verziólista, verzióképek, modcsomagok,
szabályzat, fordítások. A launcher innen tölti őket (GitHub raw, main ág).

Használat:
  python tools/gen_lunarya_data.py arts
      a verziókártyák képei a weboldal panorámájából (saját kép, Pillow kell hozzá)
  python -I tools/gen_lunarya_data.py data <upstream-mappa>
      a OneClient nyilvános (GPL-3.0) csomagjaiból a Lunarya csomagjai: átnevezve,
      a PolyPlus nélkül (az a Polyfrost szervereihez kapcsolódna), legfeljebb MC 26.3-ig

Az <upstream-mappa> a data-v2.polyfrost.org/oneclient letöltött másolata:
  bundles_metadata.json, mrpacks/*.mrpack, gen/versions/metadata.json
"""

from __future__ import annotations

import hashlib
import io
import json
import shutil
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "lunarya"
LANG = ROOT / "launcher" / "packages" / "lunarya_app" / "lang"
CRASHES = ROOT / "launcher" / "packages" / "lunarya_core" / "assets" / "crashes.json"

MAX_MC = (26, 3)
# A PolyPlus a Polyfrost kozmetikai/közösségi szerveréhez kapcsolódik; a saját később jön
DROPPED_PROJECTS = {"Iw9mZi4a"}

# (fájl, vízszintes eltolás 0..1, árnyalat RGB, erősség)
ARTS = {
    "default": (0.50, (60, 48, 120), 0.35),
    "bountiful": (0.05, (214, 150, 70), 0.30),
    "tricky_trials": (0.25, (70, 170, 170), 0.28),
    "copper_age": (0.40, (205, 120, 75), 0.30),
    "mounts_mayhem": (0.60, (150, 80, 70), 0.30),
    "tiny_takeover": (0.75, (240, 170, 200), 0.25),
    "chaos_cubed": (0.90, (110, 90, 220), 0.32),
    "wilderness_bound": (0.33, (115, 87, 232), 0.22),
}

ART_FOR = {
    "1.8": "bountiful",
    "1.21": "tricky_trials",
    "1.21.9": "copper_age",
    "1.21.10": "copper_age",
    "1.21.11": "mounts_mayhem",
    "26.1": "tiny_takeover",
    "26.2": "chaos_cubed",
    "26.3": "wilderness_bound",
}

CLUSTERS = {
    8: (
        "Bountiful Update",
        "A Minecraft 1.8-as, „Bountiful Update” nevű frissítése hozta az óceáni templomokat, "
        "a páncéltartókat, a nyálkablokkokat, a gránitot, a dioritot és az andezitet, valamint "
        "a néző módot. Az 1.8.9 ma is a versenyszerű PvP otthona.",
    ),
    21: (
        "Tricky Trials",
        "A Minecraft 1.21-es, „Tricky Trials” nevű frissítése a kalandos harcra és a barkácsolásra "
        "épít: próbakamrák, új rézblokkok, új barkácseszköz és új fegyver érkezett, mellettük új "
        "ellenséges lények, festmények és játékmenetbeli finomítások.",
    ),
    26: (
        "Minecraft 2026",
        "A Minecraft 26.x frissítései a „Tiny Takeover” kiadással indultak: a középpontban a lények "
        "bája és a kényelmi újítások állnak, és minden bébi lény, amelynek eddig nem volt saját "
        "modellje, új textúrát és modellt kapott. Érkezett az arany pitypang, a névcédula "
        "barkácsolása és sok más újítás. A Lunarya kliens a 26.3-as verzión fut.",
    ),
}

TERMS = """# A Lunarya Launcher felhasználási feltételei

Utolsó módosítás: 2026. december 11.

A Lunarya Launcher (a továbbiakban: launcher) a Lunarya közösség ingyenes, nyílt forráskódú Minecraft-launchere. Készítői: Imperiu4s és Noemi.

## A launcher használata

- A launcher a Minecraft: Java Edition indítására, modok, modcsomagok és egyéb tartalmak kezelésére szolgál.
- A belépéshez Lunarya Központ-fiók kell, amelyet a kozpont.lunarya.hu oldalon hozhatsz létre. A fiókodért és a jelszavadért te felelsz.
- A Lunarya szerverén és a Központban a Lunarya szabályzata érvényes: https://lunarya.hu/szabalyzat
- A launcherrel letöltött harmadik féltől származó tartalmakra (például a Modrinthről vagy a CurseForge-ról) a saját feltételeik és licencük vonatkozik.

## Nyílt forráskód

A launcher a Polyfrost OneLauncher nevű programján alapul, és a GNU General Public License 3.0 (GPL-3.0) alatt érhető el. A forráskód: https://github.com/Imperiu4s/lunarya

A Lunarya nem áll kapcsolatban a Polyfrosttal, a Mojang Studiosszal vagy a Microsofttal. A Minecraft a Mojang AB védjegye.

## Felelősség

A launchert „ahogy van” alapon, mindenféle garancia nélkül adjuk közre. Ha hibát találsz, jelezd a https://github.com/Imperiu4s/lunarya/issues oldalon vagy a Lunarya Discordján.
"""

PRIVACY = """# Adatkezelés a Lunarya Launcherben

Utolsó módosítás: 2026. december 11.

## Amit a launcher a gépeden tárol

- A Központ-fiókod nevét, azonosítóját és a launcher bejelentkezési tokenjét. A jelszavadat nem tároljuk.
- A példányaidat, beállításaidat, naplóidat és a letöltött tartalmakat a saját adatmappájában.

## Amit a launcher elküld

- **Lunarya Központ (kozpont.lunarya.hu):** belépéskor a játékosneved vagy e-mail-címed és a jelszavad, utána a tokened és az eszközöd neve. A Központ adatkezelésére a Lunarya szabályzata vonatkozik.
- **Lunarya szerver:** csatlakozáskor a Lunarya kliens a tokeneddel igazolja, hogy te csatlakozol.
- **Tartalomszolgáltatók:** a Modrinth, a CurseForge és a Minecraft letöltőszerverei a letöltésekhez szükséges kéréseket kapják meg (IP-cím, a kért fájl).
- **GitHub:** innen töltődnek a launcher frissítései, a verziólista és a modcsomagok.

A launcher nem küld hibajelentést, és nem gyűjt használati statisztikát külső szolgáltatónak.

## Kapcsolat

Kérdés esetén keress minket a Lunarya Discordján vagy a https://lunarya.hu oldalon.
"""


def mc_tuple(v: str) -> tuple[int, ...]:
    return tuple(int(p) for p in v.split(".") if p.isdigit())


def allowed(mc: str) -> bool:
    """1.x mind régebbi a 26.x-nél; az új számozásból legfeljebb MAX_MC"""
    t = mc_tuple(mc)
    if t[0] == 1:
        # az Ornithe (1.8.9) betöltője nincs a Modrinth adatforrásában, és a szerver is 1.16.5-től fogad
        return t[:2] >= (1, 16)
    return t[:2] <= MAX_MC


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def art_path(name: str) -> str:
    return f"/lunarya/versions/art/{name}.webp"


# ── képek ──────────────────────────────────────────────────────────────


def gen_arts() -> None:
    from PIL import Image, ImageDraw, ImageFilter

    src = Image.open(ROOT / "weboldal" / "public" / "img" / "panorama.webp").convert("RGB")
    w, h = src.size
    cw = min(w, round(h * 16 / 9))
    out = OUT / "versions" / "art"
    out.mkdir(parents=True, exist_ok=True)
    for name, (shift, tint, strength) in ARTS.items():
        left = round((w - cw) * shift)
        im = src.crop((left, 0, left + cw, h)).resize((1280, 720), Image.LANCZOS)
        im = Image.blend(im, Image.new("RGB", im.size, tint), strength)
        # alul sötétebb, hogy a launcher szövege olvasható legyen
        shade = Image.new("L", im.size, 0)
        d = ImageDraw.Draw(shade)
        for y in range(im.size[1]):
            d.line([(0, y), (im.size[0], y)], fill=int(150 * (y / im.size[1]) ** 2))
        im = Image.composite(Image.new("RGB", im.size, (12, 10, 24)), im, shade)
        if name == "default":
            im = im.filter(ImageFilter.GaussianBlur(6))
        im.save(out / f"{name}.webp", "WEBP", quality=82, method=6)
        print("kép:", name)


# ── adatok ─────────────────────────────────────────────────────────────


def gen_versions(upstream: Path) -> None:
    meta = json.loads((upstream / "gen" / "versions" / "metadata.json").read_text(encoding="utf-8"))
    clusters = []
    for c in meta["clusters"]:
        major = c["major_version"]
        entries = []
        for e in c["entries"]:
            v = (major, e["minor_version"])
            name = f"1.{major}.{e['minor_version']}" if major < 26 else f"{major}.{e['minor_version']}"
            if not allowed(name):
                continue
            e = dict(e)
            e.pop("predownload", None)
            if "art" in e:
                key = f"1.{major}.{e['minor_version']}" if major < 26 else f"{major}.{e['minor_version']}"
                e["art"] = art_path(ART_FOR.get(key, "default"))
            if v == MAX_MC:
                e["predownload"] = True
            entries.append(e)
        if not entries:
            continue
        name, desc = CLUSTERS.get(major, (c["name"], c["long_description"]))
        key = f"1.{major}" if major < 26 else f"{major}.1"
        c = dict(c, name=name, long_description=desc, entries=entries, art=art_path(ART_FOR.get(key, "default")))
        c.pop("predownload", None)
        clusters.append(c)
    write_json(OUT / "versions" / "metadata.json", {"clusters": clusters, "migrations": meta.get("migrations", [])})

    arts = {k: art_path(v) for k, v in ART_FOR.items()}
    arts["default"] = art_path("default")
    write_json(OUT / "versions" / "arts.json", arts)


def rebrand_pack(raw: bytes) -> bytes:
    src = zipfile.ZipFile(io.BytesIO(raw))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            data = src.read(info.filename)
            if info.filename == "modrinth.index.json":
                idx = json.loads(data)
                idx["name"] = idx["name"].replace("OneClient", "Lunarya")
                if "updateUrl" in idx:
                    idx["updateUrl"] = idx["updateUrl"].replace("oneclient/generated/", "lunarya/bundles/stable/")
                idx["files"] = [f for f in idx["files"] if f.get("id") not in DROPPED_PROJECTS]
                data = json.dumps(idx, ensure_ascii=False, indent=1).encode("utf-8")
            info2 = zipfile.ZipInfo(info.filename, date_time=(2026, 1, 1, 0, 0, 0))
            info2.compress_type = zipfile.ZIP_DEFLATED
            dst.writestr(info2, data)
    return buf.getvalue()


def gen_bundles(upstream: Path) -> None:
    meta = json.loads((upstream / "bundles_metadata.json").read_text(encoding="utf-8"))
    stable = OUT / "bundles" / "stable"
    if stable.exists():
        shutil.rmtree(stable)
    stable.mkdir(parents=True)
    versions: dict = {}
    for mc, loaders in meta["versions"].items():
        if not allowed(mc):
            continue
        for loader, entries in loaders.items():
            for e in entries:
                name = e["path"].rsplit("/", 1)[-1]
                raw = (upstream / "mrpacks" / name).read_bytes()
                packed = rebrand_pack(raw)
                (stable / name).write_bytes(packed)
                versions.setdefault(mc, {}).setdefault(loader, []).append(
                    {"path": f"/lunarya/bundles/stable/{name}", "sha1": hashlib.sha1(packed).hexdigest()}
                )
    manifest = {"versions": versions}
    write_json(stable / "metadata.json", manifest)
    write_json(OUT / "bundles" / "nightly" / "metadata.json", manifest)
    print("csomagok:", sum(len(es) for ls in versions.values() for es in ls.values()), "db,", ", ".join(sorted(versions, key=mc_tuple)))

    warn = OUT / "bundles" / "disable-warnings"
    warn.mkdir(parents=True, exist_ok=True)
    (warn / "polydium.md").write_text(
        "# Ne kapcsold ki (Polydium)\n\n**Ez a mod adja az FPS-növelést és a teljesítményoptimalizálást**, "
        "köztük a Sodiummal és a legtöbb népszerű moddal kompatibilis Vulkan-támogatást.\n\n"
        "Csak akkor kapcsold ki, ha a támogatás erre kért.\n",
        encoding="utf-8",
    )
    (warn / "sodium.md").write_text(
        "# Ne kapcsold ki a Sodiumot\n\nA Vulkan **nem** helyettesíti a Sodiumot. Az FPS nagy része a Sodiumból "
        "jön, Vulkanon és OpenGL-en is, és a Polydium is vele együtt működik. **Hagyd bekapcsolva a Sodiumot.**\n",
        encoding="utf-8",
    )
    write_json(
        OUT / "bundles" / "disable-warnings.json",
        {
            "mods": {
                "hbSfT032": {"message": "/lunarya/bundles/disable-warnings/polydium.md"},
                "AANobbMI": {"message": "/lunarya/bundles/disable-warnings/sodium.md"},
            }
        },
    )


def gen_misc() -> None:
    write_json(
        OUT / "tos.json",
        {
            "version": 1,
            "privacy_version": 1,
            "terms": TERMS,
            "privacy": PRIVACY,
            "terms_url": "https://lunarya.hu/szabalyzat",
            "privacy_url": "https://lunarya.hu/szabalyzat",
        },
    )
    write_json(OUT / "bad-mods.json", {"bad-mods": []})
    write_json(OUT / "bad-modpacks.json", {"bad-modpacks": []})
    write_json(OUT / "improvements.json", {"improvements": []})
    write_json(OUT / "servers.json", {"schema_version": 1, "servers": []})
    shutil.copyfile(CRASHES, OUT / "crashes.json")

    # Fordítások: a launcherbe épített magyar fájl hálózati frissítése
    i18n = OUT / "i18n"
    target = i18n / "translations" / "hu_HU" / "lunarya.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(LANG / "hu_hu.json", target)
    write_json(
        i18n / "manifest.json",
        {"timestamp": int(time.time()), "content": {"hu_HU": ["/translations/hu_HU/lunarya.json"]}},
    )


def main() -> None:
    if len(sys.argv) >= 2 and sys.argv[1] == "arts":
        gen_arts()
    elif len(sys.argv) >= 3 and sys.argv[1] == "data":
        upstream = Path(sys.argv[2])
        gen_versions(upstream)
        gen_bundles(upstream)
        gen_misc()
        print("kész:", OUT)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()

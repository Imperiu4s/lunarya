"""A Lunarya launcher adatai (data/lunarya): verziólista, verzióképek, modcsomagok,
szabályzat, fordítások. A launcher innen tölti őket (GitHub raw, main ág).

Használat:
  python tools/gen_lunarya_data.py arts
      a verziókártyák képei a weboldal panorámájából (saját kép, Pillow kell hozzá)
  python -I tools/gen_lunarya_data.py forks
      a lefordított OneConfig- és PolyPlus-fork (mods/oneconfig, mods/polyplus) a
      mods/dist mappába, a kiadási nevükön (ezeket kell feltölteni a GitHub-kiadásba)
  python -I tools/gen_lunarya_data.py data <upstream-mappa>
      a OneClient nyilvános (GPL-3.0) csomagjaiból a Lunarya csomagjai: átnevezve,
      legfeljebb MC 26.3-ig. A Lunarya-modulok (OneConfig-menü, HUD, PolySprint,
      Zoomify…) külön „Modules” csomagba kerülnek, ami mindig települ; ahol van saját
      fork, ott a Polyfrost OneConfig/PolyPlus helyett a Lunarya változata. A többi
      csomag (HUD, QoL, Utility, SkyBlock) választható, a Performance alapból települ.
      LUNARYA_MODS_URL: a forkok letöltési címe (helyi teszthez pl. egy http.server)

Az <upstream-mappa> a data-v2.polyfrost.org/oneclient letöltött másolata:
  bundles_metadata.json, mrpacks/*.mrpack, gen/versions/metadata.json
"""

from __future__ import annotations

import hashlib
import io
import json
import os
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
# A Polyfrost PolyPlus helyett a Lunarya saját forkja megy (FORKS), a Polyfrost szervereit nem hívja
# A CrashPatch (nZ3E8WQz) sem kell: a Polyfrost összeomlás-szolgáltatására épül, és a Not Enough Crashes
# nélkül (ami csak a választható Utility csomagban van) el sem indul vele a játék. Ha egyik csomag sem
# hozza, a launcher a meglévő példányokból is eltávolítja.
DROPPED_PROJECTS = {"Iw9mZi4a", "nZ3E8WQz"}

# ── Lunarya-modulok ──
MODULES_CATEGORY = "Modules"
# A OneClient moduljai (Modrinth-azonosító): mindig települnek, a launcher „Modulok” lapján látszanak
MODULE_IDS = {
    "1yIQcc2b",  # EvergreenHUD
    "pWXJaKrX",  # VanillaHUD
    "obfJASPU",  # PolyCrosshair
    "HK3p7LMj",  # PolyNametag
    "m3kNp1iP",  # PolyTime
    "r8Cr8YRg",  # PolyWeather
    "i9xRThb3",  # PolySprint
    "Mptc0jo6",  # PolyHitbox
    "xT45UG5o",  # PolyBlur
    "8pJYUDNi",  # Chatting
    "8LNT47ZH",  # ChatTweaks
    "polyfrost-autotext",  # AutoText
    "7hJZhArg",  # SoundTweaks
    "6zatK8W5",  # DamageTint
    "fLNnSWgM",  # ColorSaturation
    "61g97TVF",  # OverflowParticles
    "4Hfmgaef",  # OverflowAnimations
    "sAFPANmp",  # BehindYou
    "Gapz72zt",  # REDACTION
    "6CCeZxnF",  # Hotwire (más modok beállításai a menüben)
    "w7ThoJFB",  # Zoomify
    "S1v2ASLQ",  # Freelook
    "wdLuzzEP",  # Gamma Utils (fényerő)
    "wql2D9Gj",  # OverlayTweaks (alacsony tűz)
    "plzVz20Z",  # ShakeTweaks (sebzés-rázkódás)
    "Eps2maQC",  # BlockHighlight
}
# A modulok könyvtárai (rejtve, a Modules csomaggal együtt települnek)
MODULE_LIBS = {
    "AibBIVmj",  # OneConfig (ahol van Lunarya-fork, azt váltja)
    "eHe8QhtD",  # PolyCompose
    "P7dR8mSH",  # Fabric API
    "Ha28R6CL",  # Fabric Language Kotlin
    "1eAoo2KR",  # YetAnotherConfigLib (Zoomify)
    "9s6osm5g",  # Cloth Config
    "mOgUt4GM",  # Mod Menu
    "eXts2L7r",  # Placeholder API
    "codAaoxh",  # MidnightLib
    "Y8uFrUil",  # ukulib
}
ONECONFIG_ID = "AibBIVmj"
# Ezek a csomagok választhatók (alapból nem települnek)
OPT_IN_CATEGORIES = {"HUD", "QoL", "Utility", "SkyBlock"}

# ── saját forkok ──
FORK_BUILD = 3  # emeld, ha ugyanarra a verzióra új fork-jar készül
FORK_DIR = ROOT / "mods" / "dist"
MODS_URL = os.environ.get(
    "LUNARYA_MODS_URL", "https://github.com/Imperiu4s/lunarya/releases/download/lunarya-mods"
).rstrip("/")
ICON_URL = "https://raw.githubusercontent.com/Imperiu4s/lunarya/main/assets/icon.png"
FORKS = {
    "oneconfig": {
        "id": "lunarya-oneconfig",
        "glob": "mods/oneconfig/minecraft/versions/{mc}-fabric/build/dist/OneConfig-{mc}-fabric-*.jar",
        "hidden": True,
        "type": "advanced",
        "name": "Lunarya Menü (OneConfig)",
        "description": "A Jobb Shift menü: a modulok és a modok beállításai egy helyen. A Polyfrost OneConfig alapján.",
    },
    "client": {
        "id": "lunarya-client",
        "glob": "mods/polyplus/versions/{mc}-fabric/build/libs/polyplus-*+{mc}.jar",
        "hidden": False,
        "type": "normal",
        "name": "Lunarya Kliens",
        "description": "A Lunarya kliens felülete: főmenü, szünetmenü, beállítások és betöltőképernyő. "
        "A Polyfrost OneClient (PolyPlus) alapján.",
    },
}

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


def fork_name(kind: str, version: str, mc: str) -> str:
    return f"lunarya-{kind}-{version}-l{FORK_BUILD}-{mc}.jar"


def collect_forks() -> None:
    """A lefordított forkok a mods/dist mappába, kiadási néven."""
    FORK_DIR.mkdir(parents=True, exist_ok=True)
    for old in FORK_DIR.glob("lunarya-*.jar"):
        old.unlink()
    versions = {p.name.removesuffix("-fabric") for p in ROOT.glob("mods/*/versions/*-fabric")}
    versions |= {p.name.removesuffix("-fabric") for p in ROOT.glob("mods/oneconfig/minecraft/versions/*-fabric")}
    for mc in sorted(versions, key=mc_tuple):
        for kind, spec in FORKS.items():
            found = [p for p in ROOT.glob(spec["glob"].format(mc=mc)) if "sources" not in p.name]
            if len(found) != 1:
                continue
            jar = found[0]
            with zipfile.ZipFile(jar) as z:
                version = json.loads(z.read("fabric.mod.json"))["version"].split("+")[0]
            target = FORK_DIR / fork_name(kind, version, mc)
            shutil.copyfile(jar, target)
            print("fork:", target.name, f"{target.stat().st_size / 1e6:.1f} MB")


def fork_entries(mc: str) -> list[dict] | None:
    """A Lunarya-forkok bejegyzései a Modules csomagba; None, ha erre a verzióra nincs mindkét fork."""
    entries = []
    # a javítóverziók (pl. 26.1.2) a fő verzió forkját kapják (26.1), ha nincs külön
    candidates = [mc] + ([".".join(mc.split(".")[:2])] if mc.count(".") == 2 and mc.startswith("2") else [])
    for kind, spec in FORKS.items():
        found = []
        for cand in candidates:
            found = sorted(FORK_DIR.glob(f"lunarya-{kind}-*-{cand}.jar"))
            if found:
                break
        if not found:
            return None
        jar = found[-1]
        data = jar.read_bytes()
        entries.append({
            "path": f"mods/{jar.name}",
            "hashes": {"sha1": hashlib.sha1(data).hexdigest(), "sha512": hashlib.sha512(data).hexdigest()},
            "env": {"client": "required", "server": "unsupported"},
            "downloads": [f"{MODS_URL}/{jar.name}"],
            "fileSize": len(data),
            "id": spec["id"],
            "enabled": True,
            "hidden": spec["hidden"],
            "type": spec["type"],
            "overrides": {
                "name": spec["name"],
                "description": spec["description"],
                "authors": ["Imperiu4s", "Noemi"],
                "icon": ICON_URL,
            },
        })
    return entries


def split_modules(mc: str, loader: str, packs: dict[str, dict]) -> dict:
    """A modulok átkerülnek egy saját, mindig települő csomagba; a többi választható lesz."""
    order = sorted(packs, key=lambda n: (not n.startswith(("hud", "qol", "utility")), n))
    template = packs[order[0]]
    files: list[dict] = []
    seen: set[str] = set()
    for name in order:
        for f in packs[name]["files"]:
            fid = f.get("id")
            if fid in seen or fid not in MODULE_IDS | MODULE_LIBS:
                continue
            seen.add(fid)
            f = dict(f)
            if fid in MODULE_IDS:
                f["enabled"], f["hidden"] = True, False
            files.append(f)
    forks = fork_entries(mc)
    if forks:
        files = [f for f in files if f.get("id") != ONECONFIG_ID] + forks
    drop = MODULE_IDS | ({ONECONFIG_ID} if forks else set())
    for idx in packs.values():
        idx["files"] = [f for f in idx["files"] if f.get("id") not in drop]
        if idx.get("category") in OPT_IN_CATEGORIES:
            idx["enabled"] = False
    pack_id = f"modules-{mc}-{loader}"
    index = {k: v for k, v in template.items() if k != "files"}
    index.update(
        name=f"Lunarya {mc} {loader.capitalize()} [{MODULES_CATEGORY}]",
        id=pack_id,
        category=MODULES_CATEGORY,
        enabled=True,
        versionId="1.0.0",
        updateUrl=f"lunarya/bundles/stable/{pack_id}.mrpack",
        files=files,
    )
    return index


def write_pack(index: dict, extras: list[tuple[str, bytes]]) -> bytes:
    """Az mrpack: a modrinth.index.json és a többi fájl (overrides/) változatlanul."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as dst:
        entries = [("modrinth.index.json", json.dumps(index, ensure_ascii=False, indent=1).encode("utf-8")), *extras]
        for name, data in entries:
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            dst.writestr(info, data)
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
            packs: dict[str, dict] = {}
            extras: dict[str, list[tuple[str, bytes]]] = {}
            for e in entries:
                name = e["path"].rsplit("/", 1)[-1]
                raw = (upstream / "mrpacks" / name).read_bytes()
                with zipfile.ZipFile(io.BytesIO(rebrand_pack(raw))) as z:
                    packs[name] = json.loads(z.read("modrinth.index.json"))
                    extras[name] = [(n, z.read(n)) for n in z.namelist() if n != "modrinth.index.json"]
            modules = split_modules(mc, loader, packs)
            # a Modules csomag a többiével azonos overrides/ fájlokat kapja (pl. fabric_loader_dependencies.json)
            modules_name = f"{modules['id']}.mrpack"
            extras[modules_name] = next(iter(extras.values()), [])
            packs = {modules_name: modules, **packs}
            for name, index in packs.items():
                packed = write_pack(index, extras[name])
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
    # A Lunarya szerver kiemelve a kliens főmenüjében és a Többjátékos listában
    write_json(
        OUT / "servers.json",
        {
            "schema_version": 1,
            "servers": [
                {
                    "id": "lunarya",
                    "name": "Lunarya",
                    "address": "node.solaryn.hu:25590",
                    "outline_color": "#2B4BFF",
                    "featured": {
                        "campaign_id": "lunarya-main",
                        "starts_at": "2026-01-01T00:00:00Z",
                        "ends_at": "2099-12-31T23:59:59Z",
                        "title": "Lunarya",
                        "description": "A Lunarya magyar Minecraft-szervere: lobbi, minijátékok és közösség, a Lunarya klienssel.",
                        "cta_label": "Csatlakozás",
                        "image_url": None,
                        "dismissible_in_main_menu": False,
                        "dismissible_in_server_list": False,
                    },
                }
            ],
        },
    )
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
    elif len(sys.argv) >= 2 and sys.argv[1] == "forks":
        collect_forks()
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

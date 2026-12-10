"""A Lunarya kliensmod (lunarya-client.jar) fordítása.

    python client-mod/build.py [--home <.lunarya mappa>] [--mc <verzió>]

Előfeltétel: a launcher legalább egyszer telepítse a játékot
(`LunaryaLauncher --cli install`), mert a fordításhoz a Minecraft jar, a
könyvtárak és a Mojang által adott Java (javac) kell. Az eredmény a
`assets/lunarya-client.jar`, amit a launcher beépít magába.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
BUILD = ROOT / "build"
OUT_JAR = PROJECT / "assets" / "lunarya-client.jar"
FIXED_TIME = (2026, 1, 1, 0, 0, 0)


def data_root(arg: str | None) -> Path:
    for cand in (arg, os.environ.get("LUNARYA_HOME"), os.path.join(os.environ.get("APPDATA", ""), ".lunarya")):
        if cand and (Path(cand) / "shared").is_dir():
            return Path(cand)
    sys.exit("Nem találom a .lunarya mappát. Futtasd előbb: LunaryaLauncher --cli install (vagy add meg: --home)")


def mc_version(root: Path, arg: str | None) -> str:
    if arg:
        return arg
    state = root / "launcher" / "install-state.json"
    try:
        return json.loads(state.read_text(encoding="utf-8"))["mc_version"]
    except (OSError, KeyError, ValueError):
        sys.exit("Nem tudom, melyik Minecraft verzióhoz fordítsak (--mc 26.3)")


def find_javac(root: Path) -> Path:
    exe = "javac.exe" if os.name == "nt" else "javac"
    runtimes = sorted((root / "shared" / "runtime").glob(f"*/bin/{exe}"), reverse=True)
    if runtimes:
        return runtimes[0]
    if os.environ.get("JAVA_HOME"):
        p = Path(os.environ["JAVA_HOME"]) / "bin" / exe
        if p.exists():
            return p
    found = shutil.which("javac")
    if found:
        return Path(found)
    sys.exit("Nem található javac (JDK 25+ kell)")


def cargo_version() -> str:
    m = re.search(r'^version\s*=\s*"([^"]+)"', (PROJECT / "Cargo.toml").read_text(encoding="utf-8"), re.M)
    return m.group(1) if m else "1.0.0"


def compile_sources(javac: Path, classpath: list[Path]):
    classes = BUILD / "classes"
    shutil.rmtree(classes, ignore_errors=True)
    classes.mkdir(parents=True)
    sources = sorted(str(p) for p in (ROOT / "src").rglob("*.java"))
    argfile = BUILD / "javac.args"

    def q(s: str) -> str:
        return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'

    args = ["-encoding", "UTF-8", "--release", "21", "-proc:none", "-Xlint:-options", "-d", q(str(classes)),
            "-cp", q(os.pathsep.join(str(p) for p in classpath))] + [q(s) for s in sources]
    argfile.write_text("\n".join(args), encoding="utf-8")
    print(f"Fordítás ({len(sources)} forrásfájl) – {javac}")
    r = subprocess.run([str(javac), f"@{argfile}"])
    if r.returncode != 0:
        sys.exit("A fordítás nem sikerült")
    return classes


def write_jar(classes: Path, resources: Path, version: str):
    OUT_JAR.parent.mkdir(parents=True, exist_ok=True)
    entries: list[tuple[str, bytes]] = []
    for base in (classes, resources, ROOT / "resources"):
        for p in sorted(base.rglob("*")):
            if p.is_file():
                rel = p.relative_to(base).as_posix()
                data = p.read_bytes()
                if rel == "fabric.mod.json":
                    data = data.decode("utf-8").replace("${version}", version).encode("utf-8")
                entries.append((rel, data))
    entries.sort(key=lambda e: (e[0] != "META-INF/MANIFEST.MF", e[0]))
    manifest = b"Manifest-Version: 1.0\r\nCreated-By: Lunarya build.py\r\n\r\n"
    tmp = OUT_JAR.with_suffix(".part")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        info = zipfile.ZipInfo("META-INF/MANIFEST.MF", FIXED_TIME)
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, manifest)
        for rel, data in entries:
            info = zipfile.ZipInfo(rel, FIXED_TIME)
            info.compress_type = zipfile.ZIP_STORED if rel.endswith(".png") else zipfile.ZIP_DEFLATED
            z.writestr(info, data)
    tmp.replace(OUT_JAR)
    print(f"Kész: {OUT_JAR} ({OUT_JAR.stat().st_size / 1024:.0f} KB, {len(entries)} fájl)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--home")
    ap.add_argument("--mc")
    ap.add_argument("--skip-assets", action="store_true")
    a = ap.parse_args()

    root = data_root(a.home)
    mc = mc_version(root, a.mc)
    jar = root / "shared" / "versions" / mc / f"{mc}.jar"
    if not jar.exists():
        sys.exit(f"Hiányzik: {jar}")
    libs = sorted((root / "shared" / "libraries").rglob("*.jar"))
    BUILD.mkdir(exist_ok=True)
    print(f"Minecraft {mc}: {jar}  (+{len(libs)} könyvtár)")

    classes = compile_sources(find_javac(root), [jar] + libs)
    resources = BUILD / "resources"
    if not a.skip_assets or not resources.exists():
        shutil.rmtree(resources, ignore_errors=True)
        r = subprocess.run([sys.executable, str(ROOT / "gen_assets.py"), str(resources)])
        if r.returncode != 0:
            sys.exit("A grafikák elkészítése nem sikerült")
    write_jar(classes, resources, cargo_version())


if __name__ == "__main__":
    main()

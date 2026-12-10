#!/usr/bin/env python3
"""
A Lunarya szerverpluginok fordítása (Velocity proxy + Paper szerver).

Nem kell hozzá Gradle vagy Maven: a szkript letölti a fordításhoz szükséges API-jarokat
a PaperMC Maven-tárolójából (ellenőrzött SHA-1-gyel, a plugins/.cache mappába), majd javac-kal
lefordítja a forrásokat, és a kész jarokat a dist/plugins mappába teszi.

    python plugins/build.py            # mindkét plugin
    python plugins/build.py velocity   # csak a Velocity-plugin
    python plugins/build.py paper      # csak a Paper-plugin

JDK 25 kell (a Paper 26.x API Java 25-re készül). A javac helyét a JAVA_HOME-ból,
a PATH-ból vagy a Lunarya launcher Java-futtatókörnyezetéből veszi.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

# Windows-konzolon (és a GitHub Actions alatt) a kimenet ne akadjon el az ékezeteken és nyilakon
for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
CACHE = HERE / ".cache"
BUILD = HERE / "build"
DIST = PROJECT / "dist" / "plugins"
REPO = "https://repo.papermc.io/repository/maven-public"
# Ami nincs a PaperMC tárolójában, annak a saját hivatalos tárolója (csoport → tároló).
REPOS = {
    "me.clip": "https://repo.extendedclip.com/releases",  # PlaceholderAPI
}

VERSION = "1.1.1"
JAVA_RELEASE = "21"

# A fordításhoz szükséges könyvtárak (futáskor a szerver adja őket, a jarba nem kerülnek bele).
ADVENTURE = "5.2.0"
LIBS = {
    "velocity": [
        "com.velocitypowered:velocity-api:3.4.0",
        f"net.kyori:adventure-api:{ADVENTURE}",
        f"net.kyori:adventure-key:{ADVENTURE}",
        "net.kyori:examination-api:1.3.0",
        "com.google.inject:guice:7.0.0",
        "jakarta.inject:jakarta.inject-api:2.0.1",
        "org.slf4j:slf4j-api:2.0.20",
        "com.google.code.gson:gson:2.14.0",
        "com.google.guava:guava:33.7.2-jre",
        "org.jspecify:jspecify:1.0.0",
        "org.checkerframework:checker-qual:4.3.1",
    ],
    "paper": [
        "io.papermc.paper:paper-api:26.3.build.273-stable",
        f"net.kyori:adventure-api:{ADVENTURE}",
        f"net.kyori:adventure-key:{ADVENTURE}",
        f"net.kyori:adventure-text-serializer-legacy:{ADVENTURE}",
        "net.kyori:examination-api:1.3.0",
        "com.google.code.gson:gson:2.14.0",
        "com.google.guava:guava:33.6.0-jre",
        "org.joml:joml:1.10.9",
        "it.unimi.dsi:fastutil:8.5.18",
        "net.md-5:bungeecord-chat:1.21-R0.2-deprecated+build.21",
        "org.jspecify:jspecify:1.0.0",
        "org.checkerframework:checker-qual:4.2.3",
        "org.apache.logging.log4j:log4j-api:2.26.0",
        "org.slf4j:slf4j-api:2.0.17",
        "com.mojang:brigadier:1.3.11",
        # nem kötelező a szerveren: ha fent van, a %lunarya_kredit% helyőrző működik
        "me.clip:placeholderapi:2.12.3",
    ],
}


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "lunarya-plugin-build"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def artifact(coord: str) -> Path:
    group, name, version = coord.split(":")
    target = CACHE / f"{name}-{version}.jar"
    if target.exists():
        return target
    repo = REPOS.get(group, REPO)
    base = f"{repo}/{group.replace('.', '/')}/{name}/{version}/{name}-{version}.jar"
    print(f"  letöltés: {name} {version}")
    data = fetch(base)
    expected = fetch(base + ".sha1").decode().split()[0].strip().lower()
    if hashlib.sha1(data).hexdigest() != expected:
        sys.exit(f"Hibás ellenőrzőösszeg: {coord}")
    CACHE.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".part")
    tmp.write_bytes(data)
    tmp.replace(target)
    return target


def find_javac() -> Path:
    exe = "javac.exe" if os.name == "nt" else "javac"
    candidates: list[Path] = []
    if os.environ.get("JAVA_HOME"):
        candidates.append(Path(os.environ["JAVA_HOME"]) / "bin" / exe)
    found = shutil.which("javac")
    if found:
        candidates.append(Path(found))
    for home in (os.environ.get("LUNARYA_HOME"), os.path.join(os.environ.get("APPDATA", ""), ".lunarya")):
        if home:
            candidates += sorted(Path(home, "shared", "runtime").glob(f"*/bin/{exe}"), reverse=True)
    for c in candidates:
        if c.exists() and java_major(c) >= 25:
            return c
    sys.exit("Nem található JDK 25 (javac). Állítsd be a JAVA_HOME-ot egy JDK 25-re.")


def java_major(javac: Path) -> int:
    try:
        out = subprocess.run([str(javac), "-version"], capture_output=True, text=True).stdout
        m = re.search(r"javac (\d+)", out)
        return int(m.group(1)) if m else 0
    except OSError:
        return 0


def build(name: str, javac: Path) -> Path:
    print(f"\n== {name} ==")
    classpath = [artifact(c) for c in LIBS[name]]
    src_dirs = [HERE / "common" / "src", HERE / name / "src"]
    sources = [p for d in src_dirs for p in d.rglob("*.java")]
    out = BUILD / name
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    args = BUILD / f"{name}.args"
    args.write_text(
        "\n".join(
            [
                "-encoding", "UTF-8",
                "--release", JAVA_RELEASE,
                "-proc:none",
                "-Xlint:-options",
                "-nowarn",
                "-d", f'"{out.as_posix()}"',
                "-cp", '"' + os.pathsep.join(p.as_posix() for p in classpath) + '"',
                *[f'"{s.as_posix()}"' for s in sources],
            ]
        ),
        encoding="utf-8",
    )
    print(f"Fordítás ({len(sources)} forrásfájl)")
    if subprocess.run([str(javac), f"@{args}"]).returncode != 0:
        sys.exit(f"A(z) {name} plugin fordítása nem sikerült.")

    DIST.mkdir(parents=True, exist_ok=True)
    jar = DIST / f"Lunarya{name.capitalize()}-{VERSION}.jar"
    with zipfile.ZipFile(jar, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("META-INF/MANIFEST.MF", "Manifest-Version: 1.0\r\nCreated-By: Lunarya build.py\r\n\r\n")
        for f in sorted(out.rglob("*.class")):
            z.write(f, f.relative_to(out).as_posix())
        res = HERE / name / "resources"
        for f in sorted(res.rglob("*")):
            if f.is_file():
                text = f.read_text(encoding="utf-8").replace("${version}", VERSION)
                if f.suffix in (".yml", ".yaml"):
                    check_yaml(f, text)
                z.writestr(f.relative_to(res).as_posix(), text.encode("utf-8"))
    print(f"Kész: {jar.relative_to(PROJECT)}")
    return jar


def check_yaml(path: Path, text: str) -> None:
    """Érvénytelen plugin.yml-lel a szerver el sem indítja a plugint – ezt már fordításkor kiszűrjük."""
    try:
        import yaml  # PyYAML; ha nincs telepítve, az ellenőrzés kimarad
    except ImportError:
        print(f"  (a {path.name} ellenőrzése kimaradt: pip install pyyaml)")
        return
    try:
        data = yaml.safe_load(text)
    except yaml.YAMLError as e:
        sys.exit(f"Hibás YAML: {path.relative_to(PROJECT)}\n{e}")
    if path.name == "plugin.yml":
        missing = [k for k in ("name", "version", "main") if not (isinstance(data, dict) and data.get(k))]
        if missing:
            sys.exit(f"A plugin.yml-ből hiányzik: {', '.join(missing)}")
        for section in ("commands", "permissions"):
            for key, value in (data.get(section) or {}).items():
                if not isinstance(value, dict):
                    sys.exit(f"A plugin.yml {section}.{key} bejegyzése hibás (nem kulcs–érték lista).")


def main() -> None:
    targets = sys.argv[1:] or ["velocity", "paper"]
    for t in targets:
        if t not in LIBS:
            sys.exit(f"Ismeretlen plugin: {t} (velocity | paper)")
    javac = find_javac()
    print(f"javac: {javac}")
    for t in targets:
        build(t, javac)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""A teljes Lunarya kiadás egy paranccsal: kliensmod → launcher → telepítő.

    python build_all.py                 # minden (a grafikákat is újrakészíti)
    python build_all.py --skip-assets   # a kliensmod grafikái maradnak (gyorsabb)
    python build_all.py --skip-mod      # csak a launcher és a telepítő

Lépések:
  1. client-mod/build.py  → assets/lunarya-client.jar
  2. cargo (release)      → launcher/: az új Lunarya launcher (a OneLauncher alapján, GPL-3.0),
                            a kliensmodot beágyazza → target/release/LunaryaLauncher.exe
                            target/release/LunaryaSetupStub.exe (a telepítő váza, kliens nélkül)
  3. csomagolás           → dist/LunaryaSetup.exe = váz + tömörített launcher (EZT kell kiadni)

A telepítő a launchert a saját fájlja végéhez fűzve hordozza (installer/src/payload.rs):
[program][zlib(launcher)][adatok: version/built/size][csomaghossz u64][adathossz u64]["LUNSETUP"]
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import re
import shutil
import struct
import subprocess
import sys
import zlib
from pathlib import Path

# Windows-konzolon (és a GitHub Actions alatt) a kimenet ne akadjon el az ékezeteken és nyilakon
for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

ROOT = Path(__file__).resolve().parent
TARGET = ROOT / "target" / "release"
LAUNCHER = ROOT / "launcher"
LAUNCHER_TARGET = LAUNCHER / "target" / "release"
DIST = ROOT / "dist"
MAGIC = b"LUNSETUP"


def step(msg: str) -> None:
    print(f"\n== {msg}", flush=True)


def run(cmd: list[str], cwd: Path = ROOT, **kw) -> None:
    r = subprocess.run(cmd, cwd=cwd, **kw)
    if r.returncode != 0:
        sys.exit(f"Hiba ({r.returncode}): {' '.join(cmd)}")


def cargo() -> str:
    found = shutil.which("cargo")
    if found:
        return found
    home = Path(os.environ.get("USERPROFILE") or os.environ.get("HOME") or "~").expanduser()
    exe = home / ".cargo" / "bin" / ("cargo.exe" if os.name == "nt" else "cargo")
    if exe.exists():
        return str(exe)
    sys.exit("Nem található a cargo (Rust): telepítsd a rustup.rs oldalról.")


def free_locked(exe: Path) -> None:
    """Ha a fájl fut (pl. a launcher nyitva van), félreteszi, hogy a cargo felülírhassa.

    Windowson egy futó program átnevezhető; a futó példányt ez nem zavarja.
    A korábban félretett, már nem futó példányokat törli.
    """
    for old in exe.parent.glob(exe.name + ".old-*"):
        try:
            old.unlink()
        except OSError:
            pass
    if not exe.exists():
        return
    try:
        with open(exe, "r+b"):
            return
    except OSError:
        aside = exe.with_name(f"{exe.name}.old-{dt.datetime.now():%Y%m%d%H%M%S}")
        exe.rename(aside)
        print(f"   {exe.name} fut – félretéve: {aside.name}", flush=True)


def launcher_version() -> str:
    text = (LAUNCHER / "Cargo.toml").read_text(encoding="utf-8")
    m = re.search(r'^version\s*=\s*"([^"]+)"', text, re.M)
    return m.group(1) if m else "0.0.0"


def pack() -> Path:
    stub = (TARGET / "LunaryaSetupStub.exe").read_bytes()
    launcher = (TARGET / "LunaryaLauncher.exe").read_bytes()
    data = zlib.compress(launcher, 9)
    built = dt.datetime.now().strftime("%Y.%m.%d. %H:%M")
    meta = f"version={launcher_version()}\nbuilt={built}\nsize={len(launcher)}\n".encode("utf-8")
    footer = struct.pack("<QQ", len(data), len(meta)) + MAGIC
    DIST.mkdir(exist_ok=True)
    out = DIST / "LunaryaSetup.exe"
    tmp = out.with_suffix(".tmp")
    tmp.write_bytes(stub + data + meta + footer)
    tmp.replace(out)

    # Visszaellenőrzés: a csomag kiolvasható és bitre azonos a launcherrel.
    blob = out.read_bytes()
    dlen, mlen = struct.unpack("<QQ", blob[-24:-8])
    assert blob[-8:] == MAGIC
    start = len(blob) - 24 - mlen - dlen
    assert zlib.decompress(blob[start : start + dlen]) == launcher, "a csomag sérült"
    print(f"   launcher {len(launcher) / 1e6:.1f} MB → tömörítve {len(data) / 1e6:.1f} MB")
    print(f"   verzió {launcher_version()}, készült {built}")
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--skip-mod", action="store_true", help="a kliensmodot nem fordítja újra")
    ap.add_argument("--skip-assets", action="store_true", help="a kliensmod grafikáit nem készíti újra")
    args = ap.parse_args()
    env = dict(os.environ, PYTHONIOENCODING="utf-8")

    if not args.skip_mod:
        step("1/3  Kliensmod")
        cmd = [sys.executable, str(ROOT / "client-mod" / "build.py")]
        if args.skip_assets:
            cmd.append("--skip-assets")
        run(cmd, env=env)
    else:
        step("1/3  Kliensmod: kihagyva (a meglévő assets/lunarya-client.jar kerül bele)")

    step("2/3  Launcher és telepítőprogram (cargo --release)")
    for name in ("LunaryaLauncher.exe", "LunaryaSetupStub.exe"):
        free_locked(TARGET / name)
    free_locked(LAUNCHER_TARGET / "lunarya_app.exe")
    # A telepítő a C-futtatókönyvtárat beépítve hordozza, hogy egy friss Windowson is elinduljon
    # (a launcherhez szükséges VC++ fájlokat pedig ő teszi a launcher mellé).
    setup_env = dict(env)
    if os.name == "nt":
        setup_env["RUSTFLAGS"] = (env.get("RUSTFLAGS", "") + " -C target-feature=+crt-static").strip()
    run([cargo(), "build", "--release", "-p", "lunarya-setup"], env=setup_env)
    run([cargo(), "build", "--release", "-p", "lunarya_app"], env=env, cwd=LAUNCHER)
    shutil.copyfile(LAUNCHER_TARGET / "lunarya_app.exe", TARGET / "LunaryaLauncher.exe")

    step("3/3  Csomagolás")
    out = pack()
    print(f"\nKész: {out}  ({out.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()

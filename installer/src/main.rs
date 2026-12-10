//! Lunarya Kliens telepítő: felhasználói telepítés rendszergazdai jog nélkül
//! (%LOCALAPPDATA%\Programs\Lunarya), Start menü és asztali parancsikon,
//! Windows „Alkalmazások” bejegyzés, frissítés és eltávolítás.
//!
//! Parancssor (teszteléshez, szkripteléshez):
//!   LunaryaSetup.exe --silent [--dir <mappa>] [--no-desktop]
//!   uninstall.exe --silent [--delete-data]

// Kiadott változatban nincs konzolablak.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod payload;
mod setup;

/// A telepítő arculata (színek, betűk, csillagos háttér, gombok). A launcher felülete
/// azóta saját, témázható rendszerre váltott; a telepítő ezt a kis, önálló változatot használja.
mod ui {
    #[allow(dead_code)]
    pub mod theme;
    #[allow(dead_code)]
    pub mod widgets;
}

use std::path::{Path, PathBuf};
use std::process::exit;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let has = |f: &str| args.iter().any(|a| a.eq_ignore_ascii_case(f));
    let value = |f: &str| {
        args.iter()
            .position(|a| a.eq_ignore_ascii_case(f))
            .and_then(|i| args.get(i + 1))
            .cloned()
    };
    let exe = match std::env::current_exe() {
        Ok(e) => e,
        Err(e) => {
            eprintln!("A telepítő nem találja saját magát: {e}");
            exit(1);
        }
    };
    let payload = payload::read(&exe).ok().flatten();
    let silent = has("--silent") || has("/S");

    // Az eltávolító a telepítő csomag nélküli változata, uninstall.exe néven.
    let is_uninstaller = exe
        .file_name()
        .is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(setup::UNINSTALL_EXE));

    // Csomag nélkül, de nem eltávolítóként: hiányos fájl (pl. a köztes build-termék).
    if payload.is_none() && !is_uninstaller && !has("--uninstall") {
        if silent {
            eprintln!("Hiba: ez a telepítőfájl hiányos, nincs benne a Lunarya Kliens.");
            exit(1);
        }
        exit(app::run(app::Mode::Incomplete));
    }

    if is_uninstaller || has("--uninstall") {
        let dir = uninstall_dir(&exe, is_uninstaller);
        if silent {
            match setup::uninstall(&dir, has("--delete-data"), &|_, s| eprintln!("{s}")) {
                Ok(()) => {
                    setup::schedule_self_delete(&dir);
                    exit(0)
                }
                Err(e) => {
                    eprintln!("Hiba: {e}");
                    exit(1)
                }
            }
        }
        exit(app::run(app::Mode::Uninstall { dir }));
    }

    let Some(payload) = payload else {
        exit(1);
    };
    let existing = setup::installed().filter(|i| i.dir.is_dir());
    if silent {
        let dir = value("--dir")
            .map(|d| absolute(&d))
            .or(existing.map(|i| i.dir))
            .unwrap_or_else(setup::default_dir);
        let opts = setup::Options { dir, desktop: !has("--no-desktop") };
        match setup::install(&exe, &payload, &opts, &|_, s| eprintln!("{s}")) {
            Ok(()) => exit(0),
            Err(e) => {
                eprintln!("Hiba: {e}");
                exit(1)
            }
        }
    }
    exit(app::run(app::Mode::Install { payload, existing }));
}

/// Az eltávolító a telepítési mappában van; máskor a Windows-bejegyzés mondja meg.
fn uninstall_dir(exe: &Path, is_uninstaller: bool) -> PathBuf {
    if is_uninstaller {
        if let Some(parent) = exe.parent() {
            return parent.to_path_buf();
        }
    }
    setup::installed().map(|i| i.dir).unwrap_or_else(setup::default_dir)
}

/// Parancssorból kapott mappa: abszolút, Windows-os elválasztókkal.
fn absolute(d: &str) -> PathBuf {
    let p = PathBuf::from(if cfg!(windows) { d.replace('/', "\\") } else { d.to_string() });
    if p.is_absolute() {
        p
    } else {
        std::env::current_dir().map(|c| c.join(&p)).unwrap_or(p)
    }
}

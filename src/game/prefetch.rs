//! Hidegindítás gyorsítása.
//!
//! Gép-újraindítás után a játék első indításakor a Java, a Minecraft, a könyvtárak
//! és a modok fájljai a lemezről jönnek (és a vírusirtó is ekkor vizsgálja át őket),
//! ami sok másodperc. A launcher ezért már a megnyitásakor, háttér-prioritással
//! végigolvassa ezeket a fájlokat, így a Windows fájlgyorsítótárában lesznek, mire
//! a JÁTÉK gombra kattintunk. Ha már ott vannak, a beolvasás egy pillanat.

use super::install::InstallState;
use crate::paths;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

/// Ekkora fájlnál nagyobbat nem olvasunk be (nem a játék indításához kell).
const MAX_FILE: u64 = 256 * 1024 * 1024;
/// Összesen legfeljebb ennyit olvasunk.
const MAX_TOTAL: u64 = 1024 * 1024 * 1024;

static STARTED: AtomicBool = AtomicBool::new(false);

/// Elindítja a háttérbeolvasást (launcher-futásonként egyszer).
pub fn start(plan: Option<&InstallState>) {
    let Some(plan) = plan else {
        return;
    };
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    let mc = plan.mc_version.clone();
    let mods: Vec<String> = plan.mods.iter().map(|m| m.filename.clone()).collect();
    let _ = std::thread::Builder::new()
        .name("prefetch".into())
        .spawn(move || {
            // Az indítási animáció alatt még ne terheljük a gépet.
            std::thread::sleep(std::time::Duration::from_millis(2500));
            background_priority();
            let t = Instant::now();
            let (files, bytes) = run(&mc, &mods);
            log::info!(
                "Gyorsítótár előtöltése kész: {files} fájl, {} MB, {:.1} mp",
                bytes / (1024 * 1024),
                t.elapsed().as_secs_f32()
            );
        });
}

fn run(mc: &str, mods: &[String]) -> (u64, u64) {
    let p = paths::get();
    let mut list: Vec<PathBuf> = Vec::with_capacity(512);
    // A sorrend nagyjából az, ahogy a játék indításkor szüksége van rájuk.
    collect(&p.runtime, &mut list);
    collect(&p.libraries, &mut list);
    list.push(p.versions.join(mc).join(format!("{mc}.jar")));
    collect(&p.natives.join(mc), &mut list);
    for m in mods {
        list.push(p.instance.join("mods").join(m));
    }
    collect(&p.assets.join("indexes"), &mut list);

    let mut buf = vec![0u8; 1 << 20];
    let (mut files, mut total) = (0u64, 0u64);
    for f in list {
        if total >= MAX_TOTAL {
            break;
        }
        total += touch(&f, &mut buf);
        files += 1;
    }
    (files, total)
}

/// Egy mappa összes fájlja (rekurzívan).
fn collect(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let path = e.path();
        match e.file_type() {
            Ok(t) if t.is_dir() => collect(&path, out),
            Ok(t) if t.is_file() => out.push(path),
            _ => {}
        }
    }
}

/// Végigolvassa a fájlt (az adatot eldobjuk, csak a gyorsítótárba kerüljön).
fn touch(path: &Path, buf: &mut [u8]) -> u64 {
    let Ok(mut f) = std::fs::File::open(path) else {
        return 0;
    };
    if f.metadata().map(|m| m.len() > MAX_FILE).unwrap_or(true) {
        return 0;
    }
    let mut n = 0u64;
    while let Ok(k) = f.read(buf) {
        if k == 0 {
            break;
        }
        n += k as u64;
    }
    n
}

/// Háttér-mód: alacsony CPU-, lemez- és memóriaprioritás, hogy semmit ne lassítson.
#[cfg(windows)]
fn background_priority() {
    extern "system" {
        fn GetCurrentThread() -> isize;
        fn SetThreadPriority(thread: isize, priority: i32) -> i32;
    }
    const THREAD_MODE_BACKGROUND_BEGIN: i32 = 0x0001_0000;
    unsafe {
        SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_BEGIN);
    }
}

#[cfg(not(windows))]
fn background_priority() {}

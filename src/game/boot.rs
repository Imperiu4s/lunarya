//! A játék betöltésének követése a kimenetéből.
//!
//! Indítás után a launcher nem tűnik el azonnal (különben kb. 15 másodpercig semmi
//! sem látszana), hanem a játék naplójából követi a betöltést, és valódi haladást
//! mutat. Amikor a Lunarya kliensmod jelzi, hogy kész a főmenü („LUNARYA_READY”),
//! a launcher a beállítás szerint a tálcára kerül vagy bezárul.

use crate::progress::Progress;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::process::Child;
use std::time::{Duration, Instant};

/// A betöltés ismert lépései: (szöveg a játék kimenetében, arány, felirat).
const STEPS: &[(&str, f32, &str)] = &[
    ("Loading Minecraft", 0.10, "Modok betöltése"),
    ("reached bootstrap stage", 0.28, "A játék előkészítése"),
    ("Vanilla bootstrap took", 0.42, "A játék előkészítése"),
    ("Created window", 0.56, "Ablak megnyitása"),
    ("Reloading ResourceManager", 0.64, "Textúrák és hangok betöltése"),
    ("Sound engine started", 0.78, "Textúrák és hangok betöltése"),
    ("blocks.png-atlas", 0.86, "Textúrák és hangok betöltése"),
];
const READY: &str = "LUNARYA_READY";
/// Kliensmod nélkül (saját példány) ezek jelzik, hogy a főmenü megjelent.
const VANILLA_READY: &[&str] = &["Sound engine started", "blocks.png-atlas"];
/// Ennyi után a launcher mindenképp továbblép (pl. nagyon lassú gépen).
const LIMIT: Duration = Duration::from_secs(150);
const POLL: Duration = Duration::from_millis(120);

pub enum Outcome {
    /// A főmenü (vagy a szerver) betöltött.
    Ready,
    /// A játék a betöltés közben kilépett (összeomlott).
    Exited,
    /// Nem érkezett jelzés időben; a játék fut tovább.
    TimedOut,
}

/// Megvárja, amíg a játék betölt, közben a `p`-ben mutatja a haladást.
/// `custom`: saját példány, amelyben nincs Lunarya kliensmod.
pub fn wait_ready(child: &mut Child, output: &Path, p: &Progress, custom: bool) -> Outcome {
    let start = Instant::now();
    let mut pos = 0u64;
    let mut carry = String::new();
    let mut step: Option<usize> = None;
    let mut step_at = start;
    p.stage("Minecraft betöltése…");
    p.set_fraction(0.03, "Java indítása");
    loop {
        if matches!(child.try_wait(), Ok(Some(_))) {
            return Outcome::Exited;
        }
        let chunk = read_new(output, &mut pos);
        if !chunk.is_empty() {
            let text = carry + &chunk;
            if text.contains(READY) || (custom && VANILLA_READY.iter().any(|m| text.contains(m))) {
                p.set_fraction(1.0, "Kész!");
                log::info!("A játék betöltött ({:.1} mp)", start.elapsed().as_secs_f32());
                return Outcome::Ready;
            }
            let from = step.map_or(0, |s| s + 1);
            if let Some(i) = (from..STEPS.len()).rev().find(|&i| text.contains(STEPS[i].0)) {
                step = Some(i);
                step_at = Instant::now();
            }
            // A következő körre megtartjuk a végét (a darabok határán átnyúló sorokhoz).
            let keep = text.len().saturating_sub(96);
            let keep = (keep..text.len()).find(|&k| text.is_char_boundary(k)).unwrap_or(text.len());
            carry = text[keep..].to_string();
        }
        // Két lépés között lassan közelítünk a következő felé, hogy látszódjon a mozgás.
        let (cur, label) = step.map_or((0.03, "Java indítása"), |i| (STEPS[i].1, STEPS[i].2));
        let next = step.map_or(STEPS[0].1, |i| STEPS.get(i + 1).map_or(0.97, |s| s.1));
        let creep = 1.0 - (-step_at.elapsed().as_secs_f32() / 4.0).exp();
        let secs = start.elapsed().as_secs();
        p.set_fraction(cur + (next - cur) * 0.85 * creep, format!("{label}…  ·  {secs} mp"));

        if start.elapsed() > LIMIT {
            return Outcome::TimedOut;
        }
        std::thread::sleep(POLL);
    }
}

/// A fájl `pos` óta hozzáírt része (szövegként).
fn read_new(path: &Path, pos: &mut u64) -> String {
    let Ok(mut f) = std::fs::File::open(path) else {
        return String::new();
    };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    if len < *pos {
        *pos = 0;
    }
    if len == *pos || f.seek(SeekFrom::Start(*pos)).is_err() {
        return String::new();
    }
    let mut buf = Vec::with_capacity((len - *pos) as usize);
    if f.read_to_end(&mut buf).is_err() {
        return String::new();
    }
    *pos += buf.len() as u64;
    String::from_utf8_lossy(&buf).into_owned()
}

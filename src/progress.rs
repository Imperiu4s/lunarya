//! Szálbiztos haladásjelző: a háttérfeladat írja, a felület olvassa.

use crate::util::human_bytes;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Mutex};

#[derive(Default)]
pub struct Progress {
    stage: Mutex<String>,
    bytes_done: AtomicU64,
    bytes_total: AtomicU64,
    files_done: AtomicU64,
    files_total: AtomicU64,
    transferring: AtomicBool,
    /// Kézzel megadott arány és felirat (pl. a játék betöltése).
    manual: AtomicBool,
    manual_bits: AtomicU32,
    manual_detail: Mutex<String>,
}

pub struct Snapshot {
    pub stage: String,
    pub fraction: Option<f32>,
    pub detail: String,
}

impl Progress {
    pub fn new() -> Arc<Self> {
        Arc::new(Self::default())
    }

    pub fn stage(&self, s: impl Into<String>) {
        let s = s.into();
        log::info!("» {s}");
        self.transferring.store(false, Relaxed);
        self.manual.store(false, Relaxed);
        if let Ok(mut g) = self.stage.lock() {
            *g = s;
        }
    }

    pub fn begin_transfer(&self, files: u64, bytes: u64) {
        self.files_total.store(files, Relaxed);
        self.bytes_total.store(bytes, Relaxed);
        self.files_done.store(0, Relaxed);
        self.bytes_done.store(0, Relaxed);
        self.transferring.store(true, Relaxed);
    }

    /// Arány (0..1) és alsor megadása kézzel, letöltés nélküli lépésekhez.
    pub fn set_fraction(&self, f: f32, detail: impl Into<String>) {
        if let Ok(mut g) = self.manual_detail.lock() {
            *g = detail.into();
        }
        self.manual_bits.store(f.clamp(0.0, 1.0).to_bits(), Relaxed);
        self.manual.store(true, Relaxed);
    }

    pub fn add_bytes(&self, n: u64) {
        self.bytes_done.fetch_add(n, Relaxed);
    }

    pub fn sub_bytes(&self, n: u64) {
        // Csak a már hozzáadott bájtokat vonjuk ki, így nem csordul alul.
        self.bytes_done.fetch_sub(n, Relaxed);
    }

    pub fn file_done(&self) {
        self.files_done.fetch_add(1, Relaxed);
    }

    pub fn snapshot(&self) -> Snapshot {
        let stage = self.stage.lock().map(|g| g.clone()).unwrap_or_default();
        if self.manual.load(Relaxed) {
            return Snapshot {
                stage,
                fraction: Some(f32::from_bits(self.manual_bits.load(Relaxed))),
                detail: self.manual_detail.lock().map(|g| g.clone()).unwrap_or_default(),
            };
        }
        if !self.transferring.load(Relaxed) {
            return Snapshot {
                stage,
                fraction: None,
                detail: String::new(),
            };
        }
        let bt = self.bytes_total.load(Relaxed);
        // Méret nélküli fájlok (pl. egyes Fabric könyvtárak) miatt túlléphetné.
        let bd = self.bytes_done.load(Relaxed);
        let bd = if bt > 0 { bd.min(bt) } else { bd };
        let fd = self.files_done.load(Relaxed);
        let ft = self.files_total.load(Relaxed);
        let fraction = if bt > 0 {
            Some((bd as f64 / bt as f64).min(1.0) as f32)
        } else if ft > 0 {
            Some(fd as f32 / ft as f32)
        } else {
            None
        };
        let detail = if bt > 0 {
            format!(
                "{} / {}  ·  {fd} / {ft} fájl",
                human_bytes(bd),
                human_bytes(bt)
            )
        } else {
            format!("{fd} / {ft} fájl")
        };
        Snapshot {
            stage,
            fraction,
            detail,
        }
    }
}

use crate::{paths, util};
use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum GcMode {
    Auto,
    G1,
    Zgc,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AfterLaunch {
    Minimize,
    Close,
    KeepOpen,
}

/// A beállításfájl sémaverziója (migrációkhoz).
const SETTINGS_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Hiányzó mező = régi fájl (0), lásd `migrate`.
    #[serde(default)]
    pub version: u32,
    /// 0 = automatikus
    pub memory_mb: u32,
    pub gc: GcMode,
    pub after_launch: AfterLaunch,
    pub auto_join: bool,
    pub high_priority: bool,
    pub prefer_dgpu: bool,
    pub fullscreen: bool,
    /// 0 = a játék alapértelmezése
    pub window_width: u32,
    pub window_height: u32,
    /// Üres = beépített, kezelt Java
    pub java_path: String,
    pub extra_jvm_args: String,
    /// Kikapcsolt opcionális modok (Modrinth slug)
    pub disabled_mods: Vec<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: SETTINGS_VERSION,
            memory_mb: 0,
            gc: GcMode::Auto,
            after_launch: AfterLaunch::Minimize,
            // Alapból a Lunarya főmenü fogad; a szerver a Többjátékos listában van.
            auto_join: false,
            high_priority: true,
            prefer_dgpu: true,
            fullscreen: false,
            window_width: 0,
            window_height: 0,
            java_path: String::new(),
            extra_jvm_args: String::new(),
            disabled_mods: Vec::new(),
        }
    }
}

impl Settings {
    fn path() -> std::path::PathBuf {
        paths::get().launcher.join("settings.json")
    }

    pub fn load() -> Self {
        let mut s: Self = std::fs::read(Self::path())
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        if s.migrate() {
            if let Err(e) = s.save() {
                log::warn!("A beállítások nem menthetők: {e:#}");
            }
        }
        s
    }

    /// Régebbi beállításfájlok frissítése. Igaz, ha változott valami.
    fn migrate(&mut self) -> bool {
        if self.version >= SETTINGS_VERSION {
            return false;
        }
        if self.version < 1 {
            // 1.0: az automatikus csatlakozás helyett a saját főmenü az alapértelmezett.
            self.auto_join = false;
        }
        self.version = SETTINGS_VERSION;
        true
    }

    pub fn save(&self) -> Result<()> {
        util::write_atomic(&Self::path(), &serde_json::to_vec_pretty(self)?)
    }

    pub fn effective_memory_mb(&self) -> u32 {
        if self.memory_mb == 0 {
            recommended_memory_mb()
        } else {
            self.memory_mb
        }
    }
}

/// A gép teljes fizikai memóriája MB-ban.
pub fn total_memory_mb() -> u64 {
    static TOTAL: OnceLock<u64> = OnceLock::new();
    *TOTAL.get_or_init(|| {
        let mut sys = sysinfo::System::new();
        sys.refresh_memory();
        (sys.total_memory() / (1024 * 1024)).max(1024)
    })
}

/// Ajánlott RAM a modolt (Sodium + FerriteCore) klienshez. Több RAM nem
/// gyorsít, csak hosszabb GC-szüneteket okozhat.
pub fn recommended_memory_mb() -> u32 {
    let total = total_memory_mb();
    if total >= 14_000 {
        6144
    } else if total >= 7_000 {
        4096
    } else if total >= 5_000 {
        3072
    } else {
        2048
    }
}

pub fn cpu_threads() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_files_are_migrated() {
        let mut s: Settings = serde_json::from_str(r#"{"auto_join": true, "memory_mb": 4096}"#).unwrap();
        assert_eq!(s.version, 0);
        assert!(s.migrate());
        assert!(!s.auto_join);
        assert_eq!(s.memory_mb, 4096);
        assert!(!s.migrate());
        let mut fresh = Settings::default();
        assert!(!fresh.migrate());
    }
}

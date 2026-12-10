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

/// A launcher színsémája.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ThemeMode {
    System,
    Dark,
    Light,
}

/// Modern (lekerekített, üveges) vagy Blokkos (szögletes, Minecraft-szerű) kinézet.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum UiStyle {
    Modern,
    Blocky,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Corners {
    Square,
    Subtle,
    Default,
    Round,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum FontChoice {
    /// Inter + Sora (mint a Központban)
    Lunarya,
    SegoeUi,
    Bahnschrift,
    Mono,
}

/// Saját téma: minden szín állítható (RGB).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct CustomTheme {
    pub name: String,
    pub background: [u8; 3],
    pub surface: [u8; 3],
    pub cards: [u8; 3],
    pub controls: [u8; 3],
    pub text: [u8; 3],
    pub secondary_text: [u8; 3],
    pub accent: [u8; 3],
    pub border: [u8; 3],
    /// A szegélyek erőssége (0–100%).
    pub border_opacity: u8,
}

impl Default for CustomTheme {
    fn default() -> Self {
        Self {
            name: "Saját téma".into(),
            background: [14, 12, 29],
            surface: [20, 17, 42],
            cards: [26, 22, 52],
            controls: [35, 30, 68],
            text: [236, 234, 255],
            secondary_text: [165, 160, 212],
            accent: [123, 108, 255],
            border: [255, 255, 255],
            border_opacity: 8,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Appearance {
    pub mode: ThemeMode,
    pub style: UiStyle,
    /// Egyéni kiemelőszín; üres = a téma sajátja.
    pub accent: Option<[u8; 3]>,
    pub custom_enabled: bool,
    pub custom: CustomTheme,
    pub corners: Corners,
    pub font: FontChoice,
    pub animations: bool,
    /// A kezdőlap háttérképe finoman követi az egeret.
    pub parallax: bool,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            mode: ThemeMode::Dark,
            style: UiStyle::Modern,
            accent: None,
            custom_enabled: false,
            custom: CustomTheme::default(),
            corners: Corners::Default,
            font: FontChoice::Lunarya,
            animations: true,
            parallax: true,
        }
    }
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
    /// A launcher kinézete (téma, kiemelőszín, sarkok, betűtípus).
    pub appearance: Appearance,
    /// A launcher teljes méretben indul.
    pub start_maximized: bool,
    /// Indításkor a launcher a játék élő naplójára vált.
    pub open_log_on_launch: bool,
    /// Rövid értesítés-buborékok a launcher tetején.
    pub notifications: bool,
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
            appearance: Appearance::default(),
            start_maximized: false,
            open_log_on_launch: false,
            notifications: true,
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

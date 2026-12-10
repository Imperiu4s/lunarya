//! Saját példányok: mindegyiknek külön játékmappája van (`instances/<id>/`),
//! saját Minecraft-verziója és betöltője (Vanilla vagy Fabric).
//! A beépített Lunarya példány nem ide tartozik: az a `paths.instance` mappát használja.

use crate::{paths, util};
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const FILE: &str = "lunarya-instance.json";
/// A Modrinthről telepített tartalom (projekt → fájl) – a függőségek ellenőrzéséhez.
const CONTENT_INDEX: &str = ".lunarya-content.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Loader {
    #[default]
    Vanilla,
    Fabric,
}

impl Loader {
    pub fn label(self) -> &'static str {
        match self {
            Loader::Vanilla => "Vanilla",
            Loader::Fabric => "Fabric",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Modpack {
    pub project_id: String,
    pub version_id: String,
    pub title: String,
    pub version: String,
    #[serde(default)]
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Instance {
    #[serde(skip)]
    pub id: String,
    pub name: String,
    pub mc_version: String,
    #[serde(default)]
    pub loader: Loader,
    /// A Fabric Loader verziója (az első indításkor rögzül).
    #[serde(default)]
    pub loader_version: Option<String>,
    #[serde(default)]
    pub created: i64,
    #[serde(default)]
    pub last_played: i64,
    #[serde(default)]
    pub play_secs: i64,
    /// Saját memória (MB); `None` = a launcher beállítása.
    #[serde(default)]
    pub memory_mb: Option<u32>,
    #[serde(default)]
    pub modpack: Option<Modpack>,
}

pub fn root() -> PathBuf {
    paths::get().root.join("instances")
}

impl Instance {
    pub fn dir(&self) -> PathBuf {
        root().join(&self.id)
    }

    pub fn save(&self) -> Result<()> {
        let dir = self.dir();
        std::fs::create_dir_all(&dir)?;
        util::write_atomic(&dir.join(FILE), &serde_json::to_vec_pretty(self)?)
    }

    fn load(dir: &Path) -> Option<Self> {
        let mut i: Instance = serde_json::from_slice(&std::fs::read(dir.join(FILE)).ok()?).ok()?;
        i.id = dir.file_name()?.to_string_lossy().into_owned();
        Some(i)
    }
}

/// Az összes saját példány; a legutóbb játszott elöl.
pub fn list() -> Vec<Instance> {
    let mut out: Vec<Instance> = std::fs::read_dir(root())
        .map(|rd| rd.flatten().filter_map(|e| Instance::load(&e.path())).collect())
        .unwrap_or_default();
    out.sort_by(|a, b| b.last_played.cmp(&a.last_played).then(b.created.cmp(&a.created)));
    out
}

pub fn get(id: &str) -> Option<Instance> {
    valid_id(id).then(|| Instance::load(&root().join(id))).flatten()
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Fájl- és URL-barát azonosító a névből ("Saját túlélő 2" → "sajat-tulelo-2").
pub fn slugify(name: &str) -> String {
    let mut out = String::new();
    for c in name.to_lowercase().chars() {
        let c = match c {
            'á' => 'a',
            'é' => 'e',
            'í' => 'i',
            'ó' | 'ö' | 'ő' => 'o',
            'ú' | 'ü' | 'ű' => 'u',
            c => c,
        };
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let out = out.trim_end_matches('-').chars().take(40).collect::<String>();
    if out.is_empty() {
        "peldany".into()
    } else {
        out
    }
}

fn unique_id(name: &str) -> String {
    let base = slugify(name);
    let mut id = base.clone();
    let mut n = 2;
    while root().join(&id).exists() || id == "lunarya" {
        id = format!("{base}-{n}");
        n += 1;
    }
    id
}

pub fn create(name: &str, mc_version: &str, loader: Loader) -> Result<Instance> {
    let name = name.trim();
    if name.is_empty() {
        bail!("Adj nevet a példánynak.");
    }
    if mc_version.is_empty() {
        bail!("Válassz Minecraft-verziót.");
    }
    let inst = Instance {
        id: unique_id(name),
        name: name.to_string(),
        mc_version: mc_version.to_string(),
        loader,
        loader_version: None,
        created: crate::stats::now_unix(),
        last_played: 0,
        play_secs: 0,
        memory_mb: None,
        modpack: None,
    };
    for sub in ["mods", "resourcepacks", "shaderpacks", "saves", "screenshots"] {
        if sub == "mods" && loader == Loader::Vanilla {
            continue;
        }
        std::fs::create_dir_all(inst.dir().join(sub))?;
    }
    inst.save()?;
    Ok(inst)
}

/// Egy példány másolata (világokkal, modokkal együtt).
pub fn duplicate(id: &str) -> Result<Instance> {
    let src = get(id).context("A példány nem található.")?;
    let mut copy = src.clone();
    copy.name = format!("{} (másolat)", src.name);
    copy.id = unique_id(&copy.name);
    copy.created = crate::stats::now_unix();
    copy.last_played = 0;
    copy.play_secs = 0;
    copy_dir(&src.dir(), &copy.dir())?;
    copy.save()?;
    Ok(copy)
}

fn copy_dir(from: &Path, to: &Path) -> Result<()> {
    std::fs::create_dir_all(to)?;
    for e in std::fs::read_dir(from)?.flatten() {
        let ft = e.file_type()?;
        let dest = to.join(e.file_name());
        if ft.is_dir() {
            copy_dir(&e.path(), &dest)?;
        } else if ft.is_file() {
            std::fs::copy(e.path(), dest)?;
        }
    }
    Ok(())
}

/// A példány mappájának végleges törlése.
pub fn delete(id: &str) -> Result<()> {
    if !valid_id(id) {
        bail!("Érvénytelen példány.");
    }
    let dir = root().join(id);
    if !dir.join(FILE).exists() {
        bail!("A példány nem található.");
    }
    std::fs::remove_dir_all(&dir).with_context(|| format!("Nem törölhető: {}", dir.display()))
}

/// A játék befejezése után: utolsó játék ideje és az összes játékidő.
pub fn record_play(id: &str, start: i64, end: i64) {
    if let Some(mut i) = get(id) {
        i.last_played = end;
        i.play_secs += (end - start).max(0);
        let _ = i.save();
    }
}

// ── Telepített Modrinth-tartalom nyilvántartása ──────────────────────

pub fn content_index(game_dir: &Path) -> BTreeMap<String, String> {
    std::fs::read(game_dir.join(CONTENT_INDEX))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

pub fn remember_content(game_dir: &Path, project_id: &str, file: &str) {
    let mut idx = content_index(game_dir);
    idx.insert(project_id.to_string(), file.to_string());
    if let Ok(bytes) = serde_json::to_vec_pretty(&idx) {
        let _ = util::write_atomic(&game_dir.join(CONTENT_INDEX), &bytes);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs() {
        assert_eq!(slugify("Saját túlélő 2"), "sajat-tulelo-2");
        assert_eq!(slugify("  !!  "), "peldany");
        assert_eq!(slugify("Fabric 1.21.4 — Teszt"), "fabric-1-21-4-teszt");
    }

    #[test]
    fn ids() {
        assert!(valid_id("abc-1_2"));
        assert!(!valid_id("../x"));
        assert!(!valid_id(""));
    }
}

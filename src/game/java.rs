//! A Mojang által terjesztett, a verzióhoz illő Java futtatókörnyezet kezelése.

use crate::net::{self, Cache, Download};
use crate::{paths, util};
use anyhow::{Context, Result};
use serde::Deserialize;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

const ALL_RUNTIMES: &str = "https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json";
const MARKER: &str = ".lunarya-ok";

type AllRuntimes = HashMap<String, HashMap<String, Vec<RuntimeEntry>>>;

#[derive(Deserialize)]
struct RuntimeEntry {
    manifest: RemoteFile,
    version: RuntimeVersion,
}

#[derive(Deserialize)]
struct RuntimeVersion {
    name: String,
}

#[derive(Deserialize, Clone)]
struct RemoteFile {
    sha1: String,
    size: u64,
    url: String,
}

#[derive(Deserialize)]
struct RuntimeManifest {
    files: BTreeMap<String, RuntimeFile>,
}

#[derive(Deserialize)]
struct RuntimeFile {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    executable: bool,
    #[serde(default)]
    downloads: Option<RuntimeDownloads>,
}

#[derive(Deserialize)]
struct RuntimeDownloads {
    raw: RemoteFile,
}

pub struct RuntimePlan {
    pub dir: PathBuf,
    pub files: Vec<Download>,
    executables: Vec<PathBuf>,
    version: String,
}

fn platform_key() -> &'static str {
    let arm = cfg!(target_arch = "aarch64");
    if cfg!(windows) {
        if arm {
            "windows-arm64"
        } else if cfg!(target_arch = "x86") {
            "windows-x86"
        } else {
            "windows-x64"
        }
    } else if cfg!(target_os = "macos") {
        if arm {
            "mac-os-arm64"
        } else {
            "mac-os"
        }
    } else if cfg!(target_arch = "x86") {
        "linux-i386"
    } else {
        "linux"
    }
}

pub fn java_exe(dir: &Path) -> PathBuf {
    if cfg!(windows) {
        // javaw: nincs konzolablak
        dir.join("bin").join("javaw.exe")
    } else if cfg!(target_os = "macos") {
        util::join_rel(dir, "jre.bundle/Contents/Home/bin/java")
    } else {
        dir.join("bin").join("java")
    }
}

/// Összeállítja a runtime letöltési listáját. Ha a runtime már telepítve van
/// (és nem kértünk ellenőrzést), hálózati kérés nélkül visszatér.
pub async fn plan(component: &str, force: bool) -> Result<RuntimePlan> {
    let dir = paths::get().runtime.join(component);
    if !force && dir.join(MARKER).exists() && java_exe(&dir).exists() {
        return Ok(RuntimePlan {
            dir,
            files: Vec::new(),
            executables: Vec::new(),
            version: String::new(),
        });
    }

    let root = &paths::get().runtime;
    let all: AllRuntimes = net::cached_json(
        ALL_RUNTIMES,
        &root.join("all.json"),
        None,
        Cache::PreferNetwork,
        false,
    )
    .await?;
    let platform = platform_key();
    let entry = all
        .get(platform)
        .and_then(|m| m.get(component))
        .and_then(|v| v.first())
        .with_context(|| format!("Nincs '{component}' Java ehhez a platformhoz ({platform})"))?;
    log::info!(
        "Java runtime: {component} {} ({} bájt manifest)",
        entry.version.name,
        entry.manifest.size
    );

    let manifest: RuntimeManifest = net::cached_json(
        &entry.manifest.url,
        &root.join(format!("{component}.manifest.json")),
        Some(&entry.manifest.sha1),
        Cache::PreferLocal,
        force,
    )
    .await?;

    let mut files = Vec::new();
    let mut executables = Vec::new();
    for (rel, f) in &manifest.files {
        if f.kind != "file" {
            continue;
        }
        let Some(dl) = &f.downloads else { continue };
        let path = util::join_rel(&dir, rel);
        if f.executable {
            executables.push(path.clone());
        }
        files.push(Download {
            url: dl.raw.url.clone(),
            path,
            sha1: Some(dl.raw.sha1.clone()),
            size: Some(dl.raw.size),
        });
    }
    Ok(RuntimePlan {
        dir,
        files,
        executables,
        version: entry.version.name.clone(),
    })
}

/// Letöltés után: futtathatóvá tétel (Unix) és "kész" jelölő.
pub fn finalize(plan: &RuntimePlan) -> Result<()> {
    if plan.files.is_empty() {
        return Ok(());
    }
    #[cfg(unix)]
    for exe in &plan.executables {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(exe, std::fs::Permissions::from_mode(0o755));
    }
    #[cfg(not(unix))]
    let _ = &plan.executables;
    util::write_atomic(&plan.dir.join(MARKER), plan.version.as_bytes())
}

use super::manifest::{VersionJson, VersionManifest};
use crate::net::{self, Cache};
use crate::paths;
use anyhow::{Context, Result};

pub const MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

pub async fn manifest() -> Result<VersionManifest> {
    let path = paths::get().versions.join("version_manifest_v2.json");
    net::cached_json(MANIFEST_URL, &path, None, Cache::PreferNetwork, false).await
}

/// A vanilla verzió-JSON. Kiadott verziók nem változnak, így ha megvan
/// helyben, hálózat nélkül betöltjük.
pub async fn vanilla_json(id: &str, force: bool) -> Result<VersionJson> {
    let path = paths::get().versions.join(id).join(format!("{id}.json"));
    if !force {
        if let Some(v) = std::fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
        {
            return Ok(v);
        }
    }
    let m = manifest().await?;
    let entry = m
        .versions
        .iter()
        .find(|v| v.id == id)
        .with_context(|| format!("Ismeretlen Minecraft verzió: {id}"))?;
    net::cached_json(
        &entry.url,
        &path,
        entry.sha1.as_deref(),
        Cache::PreferLocal,
        force,
    )
    .await
}

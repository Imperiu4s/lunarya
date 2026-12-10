//! Fabric Loader profil a meta.fabricmc.net API-ból.

use super::manifest::VersionJson;
use crate::net::{self, Cache};
use crate::paths;
use anyhow::Result;
use serde::Deserialize;

const META: &str = "https://meta.fabricmc.net/v2";

#[derive(Deserialize)]
struct LoaderEntry {
    loader: LoaderInfo,
}

#[derive(Deserialize)]
struct LoaderInfo {
    version: String,
    #[serde(default)]
    stable: bool,
}

/// A legfrissebb (lehetőleg stabil) Fabric Loader az adott verzióhoz,
/// vagy None, ha a Fabric még nem támogatja.
pub async fn latest_loader(mc: &str) -> Result<Option<String>> {
    let list: Vec<LoaderEntry> = match net::get_json(&format!("{META}/versions/loader/{mc}")).await
    {
        Ok(l) => l,
        Err(e) if net::is_not_found(&e) => return Ok(None),
        Err(e)
            if e.downcast_ref::<net::HttpStatus>()
                .is_some_and(|s| s.0 == 400) =>
        {
            return Ok(None)
        }
        Err(e) => return Err(e),
    };
    Ok(list
        .iter()
        .find(|e| e.loader.stable)
        .or(list.first())
        .map(|e| e.loader.version.clone()))
}

pub fn profile_id(mc: &str, loader: &str) -> String {
    format!("fabric-loader-{loader}-{mc}")
}

pub async fn profile(mc: &str, loader: &str, force: bool) -> Result<VersionJson> {
    let id = profile_id(mc, loader);
    let path = paths::get().versions.join(&id).join(format!("{id}.json"));
    let url = format!("{META}/versions/loader/{mc}/{loader}/profile/json");
    net::cached_json(&url, &path, None, Cache::PreferLocal, force).await
}

#[derive(Deserialize)]
struct GameEntry {
    version: String,
}

/// A Fabric által támogatott Minecraft-verziók.
pub async fn game_versions() -> Result<Vec<String>> {
    let list: Vec<GameEntry> = net::get_json(&format!("{META}/versions/game")).await?;
    Ok(list.into_iter().map(|g| g.version).collect())
}

use super::manifest::AssetIndexRef;
use crate::net::{self, Cache, Download};
use crate::paths;
use anyhow::Result;
use serde::Deserialize;
use std::collections::HashMap;

const RESOURCES: &str = "https://resources.download.minecraft.net";

#[derive(Deserialize)]
pub struct AssetIndex {
    pub objects: HashMap<String, AssetObject>,
}

#[derive(Deserialize)]
pub struct AssetObject {
    pub hash: String,
    pub size: u64,
}

pub async fn index(r: &AssetIndexRef, force: bool) -> Result<AssetIndex> {
    let path = paths::get()
        .assets
        .join("indexes")
        .join(format!("{}.json", r.id));
    net::cached_json(&r.url, &path, Some(&r.sha1), Cache::PreferLocal, force).await
}

pub fn downloads(index: &AssetIndex) -> Vec<Download> {
    let objects = paths::get().assets.join("objects");
    index
        .objects
        .values()
        .filter(|o| o.hash.len() > 2)
        .map(|o| {
            let prefix = &o.hash[..2];
            Download {
                url: format!("{RESOURCES}/{prefix}/{}", o.hash),
                path: objects.join(prefix).join(&o.hash),
                sha1: Some(o.hash.clone()),
                size: Some(o.size),
            }
        })
        .collect()
}

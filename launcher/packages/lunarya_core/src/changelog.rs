use crate::{LauncherError, LauncherResult};
use lunarya_common::paths;
use lunarya_net::RequestClient;
use lunarya_net::{EtagPolicy, fetch_cached};

const CHANGELOG_URL: &str =
    "https://github.com/Imperiu4s/lunarya/releases/latest/download/changelog.json";

#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
pub struct ChangelogEntry {
    pub version: String,
    pub body: String,
}

#[tracing::instrument(level = "debug", skip(net))]
pub async fn fetch_changelog(net: &RequestClient) -> LauncherResult<Vec<ChangelogEntry>> {
    let cache_path = paths::caches_dir()?.join("changelog.json");

    let fetched = fetch_cached(net, CHANGELOG_URL, &cache_path, EtagPolicy::CommitNow)
        .await?
        .ok_or_else(|| LauncherError::InvalidSettingsProfile {
            reason: "changelog is unavailable and not cached".to_string(),
        })?;

    Ok(fetched.json()?)
}

//! A Lunarya Központ-modja (Központ-fiók a játékban, skinek, Discord-állapot,
//! ablakikon) a launcherbe építve. A kliens felülete és moduljai (főmenü,
//! Jobb Shift menü) a „Modules” csomagból jönnek (OneConfig- és PolyPlus-fork).
//! A `client-mod/build.py` készíti; csak azokba a példányokba kerül, amelyek
//! verziójára készült

use std::path::Path;

use lunarya_auth::MinecraftAccount;
use lunarya_common::constants::{
    LUNARYA_CLIENT_MC_VERSION, LUNARYA_SERVER_ADDRESS, LUNARYA_SERVER_HOST, LUNARYA_SERVER_NAME,
};
use lunarya_common::domain::GameLoader;

pub const FILE_NAME: &str = "lunarya-client.jar";
static JAR: &[u8] = include_bytes!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../../assets/lunarya-client.jar"
));

/// Ebbe a példányba kerül-e a kliensmod (Fabric, a mod Minecraft-verziója)
#[must_use]
pub fn applies(loader: GameLoader, mc_version: &str) -> bool {
    loader == GameLoader::Fabric && mc_version == LUNARYA_CLIENT_MC_VERSION
}

/// Kiírja a modot a példány mods mappájába, ha hiányzik vagy eltér a beépítettől
pub async fn sync(mods_dir: &Path) -> std::io::Result<()> {
    let path = mods_dir.join(FILE_NAME);
    if tokio::fs::read(&path).await.is_ok_and(|bytes| bytes == JAR) {
        return Ok(());
    }
    tokio::fs::create_dir_all(mods_dir).await?;
    let tmp = mods_dir.join(format!("{FILE_NAME}.tmp"));
    tokio::fs::write(&tmp, JAR).await?;
    tokio::fs::rename(&tmp, &path).await?;
    tracing::info!(size_kb = JAR.len() / 1024, "installed the Lunarya client mod");
    Ok(())
}

/// A kliensmod innen tudja a szerver és a Központ címét
#[must_use]
pub fn jvm_properties() -> Vec<String> {
    let center = lunarya_auth::kozpont_url();
    let center_host = center
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .split('/')
        .next()
        .unwrap_or_default()
        .split(':')
        .next()
        .unwrap_or_default()
        .to_string();
    let mut props = vec![
        format!("-Dlunarya.server={LUNARYA_SERVER_ADDRESS}"),
        format!("-Dlunarya.serverName={LUNARYA_SERVER_NAME}"),
        format!("-Dlunarya.version={}", env!("CARGO_PKG_VERSION")),
        format!("-Dlunarya.center={center}"),
        format!("-Dlunarya.authHosts={LUNARYA_SERVER_HOST},{center_host}"),
    ];
    let discord = lunarya_common::constants::DISCORD_CLIENT_ID;
    if !discord.is_empty() {
        props.push(format!("-Dlunarya.discordApp={discord}"));
    }
    props
}

/// A Központ-token csak a Lunarya kliensnek jár, környezeti változóban (nem a parancssorban)
#[must_use]
pub fn session_token(account: &MinecraftAccount) -> Option<&str> {
    (account.is_kozpont() && !account.signed_out && !account.access_token.is_empty())
        .then_some(account.access_token.as_str())
}

/// A játék parancssorába kerülő token: a Központ-tokent nem tesszük ki oda
#[must_use]
pub fn game_access_token(account: &MinecraftAccount) -> &str {
    if account.is_kozpont() {
        "0"
    } else {
        &account.access_token
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_jar_is_a_fabric_mod() {
        let has = |needle: &[u8]| JAR.windows(needle.len()).any(|w| w == needle);
        assert!(JAR.starts_with(b"PK"));
        assert!(has(b"fabric.mod.json"));
        assert!(has(b"hu/lunarya/client/LunaryaClient.class"));
    }

    #[test]
    fn only_the_matching_fabric_version_gets_the_mod() {
        assert!(applies(GameLoader::Fabric, LUNARYA_CLIENT_MC_VERSION));
        assert!(!applies(GameLoader::Fabric, "1.21.11"));
        assert!(!applies(GameLoader::Vanilla, LUNARYA_CLIENT_MC_VERSION));
    }

    #[test]
    fn passes_the_server_and_center() {
        let props = jvm_properties();
        assert!(props.iter().any(|p| p == "-Dlunarya.server=node.solaryn.hu:25590"));
        assert!(
            props
                .iter()
                .any(|p| p == "-Dlunarya.authHosts=node.solaryn.hu,kozpont.lunarya.hu")
        );
    }
}

//! A szerver arculata és a kliens tartalma (lunarya.toml).

use serde::Deserialize;
use std::sync::OnceLock;
use std::time::Duration;

pub const EMBEDDED_TOML: &str = include_str!("../lunarya.toml");

/// A launcher és a Lunarya kliens készítői.
pub const AUTHORS: &str = "Imperiu4s és Noemi";

#[derive(Debug, Clone, Deserialize)]
pub struct Branding {
    pub server: ServerCfg,
    pub game: GameCfg,
    #[serde(default)]
    pub remote: RemoteCfg,
    #[serde(default)]
    pub center: CenterCfg,
    #[serde(default)]
    pub discord: DiscordCfg,
    #[serde(default)]
    pub news: Vec<NewsItem>,
    #[serde(default, rename = "mod")]
    pub mods: Vec<ModEntry>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ServerCfg {
    pub name: String,
    pub address: String,
    #[serde(default = "default_port")]
    pub port: u16,
}

fn default_port() -> u16 {
    25565
}

impl ServerCfg {
    /// Igaz, ha valódi szervercím van megadva (nem a helyőrző).
    pub fn is_configured(&self) -> bool {
        let a = self.address.trim();
        !a.is_empty() && !a.ends_with(".example")
    }

    /// Ahogy a játékos látja (alapértelmezett portnál port nélkül).
    pub fn display_address(&self) -> String {
        if self.port == 25565 {
            self.address.trim().to_string()
        } else {
            format!("{}:{}", self.address.trim(), self.port)
        }
    }

    pub fn join_address(&self) -> String {
        format!("{}:{}", self.address.trim(), self.port)
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct GameCfg {
    #[serde(default = "auto")]
    pub minecraft_version: String,
    #[serde(default = "auto")]
    pub fabric_loader: String,
    /// "auto" esetén ennél újabb verziót nem választ (a szerver felső határa).
    #[serde(default)]
    pub max_version: String,
}

fn auto() -> String {
    "auto".into()
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct RemoteCfg {
    #[serde(default)]
    pub config_url: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CenterCfg {
    #[serde(default = "default_center")]
    pub url: String,
}

impl Default for CenterCfg {
    fn default() -> Self {
        Self { url: default_center() }
    }
}

fn default_center() -> String {
    "https://kozpont.lunarya.hu".into()
}

impl CenterCfg {
    /// A Központ címe (a LUNARYA_CENTER környezeti változó felülírja – helyi teszteléshez).
    pub fn base(&self) -> String {
        std::env::var("LUNARYA_CENTER")
            .ok()
            .filter(|v| v.starts_with("http"))
            .unwrap_or_else(|| self.url.trim().to_string())
            .trim_end_matches('/')
            .to_string()
    }

    /// A Központ gépneve (pl. "kozpont.lunarya.hu").
    pub fn host(&self) -> String {
        let b = self.base();
        let rest = b.split("://").nth(1).unwrap_or(&b);
        rest.split(['/', ':']).next().unwrap_or("").to_string()
    }

    pub fn page(&self, path: &str) -> String {
        format!("{}{path}", self.base())
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct DiscordCfg {
    #[serde(default)]
    pub app_id: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NewsItem {
    pub title: String,
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub body: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ModEntry {
    pub slug: String,
    pub name: String,
    #[serde(default)]
    pub info: String,
    #[serde(default)]
    pub required: bool,
}

pub fn embedded() -> &'static Branding {
    static B: OnceLock<Branding> = OnceLock::new();
    B.get_or_init(|| toml::from_str(EMBEDDED_TOML).expect("a beépített lunarya.toml hibás"))
}

/// A ténylegesen használt konfiguráció: ha van távoli URL, onnan
/// (gyorsítótárazva), különben a beépített.
pub async fn load_effective() -> Branding {
    let base = embedded().clone();
    let url = base.remote.config_url.trim().to_string();
    if url.is_empty() {
        return base;
    }
    let cache = crate::paths::get().launcher.join("remote-config.toml");
    match tokio::time::timeout(Duration::from_secs(5), crate::net::get_text(&url)).await {
        Ok(Ok(text)) => match toml::from_str::<Branding>(&text) {
            Ok(b) => {
                let _ = crate::util::write_atomic(&cache, text.as_bytes());
                return b;
            }
            Err(e) => log::warn!("A távoli konfiguráció hibás: {e}"),
        },
        Ok(Err(e)) => log::warn!("A távoli konfiguráció nem tölthető le: {e:#}"),
        Err(_) => log::warn!("A távoli konfiguráció letöltése túllépte az időkorlátot"),
    }
    if let Ok(text) = std::fs::read_to_string(&cache) {
        if let Ok(b) = toml::from_str(&text) {
            return b;
        }
    }
    base
}

#[cfg(test)]
mod tests {
    #[test]
    fn embedded_config_parses() {
        let b = super::embedded();
        assert!(!b.mods.is_empty());
        assert!(b.mods.iter().any(|m| m.slug == "sodium" && m.required));
        assert!(b.center.url.starts_with("https://"));
    }
}

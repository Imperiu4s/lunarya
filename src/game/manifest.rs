//! A Mojang verzió-JSON formátuma és a szabálykiértékelés.

use serde::Deserialize;
use std::collections::HashMap;

#[derive(Debug, Clone, Deserialize)]
pub struct VersionManifest {
    pub versions: Vec<ManifestEntry>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ManifestEntry {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub url: String,
    #[serde(default)]
    pub sha1: Option<String>,
    #[serde(default, rename = "releaseTime")]
    pub release_time: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionJson {
    pub id: String,
    #[serde(default)]
    pub inherits_from: Option<String>,
    #[serde(default)]
    pub main_class: Option<String>,
    #[serde(default)]
    pub arguments: Option<Arguments>,
    #[serde(default)]
    pub minecraft_arguments: Option<String>,
    #[serde(default)]
    pub libraries: Vec<Library>,
    #[serde(default)]
    pub asset_index: Option<AssetIndexRef>,
    #[serde(default)]
    pub downloads: Option<VersionDownloads>,
    #[serde(default)]
    pub java_version: Option<JavaVersion>,
    #[serde(default)]
    pub logging: Option<Logging>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Arguments {
    #[serde(default)]
    pub game: Vec<Argument>,
    #[serde(default)]
    pub jvm: Vec<Argument>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
pub enum Argument {
    Plain(String),
    Conditional {
        #[serde(default)]
        rules: Vec<Rule>,
        value: ArgValue,
    },
}

impl Argument {
    pub fn values(&self) -> Vec<&str> {
        let v = match self {
            Argument::Plain(s) => return vec![s.as_str()],
            Argument::Conditional { value, .. } => value,
        };
        match v {
            ArgValue::One(s) => vec![s.as_str()],
            ArgValue::Many(list) => list.iter().map(String::as_str).collect(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
pub enum ArgValue {
    One(String),
    Many(Vec<String>),
}

#[derive(Debug, Clone, Deserialize)]
pub struct Rule {
    pub action: RuleAction,
    #[serde(default)]
    pub os: Option<OsRule>,
    #[serde(default)]
    pub features: Option<HashMap<String, bool>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RuleAction {
    Allow,
    Disallow,
}

#[derive(Debug, Clone, Deserialize)]
pub struct OsRule {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub arch: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Library {
    pub name: String,
    #[serde(default)]
    pub downloads: Option<LibraryDownloads>,
    /// Maven tároló (Fabric könyvtáraknál)
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub sha1: Option<String>,
    #[serde(default)]
    pub size: Option<u64>,
    #[serde(default)]
    pub natives: Option<HashMap<String, String>>,
    #[serde(default)]
    pub rules: Option<Vec<Rule>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LibraryDownloads {
    #[serde(default)]
    pub artifact: Option<Artifact>,
    #[serde(default)]
    pub classifiers: Option<HashMap<String, Artifact>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Artifact {
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default)]
    pub sha1: Option<String>,
    #[serde(default)]
    pub size: Option<u64>,
    #[serde(default)]
    pub url: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AssetIndexRef {
    pub id: String,
    pub sha1: String,
    pub url: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct VersionDownloads {
    pub client: Artifact,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaVersion {
    pub component: String,
    pub major_version: u32,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Logging {
    #[serde(default)]
    pub client: Option<LoggingClient>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LoggingClient {
    pub argument: String,
    pub file: LoggingFile,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LoggingFile {
    pub id: String,
    pub sha1: String,
    pub size: u64,
    pub url: String,
}

/// Indítási "képességek", amikre a verzió-JSON szabályai hivatkoznak.
#[derive(Debug, Default, Clone, Copy)]
pub struct Features {
    pub custom_resolution: bool,
    pub quick_play_multiplayer: bool,
}

impl Features {
    fn get(&self, key: &str) -> bool {
        match key {
            "has_custom_resolution" => self.custom_resolution,
            "is_quick_play_multiplayer" => self.quick_play_multiplayer,
            _ => false,
        }
    }
}

pub fn os_name() -> &'static str {
    if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn os_arch() -> &'static str {
    if cfg!(target_arch = "x86") {
        "x86"
    } else if cfg!(target_arch = "x86_64") {
        "x86_64"
    } else if cfg!(target_arch = "aarch64") {
        "arm64"
    } else {
        "unknown"
    }
}

/// Az LWJGL natív csomagjának jelölése az aktuális platformon.
pub fn native_classifier() -> &'static str {
    let arm = cfg!(target_arch = "aarch64");
    if cfg!(windows) {
        if arm {
            "natives-windows-arm64"
        } else if cfg!(target_arch = "x86") {
            "natives-windows-x86"
        } else {
            "natives-windows"
        }
    } else if cfg!(target_os = "macos") {
        if arm {
            "natives-macos-arm64"
        } else {
            "natives-macos"
        }
    } else if arm {
        "natives-linux-aarch64"
    } else {
        "natives-linux"
    }
}

impl Rule {
    fn matches(&self, f: &Features) -> bool {
        if let Some(os) = &self.os {
            if os.name.as_deref().is_some_and(|n| n != os_name()) {
                return false;
            }
            if os.arch.as_deref().is_some_and(|a| a != os_arch()) {
                return false;
            }
        }
        if let Some(feats) = &self.features {
            if feats.iter().any(|(k, v)| f.get(k) != *v) {
                return false;
            }
        }
        true
    }
}

pub fn rules_allow(rules: &[Rule], f: &Features) -> bool {
    if rules.is_empty() {
        return true;
    }
    let mut allowed = false;
    for r in rules {
        if r.matches(f) {
            allowed = r.action == RuleAction::Allow;
        }
    }
    allowed
}

/// group:artifact:version[:classifier][@ext]
#[derive(Debug, Clone)]
pub struct MavenCoord {
    pub group: String,
    pub artifact: String,
    pub version: String,
    pub classifier: Option<String>,
    pub ext: String,
}

impl MavenCoord {
    pub fn parse(s: &str) -> Option<Self> {
        let (main, ext) = match s.split_once('@') {
            Some((m, e)) => (m, e.to_string()),
            None => (s, "jar".to_string()),
        };
        let parts: Vec<&str> = main.split(':').collect();
        if parts.len() < 3 {
            return None;
        }
        Some(Self {
            group: parts[0].to_string(),
            artifact: parts[1].to_string(),
            version: parts[2].to_string(),
            classifier: parts.get(3).map(|c| c.to_string()),
            ext,
        })
    }

    pub fn path(&self) -> String {
        let mut file = format!("{}-{}", self.artifact, self.version);
        if let Some(c) = &self.classifier {
            file.push('-');
            file.push_str(c);
        }
        format!(
            "{}/{}/{}/{}.{}",
            self.group.replace('.', "/"),
            self.artifact,
            self.version,
            file,
            self.ext
        )
    }

    /// Verziófüggetlen kulcs a duplikátumok kiszűréséhez.
    pub fn key(&self) -> String {
        format!(
            "{}:{}:{}",
            self.group,
            self.artifact,
            self.classifier.as_deref().unwrap_or("")
        )
    }
}

/// Egy öröklő profil (pl. Fabric) összefésülése a szülő (vanilla) verzióval.
pub fn merge(child: VersionJson, parent: VersionJson) -> VersionJson {
    let mut out = parent;
    out.id = child.id;
    out.inherits_from = None;
    if child.main_class.is_some() {
        out.main_class = child.main_class;
    }
    if let Some(ca) = child.arguments {
        match out.arguments.as_mut() {
            Some(pa) => {
                pa.game.extend(ca.game);
                pa.jvm.extend(ca.jvm);
            }
            None => out.arguments = Some(ca),
        }
    }
    if child.minecraft_arguments.is_some() {
        out.minecraft_arguments = child.minecraft_arguments;
    }
    // A gyerek könyvtárai előre kerülnek: ütközésnél az ő verziójuk nyer.
    let mut libs = child.libraries;
    libs.append(&mut out.libraries);
    out.libraries = libs;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maven_paths() {
        let c = MavenCoord::parse("org.lwjgl:lwjgl:3.3.3:natives-windows").unwrap();
        assert_eq!(
            c.path(),
            "org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-windows.jar"
        );
        let c = MavenCoord::parse("net.fabricmc:fabric-loader:0.16.9").unwrap();
        assert_eq!(
            c.path(),
            "net/fabricmc/fabric-loader/0.16.9/fabric-loader-0.16.9.jar"
        );
    }

    #[test]
    fn rules() {
        let json = r#"[{"action":"allow"},{"action":"disallow","os":{"name":"osx"}}]"#;
        let rules: Vec<Rule> = serde_json::from_str(json).unwrap();
        assert_eq!(
            rules_allow(&rules, &Features::default()),
            os_name() != "osx"
        );
        let json = r#"[{"action":"allow","features":{"has_custom_resolution":true}}]"#;
        let rules: Vec<Rule> = serde_json::from_str(json).unwrap();
        assert!(!rules_allow(&rules, &Features::default()));
        assert!(rules_allow(
            &rules,
            &Features {
                custom_resolution: true,
                ..Default::default()
            }
        ));
    }
}

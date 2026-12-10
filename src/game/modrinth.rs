//! Optimalizáló modok feloldása a Modrinth API-n keresztül.

use crate::net;
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::{HashSet, VecDeque};

const API: &str = "https://api.modrinth.com/v2";

#[derive(Debug, Clone, Deserialize)]
pub struct MrVersion {
    pub project_id: String,
    pub name: String,
    pub version_number: String,
    pub version_type: String,
    #[serde(default)]
    pub date_published: String,
    #[serde(default)]
    pub game_versions: Vec<String>,
    #[serde(default)]
    pub files: Vec<MrFile>,
    #[serde(default)]
    pub dependencies: Vec<MrDependency>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MrFile {
    pub url: String,
    pub filename: String,
    #[serde(default)]
    pub primary: bool,
    pub size: u64,
    pub hashes: MrHashes,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MrHashes {
    pub sha1: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MrDependency {
    #[serde(default)]
    pub project_id: Option<String>,
    pub dependency_type: String,
}

/// Egy letöltendő, feloldott modfájl.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModFile {
    pub project_id: String,
    pub slug: String,
    pub name: String,
    pub version: String,
    pub filename: String,
    pub url: String,
    pub sha1: String,
    pub size: u64,
}

#[derive(Debug, Clone)]
pub struct ModSpec {
    pub slug: String,
    pub name: String,
    pub required: bool,
}

/// Egy projekt Fabric-kiadásai (legújabb elöl), opcionálisan egy MC verzióra szűrve.
pub async fn versions(project: &str, mc: Option<&str>) -> Result<Vec<MrVersion>> {
    let mut params = vec![("loaders", r#"["fabric"]"#.to_string())];
    if let Some(mc) = mc {
        params.push(("game_versions", format!(r#"["{mc}"]"#)));
    }
    let url =
        reqwest::Url::parse_with_params(&format!("{API}/project/{project}/version"), &params)?;
    let mut list: Vec<MrVersion> = match net::get_json(url.as_str()).await {
        Ok(l) => l,
        Err(e) if net::is_not_found(&e) => return Ok(Vec::new()),
        Err(e) => return Err(e),
    };
    list.sort_by(|a, b| b.date_published.cmp(&a.date_published));
    Ok(list)
}

/// Stabil kiadás előnyben, aztán béta, végül alfa.
fn pick(list: &[MrVersion]) -> Option<&MrVersion> {
    ["release", "beta", "alpha"]
        .iter()
        .find_map(|kind| list.iter().find(|v| v.version_type == *kind))
}

struct Resolver {
    out: Vec<ModFile>,
    seen: HashSet<String>,
    queue: VecDeque<String>,
}

impl Resolver {
    fn add(&mut self, v: &MrVersion, slug: &str, name: &str) {
        if !self.seen.insert(v.project_id.clone()) {
            return;
        }
        let Some(file) = v
            .files
            .iter()
            .find(|f| f.primary)
            .or_else(|| v.files.first())
        else {
            log::warn!("{name}: a kiadásban nincs letölthető fájl");
            return;
        };
        self.out.push(ModFile {
            project_id: v.project_id.clone(),
            slug: slug.to_string(),
            name: name.to_string(),
            version: v.version_number.clone(),
            filename: file.filename.clone(),
            url: file.url.clone(),
            sha1: file.hashes.sha1.clone(),
            size: file.size,
        });
        for d in &v.dependencies {
            if d.dependency_type == "required" {
                if let Some(pid) = &d.project_id {
                    if !self.seen.contains(pid) {
                        self.queue.push_back(pid.clone());
                    }
                }
            }
        }
    }
}

/// A kívánt modok + kötelező függőségeik legfrissebb, kompatibilis kiadásai.
pub async fn resolve(mc: &str, specs: &[ModSpec]) -> Result<Vec<ModFile>> {
    let results =
        futures_util::future::join_all(specs.iter().map(|s| versions(&s.slug, Some(mc)))).await;
    let mut r = Resolver {
        out: Vec::new(),
        seen: HashSet::new(),
        queue: VecDeque::new(),
    };

    for (spec, res) in specs.iter().zip(results) {
        let list = match res {
            Ok(l) => l,
            Err(e) if !spec.required => {
                log::warn!("{} kihagyva: {e:#}", spec.name);
                continue;
            }
            Err(e) => return Err(e.context(format!("{} lekérése sikertelen", spec.name))),
        };
        match pick(&list) {
            Some(v) => r.add(v, &spec.slug, &spec.name),
            None if spec.required => {
                bail!(
                    "A(z) {} mod még nem elérhető a Minecraft {mc} verzióhoz.",
                    spec.name
                )
            }
            None => log::info!("{} nem elérhető a {mc} verzióhoz – kihagyva", spec.name),
        }
    }

    while let Some(pid) = r.queue.pop_front() {
        if r.seen.contains(&pid) {
            continue;
        }
        let list = versions(&pid, Some(mc))
            .await
            .with_context(|| format!("Függőség lekérése sikertelen: {pid}"))?;
        match pick(&list) {
            Some(v) => {
                let name = project_title(&pid).await.unwrap_or_else(|| v.name.clone());
                r.add(v, &pid, &name)
            }
            None => log::warn!("A(z) {pid} függőség nem elérhető a {mc} verzióhoz"),
        }
    }
    Ok(r.out)
}

#[derive(Deserialize)]
struct MrProject {
    title: String,
}

/// Egy (függőségként behúzott) projekt olvasható neve.
async fn project_title(id: &str) -> Option<String> {
    net::get_json::<MrProject>(&format!("{API}/project/{id}"))
        .await
        .ok()
        .map(|p| p.title)
}

//! Optimalizáló modok feloldása a Modrinth API-n keresztül.

use crate::net;
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::{HashSet, VecDeque};

const API: &str = "https://api.modrinth.com/v2";

#[derive(Debug, Clone, Deserialize)]
pub struct MrVersion {
    #[serde(default)]
    pub id: String,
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
    #[serde(default)]
    icon_url: Option<String>,
}

/// Egy (függőségként behúzott) projekt olvasható neve.
async fn project_title(id: &str) -> Option<String> {
    net::get_json::<MrProject>(&format!("{API}/project/{id}"))
        .await
        .ok()
        .map(|p| p.title)
}

/// Egy projekt címe és ikonja (a parancssori modcsomag-telepítéshez).
pub async fn project_info(id: &str) -> Option<(String, Option<String>)> {
    net::get_json::<MrProject>(&format!("{API}/project/{id}"))
        .await
        .ok()
        .map(|p| (p.title, p.icon_url))
}

// ── Tartalomböngésző (Böngészés oldal) ───────────────────────────────

/// A böngészhető tartalomtípusok.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ContentKind {
    Mod,
    ResourcePack,
    Shader,
    DataPack,
    Modpack,
}

impl ContentKind {
    pub const ALL: [ContentKind; 5] = [
        ContentKind::Mod,
        ContentKind::ResourcePack,
        ContentKind::Shader,
        ContentKind::DataPack,
        ContentKind::Modpack,
    ];

    pub fn project_type(self) -> &'static str {
        match self {
            ContentKind::Mod => "mod",
            ContentKind::ResourcePack => "resourcepack",
            ContentKind::Shader => "shader",
            ContentKind::DataPack => "datapack",
            ContentKind::Modpack => "modpack",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            ContentKind::Mod => "Modok",
            ContentKind::ResourcePack => "Textúracsomagok",
            ContentKind::Shader => "Shaderek",
            ContentKind::DataPack => "Adatcsomagok",
            ContentKind::Modpack => "Modcsomagok",
        }
    }

    /// A játékmappán belüli célmappa.
    pub fn folder(self) -> &'static str {
        match self {
            ContentKind::Mod => "mods",
            ContentKind::ResourcePack => "resourcepacks",
            ContentKind::Shader => "shaderpacks",
            ContentKind::DataPack => "datapacks",
            ContentKind::Modpack => "modpacks",
        }
    }

    /// A Modrinth „loader” szűrője a letöltéshez.
    fn loaders(self) -> Option<&'static str> {
        match self {
            ContentKind::Mod | ContentKind::Modpack => Some(r#"["fabric"]"#),
            ContentKind::ResourcePack => Some(r#"["minecraft"]"#),
            ContentKind::Shader => Some(r#"["iris","optifine","canvas"]"#),
            ContentKind::DataPack => Some(r#"["datapack"]"#),
        }
    }

    /// A Modrinth kategóriái típusonként (a bal oldali listához).
    pub fn categories(self) -> &'static [(&'static str, &'static str)] {
        match self {
            ContentKind::Mod | ContentKind::Modpack | ContentKind::DataPack => &[
                ("adventure", "Kaland"),
                ("decoration", "Dekoráció"),
                ("economy", "Gazdaság"),
                ("equipment", "Felszerelés"),
                ("food", "Étel"),
                ("game-mechanics", "Játékmenet"),
                ("library", "Könyvtár"),
                ("magic", "Mágia"),
                ("management", "Kezelés"),
                ("minigame", "Minijáték"),
                ("mobs", "Élőlények"),
                ("optimization", "Optimalizálás"),
                ("social", "Közösségi"),
                ("storage", "Tárolás"),
                ("technology", "Technológia"),
                ("transportation", "Közlekedés"),
                ("utility", "Hasznos"),
                ("worldgen", "Világgenerálás"),
            ],
            ContentKind::ResourcePack => &[
                ("16x", "16×"),
                ("32x", "32×"),
                ("64x", "64×"),
                ("128x", "128×"),
                ("audio", "Hangok"),
                ("blocks", "Blokkok"),
                ("combat", "Harc"),
                ("cursed", "Furcsa"),
                ("decoration", "Dekoráció"),
                ("entities", "Entitások"),
                ("fonts", "Betűk"),
                ("gui", "Felület"),
                ("items", "Tárgyak"),
                ("realistic", "Valósághű"),
                ("simplistic", "Egyszerű"),
                ("themed", "Tematikus"),
                ("tweaks", "Finomhangolás"),
                ("vanilla-like", "Vanilla-szerű"),
            ],
            ContentKind::Shader => &[
                ("cartoon", "Rajzfilmes"),
                ("cursed", "Furcsa"),
                ("fantasy", "Fantasy"),
                ("realistic", "Valósághű"),
                ("semi-realistic", "Félig valósághű"),
                ("vanilla-like", "Vanilla-szerű"),
                ("atmosphere", "Légkör"),
                ("bloom", "Ragyogás"),
                ("colored-lighting", "Színes fények"),
                ("foliage", "Növényzet"),
                ("path-tracing", "Útkövetés"),
                ("pbr", "PBR"),
                ("reflections", "Tükröződés"),
                ("shadows", "Árnyékok"),
                ("high", "Erős gépre"),
                ("medium", "Közepes gépre"),
                ("low", "Gyenge gépre"),
                ("potato", "Nagyon gyenge gépre"),
            ],
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SortBy {
    Relevance,
    Downloads,
    Follows,
    Newest,
    Updated,
}

impl SortBy {
    pub const ALL: [SortBy; 5] = [SortBy::Relevance, SortBy::Downloads, SortBy::Follows, SortBy::Newest, SortBy::Updated];

    fn index(self) -> &'static str {
        match self {
            SortBy::Relevance => "relevance",
            SortBy::Downloads => "downloads",
            SortBy::Follows => "follows",
            SortBy::Newest => "newest",
            SortBy::Updated => "updated",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            SortBy::Relevance => "Relevancia",
            SortBy::Downloads => "Letöltések",
            SortBy::Follows => "Követők",
            SortBy::Newest => "Legújabb",
            SortBy::Updated => "Frissítve",
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Hit {
    pub project_id: String,
    pub slug: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub downloads: u64,
    #[serde(default)]
    pub follows: u64,
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default)]
    pub categories: Vec<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct SearchResult {
    #[serde(default)]
    pub hits: Vec<Hit>,
    #[serde(default)]
    pub total_hits: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Query {
    pub text: String,
    pub kind: ContentKind,
    pub category: Option<String>,
    pub mc: String,
    pub sort: SortBy,
    pub page: u32,
}

pub const PAGE_SIZE: u32 = 20;

pub async fn search(q: &Query) -> Result<SearchResult> {
    let mut facets = vec![format!(r#"["project_type:{}"]"#, q.kind.project_type())];
    if !q.mc.is_empty() {
        facets.push(format!(r#"["versions:{}"]"#, q.mc));
    }
    if matches!(q.kind, ContentKind::Mod | ContentKind::Modpack) {
        facets.push(r#"["categories:fabric"]"#.to_string());
    }
    if let Some(c) = &q.category {
        facets.push(format!(r#"["categories:{c}"]"#));
    }
    let params = [
        ("query", q.text.trim().to_string()),
        ("facets", format!("[{}]", facets.join(","))),
        ("index", q.sort.index().to_string()),
        ("offset", (q.page * PAGE_SIZE).to_string()),
        ("limit", PAGE_SIZE.to_string()),
    ];
    let url = reqwest::Url::parse_with_params(&format!("{API}/search"), &params)?;
    net::get_json(url.as_str()).await
}

/// Egy projekt legfrissebb, a verzióhoz illő fájlja (a kötelező függőségeivel együtt modoknál).
pub async fn install(project_id: &str, kind: ContentKind, mc: &str, game_dir: &std::path::Path) -> Result<Vec<String>> {
    let mut params = vec![("game_versions", format!(r#"["{mc}"]"#))];
    if let Some(l) = kind.loaders() {
        params.push(("loaders", l.to_string()));
    }
    let url = reqwest::Url::parse_with_params(&format!("{API}/project/{project_id}/version"), &params)?;
    let mut list: Vec<MrVersion> = net::get_json(url.as_str()).await?;
    list.sort_by(|a, b| b.date_published.cmp(&a.date_published));
    let Some(v) = pick(&list) else {
        bail!("Ehhez a Minecraft-verzióhoz ({mc}) nincs kiadása.");
    };
    let dir = game_dir.join(kind.folder());
    std::fs::create_dir_all(&dir)?;
    let mut installed = Vec::new();
    let mut todo = vec![v.clone()];
    let mut seen = HashSet::new();
    while let Some(v) = todo.pop() {
        if !seen.insert(v.project_id.clone()) {
            continue;
        }
        let Some(file) = v.files.iter().find(|f| f.primary).or_else(|| v.files.first()) else {
            continue;
        };
        let name = sanitize_filename(&file.filename);
        let dest = dir.join(&name);
        if !dest.exists() {
            let bytes = net::fetch(&file.url).await?;
            if !crate::util::sha1_hex(&bytes).eq_ignore_ascii_case(&file.hashes.sha1) {
                bail!("Hibás ellenőrzőösszeg: {name}");
            }
            crate::util::write_atomic(&dest, &bytes)?;
        }
        super::instances::remember_content(game_dir, &v.project_id, &name);
        installed.push(name);
        if kind == ContentKind::Mod {
            for d in &v.dependencies {
                let Some(pid) = &d.project_id else { continue };
                if d.dependency_type != "required" || seen.contains(pid) {
                    continue;
                }
                // Az alap modokat (Fabric API stb.) a launcher már telepíti.
                if let Ok(deps) = versions(pid, Some(mc)).await {
                    if let Some(dv) = pick(&deps) {
                        if !already_present(game_dir, &dv.project_id) {
                            todo.push(dv.clone());
                        }
                    }
                }
            }
        }
    }
    Ok(installed)
}

/// Megvan-e már a példányban: a Lunarya alapmodjai (Fabric API stb.) vagy korábban telepítve.
fn already_present(game_dir: &std::path::Path, project_id: &str) -> bool {
    let builtin = game_dir == crate::paths::get().instance.as_path()
        && super::install::InstallState::load().is_some_and(|st| st.mods.iter().any(|m| m.project_id == project_id));
    builtin
        || super::instances::content_index(game_dir)
            .get(project_id)
            .is_some_and(|f| game_dir.join("mods").join(f).exists())
}

fn sanitize_filename(name: &str) -> String {
    name.chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect::<String>()
        .trim_start_matches('.')
        .to_string()
}

/// "1,2 M", "45,3 E", "812".
pub fn short_count(n: u64) -> String {
    if n >= 1_000_000 {
        format!("{:.1} M", n as f64 / 1e6).replace('.', ",")
    } else if n >= 1_000 {
        format!("{:.1} E", n as f64 / 1e3).replace('.', ",")
    } else {
        n.to_string()
    }
}

// ── Modcsomagok (.mrpack) ─────────────────────────────────────────────

#[derive(Deserialize)]
struct PackIndex {
    #[serde(default)]
    name: String,
    #[serde(default)]
    files: Vec<PackFile>,
    #[serde(default)]
    dependencies: std::collections::HashMap<String, String>,
}

#[derive(Deserialize)]
struct PackFile {
    path: String,
    #[serde(default)]
    hashes: std::collections::HashMap<String, String>,
    #[serde(default)]
    env: Option<std::collections::HashMap<String, String>>,
    #[serde(default)]
    downloads: Vec<String>,
    #[serde(default, rename = "fileSize")]
    file_size: Option<u64>,
}

/// Biztonságos relatív útvonal a csomagból (nincs `..`, meghajtó vagy abszolút út).
fn safe_relative(path: &str) -> Option<std::path::PathBuf> {
    let p = std::path::Path::new(path);
    if path.is_empty() || p.is_absolute() || path.contains(':') {
        return None;
    }
    p.components()
        .all(|c| matches!(c, std::path::Component::Normal(_)))
        .then(|| p.to_path_buf())
}

/// Egy Modrinth-modcsomag telepítése új saját példányként.
pub async fn install_modpack(
    project_id: &str,
    title: &str,
    icon_url: Option<String>,
    p: &crate::progress::Progress,
) -> Result<super::instances::Instance> {
    use super::instances::Modpack;
    p.stage("Modcsomag keresése...");
    let url = reqwest::Url::parse_with_params(
        &format!("{API}/project/{project_id}/version"),
        &[("loaders", r#"["fabric"]"#)],
    )?;
    let mut list: Vec<MrVersion> = net::get_json(url.as_str()).await?;
    list.sort_by(|a, b| b.date_published.cmp(&a.date_published));
    let v = pick(&list).context("Ennek a modcsomagnak nincs Fabric-kiadása.")?.clone();
    let file = v
        .files
        .iter()
        .find(|f| f.primary)
        .or_else(|| v.files.first())
        .context("A kiadásban nincs fájl.")?
        .clone();
    p.stage(format!("{title} letöltése..."));
    let bytes = net::fetch(&file.url).await?;
    if !crate::util::sha1_hex(&bytes).eq_ignore_ascii_case(&file.hashes.sha1) {
        bail!("Hibás ellenőrzőösszeg: {}", file.filename);
    }
    let pack = Modpack {
        project_id: project_id.to_string(),
        version_id: v.id.clone(),
        title: title.to_string(),
        version: v.version_number.clone(),
        icon_url,
    };
    install_mrpack(bytes, Some(title), Some(pack), p).await
}

/// Egy .mrpack fájl telepítése új példányként (letöltött vagy helyi fájlból).
pub async fn install_mrpack(
    bytes: Vec<u8>,
    title: Option<&str>,
    pack: Option<super::instances::Modpack>,
    p: &crate::progress::Progress,
) -> Result<super::instances::Instance> {
    use super::instances::{self, Loader};
    p.stage("Modcsomag beolvasása...");
    let bytes = std::sync::Arc::new(bytes);
    let b2 = bytes.clone();
    let index: PackIndex = tokio::task::spawn_blocking(move || -> Result<PackIndex> {
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(b2.as_slice()))?;
        let f = zip.by_name("modrinth.index.json").context("Hibás modcsomag (nincs index).")?;
        Ok(serde_json::from_reader(f)?)
    })
    .await??;

    let mc = index.dependencies.get("minecraft").context("A modcsomag nem adja meg a Minecraft-verziót.")?.clone();
    for other in ["forge", "neoforge", "quilt-loader"] {
        if index.dependencies.contains_key(other) {
            bail!("Ez a modcsomag {other} betöltőt kér; a launcher a Fabricet és a Vanillát támogatja.");
        }
    }
    let fabric = index.dependencies.get("fabric-loader").cloned();
    let name = title.map(str::to_string).filter(|t| !t.trim().is_empty()).unwrap_or_else(|| {
        if index.name.trim().is_empty() { "Modcsomag".to_string() } else { index.name.trim().to_string() }
    });
    let mut inst = instances::create(&name, &mc, if fabric.is_some() { Loader::Fabric } else { Loader::Vanilla })?;
    inst.loader_version = fabric;
    inst.modpack = pack;
    inst.save()?;
    let dir = inst.dir();

    let result: Result<()> = async {
        let mut downloads = Vec::new();
        for f in &index.files {
            if f.env.as_ref().and_then(|e| e.get("client")).is_some_and(|c| c == "unsupported") {
                continue;
            }
            let rel = safe_relative(&f.path).with_context(|| format!("Gyanús útvonal a csomagban: {}", f.path))?;
            let url = f.downloads.first().with_context(|| format!("Nincs letöltési cím: {}", f.path))?;
            downloads.push(crate::net::Download {
                url: url.clone(),
                path: dir.join(rel),
                sha1: f.hashes.get("sha1").cloned(),
                size: f.file_size,
            });
        }
        p.stage(format!("Modok letöltése ({} fájl)...", downloads.len()));
        net::download_all(downloads, false, p).await?;
        p.stage("Beállítások kicsomagolása...");
        let d2 = dir.clone();
        tokio::task::spawn_blocking(move || -> Result<()> {
            let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes.as_slice()))?;
            for i in 0..zip.len() {
                let mut f = zip.by_index(i)?;
                let Some(name) = f.enclosed_name() else { continue };
                let rel = ["overrides", "client-overrides"].iter().find_map(|pre| name.strip_prefix(pre).ok().map(|r| r.to_path_buf()));
                let Some(rel) = rel.filter(|r| !r.as_os_str().is_empty()) else { continue };
                let out = d2.join(rel);
                if f.is_dir() {
                    std::fs::create_dir_all(&out)?;
                } else {
                    if let Some(parent) = out.parent() {
                        std::fs::create_dir_all(parent)?;
                    }
                    let mut w = std::fs::File::create(&out)?;
                    std::io::copy(&mut f, &mut w)?;
                }
            }
            Ok(())
        })
        .await??;
        Ok(())
    }
    .await;
    if let Err(e) = result {
        let _ = instances::delete(&inst.id);
        return Err(e);
    }
    Ok(inst)
}

#[cfg(test)]
mod pack_tests {
    use super::safe_relative;

    #[test]
    fn relative_paths() {
        assert!(safe_relative("mods/a.jar").is_some());
        assert!(safe_relative("../a.jar").is_none());
        assert!(safe_relative("C:/x").is_none());
        assert!(safe_relative("/etc/x").is_none());
        assert!(safe_relative("mods/../../x").is_none());
    }
}

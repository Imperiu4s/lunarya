//! A teljes telepítés/frissítés vezérlése: verzió, Fabric, könyvtárak,
//! assetek, Java és modok – egyetlen párhuzamos letöltésben.

use super::manifest::{self, Features, MavenCoord, VersionJson};
use super::modrinth::{self, ModFile, ModSpec};
use super::instances::{Instance, Loader};
use super::{assets, client_mod, fabric, instance, java, versions};
use crate::branding::Branding;
use crate::net::{self, Download};
use crate::progress::Progress;
use crate::settings::Settings;
use crate::{paths, util};
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::io::BufReader;
use std::path::{Path, PathBuf};

/// Ennyi ideig használjuk a legutóbb feloldott verziót/modlistát hálózati
/// ellenőrzés nélkül (gyors indítás).
const PLAN_TTL_SECS: u64 = 6 * 3600;

/// A feloldott telepítési terv (melyik MC, melyik Fabric, mely modfájlok).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallState {
    pub mc_version: String,
    pub fabric_loader: String,
    pub mods: Vec<ModFile>,
    pub resolved_at: u64,
    pub config_key: String,
}

impl InstallState {
    fn path() -> PathBuf {
        paths::get().launcher.join("install-state.json")
    }

    pub fn load() -> Option<Self> {
        std::fs::read(Self::path())
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
    }

    fn save(&self) -> Result<()> {
        util::write_atomic(&Self::path(), &serde_json::to_vec_pretty(self)?)
    }
}

/// Minden, ami az indításhoz kell.
pub struct Prepared {
    pub version: VersionJson,
    pub mc_version: String,
    pub java: PathBuf,
    pub java_major: u32,
    pub classpath: Vec<PathBuf>,
    pub natives_dir: PathBuf,
    pub asset_index_id: String,
    pub logging_arg: Option<String>,
    /// A játék mappája (`--gameDir`).
    pub game_dir: PathBuf,
    /// Saját példány (nem a Lunarya kliens): nincs kliensmod, nincs Központ-token.
    pub custom: bool,
}

pub fn wanted_mods(b: &Branding, s: &Settings) -> Vec<ModSpec> {
    b.mods
        .iter()
        .filter(|m| m.required || !s.disabled_mods.contains(&m.slug))
        .map(|m| ModSpec {
            slug: m.slug.clone(),
            name: m.name.clone(),
            required: m.required,
        })
        .collect()
}

fn config_key(b: &Branding, specs: &[ModSpec]) -> String {
    let mut slugs: Vec<&str> = specs.iter().map(|s| s.slug.as_str()).collect();
    slugs.sort_unstable();
    format!(
        "{}<{}|{}|{}",
        b.game.minecraft_version,
        b.game.max_version,
        b.game.fabric_loader,
        slugs.join(",")
    )
}

/// Verzió + loader + modlista feloldása (gyorsítótárazva).
pub async fn resolve_plan(
    b: &Branding,
    s: &Settings,
    force: bool,
    p: &Progress,
) -> Result<InstallState> {
    let specs = wanted_mods(b, s);
    let key = config_key(b, &specs);
    let cached = InstallState::load();
    if let Some(c) = &cached {
        let fresh = util::now_secs().saturating_sub(c.resolved_at) < PLAN_TTL_SECS;
        if !force && fresh && c.config_key == key {
            log::info!(
                "Gyorsítótárazott terv: Minecraft {} + Fabric {}",
                c.mc_version,
                c.fabric_loader
            );
            return Ok(c.clone());
        }
    }
    p.stage("Frissítések keresése...");
    match resolve_fresh(b, &specs, key).await {
        Ok(st) => {
            st.save()?;
            Ok(st)
        }
        Err(e) => match cached {
            Some(c) => {
                log::warn!("A frissítés nem sikerült, az előző telepítést használom: {e:#}");
                Ok(c)
            }
            None => Err(e),
        },
    }
}

async fn resolve_fresh(b: &Branding, specs: &[ModSpec], key: String) -> Result<InstallState> {
    let manifest = versions::manifest().await?;
    let wanted = b.game.minecraft_version.trim();
    let mc = if wanted.eq_ignore_ascii_case("auto") {
        let required: Vec<ModSpec> = specs.iter().filter(|s| s.required).cloned().collect();
        auto_mc_version(&manifest, &required, b.game.max_version.trim()).await?
    } else {
        if !manifest.versions.iter().any(|v| v.id == wanted) {
            bail!("Ismeretlen Minecraft verzió a lunarya.toml-ban: {wanted}");
        }
        wanted.to_string()
    };
    let loader = match b.game.fabric_loader.trim() {
        l if l.eq_ignore_ascii_case("auto") || l.is_empty() => fabric::latest_loader(&mc)
            .await?
            .with_context(|| format!("A Fabric még nem támogatja a Minecraft {mc} verziót"))?,
        l => l.to_string(),
    };
    let mods = modrinth::resolve(&mc, specs).await?;
    log::info!(
        "Terv: Minecraft {mc}, Fabric {loader}, modok: {}",
        mods.iter()
            .map(|m| format!("{} {}", m.name, m.version))
            .collect::<Vec<_>>()
            .join(", ")
    );
    Ok(InstallState {
        mc_version: mc,
        fabric_loader: loader,
        mods,
        resolved_at: util::now_secs(),
        config_key: key,
    })
}

/// "auto": a legújabb Minecraft kiadás, amit a Fabric, a Sodium és az összes
/// kötelező mod már támogat – de legfeljebb `max` (amit a szerver még fogad).
async fn auto_mc_version(
    manifest: &manifest::VersionManifest,
    required: &[ModSpec],
    max: &str,
) -> Result<String> {
    let sodium = modrinth::versions("sodium", None).await?;
    let supported: HashSet<&str> = sodium
        .iter()
        .filter(|v| v.version_type != "alpha")
        .flat_map(|v| v.game_versions.iter().map(String::as_str))
        .collect();
    // A manifest a legújabbal kezdődik: a felső határ előtti verziókat átugorjuk.
    let capped = !max.is_empty() && manifest.versions.iter().any(|e| e.id == max);
    let candidates: Vec<&str> = manifest
        .versions
        .iter()
        .skip_while(|e| capped && e.id != max)
        .filter(|e| e.kind == "release" && supported.contains(e.id.as_str()))
        .map(|e| e.id.as_str())
        .take(4)
        .collect();
    for mc in candidates {
        if fabric::latest_loader(mc).await?.is_none() {
            continue;
        }
        let checks = futures_util::future::join_all(
            required
                .iter()
                .map(|s| modrinth::versions(&s.slug, Some(mc))),
        )
        .await;
        if checks.iter().all(|r| matches!(r, Ok(l) if !l.is_empty())) {
            log::info!("Automatikusan választott verzió: {mc}");
            return Ok(mc.to_string());
        }
    }
    bail!("Nem találtam olyan Minecraft verziót, amit a Fabric és a Sodium is támogat.")
}

struct LibSet {
    downloads: Vec<Download>,
    classpath: Vec<PathBuf>,
    native_jars: Vec<PathBuf>,
}

fn collect_libraries(v: &VersionJson) -> LibSet {
    let libs_dir = &paths::get().libraries;
    let feats = Features::default();
    let mut set = LibSet {
        downloads: Vec::new(),
        classpath: Vec::new(),
        native_jars: Vec::new(),
    };
    let mut seen = HashSet::new();

    for lib in &v.libraries {
        if let Some(rules) = &lib.rules {
            if !manifest::rules_allow(rules, &feats) {
                continue;
            }
        }
        let Some(coord) = MavenCoord::parse(&lib.name) else {
            log::warn!("Érvénytelen könyvtárnév: {}", lib.name);
            continue;
        };
        let native_jar = coord
            .classifier
            .as_deref()
            .is_some_and(|c| c.starts_with("natives-"));
        // Csak a saját architektúránk natív csomagja kell.
        if native_jar && coord.classifier.as_deref() != Some(manifest::native_classifier()) {
            continue;
        }
        if !seen.insert(coord.key()) {
            continue;
        }

        match &lib.downloads {
            Some(d) => {
                if let Some(a) = &d.artifact {
                    let path =
                        util::join_rel(libs_dir, &a.path.clone().unwrap_or_else(|| coord.path()));
                    if !a.url.is_empty() {
                        set.downloads.push(Download {
                            url: a.url.clone(),
                            path: path.clone(),
                            sha1: a.sha1.clone(),
                            size: a.size,
                        });
                    }
                    if native_jar {
                        set.native_jars.push(path.clone());
                    }
                    set.classpath.push(path);
                }
                // Régi stílusú natívok (1.18 előtt)
                if let (Some(natives), Some(classifiers)) = (&lib.natives, &d.classifiers) {
                    if let Some(cls) = natives.get(manifest::os_name()) {
                        let cls = cls.replace(
                            "${arch}",
                            if cfg!(target_pointer_width = "64") {
                                "64"
                            } else {
                                "32"
                            },
                        );
                        if let Some(a) = classifiers.get(&cls) {
                            let mut c = coord.clone();
                            c.classifier = Some(cls);
                            let path = util::join_rel(
                                libs_dir,
                                &a.path.clone().unwrap_or_else(|| c.path()),
                            );
                            set.downloads.push(Download {
                                url: a.url.clone(),
                                path: path.clone(),
                                sha1: a.sha1.clone(),
                                size: a.size,
                            });
                            set.native_jars.push(path);
                        }
                    }
                }
            }
            None => {
                // Maven-stílusú bejegyzés (Fabric)
                let base = lib
                    .url
                    .as_deref()
                    .unwrap_or("https://libraries.minecraft.net/");
                let rel = coord.path();
                let path = util::join_rel(libs_dir, &rel);
                set.downloads.push(Download {
                    url: format!("{}/{}", base.trim_end_matches('/'), rel),
                    path: path.clone(),
                    sha1: lib.sha1.clone(),
                    size: lib.size,
                });
                set.classpath.push(path);
            }
        }
    }
    set
}

/// A natív könyvtárak (.dll/.so/.dylib) kicsomagolása egy lapos mappába,
/// hogy az LWJGL közvetlenül onnan töltse be őket.
fn extract_natives(jars: &[PathBuf], dir: &Path) -> Result<()> {
    std::fs::create_dir_all(dir)?;
    for jar in jars {
        let file = std::fs::File::open(jar)
            .with_context(|| format!("Hiányzó natív csomag: {}", jar.display()))?;
        let mut zip = zip::ZipArchive::new(BufReader::new(file))?;
        for i in 0..zip.len() {
            let mut entry = zip.by_index(i)?;
            if entry.is_dir() || entry.name().starts_with("META-INF") {
                continue;
            }
            let name = entry.name().to_string();
            let Some(file_name) = Path::new(&name).file_name() else {
                continue;
            };
            let lower = file_name.to_string_lossy().to_lowercase();
            if ![".dll", ".so", ".dylib", ".jnilib"]
                .iter()
                .any(|ext| lower.ends_with(ext))
            {
                continue;
            }
            let out = dir.join(file_name);
            if std::fs::metadata(&out).is_ok_and(|m| m.len() == entry.size()) {
                continue;
            }
            let mut f = std::fs::File::create(&out)?;
            std::io::copy(&mut entry, &mut f)?;
        }
    }
    Ok(())
}

/// Törli a korábban általunk telepített, de már nem kellő modfájlokat.
/// A játékos saját modjaihoz nem nyúl.
fn cleanup_mods(plan: &InstallState) -> Result<()> {
    let p = paths::get();
    let managed = p.launcher.join("managed-mods.json");
    let previous: Vec<String> = std::fs::read(&managed)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    let current: Vec<String> = plan.mods.iter().map(|m| m.filename.clone()).collect();
    let keep: HashSet<&str> = current.iter().map(String::as_str).collect();
    let mods_dir = p.instance.join("mods");
    for old in previous.iter().filter(|f| !keep.contains(f.as_str())) {
        // Biztonsági okból csak egyszerű fájlneveket törlünk.
        if old.contains(['/', '\\']) || old.contains("..") {
            continue;
        }
        if std::fs::remove_file(mods_dir.join(old)).is_ok() {
            log::info!("Régi mod eltávolítva: {old}");
        }
    }
    util::write_atomic(&managed, &serde_json::to_vec_pretty(&current)?)
}

/// Mindent letölt/ellenőriz és visszaadja az indításhoz szükséges adatokat.
/// `verify` = teljes SHA1 ellenőrzés és friss verziókeresés ("javítás").
pub async fn prepare(b: &Branding, s: &Settings, verify: bool, p: &Progress) -> Result<Prepared> {
    let paths = paths::get();
    p.stage("Verzió ellenőrzése...");
    let plan = resolve_plan(b, s, verify, p).await?;
    let mods_dir = paths.instance.join("mods");
    let mods = plan
        .mods
        .iter()
        .map(|m| Download {
            url: m.url.clone(),
            path: mods_dir.join(&m.filename),
            sha1: Some(m.sha1.clone()),
            size: Some(m.size),
        })
        .collect();
    let prep = prepare_game(
        &plan.mc_version,
        Some(&plan.fabric_loader),
        s,
        verify,
        p,
        mods,
        &paths.instance,
    )
    .await?;
    cleanup_mods(&plan)?;
    client_mod::sync(&mods_dir)?;
    instance::setup(b)?;
    Ok(prep)
}

/// Egy saját példány előkészítése (a saját verziójával és betöltőjével).
pub async fn prepare_custom(
    inst: &mut Instance,
    s: &Settings,
    verify: bool,
    p: &Progress,
) -> Result<Prepared> {
    let loader = match inst.loader {
        Loader::Vanilla => None,
        Loader::Fabric => {
            if inst.loader_version.is_none() {
                p.stage("Fabric Loader keresése...");
                let v = fabric::latest_loader(&inst.mc_version)
                    .await?
                    .with_context(|| format!("A Fabric nem támogatja ezt a verziót: {}", inst.mc_version))?;
                inst.loader_version = Some(v);
                inst.save()?;
            }
            inst.loader_version.clone()
        }
    };
    let mut prep = prepare_game(&inst.mc_version, loader.as_deref(), s, verify, p, Vec::new(), &inst.dir()).await?;
    prep.custom = true;
    Ok(prep)
}

/// A közös rész: vanilla (és Fabric) profil, könyvtárak, assetek, Java, plusz `extra` letöltések.
async fn prepare_game(
    mc: &str,
    fabric_loader: Option<&str>,
    s: &Settings,
    verify: bool,
    p: &Progress,
    extra: Vec<Download>,
    game_dir: &Path,
) -> Result<Prepared> {
    let paths = paths::get();
    p.stage(format!("Minecraft {mc} előkészítése..."));
    let vanilla = versions::vanilla_json(mc, verify).await?;
    let fabric_profile = match fabric_loader {
        Some(l) => Some(fabric::profile(mc, l, verify).await?),
        None => None,
    };
    let java_component = vanilla
        .java_version
        .as_ref()
        .map(|j| j.component.clone())
        .unwrap_or_else(|| "jre-legacy".into());
    let java_major = vanilla
        .java_version
        .as_ref()
        .map(|j| j.major_version)
        .unwrap_or(8);
    let custom_java = s.java_path.trim();
    let asset_ref = vanilla
        .asset_index
        .clone()
        .context("A verzióból hiányzik az asset index")?;

    let (asset_index, runtime) = tokio::try_join!(assets::index(&asset_ref, verify), async {
        if custom_java.is_empty() {
            java::plan(&java_component, verify).await.map(Some)
        } else {
            Ok(None)
        }
    })?;

    let vanilla_id = vanilla.id.clone();
    let client = vanilla
        .downloads
        .as_ref()
        .map(|d| d.client.clone())
        .context("A verzióból hiányzik a kliens jar")?;
    let logging = vanilla.logging.as_ref().and_then(|l| l.client.clone());
    let merged = match fabric_profile {
        Some(f) => manifest::merge(f, vanilla),
        None => vanilla,
    };

    let mut downloads = Vec::with_capacity(6000);
    let client_jar = paths
        .versions
        .join(&vanilla_id)
        .join(format!("{vanilla_id}.jar"));
    downloads.push(Download {
        url: client.url,
        path: client_jar.clone(),
        sha1: client.sha1,
        size: client.size,
    });

    let libs = collect_libraries(&merged);
    downloads.extend(libs.downloads.iter().cloned());
    downloads.extend(assets::downloads(&asset_index));

    let mut logging_arg = None;
    if let Some(lc) = logging {
        let path = paths.assets.join("log_configs").join(&lc.file.id);
        logging_arg = Some(lc.argument.replace("${path}", &util::path_str(&path)));
        downloads.push(Download {
            url: lc.file.url,
            path,
            sha1: Some(lc.file.sha1),
            size: Some(lc.file.size),
        });
    }

    downloads.extend(extra);
    if let Some(rt) = &runtime {
        downloads.extend(rt.files.iter().cloned());
    }

    p.stage(if verify {
        "Fájlok ellenőrzése (SHA1)..."
    } else {
        "Fájlok ellenőrzése..."
    });
    net::download_all(downloads, verify, p).await?;

    p.stage("Előkészítés...");
    let natives_dir = paths.natives.join(&vanilla_id);
    let native_jars = libs.native_jars.clone();
    let nd = natives_dir.clone();
    tokio::task::spawn_blocking(move || extract_natives(&native_jars, &nd)).await??;

    let java = match &runtime {
        Some(rt) => {
            java::finalize(rt)?;
            java::java_exe(&rt.dir)
        }
        None => PathBuf::from(custom_java),
    };
    if !java.exists() {
        bail!("A Java nem található: {}", java.display());
    }

    std::fs::create_dir_all(game_dir)?;
    let mut classpath = libs.classpath;
    classpath.push(client_jar);
    Ok(Prepared {
        version: merged,
        mc_version: mc.to_string(),
        java,
        java_major,
        classpath,
        natives_dir,
        asset_index_id: asset_ref.id,
        logging_arg,
        game_dir: game_dir.to_path_buf(),
        custom: false,
    })
}

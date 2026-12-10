use std::path::PathBuf;
use std::sync::OnceLock;

/// A launcher összes mappája. Alapértelmezetten: %APPDATA%\.lunarya
/// (a LUNARYA_HOME környezeti változóval felülírható).
pub struct Paths {
    pub root: PathBuf,
    /// Launcher beállítások, állapotfájlok
    pub launcher: PathBuf,
    pub logs: PathBuf,
    pub versions: PathBuf,
    pub libraries: PathBuf,
    pub assets: PathBuf,
    pub runtime: PathBuf,
    pub natives: PathBuf,
    /// A játék mappája (mods, saves, options.txt, servers.dat…)
    pub instance: PathBuf,
}

/// A mappa valódi helye (junction, szimbolikus link vagy Windows-os
/// mappa-átirányítás feloldva). Fontos: a Fabric a classpath-ot a Java által
/// látott valódi útvonalakkal veti össze; eltérés esetén kétszer töltené be
/// a saját könyvtárait és összeomlana.
fn real_path(p: PathBuf) -> PathBuf {
    let _ = std::fs::create_dir_all(&p);
    match std::fs::canonicalize(&p) {
        Ok(c) => strip_verbatim(c),
        Err(_) => p,
    }
}

/// A Windows `\\?\C:\…` előtagjának eltávolítása (a Java nem kezeli jól).
fn strip_verbatim(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        if rest.as_bytes().get(1) == Some(&b':') {
            return PathBuf::from(rest);
        }
    }
    p
}

pub fn get() -> &'static Paths {
    static PATHS: OnceLock<Paths> = OnceLock::new();
    PATHS.get_or_init(|| {
        let root = std::env::var_os("LUNARYA_HOME")
            .map(PathBuf::from)
            .or_else(|| dirs::data_dir().map(|d| d.join(".lunarya")))
            .unwrap_or_else(|| PathBuf::from(".lunarya"));
        let root = real_path(root);
        let shared = root.join("shared");
        Paths {
            launcher: root.join("launcher"),
            logs: root.join("logs"),
            versions: shared.join("versions"),
            libraries: shared.join("libraries"),
            assets: shared.join("assets"),
            runtime: shared.join("runtime"),
            natives: shared.join("natives"),
            instance: root.join("instance"),
            root,
        }
    })
}

//! A Lunarya saját kliensmodja (főmenü, modulok és Right Shift menü, betöltőképernyő,
//! lila felület, ablakcím és -ikon). A launcherbe van építve, a `client-mod/build.py`
//! készíti, és a kliens állandó része: nem kapcsolható ki.

use crate::util;
use anyhow::Result;
use std::path::Path;
use std::sync::OnceLock;

pub const FILE_NAME: &str = "lunarya-client.jar";
static JAR: &[u8] = include_bytes!("../../assets/lunarya-client.jar");

fn embedded_sha1() -> &'static str {
    static HASH: OnceLock<String> = OnceLock::new();
    HASH.get_or_init(|| util::sha1_hex(JAR))
}

/// Kiírja a modot, ha hiányzik vagy eltér a beépítettől.
pub fn sync(mods_dir: &Path) -> Result<()> {
    let path = mods_dir.join(FILE_NAME);
    let up_to_date = std::fs::metadata(&path).is_ok_and(|m| m.len() == JAR.len() as u64)
        && util::sha1_file(&path).is_ok_and(|h| h == embedded_sha1());
    if !up_to_date {
        util::write_atomic(&path, JAR)?;
        log::info!("Lunarya kliensmod telepítve ({} KB)", JAR.len() / 1024);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn embedded_jar_is_a_fabric_mod() {
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(super::JAR)).unwrap();
        let meta = std::io::read_to_string(zip.by_name("fabric.mod.json").unwrap()).unwrap();
        assert!(meta.contains("\"id\": \"lunarya\""));
        assert!(!meta.contains("${version}"));
        assert!(zip.by_name("hu/lunarya/client/LunaryaTitleScreen.class").is_ok());
        assert!(zip
            .by_name("assets/minecraft/textures/gui/title/background/panorama_0.png")
            .is_ok());
    }
}

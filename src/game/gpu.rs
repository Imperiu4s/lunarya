//! Windows: a dedikált (nagy teljesítményű) videókártya előírása a játéknak
//! – hibrid grafikás laptopokon ez a legnagyobb FPS-nyereség.

use std::path::Path;

#[cfg(windows)]
pub fn prefer_high_performance(exe: &Path) {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    const KEY: &str = r"Software\Microsoft\DirectX\UserGpuPreferences";
    const VALUE: &str = "GpuPreference=2;";
    let name = exe.to_string_lossy().to_string();
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    match hkcu.create_subkey(KEY) {
        Ok((key, _)) => {
            let current: Option<String> = key.get_value(&name).ok();
            if current.as_deref() != Some(VALUE) {
                if let Err(e) = key.set_value(&name, &VALUE) {
                    log::warn!("GPU-preferencia nem állítható be: {e}");
                }
            }
        }
        Err(e) => log::warn!("GPU-preferencia nem állítható be: {e}"),
    }
}

#[cfg(not(windows))]
pub fn prefer_high_performance(_exe: &Path) {}

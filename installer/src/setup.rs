//! A telepítés és az eltávolítás lépései (felhasználói telepítés, rendszergazdai jog nélkül).

use crate::payload::{self, Payload};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub const APP_NAME: &str = "Lunarya Kliens";
pub const PUBLISHER: &str = "Imperiu4s és Noemi";
pub const LAUNCHER_EXE: &str = "LunaryaLauncher.exe";
pub const UNINSTALL_EXE: &str = "uninstall.exe";
const SHORTCUT: &str = "Lunarya Launcher.lnk";
const REG_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\LunaryaClient";

/// Egy meglévő telepítés adatai (a Windows „Alkalmazások” bejegyzéséből).
#[derive(Clone, Debug)]
pub struct Installed {
    pub dir: PathBuf,
    pub version: String,
}

pub struct Options {
    pub dir: PathBuf,
    pub desktop: bool,
}

/// Lépésenkénti visszajelzés: (0..1 közötti arány, felirat).
pub type Progress<'a> = &'a dyn Fn(f32, &str);

pub fn default_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from(r"C:\Users\Public"))
        .join("Programs")
        .join("Lunarya")
}

/// A régi (1.x) launcher adatmappája (játékfájlok, világok, beállítások).
pub fn data_dir() -> Option<PathBuf> {
    std::env::var_os("LUNARYA_HOME")
        .map(PathBuf::from)
        .or_else(|| dirs::data_dir().map(|d| d.join(".lunarya")))
}

/// Az új (2.x) launcher adatmappája: %APPDATA%\Lunarya\Launcher
pub fn launcher_data_dir() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("Lunarya").join("Launcher"))
}

pub fn installed() -> Option<Installed> {
    #[cfg(windows)]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey(REG_KEY).ok()?;
        let dir: String = key.get_value("InstallLocation").ok()?;
        let version: String = key.get_value("DisplayVersion").unwrap_or_default();
        if dir.trim().is_empty() {
            return None;
        }
        Some(Installed { dir: PathBuf::from(dir), version })
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// Van-e már asztali parancsikon (frissítéskor ez az alapértelmezés).
pub fn has_desktop_shortcut() -> bool {
    desktop_dir().is_some_and(|d| d.join(SHORTCUT).exists())
}

/// Ha a választott mappa nem „Lunarya” nevű, egy Lunarya almappába telepítünk.
pub fn normalize_dir(picked: PathBuf) -> PathBuf {
    let named = picked
        .file_name()
        .is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case("lunarya"));
    if named {
        picked
    } else {
        picked.join("Lunarya")
    }
}

fn io_err(what: &str, e: std::io::Error) -> String {
    format!("{what}: {e}")
}

/// Telepítés vagy frissítés. A futó launchert sem akadályozza: a régi fájlt
/// félreteszi (egy futó program átnevezhető), és a következő alkalommal törli.
pub fn install(exe: &Path, p: &Payload, opts: &Options, progress: Progress) -> Result<(), String> {
    let dir = &opts.dir;
    progress(0.05, "Mappa előkészítése…");
    fs::create_dir_all(dir).map_err(|e| io_err("A telepítési mappa nem hozható létre", e))?;
    cleanup_old(dir);

    progress(0.15, "A Lunarya Launcher kicsomagolása…");
    let target = dir.join(LAUNCHER_EXE);
    let fresh = dir.join(format!("{LAUNCHER_EXE}.new"));
    payload::extract(exe, p, &fresh).map_err(|e| io_err("A launcher kicsomagolása nem sikerült", e))?;
    replace(&fresh, &target)?;

    progress(0.45, "A Visual C++ futtatókönyvtár elhelyezése…");
    install_crt(dir)?;

    progress(0.55, "Az eltávolító elhelyezése…");
    let uninst = dir.join(UNINSTALL_EXE);
    let uninst_new = dir.join(format!("{UNINSTALL_EXE}.new"));
    payload::write_stub(exe, p.stub_len, &uninst_new)
        .map_err(|e| io_err("Az eltávolító nem hozható létre", e))?;
    replace(&uninst_new, &uninst)?;

    progress(0.7, "Parancsikonok létrehozása…");
    if let Some(menu) = start_menu_dir() {
        let _ = fs::create_dir_all(&menu);
        shortcut(&menu.join(SHORTCUT), &target, dir)?;
    }
    if let Some(desk) = desktop_dir() {
        let lnk = desk.join(SHORTCUT);
        if opts.desktop {
            shortcut(&lnk, &target, dir)?;
        } else if lnk.exists() {
            let _ = fs::remove_file(lnk);
        }
    }

    progress(0.85, "Regisztrálás a Windows alkalmazásai közé…");
    register(dir, &p.meta.version, p.meta.size)?;

    progress(1.0, "Kész");
    Ok(())
}

/// A launcher Skia-része a Visual C++ futtatókönyvtárat igényli: a launcher mellé tesszük
/// (helyi telepítés), így akkor is elindul, ha a gépen nincs VC++ Redistributable.
#[cfg(windows)]
const CRT: [(&str, &[u8]); 3] = [
    ("msvcp140.dll", include_bytes!(concat!(env!("OUT_DIR"), "/crt/msvcp140.dll"))),
    ("vcruntime140.dll", include_bytes!(concat!(env!("OUT_DIR"), "/crt/vcruntime140.dll"))),
    ("vcruntime140_1.dll", include_bytes!(concat!(env!("OUT_DIR"), "/crt/vcruntime140_1.dll"))),
];
#[cfg(not(windows))]
const CRT: [(&str, &[u8]); 0] = [];

fn install_crt(dir: &Path) -> Result<(), String> {
    for (name, bytes) in CRT {
        if bytes.is_empty() {
            continue;
        }
        let target = dir.join(name);
        if fs::read(&target).is_ok_and(|old| old == bytes) {
            continue;
        }
        let fresh = dir.join(format!("{name}.new"));
        fs::write(&fresh, bytes).map_err(|e| io_err("A Visual C++ futtatókönyvtár nem írható ki", e))?;
        replace(&fresh, &target)?;
    }
    Ok(())
}

/// A régi fájl helyére teszi az újat; ha a régi éppen fut, előbb félreteszi.
fn replace(fresh: &Path, target: &Path) -> Result<(), String> {
    if target.exists() && fs::remove_file(target).is_err() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let aside = target.with_file_name(format!(
            "{}.old-{stamp}",
            target.file_name().unwrap_or_default().to_string_lossy()
        ));
        fs::rename(target, &aside).map_err(|e| {
            let _ = fs::remove_file(fresh);
            io_err(
                &format!("A(z) {} nem cserélhető le (zárd be a Lunarya Launchert)", target.display()),
                e,
            )
        })?;
    }
    fs::rename(fresh, target).map_err(|e| io_err("A fájl nem helyezhető a helyére", e))
}

/// Korábbi frissítésekből megmaradt, félretett fájlok törlése.
fn cleanup_old(dir: &Path) {
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if name.contains(".exe.old-")
            || name.ends_with(".exe.new")
            || name.contains(".dll.old-")
            || name.ends_with(".dll.new")
            // az új launcher saját frissítőjének maradékai
            || name == "LunaryaLauncher.old"
            || name == "LunaryaLauncher.update"
        {
            let _ = fs::remove_file(e.path());
        }
    }
}

/// Eltávolítás. A játékadatokat csak kérésre törli.
pub fn uninstall(dir: &Path, delete_data: bool, progress: Progress) -> Result<(), String> {
    progress(0.1, "A Lunarya Launcher eltávolítása…");
    let launcher = dir.join(LAUNCHER_EXE);
    if launcher.exists() && fs::remove_file(&launcher).is_err() {
        return Err("A Lunarya Launcher még fut. Zárd be (és a játékot is), majd próbáld újra.".into());
    }
    cleanup_old(dir);
    for (name, _) in CRT {
        let _ = fs::remove_file(dir.join(name));
    }
    let me = std::env::current_exe().ok();
    let uninst = dir.join(UNINSTALL_EXE);
    if me.as_deref().map(|m| !same_file(m, &uninst)).unwrap_or(true) {
        let _ = fs::remove_file(&uninst);
    }

    progress(0.35, "Parancsikonok törlése…");
    for d in [start_menu_dir(), desktop_dir()].into_iter().flatten() {
        let lnk = d.join(SHORTCUT);
        if lnk.exists() {
            let _ = fs::remove_file(lnk);
        }
    }

    progress(0.55, "Windows-bejegyzés törlése…");
    unregister();

    if delete_data {
        progress(0.7, "Játékadatok törlése…");
        let old = data_dir().filter(|d| looks_like_data_dir(d));
        let new = launcher_data_dir().filter(|d| looks_like_launcher_data_dir(d));
        for data in old.into_iter().chain(new) {
            fs::remove_dir_all(&data).map_err(|e| {
                io_err(
                    &format!("A játékadatok nem törölhetők teljesen ({})", data.display()),
                    e,
                )
            })?;
        }
    }

    let _ = fs::remove_dir(dir); // csak ha már üres
    progress(1.0, "Kész");
    Ok(())
}

/// Biztonsági ellenőrzés: csak a launcher saját adatmappáját töröljük.
fn looks_like_data_dir(d: &Path) -> bool {
    let named = d.file_name().is_some_and(|n| n == ".lunarya");
    let known = d.join("instance").is_dir() || d.join("shared").is_dir() || d.join("launcher").is_dir();
    d.is_dir() && (named || known) && d.parent().is_some()
}

/// Az új launcher mappája: csak ha tényleg az (beállításfájl vagy adatbázis van benne).
fn looks_like_launcher_data_dir(d: &Path) -> bool {
    d.is_dir()
        && d.file_name().is_some_and(|n| n == "Launcher")
        && d.parent().and_then(|p| p.file_name()).is_some_and(|n| n == "Lunarya")
        && (d.join("settings.json").is_file() || d.join("user_data.db").is_file())
}

fn same_file(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(x), Ok(y)) => x == y,
        _ => false,
    }
}

/// A futó eltávolító nem törölheti saját magát: kilépés után egy rejtett
/// parancssor törli, és a mappát is, ha üres maradt.
pub fn schedule_self_delete(dir: &Path) {
    let Ok(me) = std::env::current_exe() else {
        return;
    };
    if !me.starts_with(dir) && !same_file(&me, &dir.join(UNINSTALL_EXE)) {
        return;
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let script = format!(
            "/C ping 127.0.0.1 -n 3 > nul & del /f /q \"{}\" & rmdir \"{}\"",
            me.display(),
            dir.display()
        );
        let _ = Command::new("cmd").raw_arg(script).creation_flags(CREATE_NO_WINDOW).spawn();
    }
}

pub fn launch(dir: &Path) -> Result<(), String> {
    Command::new(dir.join(LAUNCHER_EXE))
        .current_dir(dir)
        .spawn()
        .map(|_| ())
        .map_err(|e| io_err("A launcher nem indítható", e))
}

// ── Windows-specifikus részek ────────────────────────────────────────

#[cfg(windows)]
fn register(dir: &Path, version: &str, size: u64) -> Result<(), String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(REG_KEY)
        .map_err(|e| io_err("A Windows-bejegyzés nem hozható létre", e))?;
    let d = dir.display().to_string();
    let launcher = dir.join(LAUNCHER_EXE).display().to_string();
    let uninst = dir.join(UNINSTALL_EXE).display().to_string();
    let today = today_yyyymmdd();
    let kb = ((size + 2 * 1024 * 1024) / 1024) as u32;
    let r = (|| -> std::io::Result<()> {
        key.set_value("DisplayName", &APP_NAME)?;
        key.set_value("DisplayVersion", &version)?;
        key.set_value("Publisher", &PUBLISHER)?;
        key.set_value("DisplayIcon", &format!("{launcher},0"))?;
        key.set_value("InstallLocation", &d)?;
        key.set_value("UninstallString", &format!("\"{uninst}\""))?;
        key.set_value("QuietUninstallString", &format!("\"{uninst}\" --silent"))?;
        key.set_value("InstallDate", &today)?;
        key.set_value("EstimatedSize", &kb)?;
        key.set_value("NoModify", &1u32)?;
        key.set_value("NoRepair", &1u32)?;
        Ok(())
    })();
    r.map_err(|e| io_err("A Windows-bejegyzés nem írható", e))
}

#[cfg(not(windows))]
fn register(_dir: &Path, _version: &str, _size: u64) -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
fn unregister() {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let _ = RegKey::predef(HKEY_CURRENT_USER).delete_subkey_all(REG_KEY);
}

#[cfg(not(windows))]
fn unregister() {}

fn today_yyyymmdd() -> String {
    // Polgári dátum a Unix-napokból (Howard Hinnant algoritmusa), külön csomag nélkül.
    let days = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() / 86_400)
        .unwrap_or(0) as i64;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}{m:02}{d:02}")
}

#[cfg(windows)]
fn known_folder(id: &windows::core::GUID) -> Option<PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe {
        let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const _));
        s.map(PathBuf::from)
    }
}

#[cfg(windows)]
fn start_menu_dir() -> Option<PathBuf> {
    known_folder(&windows::Win32::UI::Shell::FOLDERID_Programs)
}

#[cfg(windows)]
fn desktop_dir() -> Option<PathBuf> {
    known_folder(&windows::Win32::UI::Shell::FOLDERID_Desktop).or_else(dirs::desktop_dir)
}

#[cfg(not(windows))]
fn start_menu_dir() -> Option<PathBuf> {
    None
}

#[cfg(not(windows))]
fn desktop_dir() -> Option<PathBuf> {
    dirs::desktop_dir()
}

#[cfg(windows)]
fn shortcut(lnk: &Path, target: &Path, workdir: &Path) -> Result<(), String> {
    use windows::core::{Interface, HSTRING};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};
    let r = unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        (|| -> windows::core::Result<()> {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
            link.SetPath(&HSTRING::from(target))?;
            link.SetWorkingDirectory(&HSTRING::from(workdir))?;
            link.SetDescription(&HSTRING::from("Lunarya Kliens – Minecraft a Lunarya szerverhez"))?;
            link.SetIconLocation(&HSTRING::from(target), 0)?;
            let file: IPersistFile = link.cast()?;
            file.Save(&HSTRING::from(lnk), true)?;
            Ok(())
        })()
    };
    r.map_err(|e| format!("A parancsikon nem hozható létre ({}): {e}", lnk.display()))
}

#[cfg(not(windows))]
fn shortcut(_lnk: &Path, _target: &Path, _workdir: &Path) -> Result<(), String> {
    Ok(())
}

/// Mappaválasztó ablak (Windows saját párbeszédablaka).
#[cfg(windows)]
pub fn pick_folder(owner: isize, start: &Path) -> Option<PathBuf> {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName, FOS_FORCEFILESYSTEM,
        FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
    };
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let dlg: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
        let opts = dlg.GetOptions().ok()?;
        dlg.SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM).ok()?;
        let _ = dlg.SetTitle(&HSTRING::from("Hová telepítsük a Lunarya Klienst?"));
        let mut existing = start.to_path_buf();
        while !existing.is_dir() {
            if !existing.pop() {
                break;
            }
        }
        if let Ok(item) = SHCreateItemFromParsingName::<_, _, IShellItem>(&HSTRING::from(existing.as_path()), None)
        {
            let _ = dlg.SetFolder(&item);
        }
        dlg.Show(HWND(owner as *mut core::ffi::c_void)).ok()?;
        let item = dlg.GetResult().ok()?;
        let p = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const _));
        s.map(PathBuf::from)
    }
}

#[cfg(not(windows))]
pub fn pick_folder(_owner: isize, _start: &Path) -> Option<PathBuf> {
    None
}

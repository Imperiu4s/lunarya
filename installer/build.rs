/// A Visual C++ futtatókönyvtár (az új launcher Skia-része igényli). A telepítő a launcher
/// mellé teszi (a Microsoft által engedett „helyi telepítés”), így olyan gépen is elindul,
/// amelyre még nem telepítették a VC++ Redistributable-t.
pub const CRT_DLLS: [&str; 3] = ["msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll"];

fn crt_dir() -> Option<std::path::PathBuf> {
    use std::path::PathBuf;
    let arch = match std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
        Ok("aarch64") => "arm64",
        _ => "x64",
    };
    let roots: Vec<PathBuf> = match std::env::var_os("VCToolsRedistDir") {
        Some(dir) => vec![PathBuf::from(dir)],
        None => {
            let vswhere = PathBuf::from(r"C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe");
            let out = std::process::Command::new(vswhere)
                .args(["-latest", "-products", "*", "-property", "installationPath"])
                .output()
                .ok()?;
            let install = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if install.is_empty() {
                return None;
            }
            let base = PathBuf::from(install).join(r"VC\Redist\MSVC");
            let mut versions: Vec<PathBuf> = std::fs::read_dir(&base)
                .ok()?
                .flatten()
                .map(|e| e.path())
                .filter(|p| {
                    p.file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|n| n.starts_with(|c: char| c.is_ascii_digit()))
                })
                .collect();
            versions.sort();
            versions.reverse();
            versions
        }
    };
    for root in roots {
        let Ok(entries) = std::fs::read_dir(root.join(arch)) else { continue };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let dir = entry.path();
            if name.starts_with("Microsoft.VC14")
                && name.ends_with(".CRT")
                && CRT_DLLS.iter().all(|dll| dir.join(dll).is_file())
            {
                return Some(dir);
            }
        }
    }
    None
}

fn embed_crt() {
    let out = std::path::PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("crt");
    let _ = std::fs::create_dir_all(&out);
    let found = crt_dir();
    match &found {
        Some(dir) => println!("cargo:warning=VC++ futtatókönyvtár a telepítőbe: {}", dir.display()),
        None => println!("cargo:warning=A VC++ futtatókönyvtár nem található, a telepítő nélküle készül"),
    }
    for dll in CRT_DLLS {
        let bytes = found
            .as_ref()
            .and_then(|dir| std::fs::read(dir.join(dll)).ok())
            .unwrap_or_default();
        std::fs::write(out.join(dll), bytes).unwrap();
    }
}

fn main() {
    println!("cargo:rerun-if-changed=../assets/icon.ico");
    println!("cargo:rerun-if-env-changed=VCToolsRedistDir");
    if std::env::var("CARGO_CFG_WINDOWS").is_ok() {
        embed_crt();
    }

    #[cfg(windows)]
    {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("../assets/icon.ico");
        res.set("ProductName", "Lunarya Kliens");
        res.set("FileDescription", "Lunarya Kliens telepítő");
        res.set("CompanyName", "Lunarya");
        res.set("LegalCopyright", "Készítők: Imperiu4s és Noemi");
        // Felhasználói telepítés: soha ne kérjen rendszergazdai jogot.
        res.set_manifest(
            r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security>
      <requestedPrivileges>
        <requestedExecutionLevel level="asInvoker" uiAccess="false" />
      </requestedPrivileges>
    </security>
  </trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}" />
    </application>
  </compatibility>
</assembly>"#,
        );
        if let Err(e) = res.compile() {
            println!("cargo:warning=Az ikon beágyazása nem sikerült: {e}");
        }
    }
}

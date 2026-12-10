fn main() {
    println!("cargo:rerun-if-changed=../assets/icon.ico");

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

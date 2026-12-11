fn main() {
    #[cfg(windows)]
    {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("icons/icon.ico");

        let version = env!("CARGO_PKG_VERSION");
        res.set("CompanyName", "Imperiu4s és Noemi");
        res.set("ProductName", "Lunarya");
        res.set("FileDescription", "Lunarya");
        res.set("LegalCopyright", "© 2026 Imperiu4s és Noemi · OneLauncher alapján © Polyfrost és közreműködők (GPL-3.0)");
        res.set("OriginalFilename", "lunarya_app.exe");
        res.set("InternalName", "lunarya_app");
        res.set("FileVersion", version);
        res.set("ProductVersion", version);

        res.compile()
            .expect("failed to embed Windows icon resource");
    }
}

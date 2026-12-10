fn main() {
    println!("cargo:rerun-if-changed=assets/icon.ico");

    #[cfg(windows)]
    {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("assets/icon.ico");
        res.set("ProductName", "Lunarya Launcher");
        res.set("FileDescription", "Lunarya Launcher");
        res.set("CompanyName", "Lunarya");
        res.set("LegalCopyright", "Készítők: Imperiu4s és Noemi");
        if let Err(e) = res.compile() {
            println!("cargo:warning=Az ikon beágyazása nem sikerült: {e}");
        }
    }
}

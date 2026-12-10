// Kiadott változatban nincs konzolablak.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod accounts;
mod branding;
mod center;
mod cli;
mod game;
mod logger;
mod net;
mod notifications;
mod paths;
mod progress;
mod server_ping;
mod settings;
mod stats;
mod ui;
mod util;

fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let cli = args.get(1).is_some_and(|a| a == "--cli");
    logger::init(cli);
    log::info!(
        "Lunarya Launcher v{} – adatmappa: {}",
        env!("CARGO_PKG_VERSION"),
        paths::get().root.display()
    );
    if cli {
        return cli::run(&args[2..]);
    }
    center::cleanup_old_exe();
    ui::run()
}

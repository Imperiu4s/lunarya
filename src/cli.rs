//! Parancssoros mód teszteléshez és szerveradminoknak:
//!   LunaryaLauncher --cli plan                     terv (verzió + modok) kiírása
//!   LunaryaLauncher --cli install [--verify]       telepítés / javítás
//!   LunaryaLauncher --cli login <név> <jelszó>     belépés a Központ-fiókkal
//!   LunaryaLauncher --cli logout | whoami          kilépés / a belépett fiók
//!   LunaryaLauncher --cli launch [<név>] [--no-join] telepítés + indítás
//!   LunaryaLauncher --cli instances                saját példányok listája
//!   LunaryaLauncher --cli instance-create <név> <mc> [fabric|vanilla]
//!   LunaryaLauncher --cli launch-instance <id> [<név>] [--exit-when-ready]
//!   LunaryaLauncher --cli modpack <modrinth-projekt>  modcsomag telepítése új példányként
//!   LunaryaLauncher --cli ping                     szerver állapota
//!   LunaryaLauncher --cli update-check             van-e újabb launcher
//!
//! Fejlesztéshez: LUNARYA_DEV_OFFLINE=1 mellett a launch <név> Központ nélkül, offline indít.
//! LUNARYA_CENTER=http://localhost:8080 a Központ címét írja felül.

use crate::game::instances::{self, Loader};
use crate::game::{boot, install, launch, modrinth};
use crate::progress::Progress;
use crate::settings::Settings;
use crate::{accounts, branding, center, server_ping};
use anyhow::{bail, Context, Result};
use std::sync::Arc;
use std::time::Duration;

pub fn run(args: &[String]) -> Result<()> {
    let rt = tokio::runtime::Runtime::new()?;
    let cmd = args.first().map(String::as_str).unwrap_or("help");
    let verify = args.iter().any(|a| a == "--verify");
    let settings = Settings::load();
    let progress = Progress::new();
    let _ticker = spawn_ticker(progress.clone());

    rt.block_on(async {
        let b = branding::load_effective().await;
        match cmd {
            "plan" => {
                let st = install::resolve_plan(&b, &settings, true, &progress).await?;
                println!(
                    "Minecraft {}  ·  Fabric {}",
                    st.mc_version, st.fabric_loader
                );
                for m in &st.mods {
                    println!("  {:<28} {:<24} {}", m.name, m.version, m.filename);
                }
            }
            "install" => {
                let prep = install::prepare(&b, &settings, verify, &progress).await?;
                println!(
                    "Kész: Minecraft {} · Java: {}",
                    prep.mc_version,
                    prep.java.display()
                );
            }
            "login" => {
                let (Some(name), Some(pass)) = (args.get(1), args.get(2)) else {
                    bail!("Használat: --cli login <játékosnév vagy e-mail> <jelszó>");
                };
                let session = center::login(&b.center.base(), name, pass).await?;
                center::save_session(&session)?;
                println!("Belépve: {} ({})", session.username, session.uuid);
            }
            "logout" => {
                if let Some(s) = center::load_session() {
                    center::logout(&b.center.base(), &s).await;
                }
                center::clear_session();
                println!("Kijelentkezve.");
            }
            "whoami" => match center::load_session() {
                Some(s) => match center::check(&b.center.base(), &s).await {
                    center::Check::Valid(u) => println!("{} · {} · {}", u.username, u.uuid, u.email),
                    center::Check::Expired => println!("A munkamenet lejárt, lépj be újra."),
                    center::Check::Unreachable => println!("{} (a Központ nem érhető el)", s.username),
                },
                None => println!("Nincs belépett fiók."),
            },
            "update-check" => match center::latest_release(&b.center.base()).await? {
                Some(r) => println!("Új launcher: {} – {}", r.version, r.url),
                None => println!("A launcher naprakész ({}).", env!("CARGO_PKG_VERSION")),
            },
            "launch" => {
                let name = args.get(1).filter(|a| !a.starts_with("--"));
                let saved = center::load_session();
                let account = match (name, saved) {
                    (Some(n), Some(s)) if s.username.eq_ignore_ascii_case(n) => s,
                    (None, Some(s)) => s,
                    (Some(n), _) => {
                        if let Err(e) = accounts::validate_username(n) {
                            bail!(e);
                        }
                        accounts::dev_offline(n).context(
                            "Ezzel a névvel nincs belépve senki. Előbb: --cli login <név> <jelszó>",
                        )?
                    }
                    (None, None) => bail!("Előbb lépj be: --cli login <név> <jelszó>"),
                };
                let join = settings.auto_join
                    && !args.iter().any(|a| a == "--no-join")
                    && b.server.is_configured();
                let prep = install::prepare(&b, &settings, verify, &progress).await?;
                let cmd = launch::build_command(&prep, &settings, &b, &account, join)?;
                let mut child = launch::spawn(&cmd, &settings)?;
                println!("A játék elindult (PID {}).", child.id());
                let p = progress.clone();
                let (mut child, outcome) = tokio::task::spawn_blocking(move || {
                    let o = boot::wait_ready(&mut child, &launch::output_log(), &p, false);
                    (child, o)
                })
                .await?;
                if matches!(outcome, boot::Outcome::Ready) {
                    println!("A játék betöltött, a főmenü kész.");
                }
                let status = tokio::task::spawn_blocking(move || child.wait()).await??;
                println!("A játék kilépett: {status}");
            }
            "instances" => {
                for i in instances::list() {
                    println!(
                        "{:<24} {:<28} {} {}{}",
                        i.id,
                        i.name,
                        i.loader.label(),
                        i.mc_version,
                        i.loader_version.map(|v| format!(" (loader {v})")).unwrap_or_default()
                    );
                }
            }
            "instance-create" => {
                let (Some(name), Some(mc)) = (args.get(1), args.get(2)) else {
                    bail!("Használat: --cli instance-create <név> <mc> [fabric|vanilla]");
                };
                let loader = if args.get(3).is_some_and(|l| l == "vanilla") { Loader::Vanilla } else { Loader::Fabric };
                let i = instances::create(name, mc, loader)?;
                println!("Létrehozva: {} ({})", i.id, i.dir().display());
            }
            "modpack" => {
                let Some(id) = args.get(1) else { bail!("Használat: --cli modpack <modrinth-projekt>") };
                let (title, icon) = modrinth::project_info(id).await.unwrap_or_else(|| (id.clone(), None));
                let i = modrinth::install_modpack(id, &title, icon, &progress).await?;
                println!("Telepítve: {} · {} {} ({})", i.name, i.loader.label(), i.mc_version, i.dir().display());
            }
            "launch-instance" => {
                let Some(id) = args.get(1) else { bail!("Használat: --cli launch-instance <id> [<név>]") };
                let mut inst = instances::get(id).context("Nincs ilyen példány.")?;
                let name = args.get(2).filter(|a| !a.starts_with("--"));
                let account = match (name, center::load_session()) {
                    (None, Some(s)) => s,
                    (Some(n), Some(s)) if s.username.eq_ignore_ascii_case(n) => s,
                    (Some(n), _) => accounts::dev_offline(n).context("Ezzel a névvel nincs belépve senki.")?,
                    (None, None) => bail!("Előbb lépj be: --cli login <név> <jelszó>"),
                };
                let mut s = settings.clone();
                if let Some(mb) = inst.memory_mb {
                    s.memory_mb = mb;
                }
                let prep = install::prepare_custom(&mut inst, &s, verify, &progress).await?;
                let cmd = launch::build_command(&prep, &s, &b, &account, false)?;
                let mut child = launch::spawn(&cmd, &s)?;
                println!("A játék elindult (PID {}) · {}", child.id(), prep.game_dir.display());
                let p = progress.clone();
                let (mut child, outcome) = tokio::task::spawn_blocking(move || {
                    let o = boot::wait_ready(&mut child, &launch::output_log(), &p, true);
                    (child, o)
                })
                .await?;
                match outcome {
                    boot::Outcome::Ready => println!("A játék betöltött, a főmenü kész."),
                    boot::Outcome::Exited => println!("A játék betöltés közben kilépett."),
                    boot::Outcome::TimedOut => println!("Nem jött jelzés időben."),
                }
                if args.iter().any(|a| a == "--exit-when-ready") {
                    let _ = child.kill();
                }
                let status = tokio::task::spawn_blocking(move || child.wait()).await??;
                println!("A játék kilépett: {status}");
            }
            "ping" => {
                let s = server_ping::ping(b.server.address.trim(), b.server.port).await?;
                println!(
                    "{} / {} játékos · {} ms · {}\n{}",
                    s.online, s.max, s.latency_ms, s.version, s.motd
                );
            }
            _ => println!(
                "Használat: --cli plan | install [--verify] | login <név> <jelszó> | logout | whoami | launch [<név>] [--no-join] | ping | update-check"
            ),
        }
        Ok(())
    })
}

fn spawn_ticker(p: Arc<Progress>) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut last = String::new();
        loop {
            std::thread::sleep(Duration::from_millis(1000));
            let s = p.snapshot();
            let line = match s.fraction {
                Some(f) => format!("{} – {:.0}% ({})", s.stage, f * 100.0, s.detail),
                None => s.stage,
            };
            if line != last && !line.is_empty() {
                println!("{line}");
                last = line;
            }
        }
    })
}

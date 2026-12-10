//! A launcher grafikus felülete (egui – natív, GPU-gyorsított, kis memóriaigényű).
//!
//! Felépítés: felső sáv fülekkel (Kezdőlap, Példányok, Böngészés, Gardrób), jobbra a közösség,
//! az értesítések és a fiókmenü. A beállítások, a statisztika és a példány-oldal külön oldalak.

mod browse;
mod chrome;
mod home;
mod icons;
mod instance_ui;
mod lucide_data;
mod panels;
mod settings_ui;
mod splash;
mod stats_ui;
mod theme;
mod wardrobe;
mod widgets;
mod wizard;

use crate::branding::{self, Branding};
use crate::center::{self, Session};
use crate::game::install::{self, InstallState};
use crate::game::instances::{self, Instance};
use crate::game::{boot, launch, prefetch};
use crate::notifications::{Kind, Notices};
use crate::paths;
use crate::progress::Progress;
use crate::server_ping::{self, ServerStatus};
use crate::settings::{AfterLaunch, Appearance, GcMode, Settings};
use crate::stats::{self, Playtime};
use eframe::egui::{
    self, Align, Align2, Color32, ColorImage, Frame, Key, Layout, Margin, RichText, ScrollArea,
    Sense, Stroke, TextEdit, TextureHandle, TextureOptions, Vec2, ViewportCommand,
};
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Child;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;
use std::time::{Duration, Instant};
use theme::{p, rgba};
use tokio::runtime::Handle;
use widgets::{Btn, Skin};

pub fn run() -> anyhow::Result<()> {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .thread_name("lunarya-worker")
        .build()?;
    let handle = rt.handle().clone();
    let settings = Settings::load();

    let mut viewport = egui::ViewportBuilder::default()
        .with_title(format!("{} Launcher", branding::embedded().server.name))
        .with_decorations(false)
        .with_inner_size([1240.0, 780.0])
        .with_min_inner_size([1040.0, 680.0])
        .with_maximized(settings.start_maximized && std::env::var_os("LUNARYA_SCREENSHOT").is_none());
    if let Ok(icon) = eframe::icon_data::from_png_bytes(include_bytes!("../../assets/icon.png")) {
        viewport = viewport.with_icon(Arc::new(icon));
    }
    let options = eframe::NativeOptions {
        viewport,
        vsync: true,
        centered: true,
        ..Default::default()
    };
    let result = eframe::run_native(
        "Lunarya Launcher",
        options,
        Box::new(move |cc| Ok(Box::new(LauncherApp::new(cc, handle, settings)))),
    );
    rt.shutdown_background();
    result.map_err(|e| anyhow::anyhow!("A grafikus felület nem indult el: {e}"))
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Page {
    Home,
    Versions,
    Browse,
    Wardrobe,
    Settings,
    Stats,
}

impl Page {
    /// A felső sáv fülei.
    const TABS: [(Page, &'static str, &'static str); 4] = [
        (Page::Home, "house", "Kezdőlap"),
        (Page::Versions, "layers", "Példányok"),
        (Page::Browse, "compass", "Böngészés"),
        (Page::Wardrobe, "shirt", "Gardrób"),
    ];
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Overlay {
    Account,
    Notifications,
    Social,
}

enum Phase {
    Idle,
    Working { repair: bool },
    Running,
}

enum PingState {
    Unconfigured,
    Loading,
    Online(ServerStatus),
    Offline,
}

enum Modal {
    /// Belépés a Központban regisztrált fiókkal.
    Login {
        login: String,
        password: String,
        error: Option<String>,
        busy: bool,
    },
    /// Automatikus launcher-frissítés.
    Update {
        version: String,
        notes: String,
        error: Option<String>,
    },
    Error(String),
    Crash {
        code: Option<i32>,
        tail: String,
    },
    /// Megerősítés kérése (pl. törlés előtt).
    Confirm {
        title: String,
        body: String,
        action: Confirmed,
    },
}

/// A megerősítés után végrehajtandó művelet.
#[derive(Clone)]
enum Confirmed {
    DeleteFile(PathBuf),
    ResetJava(PathBuf),
    CleanCache,
    RemoveFriend(i64, String),
    DeleteInstance(String),
}

impl Modal {
    fn login() -> Self {
        Modal::Login {
            login: String::new(),
            password: String::new(),
            error: None,
            busy: false,
        }
    }
}

/// A felugró ablakokból indított műveletek (a kölcsönzés lezárása után futnak).
enum ModalAction {
    Login(String, String),
    RetryUpdate,
    Open(String),
    Confirmed(Confirmed),
}

/// Egy távoli kép (Modrinth-ikon) állapota.
enum Img {
    Loading,
    Ready(TextureHandle),
    Failed,
}

/// Egy játékos skinjének állapota.
enum SkinSlot {
    Loading,
    Ready(Skin),
    Missing,
}

enum UiEvent {
    Branding(Box<Branding>),
    Ping(Result<ServerStatus, String>),
    Failed(String),
    RepairDone,
    GameStarted,
    GameExited { code: Option<i32>, tail: String },
    LoggedIn(Result<Session, String>),
    SessionChecked(center::Check),
    UpdateFound(center::Release),
    UpdateFailed(String),
    UpdateReady,
    Image { key: String, img: Option<ColorImage> },
    Skin { name: String, img: Option<(ColorImage, bool)> },
    Friends(Result<center::Friends, String>),
    FriendDone(Result<String, String>),
    ServerPlaytime(center::ServerPlaytime),
    Storage(Vec<settings_ui::StorageItem>),
    Search { generation: u64, result: Result<crate::game::modrinth::SearchResult, String> },
    Installed(Result<(String, Vec<String>), String>),
    Toast(String),
    /// Kép teljes méretben, éles (pixeles) szűréssel (köpenyek).
    RawImage { key: String, img: Option<ColorImage> },
    Wardrobe(wardrobe::WardrobeEvent),
    Versions(Result<wizard::VersionList, String>),
    PackInstalled(Result<Instance, String>),
}

pub struct LauncherApp {
    rt: Handle,
    tx: Sender<UiEvent>,
    rx: Receiver<UiEvent>,
    branding: Branding,
    settings: Settings,
    saved_settings: Settings,
    /// Az utoljára alkalmazott kinézet (és a rendszer sötét módja).
    applied: Option<(Appearance, bool)>,
    page: Page,
    /// Mikor váltottunk oldalt (az áttűnéshez), egui-időben.
    page_since: f64,
    now: f64,
    overlay: Option<Overlay>,
    /// Ebben a képkockában nyílt a panel (a „máshova kattintás” ne zárja be rögtön).
    overlay_frame: u64,
    logo: TextureHandle,
    icon: TextureHandle,
    hero: TextureHandle,
    phase: Phase,
    progress: Arc<Progress>,
    ping: PingState,
    last_ping: Option<Instant>,
    install_info: Option<InstallState>,
    modal: Option<Modal>,
    /// A Központban belépett játékos.
    session: Option<Session>,
    /// A JÁTÉK gomb belépés nélkül lett megnyomva: belépés után indul.
    play_after_login: bool,
    /// A frissítés letöltése: [letöltött bájt, összes bájt].
    update_bytes: Arc<[AtomicU64; 2]>,
    pending_release: Option<center::Release>,
    toast: Option<(String, Kind, Instant)>,
    notices: Notices,
    playtime: Playtime,
    server_playtime: Option<center::ServerPlaytime>,
    images: HashMap<String, Img>,
    skins: HashMap<String, SkinSlot>,
    friends: Option<center::Friends>,
    friends_error: Option<String>,
    friends_loading: bool,
    last_friends: Option<Instant>,
    social: panels::SocialState,
    settings_ui: settings_ui::State,
    stats_range: u32,
    instance_ui: instance_ui::State,
    /// A futó (vagy induló) saját példány azonosítója; `None` = a Lunarya kliens.
    running_instance: Option<String>,
    browse: browse::State,
    wardrobe: wardrobe::State,
    /// Az előző képkocka egui-ideje.
    last_time: Option<f64>,
    /// Az indítási animáció saját, simított órája (mp).
    splash_clock: f32,
    /// Ennyivel „előre tekerjük” az indítási animációt (képernyőképnél kihagyjuk).
    splash_skip: f32,
    native_styled: bool,
    /// Igaz, ha a Windows DWM rajzolja a lekerekített szegélyt.
    dwm_frame: bool,
    frame_no: u64,
    screenshot: Option<PathBuf>,
    shot_at: f32,
    shot_requested: bool,
}

fn load_image(ctx: &egui::Context, name: &str, bytes: &[u8]) -> TextureHandle {
    let img = image::load_from_memory(bytes).expect("beépített kép").to_rgba8();
    let size = [img.width() as usize, img.height() as usize];
    let color = egui::ColorImage::from_rgba_unmultiplied(size, img.as_raw());
    let options = TextureOptions {
        mipmap_mode: Some(egui::TextureFilter::Linear),
        ..TextureOptions::LINEAR
    };
    ctx.load_texture(name, color, options)
}

/// Letöltött kép kicsinyítése ikonnak (a memóriáért).
fn decode_thumb(bytes: &[u8], max: u32) -> Option<ColorImage> {
    let img = image::load_from_memory(bytes).ok()?;
    let img = if img.width() > max || img.height() > max {
        img.resize(max, max, image::imageops::FilterType::Triangle)
    } else {
        img
    };
    let rgba = img.to_rgba8();
    Some(ColorImage::from_rgba_unmultiplied([rgba.width() as usize, rgba.height() as usize], rgba.as_raw()))
}

impl LauncherApp {
    fn new(cc: &eframe::CreationContext<'_>, rt: Handle, mut settings: Settings) -> Self {
        let (tx, rx) = channel();
        let branding = branding::embedded().clone();

        if !branding.remote.config_url.trim().is_empty() {
            let tx = tx.clone();
            let ctx = cc.egui_ctx.clone();
            rt.spawn(async move {
                let b = branding::load_effective().await;
                let _ = tx.send(UiEvent::Branding(Box::new(b)));
                ctx.request_repaint();
            });
        }

        // Fejlesztői segédlet: LUNARYA_SCREENSHOT=kép.png LUNARYA_PAGE=home|versions|browse|wardrobe|
        // settings[:szakasz]|stats|account|notifications|social|login|splash|working|
        // instance[:fül[@példány]]|wizard[:version|import]
        let screenshot = std::env::var_os("LUNARYA_SCREENSHOT").map(PathBuf::from);
        let dev_page = std::env::var("LUNARYA_PAGE").unwrap_or_default();
        if screenshot.is_some() {
            match std::env::var("LUNARYA_THEME").as_deref() {
                Ok("light") => settings.appearance.mode = crate::settings::ThemeMode::Light,
                Ok("dark") => settings.appearance.mode = crate::settings::ThemeMode::Dark,
                _ => {}
            }
        }
        let (page_name, sub) = dev_page.split_once(':').unwrap_or((dev_page.as_str(), ""));
        let page = match page_name {
            "versions" | "instance" | "wizard" => Page::Versions,
            "browse" => Page::Browse,
            "wardrobe" => Page::Wardrobe,
            "settings" => Page::Settings,
            "stats" => Page::Stats,
            _ => Page::Home,
        };
        let overlay = match page_name {
            "account" => Some(Overlay::Account),
            "notifications" => Some(Overlay::Notifications),
            "social" => Some(Overlay::Social),
            _ => None,
        };
        let modal = (page_name == "login").then(Modal::login);
        let full_splash = splash::HOLD + splash::FADE;
        let splash_skip = if screenshot.is_some() && dev_page != "splash" { full_splash } else { 0.0 };
        let shot_at = if dev_page == "splash" { 1.0 } else { full_splash + 0.6 };

        // A játék fájljai háttérben a Windows gyorsítótárába kerülnek (gyorsabb hidegindítás).
        let install_info = InstallState::load();
        if screenshot.is_none() {
            prefetch::start(install_info.as_ref());
        }

        // Központ: a mentett munkamenet ellenőrzése és a launcher frissítése a háttérben.
        let mut session = if screenshot.is_some() { None } else { center::load_session() };
        if screenshot.is_some() {
            // Képernyőképhez: LUNARYA_DEV_USER=név egy token nélküli „belépett” fiókot mutat.
            if let Ok(name) = std::env::var("LUNARYA_DEV_USER") {
                session = Some(Session {
                    username: name,
                    uuid: String::new(),
                    email: "jatekos@lunarya.hu".into(),
                    rank: Some("VIP".into()),
                    token: String::new(),
                });
            }
        }
        if screenshot.is_none() {
            let base = branding.center.base();
            if let Some(s) = session.clone() {
                let (tx, ctx, base) = (tx.clone(), cc.egui_ctx.clone(), base.clone());
                rt.spawn(async move {
                    let _ = tx.send(UiEvent::SessionChecked(center::check(&base, &s).await));
                    ctx.request_repaint();
                });
            }
            if !cfg!(debug_assertions) && std::env::var_os("LUNARYA_NO_UPDATE").is_none() {
                let (tx, ctx) = (tx.clone(), cc.egui_ctx.clone());
                rt.spawn(async move {
                    match center::latest_release(&base).await {
                        Ok(Some(r)) => {
                            let _ = tx.send(UiEvent::UpdateFound(r));
                            ctx.request_repaint();
                        }
                        Ok(None) => {}
                        Err(e) => log::info!("Frissítés-ellenőrzés sikertelen: {e:#}"),
                    }
                });
            }
        }

        let progress = Progress::new();
        let mut phase = Phase::Idle;
        if screenshot.is_some() && dev_page == "working" {
            progress.stage("Modok letöltése...");
            progress.begin_transfer(14, 1000);
            progress.add_bytes(420);
            phase = Phase::Working { repair: false };
        }

        let mut notices = Notices::load();
        let mut playtime = Playtime::load();
        if screenshot.is_some() {
            notices = demo_notices();
            if page == Page::Stats {
                playtime = demo_playtime();
            }
        }

        let mut app = Self {
            logo: load_image(&cc.egui_ctx, "logo", include_bytes!("../../assets/logo.png")),
            icon: load_image(&cc.egui_ctx, "icon", include_bytes!("../../assets/icon.png")),
            hero: load_image(&cc.egui_ctx, "hero", include_bytes!("../../assets/hero.jpg")),
            rt,
            tx,
            rx,
            branding,
            saved_settings: settings.clone(),
            settings,
            applied: None,
            page,
            page_since: f64::NEG_INFINITY,
            now: 0.0,
            overlay,
            overlay_frame: 0,
            phase,
            progress,
            ping: PingState::Loading,
            last_ping: None,
            install_info,
            modal,
            session,
            play_after_login: false,
            update_bytes: Arc::new([AtomicU64::new(0), AtomicU64::new(0)]),
            pending_release: None,
            toast: None,
            notices,
            playtime,
            server_playtime: None,
            images: HashMap::new(),
            skins: HashMap::new(),
            friends: None,
            friends_error: None,
            friends_loading: false,
            last_friends: None,
            social: panels::SocialState::default(),
            settings_ui: settings_ui::State::default(),
            stats_range: 14,
            instance_ui: instance_ui::State::default(),
            running_instance: None,
            browse: browse::State::default(),
            wardrobe: wardrobe::State::default(),
            last_time: None,
            splash_clock: 0.0,
            splash_skip,
            native_styled: false,
            dwm_frame: false,
            frame_no: 0,
            screenshot,
            shot_at,
            shot_requested: false,
        };
        if page == Page::Settings {
            app.settings_ui.section = settings_ui::Section::from_name(sub);
        }
        if page == Page::Versions && page_name == "instance" {
            app.instance_ui.open = true;
            // "instance:mods" vagy "instance:mods@azonosító" (saját példány)
            let (tab, id) = sub.split_once('@').unwrap_or((sub, ""));
            app.instance_ui.tab = instance_ui::Tab::from_name(tab);
            if !id.is_empty() {
                app.instance_ui.select(id);
            }
        }
        if page_name == "wizard" {
            app.new_instance(&cc.egui_ctx);
            if let Some(w) = app.instance_ui.wizard.as_mut() {
                w.step = match sub {
                    "version" => wizard::Step::Version,
                    "import" => wizard::Step::Import,
                    _ => wizard::Step::Source,
                };
            }
        }
        app.apply_theme(&cc.egui_ctx);
        app
    }

    fn apply_theme(&mut self, ctx: &egui::Context) {
        let sys_dark = !matches!(ctx.system_theme(), Some(egui::Theme::Light));
        let current = (self.settings.appearance.clone(), sys_dark);
        if self.applied.as_ref() != Some(&current) {
            theme::apply(ctx, &self.settings.appearance);
            self.applied = Some(current);
        }
    }

    /// Rövid buborék a launcher tetején (nem kerül az értesítések közé).
    fn toast(&mut self, msg: impl Into<String>) {
        if self.settings.notifications {
            self.toast = Some((msg.into(), Kind::Success, Instant::now()));
        }
    }

    /// Értesítés: buborék és bejegyzés a harang alatti listában.
    fn notify(&mut self, kind: Kind, title: impl Into<String>, body: impl Into<String>) {
        let title = title.into();
        if self.settings.notifications {
            self.toast = Some((title.clone(), kind, Instant::now()));
        }
        if self.screenshot.is_none() {
            self.notices.push(kind, title, body);
        }
    }

    fn go(&mut self, page: Page) {
        if self.page != page {
            self.page = page;
            self.page_since = self.now;
        }
        self.overlay = None;
    }

    fn toggle_overlay(&mut self, o: Overlay) {
        self.overlay = if self.overlay == Some(o) { None } else { Some(o) };
        self.overlay_frame = self.frame_no;
        if self.overlay == Some(Overlay::Notifications) {
            self.notices.mark_seen();
        }
    }

    // ── Háttérfeladatok ───────────────────────────────────────────────

    fn drain_events(&mut self, ctx: &egui::Context) {
        while let Ok(ev) = self.rx.try_recv() {
            match ev {
                UiEvent::Branding(b) => {
                    self.branding = *b;
                    self.last_ping = None;
                }
                UiEvent::Ping(r) => {
                    self.ping = match r {
                        Ok(s) => PingState::Online(s),
                        Err(e) => {
                            log::info!("Szerver ping sikertelen: {e}");
                            PingState::Offline
                        }
                    }
                }
                UiEvent::Failed(e) => {
                    self.phase = Phase::Idle;
                    self.install_info = InstallState::load();
                    self.notify(Kind::Error, "Az indítás nem sikerült", e.lines().next().unwrap_or_default().to_string());
                    self.modal = Some(Modal::Error(e));
                }
                UiEvent::RepairDone => {
                    self.phase = Phase::Idle;
                    self.install_info = InstallState::load();
                    self.notify(Kind::Success, "Minden fájl rendben van", "Az ellenőrzés és javítás befejeződött.");
                }
                UiEvent::GameStarted => {
                    self.phase = Phase::Running;
                    self.install_info = InstallState::load();
                    match self.settings.after_launch {
                        AfterLaunch::Close => ctx.send_viewport_cmd(ViewportCommand::Close),
                        AfterLaunch::Minimize => ctx.send_viewport_cmd(ViewportCommand::Minimized(true)),
                        AfterLaunch::KeepOpen => {}
                    }
                }
                UiEvent::GameExited { code, tail } => {
                    self.phase = Phase::Idle;
                    self.playtime = Playtime::load();
                    if self.running_instance.take().is_some() {
                        self.instance_ui.reload(self.install_info.as_ref().map(|s| s.mc_version.as_str()));
                    }
                    if code != Some(0) {
                        self.notify(
                            Kind::Error,
                            "A játék váratlanul leállt",
                            code.map(|c| format!("Kilépési kód: {c}")).unwrap_or_default(),
                        );
                        self.modal = Some(Modal::Crash { code, tail });
                    }
                }
                UiEvent::LoggedIn(Ok(s)) => {
                    if let Err(e) = center::save_session(&s) {
                        log::warn!("A munkamenet nem menthető: {e:#}");
                    }
                    self.notify(Kind::Success, "Fiók hozzáadva", format!("Belépve: {}", s.username));
                    self.session = Some(s);
                    self.friends = None;
                    self.last_friends = None;
                    self.server_playtime = None;
                    if matches!(self.modal, Some(Modal::Login { .. })) {
                        self.modal = None;
                    }
                    self.refresh_friends(ctx);
                    if std::mem::take(&mut self.play_after_login) {
                        self.start(ctx, false);
                    }
                }
                UiEvent::LoggedIn(Err(e)) => {
                    if let Some(Modal::Login { error, busy, .. }) = self.modal.as_mut() {
                        *busy = false;
                        *error = Some(e);
                    }
                }
                UiEvent::SessionChecked(check) => match check {
                    center::Check::Valid(s) => {
                        if self.session.as_ref() != Some(&s) {
                            let _ = center::save_session(&s);
                            self.session = Some(s);
                        }
                        self.refresh_friends(ctx);
                    }
                    center::Check::Expired => {
                        center::clear_session();
                        self.session = None;
                        self.notify(Kind::Warning, "A belépésed lejárt", "Lépj be újra a Központ-fiókoddal.");
                    }
                    center::Check::Unreachable => {}
                },
                UiEvent::UpdateFound(r) => {
                    if matches!(self.phase, Phase::Idle) {
                        self.notify(
                            Kind::Info,
                            format!("Launcher-frissítés: {}", r.version.trim_start_matches('v')),
                            "A frissítés letöltődik és települ.",
                        );
                        self.modal = Some(Modal::Update {
                            version: r.version.clone(),
                            notes: r.notes.clone(),
                            error: None,
                        });
                        self.begin_update(ctx, r);
                    }
                }
                UiEvent::UpdateFailed(e) => {
                    log::warn!("A frissítés nem sikerült: {e}");
                    if let Some(Modal::Update { error, .. }) = self.modal.as_mut() {
                        *error = Some(e);
                    }
                }
                UiEvent::UpdateReady => match center::restart() {
                    Ok(()) => ctx.send_viewport_cmd(ViewportCommand::Close),
                    Err(e) => {
                        if let Some(Modal::Update { error, .. }) = self.modal.as_mut() {
                            *error = Some(format!("{e:#}"));
                        }
                    }
                },
                UiEvent::Image { key, img } => {
                    let slot = match img {
                        Some(img) => Img::Ready(ctx.load_texture(format!("img-{key}"), img, TextureOptions::LINEAR)),
                        None => Img::Failed,
                    };
                    self.images.insert(key, slot);
                }
                UiEvent::Skin { name, img } => {
                    let slot = match img {
                        Some((img, slim)) => {
                            let height = img.size[1] as f32;
                            SkinSlot::Ready(Skin {
                                tex: ctx.load_texture(format!("skin-{name}"), img, TextureOptions::NEAREST),
                                height,
                                slim,
                            })
                        }
                        None => SkinSlot::Missing,
                    };
                    self.skins.insert(name, slot);
                }
                UiEvent::Friends(r) => {
                    self.friends_loading = false;
                    match r {
                        Ok(f) => {
                            // Új barátjelölés: értesítés (csak ha már volt korábbi lista).
                            if let Some(old) = &self.friends {
                                let new: Vec<String> = f
                                    .incoming
                                    .iter()
                                    .filter(|n| !old.incoming.iter().any(|o| o.id == n.id))
                                    .map(|n| n.username.clone())
                                    .collect();
                                for name in new {
                                    self.notify(Kind::Info, "Új barátjelölés", format!("{name} barátnak jelölt."));
                                }
                            }
                            self.friends = Some(f);
                            self.friends_error = None;
                        }
                        Err(e) => self.friends_error = Some(e),
                    }
                }
                UiEvent::FriendDone(r) => {
                    match r {
                        Ok(msg) => self.toast(msg),
                        Err(e) => self.social.error = Some(e),
                    }
                    self.social.busy = false;
                    self.last_friends = None;
                    self.refresh_friends(ctx);
                }
                UiEvent::ServerPlaytime(sp) => self.server_playtime = Some(sp),
                UiEvent::Storage(items) => {
                    self.settings_ui.storage = Some(items);
                    self.settings_ui.storage_busy = false;
                }
                UiEvent::Search { generation, result } => self.browse.receive(generation, result),
                UiEvent::Toast(msg) => self.toast(msg),
                UiEvent::RawImage { key, img } => {
                    let slot = match img {
                        Some(img) => Img::Ready(ctx.load_texture(format!("raw-{key}"), img, TextureOptions::NEAREST)),
                        None => Img::Failed,
                    };
                    self.images.insert(key, slot);
                }
                UiEvent::Wardrobe(ev) => self.wardrobe_event(ctx, ev),
                UiEvent::Versions(r) => {
                    self.instance_ui.versions_loading = false;
                    self.instance_ui.versions = Some(r);
                }
                UiEvent::PackInstalled(r) => self.pack_installed(r),
                UiEvent::Installed(r) => {
                    self.browse.installing = None;
                    match r {
                        Ok((title, files)) => {
                            self.instance_ui.invalidate();
                            self.notify(
                                Kind::Success,
                                format!("{title} telepítve"),
                                files.join(", "),
                            );
                        }
                        Err(e) => self.notify(Kind::Error, "A telepítés nem sikerült", e),
                    }
                }
            }
        }
    }

    /// Távoli kép (pl. Modrinth-ikon) textúraként; első kéréskor a háttérben letölti.
    fn remote_image(&mut self, ctx: &egui::Context, url: &str) -> Option<TextureHandle> {
        match self.images.get(url) {
            Some(Img::Ready(t)) => return Some(t.clone()),
            Some(_) => return None,
            None => {}
        }
        if !url.starts_with("https://") {
            self.images.insert(url.to_string(), Img::Failed);
            return None;
        }
        self.images.insert(url.to_string(), Img::Loading);
        let (tx, ctx, url) = (self.tx.clone(), ctx.clone(), url.to_string());
        self.rt.spawn(async move {
            let img = match crate::net::fetch(&url).await {
                Ok(bytes) => tokio::task::spawn_blocking(move || decode_thumb(&bytes, 96)).await.ok().flatten(),
                Err(_) => None,
            };
            let _ = tx.send(UiEvent::Image { key: url, img });
            ctx.request_repaint();
        });
        None
    }

    /// Egy játékos skinje a Központból (gyorsítótárazva).
    fn skin(&mut self, ctx: &egui::Context, name: &str) -> Option<Skin> {
        let key = name.to_lowercase();
        match self.skins.get(&key) {
            Some(SkinSlot::Ready(s)) => return Some(s.clone()),
            Some(_) => return None,
            None => {}
        }
        if key.is_empty() {
            return None;
        }
        self.skins.insert(key.clone(), SkinSlot::Loading);
        let (tx, ctx, base) = (self.tx.clone(), ctx.clone(), self.branding.center.base());
        self.rt.spawn(async move {
            let img = async {
                let prof = center::profile(&base, &key).await.ok()?;
                let bytes = center::image_bytes(prof.skin_url.as_deref()?).await.ok()?;
                let rgba = image::load_from_memory(&bytes).ok()?.to_rgba8();
                if rgba.width() != 64 || (rgba.height() != 64 && rgba.height() != 32) {
                    return None;
                }
                Some((
                    ColorImage::from_rgba_unmultiplied([64, rgba.height() as usize], rgba.as_raw()),
                    prof.slim,
                ))
            }
            .await;
            let _ = tx.send(UiEvent::Skin { name: key, img });
            ctx.request_repaint();
        });
        None
    }

    /// A barátlista frissítése a Központból (legfeljebb percenként magától).
    fn refresh_friends(&mut self, ctx: &egui::Context) {
        let Some(s) = self.session.clone() else { return };
        if s.token.is_empty() || self.friends_loading {
            return;
        }
        if self.last_friends.is_some_and(|t| t.elapsed() < Duration::from_secs(60)) {
            return;
        }
        self.last_friends = Some(Instant::now());
        self.friends_loading = true;
        let (tx, ctx, base) = (self.tx.clone(), ctx.clone(), self.branding.center.base());
        self.rt.spawn(async move {
            let r = center::friends(&base, &s).await.map_err(|e| format!("{e:#}"));
            let _ = tx.send(UiEvent::Friends(r));
            ctx.request_repaint();
        });
    }

    fn maybe_ping(&mut self, ctx: &egui::Context) {
        if !self.branding.server.is_configured() {
            self.ping = PingState::Unconfigured;
            return;
        }
        if matches!(self.phase, Phase::Running) {
            return;
        }
        if self.last_ping.is_some_and(|t| t.elapsed() < Duration::from_secs(20)) {
            return;
        }
        self.last_ping = Some(Instant::now());
        if !matches!(self.ping, PingState::Online(_)) {
            self.ping = PingState::Loading;
        }
        let host = self.branding.server.address.trim().to_string();
        let port = self.branding.server.port;
        let tx = self.tx.clone();
        let ctx2 = ctx.clone();
        self.rt.spawn(async move {
            let r = server_ping::ping(&host, port).await.map_err(|e| format!("{e:#}"));
            let _ = tx.send(UiEvent::Ping(r));
            ctx2.request_repaint();
        });
        ctx.request_repaint_after(Duration::from_secs(21));
    }

    /// Az új launcher letöltése, ellenőrzése és telepítése; utána újraindul.
    fn begin_update(&mut self, ctx: &egui::Context, r: center::Release) {
        self.pending_release = Some(r.clone());
        let bytes = self.update_bytes.clone();
        bytes[0].store(0, Ordering::Relaxed);
        bytes[1].store(0, Ordering::Relaxed);
        let (tx, ctx) = (self.tx.clone(), ctx.clone());
        log::info!("Launcher-frissítés: {} → {}", env!("CARGO_PKG_VERSION"), r.version);
        self.rt.spawn(async move {
            let ctx2 = ctx.clone();
            let result = center::install_update(&r, move |done, total| {
                bytes[0].store(done, Ordering::Relaxed);
                bytes[1].store(total.unwrap_or(0), Ordering::Relaxed);
                ctx2.request_repaint_after(Duration::from_millis(50));
            })
            .await;
            let _ = tx.send(match result {
                Ok(()) => UiEvent::UpdateReady,
                Err(e) => UiEvent::UpdateFailed(format!("{e:#}")),
            });
            ctx.request_repaint();
        });
    }

    fn start(&mut self, ctx: &egui::Context, repair: bool) {
        self.start_instance(ctx, repair, None);
    }

    /// Indítás vagy javítás; `inst` = saját példány (különben a Lunarya kliens).
    fn start_instance(&mut self, ctx: &egui::Context, repair: bool, inst: Option<Instance>) {
        if !matches!(self.phase, Phase::Idle) {
            return;
        }
        if matches!(self.modal, Some(Modal::Update { .. })) {
            return;
        }
        let account = match self.session.clone() {
            Some(s) => s,
            None if repair => Session {
                username: "Player".into(),
                uuid: String::new(),
                email: String::new(),
                rank: None,
                token: String::new(),
            },
            None => {
                self.play_after_login = true;
                self.modal = Some(Modal::login());
                return;
            }
        };
        let progress = Progress::new();
        self.progress = progress.clone();
        self.phase = Phase::Working { repair };
        self.running_instance = inst.as_ref().map(|i| i.id.clone());
        if !repair && self.settings.open_log_on_launch {
            self.go(Page::Versions);
            self.instance_ui.open = true;
            self.instance_ui.tab = instance_ui::Tab::Log;
        }

        let branding = self.branding.clone();
        let settings = self.settings.clone();
        let tx = self.tx.clone();
        let ctx = ctx.clone();
        self.rt.spawn(async move {
            let inst_id = inst.as_ref().map(|i| i.id.clone());
            match run_job(&branding, &settings, &account, repair, &progress, inst).await {
                Ok(None) => {
                    let _ = tx.send(UiEvent::RepairDone);
                }
                Ok(Some((mut child, game_dir, custom))) => {
                    let started = stats::now_unix();
                    // A launcher a játék betöltéséig látható marad, és mutatja a haladást;
                    // a tálcára (vagy bezárásra) csak a kész főmenünél kerül.
                    let p = progress.clone();
                    let waited = tokio::task::spawn_blocking(move || {
                        let outcome = boot::wait_ready(&mut child, &launch::output_log(), &p, custom);
                        (child, outcome)
                    })
                    .await;
                    match waited {
                        Ok((child, outcome)) => {
                            let exited = matches!(outcome, boot::Outcome::Exited);
                            if !exited {
                                let _ = tx.send(UiEvent::GameStarted);
                            }
                            let restore = !exited && settings.after_launch == AfterLaunch::Minimize;
                            watch_game(child, tx.clone(), ctx.clone(), restore, started, game_dir, inst_id);
                        }
                        Err(e) => {
                            log::error!("A játék betöltésének követése megszakadt: {e}");
                            let _ = tx.send(UiEvent::GameStarted);
                        }
                    }
                }
                Err(e) => {
                    log::error!("{e:#}");
                    let _ = tx.send(UiEvent::Failed(format!("{e:#}")));
                }
            }
            ctx.request_repaint();
        });
    }

    // ── Elrendezés ────────────────────────────────────────────────────

    fn main_ui(&mut self, ctx: &egui::Context, edge_grabbed: bool, opacity: f32) {
        let t = p();
        egui::TopBottomPanel::top("topbar")
            .exact_height(chrome::TOP_HEIGHT)
            .show_separator_line(false)
            .frame(Frame::new().fill(t.surface))
            .show(ctx, |ui| {
                ui.multiply_opacity(opacity);
                self.top_bar(ui, edge_grabbed);
            });

        let page_t = if t.animations { theme::ease_out(((self.now - self.page_since) as f32) / 0.25) } else { 1.0 };
        egui::CentralPanel::default().frame(Frame::new().fill(p().bg)).show(ctx, |ui| {
            ui.multiply_opacity(opacity * page_t);
            match self.page {
                Page::Home => self.home(ui),
                Page::Versions => self.versions_page(ui),
                Page::Browse => self.browse_page(ui),
                Page::Wardrobe => self.wardrobe_page(ui),
                Page::Settings => self.settings_page(ui),
                Page::Stats => self.stats_page(ui),
            }
        });
        if page_t < 1.0 {
            ctx.request_repaint();
        }
        self.overlays(ctx);
        self.modals(ctx);
        self.draw_toast(ctx);
    }

    /// Az indítási animáció alatt bárhol megfogható és mozgatható az ablak.
    fn splash_drag(&mut self, ctx: &egui::Context, edge_grabbed: bool) {
        egui::CentralPanel::default().frame(Frame::new()).show(ctx, |ui| {
            let r = ui.interact(ui.max_rect(), ui.id().with("splash-drag"), Sense::click_and_drag());
            if !edge_grabbed && r.drag_started_by(egui::PointerButton::Primary) {
                ctx.send_viewport_cmd(ViewportCommand::StartDrag);
            }
        });
    }

    // ── Felugró ablakok ───────────────────────────────────────────────

    fn modals(&mut self, ctx: &egui::Context) {
        let Some(modal) = self.modal.as_mut() else {
            return;
        };
        let t = p();
        let frame = Frame::new()
            .fill(t.surface)
            .stroke(Stroke::new(1.0_f32, t.border_strong))
            .corner_radius(t.r(18.0))
            .inner_margin(Margin::same(26))
            .shadow(t.shadow(48, 160));
        let backdrop = rgba(4, 3, 14, if t.dark { 170 } else { 110 });
        let mut close = false;
        let mut action: Option<ModalAction> = None;

        let header = |ui: &mut egui::Ui, icon: &str, color: Color32, title: &str, sub: &str| {
            ui.horizontal(|ui| {
                let (r, _) = ui.allocate_exact_size(Vec2::splat(44.0), Sense::hover());
                ui.painter().rect_filled(r, t.r(12.0), color.gamma_multiply(0.16));
                icons::paint(ui.painter(), icon, r.center(), 22.0, color);
                ui.add_space(4.0);
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 2.0;
                    ui.label(RichText::new(title).font(theme::font_display(20.0)).color(t.text));
                    if !sub.is_empty() {
                        ui.label(RichText::new(sub).size(13.0).color(t.text2));
                    }
                });
            });
            ui.add_space(8.0);
        };

        match modal {
            Modal::Login { login, password, error, busy } => {
                let mut submit = false;
                let resp = egui::Modal::new(egui::Id::new("login"))
                    .frame(frame)
                    .backdrop_color(backdrop)
                    .show(ctx, |ui| {
                        ui.set_width(420.0);
                        ui.spacing_mut().item_spacing.y = 8.0;
                        header(ui, "circle-user-round", t.accent, "Belépés", "A Lunarya Központban regisztrált fiókoddal.");
                        let r1 = ui.add(
                            TextEdit::singleline(login)
                                .hint_text("Játékosnév vagy e-mail-cím")
                                .desired_width(f32::INFINITY)
                                .margin(Margin::symmetric(12, 10))
                                .char_limit(120),
                        );
                        if ui.memory(|m| m.focused().is_none()) && login.is_empty() && !*busy {
                            r1.request_focus();
                        }
                        let r2 = ui.add(
                            TextEdit::singleline(password)
                                .password(true)
                                .hint_text("Jelszó")
                                .desired_width(f32::INFINITY)
                                .margin(Margin::symmetric(12, 10))
                                .char_limit(128),
                        );
                        let enter = (r1.lost_focus() || r2.lost_focus()) && ui.input(|i| i.key_pressed(Key::Enter));
                        if let Some(e) = error.as_ref() {
                            ui.horizontal(|ui| {
                                icons::show(ui, "triangle-alert", 15.0, t.err);
                                ui.label(RichText::new(e.as_str()).size(13.0).color(t.err));
                            });
                        }
                        ui.add_space(6.0);
                        ui.horizontal(|ui| {
                            if widgets::button(ui, None, "Regisztráció", Btn::Ghost).clicked() {
                                action = Some(ModalAction::Open("/regisztracio".into()));
                            }
                            if widgets::button(ui, None, "Elfelejtett jelszó", Btn::Ghost).clicked() {
                                action = Some(ModalAction::Open("/elfelejtett-jelszo".into()));
                            }
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                let label = if *busy { "Belépés…" } else { "Belépés" };
                                if (widgets::button(ui, Some("log-in"), label, Btn::Primary).clicked() || enter) && !*busy {
                                    submit = true;
                                }
                            });
                        });
                    });
                if resp.should_close() && !*busy {
                    close = true;
                    self.play_after_login = false;
                }
                if submit {
                    if login.trim().is_empty() || password.is_empty() {
                        *error = Some("Add meg a játékosneved (vagy e-mail-címed) és a jelszavad.".into());
                    } else {
                        *busy = true;
                        *error = None;
                        action = Some(ModalAction::Login(login.trim().to_string(), password.clone()));
                    }
                }
            }
            Modal::Update { version, notes, error } => {
                let done = self.update_bytes[0].load(Ordering::Relaxed);
                let total = self.update_bytes[1].load(Ordering::Relaxed);
                egui::Modal::new(egui::Id::new("update"))
                    .frame(frame)
                    .backdrop_color(backdrop)
                    .show(ctx, |ui| {
                        ui.set_width(440.0);
                        ui.spacing_mut().item_spacing.y = 8.0;
                        header(
                            ui,
                            "download",
                            t.accent,
                            "Frissítés",
                            &format!(
                                "Új launcher: {} → {}",
                                env!("CARGO_PKG_VERSION"),
                                version.trim_start_matches('v')
                            ),
                        );
                        if !notes.trim().is_empty() {
                            ScrollArea::vertical().max_height(140.0).show(ui, |ui| {
                                ui.label(RichText::new(notes.as_str()).size(13.0).color(t.text2));
                            });
                        }
                        match error {
                            None => {
                                let f = if total > 0 { done as f32 / total as f32 } else { 0.0 };
                                let (r, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 6.0), Sense::hover());
                                widgets::progress_bar(ui.painter(), r, f, t.accent);
                                ui.label(
                                    RichText::new(if total > 0 && done >= total {
                                        "Telepítés, újraindítás…".to_string()
                                    } else if total > 0 {
                                        format!("Letöltés… {:.0}%", f * 100.0)
                                    } else {
                                        "Letöltés…".to_string()
                                    })
                                    .size(13.0)
                                    .color(t.text2),
                                );
                            }
                            Some(e) => {
                                ui.colored_label(t.err, format!("A frissítés nem sikerült: {e}"));
                                ui.add_space(6.0);
                                ui.horizontal(|ui| {
                                    if widgets::button(ui, Some("refresh-cw"), "Újrapróbálom", Btn::Primary).clicked() {
                                        action = Some(ModalAction::RetryUpdate);
                                    }
                                    if widgets::button(ui, None, "Később", Btn::Secondary).clicked() {
                                        close = true;
                                    }
                                });
                            }
                        }
                    });
            }
            Modal::Error(msg) => {
                let resp = egui::Modal::new(egui::Id::new("error"))
                    .frame(frame)
                    .backdrop_color(backdrop)
                    .show(ctx, |ui| {
                        ui.set_width(480.0);
                        header(ui, "triangle-alert", t.err, "Hiba történt", "");
                        ui.label(RichText::new(msg.as_str()).size(14.0).color(t.text));
                        ui.add_space(4.0);
                        ui.label(
                            RichText::new("Ellenőrizd az internetkapcsolatot, majd próbáld újra. Részletek a naplókban.")
                                .size(12.5)
                                .color(t.text2),
                        );
                        ui.add_space(12.0);
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::button(ui, None, "Rendben", Btn::Primary).clicked() {
                                close = true;
                            }
                            if widgets::button(ui, Some("folder-open"), "Naplók", Btn::Secondary).clicked() {
                                open_folder(&paths::get().logs);
                            }
                        });
                    });
                if resp.should_close() {
                    close = true;
                }
            }
            Modal::Crash { code, tail } => {
                let resp = egui::Modal::new(egui::Id::new("crash"))
                    .frame(frame)
                    .backdrop_color(backdrop)
                    .show(ctx, |ui| {
                        ui.set_width(720.0);
                        header(
                            ui,
                            "bug",
                            t.err,
                            "A játék váratlanul leállt",
                            &match code {
                                Some(c) => format!("Kilépési kód: {c}"),
                                None => "A folyamat megszakadt.".to_string(),
                            },
                        );
                        Frame::new()
                            .fill(theme::mix(t.bg, Color32::BLACK, 0.2))
                            .corner_radius(t.r(10.0))
                            .inner_margin(Margin::same(12))
                            .show(ui, |ui| {
                                ScrollArea::vertical().max_height(280.0).stick_to_bottom(true).show(ui, |ui| {
                                    ui.add(
                                        egui::Label::new(RichText::new(tail.as_str()).monospace().size(11.5).color(t.text2))
                                            .wrap(),
                                    );
                                });
                            });
                        ui.add_space(12.0);
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::button(ui, None, "Bezárás", Btn::Primary).clicked() {
                                close = true;
                            }
                            if widgets::button(ui, Some("file-text"), "Összeomlási jelentések", Btn::Secondary).clicked() {
                                open_folder(&paths::get().instance.join("crash-reports"));
                            }
                            if widgets::button(ui, Some("folder-open"), "Naplók", Btn::Secondary).clicked() {
                                open_folder(&paths::get().logs);
                            }
                        });
                    });
                if resp.should_close() {
                    close = true;
                }
            }
            Modal::Confirm { title, body, action: what } => {
                let resp = egui::Modal::new(egui::Id::new("confirm"))
                    .frame(frame)
                    .backdrop_color(backdrop)
                    .show(ctx, |ui| {
                        ui.set_width(420.0);
                        header(ui, "triangle-alert", t.warn, title.as_str(), "");
                        ui.label(RichText::new(body.as_str()).size(13.5).color(t.text2));
                        ui.add_space(14.0);
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::button(ui, Some("trash-2"), "Igen, mehet", Btn::Danger).clicked() {
                                action = Some(ModalAction::Confirmed(what.clone()));
                                close = true;
                            }
                            if widgets::button(ui, None, "Mégse", Btn::Secondary).clicked() {
                                close = true;
                            }
                        });
                    });
                if resp.should_close() {
                    close = true;
                }
            }
        }
        if close {
            self.modal = None;
        }
        match action {
            Some(ModalAction::Login(login, password)) => {
                let base = self.branding.center.base();
                let (tx, ctx) = (self.tx.clone(), ctx.clone());
                self.rt.spawn(async move {
                    let r = center::login(&base, &login, &password).await.map_err(|e| format!("{e:#}"));
                    let _ = tx.send(UiEvent::LoggedIn(r));
                    ctx.request_repaint();
                });
            }
            Some(ModalAction::RetryUpdate) => {
                if let Some(r) = self.pending_release.clone() {
                    if let Some(Modal::Update { error, .. }) = self.modal.as_mut() {
                        *error = None;
                    }
                    self.begin_update(ctx, r);
                }
            }
            Some(ModalAction::Open(path)) => self.open_center(&path),
            Some(ModalAction::Confirmed(c)) => self.confirmed(ctx, c),
            None => {}
        }
    }

    fn confirmed(&mut self, ctx: &egui::Context, c: Confirmed) {
        match c {
            Confirmed::DeleteFile(path) => {
                // Biztonság: csak a játékmappákon belül törlünk.
                if path.starts_with(&paths::get().instance) || path.starts_with(instances::root()) {
                    match std::fs::remove_file(&path) {
                        Ok(()) => self.toast("Törölve"),
                        Err(e) => self.notify(Kind::Error, "A törlés nem sikerült", e.to_string()),
                    }
                }
                self.instance_ui.invalidate();
            }
            Confirmed::ResetJava(dir) => {
                let root = paths::get().runtime.clone();
                if dir.starts_with(&root) {
                    match std::fs::remove_dir_all(&dir) {
                        Ok(()) => self.notify(Kind::Success, "Java törölve", "A következő indításkor újra letöltődik."),
                        Err(e) => self.notify(Kind::Error, "A Java nem törölhető", e.to_string()),
                    }
                }
                self.settings_ui.java = None;
            }
            Confirmed::CleanCache => {
                let freed = settings_ui::clean_cache();
                self.notify(
                    Kind::Success,
                    "Gyorsítótár kiürítve",
                    format!("{} szabadult fel.", crate::util::human_bytes(freed)),
                );
                self.settings_ui.storage = None;
                self.refresh_storage(ctx);
            }
            Confirmed::RemoveFriend(id, name) => self.friend_action(ctx, panels::FriendOp::Remove(id, name)),
            Confirmed::DeleteInstance(id) => {
                match instances::delete(&id) {
                    Ok(()) => self.notify(Kind::Success, "Példány törölve", ""),
                    Err(e) => self.notify(Kind::Error, "A példány nem törölhető", format!("{e:#}")),
                }
                self.instance_ui.open = false;
                self.instance_ui.reload(self.install_info.as_ref().map(|s| s.mc_version.as_str()));
            }
        }
    }

    /// Egy Központ-oldal megnyitása a böngészőben.
    fn open_center(&self, path: &str) {
        if let Err(e) = open::that_detached(self.branding.center.page(path)) {
            log::warn!("A böngésző nem nyitható meg: {e}");
        }
    }

    fn logout(&mut self) {
        if let Some(s) = self.session.take() {
            let base = self.branding.center.base();
            self.rt.spawn(async move { center::logout(&base, &s).await });
        }
        center::clear_session();
        self.friends = None;
        self.server_playtime = None;
        self.overlay = None;
        self.toast("Kijelentkeztél");
    }

    fn draw_toast(&mut self, ctx: &egui::Context) {
        let Some((msg, kind, at)) = &self.toast else { return };
        let age = at.elapsed().as_secs_f32();
        if age > 2.8 {
            self.toast = None;
            return;
        }
        let t = p();
        let a = theme::ease_out(age / 0.2).min(theme::ease_out((2.8 - age) / 0.3));
        let (icon, color) = kind_icon(*kind);
        egui::Area::new(egui::Id::new("toast"))
            .anchor(Align2::CENTER_TOP, Vec2::new(0.0, chrome::TOP_HEIGHT + 4.0 + 10.0 * a))
            .order(egui::Order::Tooltip)
            .interactable(false)
            .show(ctx, |ui| {
                ui.multiply_opacity(a);
                Frame::new()
                    .fill(t.surface)
                    .stroke(Stroke::new(1.0_f32, t.border_strong))
                    .corner_radius(t.r(12.0))
                    .inner_margin(Margin::symmetric(16, 10))
                    .shadow(t.shadow(24, 120))
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            icons::show(ui, icon, 17.0, color);
                            ui.label(RichText::new(msg.as_str()).font(theme::font_medium(14.0)).color(t.text))
                        });
                    });
            });
        ctx.request_repaint();
    }

    fn persist_settings(&mut self) {
        if self.settings != self.saved_settings && self.screenshot.is_none() {
            if let Err(e) = self.settings.save() {
                log::warn!("A beállítások mentése nem sikerült: {e:#}");
            }
            self.saved_settings = self.settings.clone();
        }
    }

    /// Fejlesztői segédlet: LUNARYA_SCREENSHOT=fájl.png képernyőképet ment és kilép.
    fn handle_screenshot(&mut self, ctx: &egui::Context, since: f32) {
        let Some(path) = self.screenshot.clone() else {
            return;
        };
        if !self.shot_requested {
            if self.frame_no < 10 || since < self.shot_at {
                ctx.request_repaint();
                return;
            }
            self.shot_requested = true;
            ctx.send_viewport_cmd(ViewportCommand::Screenshot(Default::default()));
        }
        let shot = ctx.input(|i| {
            i.raw.events.iter().find_map(|e| match e {
                egui::Event::Screenshot { image, .. } => Some(image.clone()),
                _ => None,
            })
        });
        match shot {
            Some(img) => {
                let rgba: Vec<u8> = img.pixels.iter().flat_map(|c| c.to_array()).collect();
                if let Some(buf) = image::RgbaImage::from_raw(img.size[0] as u32, img.size[1] as u32, rgba) {
                    if let Err(e) = buf.save(&path) {
                        log::error!("Képernyőkép mentése sikertelen: {e}");
                    }
                }
                self.screenshot = None;
                ctx.send_viewport_cmd(ViewportCommand::Close);
            }
            None => ctx.request_repaint(),
        }
    }
}

impl eframe::App for LauncherApp {
    fn update(&mut self, ctx: &egui::Context, frame: &mut eframe::Frame) {
        self.frame_no += 1;
        if !self.native_styled {
            self.native_styled = true;
            self.dwm_frame = chrome::style_native_window(frame);
        }
        self.apply_theme(ctx);
        let time = ctx.input(|i| i.time);
        self.now = time;
        let dt = self.last_time.map_or(0.0, |t| (time - t).max(0.0) as f32);
        self.last_time = Some(time);
        // Az első két képkocka (ablak, betűk, textúrák előkészítése) nem számít bele, utána
        // egy képkocka legfeljebb 1/24 mp-et léptet: így egy akadás nem ugrik az animációban.
        if self.frame_no > 2 {
            self.splash_clock += dt.min(1.0 / 24.0);
        }
        let since = self.splash_clock + self.splash_skip;

        self.drain_events(ctx);
        self.maybe_ping(ctx);

        let in_splash = !splash::finished(since);
        let edge = chrome::resize_edges(ctx);
        let opacity = splash::content_opacity(since);
        if opacity > 0.0 {
            self.main_ui(ctx, edge, opacity);
        } else if self.frame_no == 2 {
            // Bemelegítés: a főképernyő egyszer, láthatatlanul elkészül, amíg a logó még
            // nem látszik, így a betűk előkészítése nem az áttűnés közepén akaszt.
            self.main_ui(ctx, edge, 0.0);
        } else {
            self.splash_drag(ctx, edge);
        }
        if in_splash {
            let checked = !matches!(self.ping, PingState::Loading);
            splash::paint(ctx, &self.logo, since, splash::status_text(since, checked));
            ctx.request_repaint();
        }
        if !self.dwm_frame {
            chrome::window_outline(ctx);
        }
        self.persist_settings();
        if matches!(self.phase, Phase::Working { .. }) {
            ctx.request_repaint_after(Duration::from_millis(50));
        }
        self.handle_screenshot(ctx, since);
    }

    fn clear_color(&self, _visuals: &egui::Visuals) -> [f32; 4] {
        p().bg.to_normalized_gamma_f32()
    }
}

// ── Segédfüggvények ──────────────────────────────────────────────────

fn kind_icon(kind: Kind) -> (&'static str, Color32) {
    let t = p();
    match kind {
        Kind::Info => ("info", t.accent),
        Kind::Success => ("circle-check", t.ok),
        Kind::Warning => ("triangle-alert", t.warn),
        Kind::Error => ("circle-x", t.err),
    }
}

async fn run_job(
    b: &Branding,
    s: &Settings,
    account: &Session,
    repair: bool,
    p: &Progress,
    inst: Option<Instance>,
) -> anyhow::Result<Option<(Child, std::path::PathBuf, bool)>> {
    let mut s = s.clone();
    let prep = match inst {
        Some(mut i) => {
            if let Some(mb) = i.memory_mb {
                s.memory_mb = mb;
            }
            install::prepare_custom(&mut i, &s, repair, p).await?
        }
        None => install::prepare(b, &s, repair, p).await?,
    };
    if repair {
        return Ok(None);
    }
    p.stage("Játék indítása...");
    let auto_join = !prep.custom && s.auto_join && b.server.is_configured();
    let cmd = launch::build_command(&prep, &s, b, account, auto_join)?;
    Ok(Some((launch::spawn(&cmd, &s)?, prep.game_dir.clone(), prep.custom)))
}

/// Külön szálon megvárja a játék kilépését, és feljegyzi a játékidőt.
fn watch_game(
    mut child: Child,
    tx: Sender<UiEvent>,
    ctx: egui::Context,
    restore: bool,
    started: i64,
    game_dir: std::path::PathBuf,
    instance: Option<String>,
) {
    std::thread::Builder::new()
        .name("game-watch".into())
        .spawn(move || {
            let code = child.wait().ok().and_then(|s| s.code());
            log::info!("A játék kilépett: {code:?}");
            let end = stats::now_unix();
            Playtime::record(started, end);
            if let Some(id) = &instance {
                instances::record_play(id, started, end);
            }
            let tail = if code == Some(0) { String::new() } else { launch::output_tail(&game_dir, 60) };
            let _ = tx.send(UiEvent::GameExited { code, tail });
            if restore {
                ctx.send_viewport_cmd(ViewportCommand::Minimized(false));
                ctx.send_viewport_cmd(ViewportCommand::Focus);
            }
            ctx.request_repaint();
        })
        .ok();
}

fn open_folder(path: &std::path::Path) {
    let _ = std::fs::create_dir_all(path);
    if let Err(e) = open::that_detached(path) {
        log::warn!("Mappa megnyitása sikertelen: {e}");
    }
}

fn gc_label(g: GcMode) -> &'static str {
    match g {
        GcMode::Zgc => "ZGC",
        _ => "G1GC",
    }
}

/// Képernyőképhez: néhány minta-értesítés.
fn demo_notices() -> Notices {
    let now = stats::now_unix();
    let mut n = Notices::default();
    for (kind, title, body, ago) in [
        (Kind::Success, "Sodium telepítve", "sodium-fabric-0.6.13.jar", 120),
        (Kind::Info, "Új barátjelölés", "Noemi barátnak jelölt.", 1500),
        (Kind::Success, "Fiók hozzáadva", "Belépve: Imperiu4s", 7200),
    ] {
        n.items.push(crate::notifications::Notice { kind, title: title.into(), body: body.into(), at: now - ago });
    }
    n
}

/// Képernyőképhez: két hét minta-játékidő.
fn demo_playtime() -> Playtime {
    let now = stats::now_unix();
    let mut p = Playtime::default();
    for (d, mins) in [(0, 95), (1, 40), (2, 130), (3, 0), (4, 60), (5, 210), (6, 75), (8, 30), (9, 145), (10, 50), (12, 90), (13, 20)] {
        if mins > 0 {
            p.sessions.push(stats::Session { start: now - d * 86_400 - mins * 60 - 3600, secs: mins * 60 });
        }
    }
    p
}

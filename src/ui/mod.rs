//! A launcher grafikus felülete (egui – natív, GPU-gyorsított, kis memóriaigényű).
//!
//! Saját ablakkerettel (nincs rendszer-címsor), indítási animációval és
//! animált csillagos háttérrel, ami csak akkor fut, ha az ablak fókuszban van.

mod chrome;
mod pages;
mod splash;
mod theme;
mod widgets;

use crate::branding::{self, Branding};
use crate::game::install::{self, InstallState};
use crate::game::{boot, launch, prefetch};
use crate::progress::Progress;
use crate::server_ping::{self, ServerStatus};
use crate::settings::{AfterLaunch, GcMode, Settings};
use crate::center::{self, Session};
use crate::paths;
use eframe::egui::{
    self, Align, Align2, Color32, CornerRadius, Frame, Key, Layout, Margin, RichText, ScrollArea,
    Sense, Stroke, TextEdit, TextureHandle, Vec2, ViewportCommand,
};
use std::path::PathBuf;
use std::process::Child;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use theme::rgba;
use tokio::runtime::Handle;
use widgets::NavIcon;

/// Az alsó indítósáv magassága (fiók, állapot, JÁTÉK gomb).
const LAUNCH_BAR_HEIGHT: f32 = 96.0;

pub fn run() -> anyhow::Result<()> {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .thread_name("lunarya-worker")
        .build()?;
    let handle = rt.handle().clone();

    let mut viewport = egui::ViewportBuilder::default()
        .with_title(format!("{} Launcher", branding::embedded().server.name))
        .with_decorations(false)
        .with_inner_size([1180.0, 740.0])
        .with_min_inner_size([1000.0, 660.0]);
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
        Box::new(move |cc| Ok(Box::new(LauncherApp::new(cc, handle)))),
    );
    rt.shutdown_background();
    result.map_err(|e| anyhow::anyhow!("A grafikus felület nem indult el: {e}"))
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Page {
    Home,
    Mods,
    Settings,
}

impl Page {
    const ALL: [Page; 3] = [Page::Home, Page::Mods, Page::Settings];
    const NAV: [(NavIcon, &'static str); 3] = [
        (NavIcon::Home, "Kezdőlap"),
        (NavIcon::Mods, "Modok"),
        (NavIcon::Settings, "Beállítások"),
    ];

    fn index(self) -> usize {
        Self::ALL.iter().position(|p| *p == self).unwrap_or(0)
    }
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
    /// A belépett fiók adatai, kijelentkezés.
    Account,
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
    Logout,
    RetryUpdate,
    Open(String),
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
}

pub struct LauncherApp {
    rt: Handle,
    tx: Sender<UiEvent>,
    rx: Receiver<UiEvent>,
    branding: Branding,
    settings: Settings,
    saved_settings: Settings,
    page: Page,
    /// Mikor váltottunk oldalt (az áttűnéshez), egui-időben.
    page_since: f64,
    logo: TextureHandle,
    icon: TextureHandle,
    gradient: TextureHandle,
    banner_tex: TextureHandle,
    backdrop: theme::Backdrop,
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
    toast: Option<(String, Instant)>,
    /// Az előző képkocka egui-ideje.
    last_time: Option<f64>,
    /// Az indítási animáció saját, simított órája (mp). Egy-egy lassú képkocka
    /// (első rajzolás, betűk előkészítése) nem ugratja előre, így nem akad meg.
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

fn load_png(ctx: &egui::Context, name: &str, bytes: &[u8]) -> TextureHandle {
    let img = image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
        .expect("beépített kép")
        .to_rgba8();
    let size = [img.width() as usize, img.height() as usize];
    let color = egui::ColorImage::from_rgba_unmultiplied(size, img.as_raw());
    let options = egui::TextureOptions {
        mipmap_mode: Some(egui::TextureFilter::Linear),
        ..egui::TextureOptions::LINEAR
    };
    ctx.load_texture(name, color, options)
}

impl LauncherApp {
    fn new(cc: &eframe::CreationContext<'_>, rt: Handle) -> Self {
        theme::install(&cc.egui_ctx);
        let (tx, rx) = channel();
        let settings = Settings::load();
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

        // Fejlesztői segédlet: LUNARYA_SCREENSHOT=kép.png LUNARYA_PAGE=home|mods|settings|accounts|splash|working
        let screenshot = std::env::var_os("LUNARYA_SCREENSHOT").map(PathBuf::from);
        let dev_page = std::env::var("LUNARYA_PAGE").unwrap_or_default();
        let page = match dev_page.as_str() {
            "settings" => Page::Settings,
            "mods" => Page::Mods,
            _ => Page::Home,
        };
        let modal = (dev_page == "accounts").then(Modal::login);
        let full_splash = splash::HOLD + splash::FADE;
        let splash_skip = if screenshot.is_some() && dev_page != "splash" {
            full_splash
        } else {
            0.0
        };
        let shot_at = if dev_page == "splash" { 1.0 } else { full_splash };

        // A játék fájljai háttérben a Windows gyorsítótárába kerülnek (gyorsabb hidegindítás).
        let install_info = InstallState::load();
        if screenshot.is_none() {
            prefetch::start(install_info.as_ref());
        }

        // Központ: a mentett munkamenet ellenőrzése és a launcher frissítése a háttérben.
        let session = if screenshot.is_some() { None } else { center::load_session() };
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

        Self {
            logo: load_png(&cc.egui_ctx, "logo", include_bytes!("../../assets/logo.png")),
            icon: load_png(&cc.egui_ctx, "icon", include_bytes!("../../assets/icon.png")),
            gradient: theme::gradient_texture(&cc.egui_ctx),
            banner_tex: theme::banner_texture(&cc.egui_ctx),
            backdrop: theme::Backdrop::new(),
            rt,
            tx,
            rx,
            branding,
            saved_settings: settings.clone(),
            settings,
            page,
            page_since: f64::NEG_INFINITY,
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
            last_time: None,
            splash_clock: 0.0,
            splash_skip,
            native_styled: false,
            dwm_frame: false,
            frame_no: 0,
            screenshot,
            shot_at,
            shot_requested: false,
        }
    }

    fn notify(&mut self, msg: impl Into<String>) {
        self.toast = Some((msg.into(), Instant::now()));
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
                    self.modal = Some(Modal::Error(e));
                }
                UiEvent::RepairDone => {
                    self.phase = Phase::Idle;
                    self.install_info = InstallState::load();
                    self.notify("Minden fájl rendben van");
                }
                UiEvent::GameStarted => {
                    self.phase = Phase::Running;
                    self.install_info = InstallState::load();
                    match self.settings.after_launch {
                        AfterLaunch::Close => ctx.send_viewport_cmd(ViewportCommand::Close),
                        AfterLaunch::Minimize => {
                            ctx.send_viewport_cmd(ViewportCommand::Minimized(true))
                        }
                        AfterLaunch::KeepOpen => {}
                    }
                }
                UiEvent::GameExited { code, tail } => {
                    self.phase = Phase::Idle;
                    if code != Some(0) {
                        self.modal = Some(Modal::Crash { code, tail });
                    }
                }
                UiEvent::LoggedIn(Ok(s)) => {
                    if let Err(e) = center::save_session(&s) {
                        log::warn!("A munkamenet nem menthető: {e:#}");
                    }
                    self.notify(format!("Belépve: {}", s.username));
                    self.session = Some(s);
                    if matches!(self.modal, Some(Modal::Login { .. })) {
                        self.modal = None;
                    }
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
                    }
                    center::Check::Expired => {
                        center::clear_session();
                        self.session = None;
                        self.notify("A belépésed lejárt – lépj be újra");
                    }
                    center::Check::Unreachable => {}
                },
                UiEvent::UpdateFound(r) => {
                    if matches!(self.phase, Phase::Idle) {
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
            }
        }
    }

    fn maybe_ping(&mut self, ctx: &egui::Context) {
        if !self.branding.server.is_configured() {
            self.ping = PingState::Unconfigured;
            return;
        }
        if matches!(self.phase, Phase::Running) {
            return;
        }
        if self
            .last_ping
            .is_some_and(|t| t.elapsed() < Duration::from_secs(20))
        {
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
            let r = server_ping::ping(&host, port)
                .await
                .map_err(|e| format!("{e:#}"));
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

        let branding = self.branding.clone();
        let settings = self.settings.clone();
        let tx = self.tx.clone();
        let ctx = ctx.clone();
        self.rt.spawn(async move {
            match run_job(&branding, &settings, &account, repair, &progress).await {
                Ok(None) => {
                    let _ = tx.send(UiEvent::RepairDone);
                }
                Ok(Some(mut child)) => {
                    // A launcher a játék betöltéséig látható marad, és mutatja a haladást;
                    // a tálcára (vagy bezárásra) csak a kész főmenünél kerül.
                    let p = progress.clone();
                    let waited = tokio::task::spawn_blocking(move || {
                        let outcome = boot::wait_ready(&mut child, &launch::output_log(), &p);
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
                            watch_game(child, tx.clone(), ctx.clone(), restore);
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

    fn main_ui(&mut self, ctx: &egui::Context, time: f64, edge_grabbed: bool, opacity: f32) {
        egui::SidePanel::left("rail")
            .exact_width(chrome::RAIL_WIDTH)
            .resizable(false)
            .show_separator_line(false)
            .frame(Frame::new())
            .show(ctx, |ui| {
                ui.multiply_opacity(opacity);
                match chrome::nav_rail(ui, &self.icon, &Page::NAV, self.page.index(), edge_grabbed) {
                    Some(chrome::RailAction::Page(i)) if Page::ALL[i] != self.page => {
                        self.page = Page::ALL[i];
                        self.page_since = time;
                    }
                    Some(chrome::RailAction::OpenFolder) => open_folder(&paths::get().instance),
                    _ => {}
                }
            });
        egui::TopBottomPanel::top("titlebar")
            .exact_height(chrome::TITLE_HEIGHT)
            .show_separator_line(false)
            .frame(Frame::new())
            .show(ctx, |ui| {
                ui.multiply_opacity(opacity);
                chrome::title_bar(ui, edge_grabbed);
            });
        egui::TopBottomPanel::bottom("launchbar")
            .exact_height(LAUNCH_BAR_HEIGHT)
            .show_separator_line(false)
            .frame(Frame::new())
            .show(ctx, |ui| {
                ui.multiply_opacity(opacity);
                self.launch_bar(ui);
            });

        let page_t = pages::page_fade((time - self.page_since) as f32);
        egui::CentralPanel::default()
            .frame(Frame::new().inner_margin(Margin {
                left: 28,
                right: 28,
                top: 4,
                bottom: 20,
            }))
            .show(ctx, |ui| {
                ui.multiply_opacity(opacity * page_t);
                if page_t < 1.0 {
                    ui.add_space(10.0 * (1.0 - page_t));
                }
                match self.page {
                    Page::Home => self.home(ui, time as f32),
                    Page::Mods => self.mods_page(ui),
                    Page::Settings => self.settings_page(ui),
                }
            });
        if page_t < 1.0 {
            ctx.request_repaint();
        }
        self.modals(ctx);
        self.draw_toast(ctx);
    }

    /// Az indítási animáció alatt bárhol megfogható és mozgatható az ablak.
    fn splash_drag(&mut self, ctx: &egui::Context, edge_grabbed: bool) {
        egui::CentralPanel::default()
            .frame(Frame::new())
            .show(ctx, |ui| {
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
        let frame = Frame::new()
            .fill(Color32::from_rgb(19, 15, 46))
            .stroke(Stroke::new(1.0_f32, rgba(190, 184, 255, 55)))
            .corner_radius(CornerRadius::same(20))
            .inner_margin(Margin::same(26))
            .shadow(egui::Shadow {
                offset: [0, 16],
                blur: 48,
                spread: 0,
                color: rgba(0, 0, 0, 150),
            });
        let mut close = false;
        let mut action: Option<ModalAction> = None;

        match modal {
            Modal::Login { login, password, error, busy } => {
                let mut submit = false;
                let resp = egui::Modal::new(egui::Id::new("login"))
                    .frame(frame)
                    .backdrop_color(rgba(4, 3, 14, 170))
                    .show(ctx, |ui| {
                        ui.set_width(420.0);
                        ui.spacing_mut().item_spacing.y = 8.0;
                        ui.label(
                            RichText::new("Belépés")
                                .family(theme::display())
                                .size(26.0)
                                .color(theme::TEXT),
                        );
                        ui.label(
                            RichText::new("Lépj be a Lunarya Központban regisztrált fiókoddal.")
                                .size(13.5)
                                .color(theme::TEXT_DIM),
                        );
                        ui.add_space(6.0);
                        let r1 = ui.add(
                            TextEdit::singleline(login)
                                .hint_text("Játékosnév vagy e-mail-cím")
                                .desired_width(f32::INFINITY)
                                .margin(Margin::symmetric(12, 9))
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
                                .margin(Margin::symmetric(12, 9))
                                .char_limit(128),
                        );
                        let enter = (r1.lost_focus() || r2.lost_focus()) && ui.input(|i| i.key_pressed(Key::Enter));
                        if let Some(e) = error.as_ref() {
                            ui.colored_label(theme::ERR, e.as_str());
                        }
                        ui.add_space(6.0);
                        ui.horizontal(|ui| {
                            if widgets::button(ui, "Regisztráció", false).clicked() {
                                action = Some(ModalAction::Open("/regisztracio".into()));
                            }
                            if widgets::button(ui, "Elfelejtett jelszó", false).clicked() {
                                action = Some(ModalAction::Open("/elfelejtett-jelszo".into()));
                            }
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                let label = if *busy { "Belépés…" } else { "Belépés" };
                                if (widgets::button(ui, label, true).clicked() || enter) && !*busy {
                                    submit = true;
                                }
                            });
                        });
                        ui.add_space(2.0);
                        ui.label(
                            RichText::new(
                                "Még nincs fiókod? Regisztrálj a Központban játékosnévvel, e-mail-címmel és jelszóval.",
                            )
                            .size(12.0)
                            .color(theme::TEXT_FAINT),
                        );
                    });
                if resp.should_close() && !*busy {
                    close = true;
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
            Modal::Account => {
                let resp = egui::Modal::new(egui::Id::new("account"))
                    .frame(frame)
                    .backdrop_color(rgba(4, 3, 14, 170))
                    .show(ctx, |ui| {
                        ui.set_width(420.0);
                        ui.spacing_mut().item_spacing.y = 8.0;
                        let Some(s) = self.session.as_ref() else {
                            close = true;
                            return;
                        };
                        ui.horizontal(|ui| {
                            let (r, _) = ui.allocate_exact_size(Vec2::splat(52.0), Sense::hover());
                            widgets::avatar(ui.painter(), r.center(), 24.0, &s.username);
                            ui.vertical(|ui| {
                                ui.horizontal(|ui| {
                                    ui.label(
                                        RichText::new(&s.username)
                                            .family(theme::display())
                                            .size(24.0)
                                            .color(theme::TEXT),
                                    );
                                    if let Some(rank) = &s.rank {
                                        widgets::badge(ui, &rank.to_uppercase(), theme::ACCENT_HI);
                                    }
                                });
                                ui.label(RichText::new(&s.email).size(13.0).color(theme::TEXT_DIM));
                            });
                        });
                        ui.add_space(4.0);
                        ui.label(
                            RichText::new(
                                "A skinedet, köpenyedet, kreditedet és ticketjeidet a Lunarya Központban kezelheted.",
                            )
                            .size(13.0)
                            .color(theme::TEXT_DIM),
                        );
                        ui.add_space(6.0);
                        ui.horizontal(|ui| {
                            if widgets::button(ui, "Fiókom", true).clicked() {
                                action = Some(ModalAction::Open("/fiok".into()));
                            }
                            if widgets::button(ui, "Skin és köpeny", false).clicked() {
                                action = Some(ModalAction::Open("/fiok/skin".into()));
                            }
                            if widgets::button(ui, "Bolt", false).clicked() {
                                action = Some(ModalAction::Open("/bolt".into()));
                            }
                        });
                        ui.add_space(6.0);
                        ui.horizontal(|ui| {
                            if widgets::button(ui, "Kijelentkezés", false).clicked() {
                                action = Some(ModalAction::Logout);
                            }
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                if widgets::button(ui, "Kész", false).clicked() {
                                    close = true;
                                }
                            });
                        });
                    });
                if resp.should_close() {
                    close = true;
                }
            }
            Modal::Update { version, notes, error } => {
                let done = self.update_bytes[0].load(Ordering::Relaxed);
                let total = self.update_bytes[1].load(Ordering::Relaxed);
                egui::Modal::new(egui::Id::new("update"))
                    .frame(frame)
                    .backdrop_color(rgba(4, 3, 14, 200))
                    .show(ctx, |ui| {
                        ui.set_width(440.0);
                        ui.spacing_mut().item_spacing.y = 8.0;
                        ui.label(
                            RichText::new("Frissítés")
                                .family(theme::display())
                                .size(26.0)
                                .color(theme::TEXT),
                        );
                        ui.label(
                            RichText::new(format!(
                                "Új Lunarya launcher érhető el: {} → {}",
                                env!("CARGO_PKG_VERSION"),
                                version.trim_start_matches('v')
                            ))
                            .size(14.0)
                            .color(theme::TEXT_DIM),
                        );
                        if !notes.trim().is_empty() {
                            ScrollArea::vertical().max_height(140.0).show(ui, |ui| {
                                ui.label(RichText::new(notes.as_str()).size(13.0).color(theme::TEXT_FAINT));
                            });
                        }
                        ui.add_space(6.0);
                        match error {
                            None => {
                                let f = if total > 0 { done as f32 / total as f32 } else { 0.0 };
                                let (r, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 6.0), Sense::hover());
                                ui.painter().rect_filled(r, CornerRadius::same(3), rgba(255, 255, 255, 18));
                                let mut fill = r;
                                fill.set_width(r.width() * f.clamp(0.0, 1.0));
                                ui.painter().rect_filled(fill, CornerRadius::same(3), theme::ACCENT);
                                ui.label(
                                    RichText::new(if total > 0 && done >= total {
                                        "Telepítés, újraindítás…".to_string()
                                    } else if total > 0 {
                                        format!("Letöltés… {:.0}%", f * 100.0)
                                    } else {
                                        "Letöltés…".to_string()
                                    })
                                    .size(13.0)
                                    .color(theme::TEXT_DIM),
                                );
                            }
                            Some(e) => {
                                ui.colored_label(theme::ERR, format!("A frissítés nem sikerült: {e}"));
                                ui.add_space(6.0);
                                ui.horizontal(|ui| {
                                    if widgets::button(ui, "Újrapróbálom", true).clicked() {
                                        action = Some(ModalAction::RetryUpdate);
                                    }
                                    if widgets::button(ui, "Később", false).clicked() {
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
                    .backdrop_color(rgba(4, 3, 14, 170))
                    .show(ctx, |ui| {
                        ui.set_width(480.0);
                        ui.label(
                            RichText::new("Hiba történt")
                                .family(theme::display())
                                .size(24.0)
                                .color(theme::ERR),
                        );
                        ui.add_space(4.0);
                        ui.label(RichText::new(msg.as_str()).size(14.0).color(theme::TEXT));
                        ui.add_space(6.0);
                        ui.label(
                            RichText::new(
                                "Ellenőrizd az internetkapcsolatot, majd próbáld újra. Részletek a naplókban.",
                            )
                            .size(12.5)
                            .color(theme::TEXT_DIM),
                        );
                        ui.add_space(12.0);
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::button(ui, "Rendben", true).clicked() {
                                close = true;
                            }
                            if widgets::button(ui, "Naplók", false).clicked() {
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
                    .backdrop_color(rgba(4, 3, 14, 170))
                    .show(ctx, |ui| {
                        ui.set_width(720.0);
                        ui.label(
                            RichText::new("A játék váratlanul leállt")
                                .family(theme::display())
                                .size(24.0)
                                .color(theme::ERR),
                        );
                        ui.label(
                            RichText::new(match code {
                                Some(c) => format!("Kilépési kód: {c}"),
                                None => "A folyamat megszakadt.".to_string(),
                            })
                            .color(theme::TEXT_DIM),
                        );
                        ui.add_space(6.0);
                        Frame::new()
                            .fill(Color32::from_rgb(11, 9, 28))
                            .corner_radius(CornerRadius::same(12))
                            .inner_margin(Margin::same(12))
                            .show(ui, |ui| {
                                ScrollArea::vertical()
                                    .max_height(280.0)
                                    .stick_to_bottom(true)
                                    .show(ui, |ui| {
                                        ui.add(
                                            egui::Label::new(
                                                RichText::new(tail.as_str())
                                                    .monospace()
                                                    .size(11.5)
                                                    .color(theme::TEXT_DIM),
                                            )
                                            .wrap(),
                                        );
                                    });
                            });
                        ui.add_space(12.0);
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::button(ui, "Bezárás", true).clicked() {
                                close = true;
                            }
                            if widgets::button(ui, "Összeomlási jelentések", false).clicked() {
                                open_folder(&paths::get().instance.join("crash-reports"));
                            }
                            if widgets::button(ui, "Naplók", false).clicked() {
                                open_folder(&paths::get().logs);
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
            Some(ModalAction::Logout) => {
                if let Some(s) = self.session.take() {
                    let base = self.branding.center.base();
                    self.rt.spawn(async move { center::logout(&base, &s).await });
                }
                center::clear_session();
                self.modal = None;
                self.notify("Kijelentkeztél");
            }
            Some(ModalAction::RetryUpdate) => {
                if let Some(r) = self.pending_release.clone() {
                    if let Some(Modal::Update { error, .. }) = self.modal.as_mut() {
                        *error = None;
                    }
                    self.begin_update(ctx, r);
                }
            }
            Some(ModalAction::Open(path)) => {
                if let Err(e) = open::that_detached(self.branding.center.page(&path)) {
                    log::warn!("A böngésző nem nyitható meg: {e}");
                }
            }
            None => {}
        }
    }

    fn draw_toast(&mut self, ctx: &egui::Context) {
        let Some((msg, at)) = &self.toast else { return };
        let age = at.elapsed().as_secs_f32();
        if age > 2.6 {
            self.toast = None;
            return;
        }
        let a = theme::ease_out(age / 0.2).min(theme::ease_out((2.6 - age) / 0.3));
        egui::Area::new(egui::Id::new("toast"))
            .anchor(
                Align2::CENTER_TOP,
                Vec2::new(0.0, chrome::TITLE_HEIGHT + 4.0 + 10.0 * a),
            )
            .order(egui::Order::Foreground)
            .interactable(false)
            .show(ctx, |ui| {
                ui.multiply_opacity(a);
                Frame::new()
                    .fill(Color32::from_rgb(40, 33, 94))
                    .stroke(Stroke::new(1.0_f32, rgba(201, 196, 255, 90)))
                    .corner_radius(CornerRadius::same(99))
                    .inner_margin(Margin::symmetric(20, 10))
                    .shadow(egui::Shadow {
                        offset: [0, 8],
                        blur: 24,
                        spread: 0,
                        color: rgba(0, 0, 0, 120),
                    })
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            let (r, _) = ui.allocate_exact_size(Vec2::splat(10.0), Sense::hover());
                            ui.painter().circle_filled(r.center(), 4.0, theme::OK);
                            ui.label(RichText::new(msg.as_str()).size(14.5).color(theme::TEXT))
                        });
                    });
            });
        ctx.request_repaint();
    }

    fn persist_settings(&mut self) {
        if self.settings != self.saved_settings {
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
                if let Some(buf) =
                    image::RgbaImage::from_raw(img.size[0] as u32, img.size[1] as u32, rgba)
                {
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
        let time = ctx.input(|i| i.time);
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

        let (focused, minimized) = ctx.input(|i| {
            let vp = i.viewport();
            (vp.focused.unwrap_or(true), vp.minimized.unwrap_or(false))
        });
        let in_splash = !splash::finished(since);
        // Az animált háttér csak látható, fókuszban lévő ablaknál fut,
        // játék közben pedig egyáltalán nem (ne vegyen el CPU/GPU időt).
        let animate =
            !minimized && !matches!(self.phase, Phase::Running) && (focused || in_splash);
        self.backdrop.paint(ctx, time, animate);

        let edge = chrome::resize_edges(ctx);
        let opacity = splash::content_opacity(since);
        if opacity > 0.0 {
            self.main_ui(ctx, time, edge, opacity);
        } else if self.frame_no == 2 {
            // Bemelegítés: a főképernyő egyszer, láthatatlanul elkészül, amíg a logó még
            // nem látszik. Így a betűk és alakzatok előkészítése nem az áttűnés közepén
            // akasztja meg az animációt.
            self.main_ui(ctx, time, edge, 0.0);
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
        if animate || matches!(self.phase, Phase::Working { .. }) {
            ctx.request_repaint_after(Duration::from_millis(33));
        }
        self.handle_screenshot(ctx, since);
    }

    fn clear_color(&self, _visuals: &egui::Visuals) -> [f32; 4] {
        [0.035, 0.027, 0.105, 1.0]
    }
}

// ── Segédfüggvények ──────────────────────────────────────────────────

async fn run_job(
    b: &Branding,
    s: &Settings,
    account: &Session,
    repair: bool,
    p: &Progress,
) -> anyhow::Result<Option<Child>> {
    let prep = install::prepare(b, s, repair, p).await?;
    if repair {
        return Ok(None);
    }
    p.stage("Játék indítása...");
    let auto_join = s.auto_join && b.server.is_configured();
    let cmd = launch::build_command(&prep, s, b, account, auto_join)?;
    Ok(Some(launch::spawn(&cmd, s)?))
}

/// Külön szálon megvárja a játék kilépését.
fn watch_game(mut child: Child, tx: Sender<UiEvent>, ctx: egui::Context, restore: bool) {
    std::thread::Builder::new()
        .name("game-watch".into())
        .spawn(move || {
            let code = child.wait().ok().and_then(|s| s.code());
            log::info!("A játék kilépett: {code:?}");
            let tail = if code == Some(0) {
                String::new()
            } else {
                launch::output_tail(60)
            };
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

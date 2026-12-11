//! A telepítő ablaka: a launcher arculatával (csillagos égbolt, lila gombok).

use crate::payload::Payload;
use crate::setup::{self, Installed, Options};
use crate::ui::{theme, widgets};
use eframe::egui::{
    self, Align, Align2, Color32, CornerRadius, FontId, Frame, Layout, Margin, Pos2, Rect, RichText, Sense,
    Stroke, StrokeKind, TextureHandle, Vec2, ViewportCommand,
};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use widgets::WindowButton;

const W: f32 = 780.0;
const H: f32 = 480.0;
const TITLE_H: f32 = 44.0;
const LEFT_W: f32 = 300.0;

pub enum Mode {
    Install { payload: Payload, existing: Option<Installed> },
    Uninstall { dir: PathBuf },
    /// A fájlból hiányzik a kliens (csak a telepítő váza, csomag nélkül).
    Incomplete,
}

#[derive(Clone, PartialEq)]
enum Step {
    Ready,
    Working,
    Done,
    Failed(String),
}

#[derive(Default)]
struct Shared {
    progress: f32,
    label: String,
    result: Option<Result<(), String>>,
}

pub fn run(mode: Mode) -> i32 {
    let self_delete: Arc<Mutex<Option<PathBuf>>> = Arc::new(Mutex::new(None));
    let exit_code = Arc::new(Mutex::new(0));
    let title = match mode {
        Mode::Install { .. } => "Lunarya Kliens – Telepítő",
        Mode::Uninstall { .. } => "Lunarya Kliens – Eltávolítás",
        Mode::Incomplete => "Lunarya Kliens – Telepítő",
    };
    let mut viewport = egui::ViewportBuilder::default()
        .with_title(title)
        .with_decorations(false)
        .with_resizable(false)
        .with_inner_size([W, H]);
    if let Ok(icon) = eframe::icon_data::from_png_bytes(include_bytes!("../../assets/icon.png")) {
        viewport = viewport.with_icon(Arc::new(icon));
    }
    let options = eframe::NativeOptions {
        viewport,
        vsync: true,
        centered: true,
        ..Default::default()
    };
    let sd = self_delete.clone();
    let ec = exit_code.clone();
    let result = eframe::run_native(
        title,
        options,
        Box::new(move |cc| Ok(Box::new(SetupApp::new(cc, mode, sd, ec)))),
    );
    if let Some(dir) = self_delete.lock().ok().and_then(|g| g.clone()) {
        setup::schedule_self_delete(&dir);
    }
    if let Err(e) = result {
        eprintln!("A telepítő ablaka nem nyílt meg: {e}");
        return 1;
    }
    exit_code.lock().map(|c| *c).unwrap_or(0)
}

struct SetupApp {
    mode: Mode,
    step: Step,
    dir: PathBuf,
    desktop: bool,
    delete_data: bool,
    shared: Arc<Mutex<Shared>>,
    shown: f32,
    work_started: f64,
    backdrop: theme::Backdrop,
    gradient: TextureHandle,
    danger: TextureHandle,
    logo: TextureHandle,
    hwnd: isize,
    styled: bool,
    self_delete: Arc<Mutex<Option<PathBuf>>>,
    exit_code: Arc<Mutex<i32>>,
    /// Eltávolításkor: a telepített verzió (a bal oldali címkéhez).
    installed_ver: Option<String>,
    screenshot: Option<PathBuf>,
    frame_no: u32,
    shot_requested: bool,
}

fn load_png(ctx: &egui::Context, name: &str, bytes: &[u8]) -> TextureHandle {
    let img = image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
        .map(|i| i.to_rgba8())
        .unwrap_or_else(|_| image::RgbaImage::new(1, 1));
    let size = [img.width() as usize, img.height() as usize];
    let color = egui::ColorImage::from_rgba_unmultiplied(size, img.as_raw());
    let options = egui::TextureOptions {
        mipmap_mode: Some(egui::TextureFilter::Linear),
        ..egui::TextureOptions::LINEAR
    };
    ctx.load_texture(name, color, options)
}

/// Vízszintes színátmenet (a piros „Eltávolítás” gombhoz).
fn gradient(ctx: &egui::Context, name: &str, from: [f32; 3], to: [f32; 3]) -> TextureHandle {
    const N: usize = 256;
    let mut px = Vec::with_capacity(N * 4);
    for i in 0..N {
        let t = i as f32 / (N - 1) as f32;
        for c in 0..3 {
            px.push((from[c] + (to[c] - from[c]) * t) as u8);
        }
        px.push(255);
    }
    ctx.load_texture(
        name,
        egui::ColorImage::from_rgba_unmultiplied([N, 1], &px),
        egui::TextureOptions::LINEAR,
    )
}

impl SetupApp {
    fn new(
        cc: &eframe::CreationContext<'_>,
        mode: Mode,
        self_delete: Arc<Mutex<Option<PathBuf>>>,
        exit_code: Arc<Mutex<i32>>,
    ) -> Self {
        theme::install(&cc.egui_ctx);
        let (dir, desktop) = match &mode {
            Mode::Install { existing: Some(i), .. } => (i.dir.clone(), setup::has_desktop_shortcut()),
            Mode::Install { existing: None, .. } => (setup::default_dir(), true),
            Mode::Uninstall { dir } => (dir.clone(), false),
            Mode::Incomplete => (setup::default_dir(), false),
        };
        let mut app = Self {
            mode,
            step: Step::Ready,
            dir,
            desktop,
            delete_data: false,
            shared: Arc::new(Mutex::new(Shared::default())),
            shown: 0.0,
            work_started: 0.0,
            backdrop: theme::Backdrop::new(),
            gradient: theme::gradient_texture(&cc.egui_ctx),
            danger: gradient(&cc.egui_ctx, "danger-gradient", [214.0, 48.0, 76.0], [244.0, 104.0, 128.0]),
            logo: load_png(&cc.egui_ctx, "logo", include_bytes!("../../assets/logo.png")),
            hwnd: 0,
            styled: false,
            self_delete,
            exit_code,
            installed_ver: setup::installed().map(|i| i.version).filter(|v| !v.is_empty()),
            screenshot: std::env::var_os("LUNARYA_SCREENSHOT").map(PathBuf::from),
            frame_no: 0,
            shot_requested: false,
        };
        // Fejlesztői segédlet a képernyőképekhez: LUNARYA_SETUP_STEP=working|done|failed
        if app.screenshot.is_some() {
            match std::env::var("LUNARYA_SETUP_STEP").unwrap_or_default().as_str() {
                "working" => {
                    app.step = Step::Working;
                    app.shown = 0.62;
                    if let Ok(mut s) = app.shared.lock() {
                        s.progress = 0.62;
                        s.label = "Parancsikonok létrehozása…".into();
                    }
                }
                "done" => app.step = Step::Done,
                "failed" => {
                    app.step = Step::Failed(
                        "A Lunarya Launcher nem cserélhető le (zárd be a Lunarya Launchert): hozzáférés megtagadva."
                            .into(),
                    )
                }
                _ => {}
            }
        }
        app
    }

    fn is_update(&self) -> bool {
        matches!(self.mode, Mode::Install { existing: Some(_), .. })
    }

    fn start(&mut self, ctx: &egui::Context) {
        if let Ok(mut s) = self.shared.lock() {
            *s = Shared::default();
        }
        self.step = Step::Working;
        self.shown = 0.0;
        self.work_started = ctx.input(|i| i.time);
        let shared = self.shared.clone();
        let ctx2 = ctx.clone();
        let report = move |p: f32, label: &str| {
            if let Ok(mut s) = shared.lock() {
                s.progress = p;
                s.label = label.to_string();
            }
            ctx2.request_repaint();
        };
        let shared = self.shared.clone();
        let ctx3 = ctx.clone();
        match &self.mode {
            Mode::Install { payload, .. } => {
                let payload = payload.clone();
                let opts = Options { dir: self.dir.clone(), desktop: self.desktop };
                std::thread::spawn(move || {
                    let r = std::env::current_exe()
                        .map_err(|e| format!("A telepítő nem találja saját magát: {e}"))
                        .and_then(|exe| setup::install(&exe, &payload, &opts, &report));
                    if let Ok(mut s) = shared.lock() {
                        s.result = Some(r);
                    }
                    ctx3.request_repaint();
                });
            }
            Mode::Uninstall { dir } => {
                let dir = dir.clone();
                let delete = self.delete_data;
                std::thread::spawn(move || {
                    let r = setup::uninstall(&dir, delete, &report);
                    if let Ok(mut s) = shared.lock() {
                        s.result = Some(r);
                    }
                    ctx3.request_repaint();
                });
            }
            Mode::Incomplete => {}
        }
    }

    /// A háttérszál eredményének átvétele (legalább egy rövid animáció után).
    fn poll(&mut self, ctx: &egui::Context) {
        if self.step != Step::Working || self.screenshot.is_some() {
            return;
        }
        let (target, result) = match self.shared.lock() {
            Ok(s) => (s.progress, s.result.clone()),
            Err(_) => return,
        };
        let dt = ctx.input(|i| i.stable_dt).min(0.1);
        self.shown += (target - self.shown) * (1.0 - (-dt * 7.0).exp());
        let elapsed = ctx.input(|i| i.time) - self.work_started;
        match result {
            Some(Ok(())) if elapsed > 1.1 && self.shown > 0.97 => {
                self.step = Step::Done;
                if let Mode::Uninstall { dir } = &self.mode {
                    if let Ok(mut g) = self.self_delete.lock() {
                        *g = Some(dir.clone());
                    }
                }
            }
            Some(Err(e)) => {
                self.step = Step::Failed(e);
                if let Ok(mut c) = self.exit_code.lock() {
                    *c = 1;
                }
            }
            _ => {}
        }
        ctx.request_repaint();
    }

    fn title_bar(&self, ui: &mut egui::Ui) {
        let rect = ui.max_rect();
        let ctx = ui.ctx().clone();
        let drag = ui.interact(rect, ui.id().with("drag"), Sense::click_and_drag());
        if drag.drag_started_by(egui::PointerButton::Primary) {
            ctx.send_viewport_cmd(ViewportCommand::StartDrag);
        }
        let painter = ui.painter();
        let name = painter.text(
            Pos2::new(rect.left() + 22.0, rect.center().y),
            Align2::LEFT_CENTER,
            "LUNARYA",
            FontId::new(15.0, theme::display()),
            theme::TEXT,
        );
        let label = match self.mode {
            Mode::Install { .. } | Mode::Incomplete => "TELEPÍTŐ",
            Mode::Uninstall { .. } => "ELTÁVOLÍTÁS",
        };
        painter.text(
            Pos2::new(name.right() + 8.0, rect.center().y + 1.0),
            Align2::LEFT_CENTER,
            label,
            FontId::new(10.0, theme::bold()),
            theme::TEXT_FAINT,
        );
        let buttons = Rect::from_min_max(
            Pos2::new(rect.right() - 2.0 * 46.0 - 12.0, rect.top() + 4.0),
            Pos2::new(rect.right() - 8.0, rect.bottom() - 4.0),
        );
        let mut b = ui.new_child(egui::UiBuilder::new().max_rect(buttons).layout(Layout::right_to_left(Align::Center)));
        b.spacing_mut().item_spacing.x = 2.0;
        let working = self.step == Step::Working;
        b.add_enabled_ui(!working, |ui| {
            if widgets::window_button(ui, WindowButton::Close).on_hover_text("Bezárás").clicked() {
                ctx.send_viewport_cmd(ViewportCommand::Close);
            }
        });
        if widgets::window_button(&mut b, WindowButton::Minimize).on_hover_text("Kis méret").clicked() {
            ctx.send_viewport_cmd(ViewportCommand::Minimized(true));
        }
    }

    /// Bal oldal: a Lunarya embléma fénnyel, alatta a verzió és a készítők.
    fn left(&self, ui: &mut egui::Ui, rect: Rect, time: f64) {
        let painter = ui.painter_at(rect);
        let c = Pos2::new(rect.center().x + 6.0, rect.top() + 170.0);
        let pulse = 0.5 + 0.5 * ((time * 1.3).sin() as f32);
        theme::radial_glow(&painter, c, 170.0, theme::rgba(140, 120, 255, (46.0 + 18.0 * pulse) as u8));
        let size = 236.0;
        painter.image(
            self.logo.id(),
            Rect::from_center_size(c, Vec2::splat(size)),
            Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
            Color32::WHITE,
        );
        // Készítők (minden oldalon)
        let label = painter.layout_no_wrap("Készítők: ".into(), FontId::proportional(12.0), theme::TEXT_FAINT);
        let names = painter.layout_no_wrap(setup::PUBLISHER.into(), FontId::new(12.0, theme::bold()), theme::ACCENT_HI);
        let y = rect.top() + 356.0;
        let x0 = c.x - (label.size().x + names.size().x) / 2.0;
        let lw = label.size().x;
        painter.galley(Pos2::new(x0, y - label.size().y / 2.0), label, theme::TEXT_FAINT);
        painter.galley(Pos2::new(x0 + lw, y - names.size().y / 2.0), names, theme::ACCENT_HI);

        let ver = match &self.mode {
            Mode::Install { payload, .. } => {
                let mut v = format!("v{}", payload.meta.version);
                if !payload.meta.built.is_empty() {
                    v.push_str(&format!("  ·  {}", payload.meta.built));
                }
                v
            }
            Mode::Uninstall { .. } => match &self.installed_ver {
                Some(v) => format!("Telepítve: v{v}"),
                None => return,
            },
            Mode::Incomplete => return,
        };
        let galley = painter.layout_no_wrap(ver, FontId::new(12.0, theme::bold()), theme::TEXT_DIM);
        let chip = Rect::from_center_size(
            Pos2::new(c.x, rect.top() + 318.0),
            galley.size() + Vec2::new(26.0, 12.0),
        );
        painter.rect_filled(chip, CornerRadius::same(255), theme::rgba(255, 255, 255, 14));
        painter.rect_stroke(chip, CornerRadius::same(255), Stroke::new(1.0_f32, theme::rgba(190, 184, 255, 36)), StrokeKind::Inside);
        painter.galley(chip.center() - galley.size() / 2.0, galley, theme::TEXT_DIM);
    }

    fn right(&mut self, ui: &mut egui::Ui, ctx: &egui::Context) {
        ui.spacing_mut().item_spacing.y = 6.0;
        if matches!(self.mode, Mode::Incomplete) {
            self.incomplete(ui, ctx);
            return;
        }
        let uninstall = matches!(self.mode, Mode::Uninstall { .. });
        match (uninstall, self.step.clone()) {
            (false, Step::Ready) => self.install_ready(ui, ctx),
            (true, Step::Ready) => self.uninstall_ready(ui, ctx),
            (_, Step::Working) => self.working(ui),
            (_, Step::Done) => self.done(ui, ctx),
            (_, Step::Failed(msg)) => self.failed(ui, ctx, &msg),
        }
    }

    fn kicker(ui: &mut egui::Ui, text: &str, color: Color32) {
        ui.label(RichText::new(text).size(12.0).family(theme::bold()).color(color));
    }

    fn heading(ui: &mut egui::Ui, text: &str) {
        ui.label(RichText::new(text).size(34.0).family(theme::display()).color(theme::TEXT));
    }

    fn sub(ui: &mut egui::Ui, text: &str) {
        ui.add(egui::Label::new(RichText::new(text).size(14.5).color(theme::TEXT_DIM)).wrap());
    }

    fn install_ready(&mut self, ui: &mut egui::Ui, ctx: &egui::Context) {
        let Mode::Install { payload, existing } = &self.mode else {
            return;
        };
        let new_ver = payload.meta.version.clone();
        let size = payload.meta.size;
        let update = existing.is_some();
        let old_ver = existing.as_ref().map(|e| e.version.clone()).unwrap_or_default();
        Self::kicker(ui, if update { "FRISSÍTÉS" } else { "TELEPÍTÉS" }, theme::ACCENT_HI);
        Self::heading(ui, "Lunarya Kliens");
        if !update {
            Self::sub(
                ui,
                "Optimalizált Minecraft-kliens a Lunarya szerverhez: egy kattintással csatlakozol, \
                 modulokkal (Jobb Shift) és saját lila felülettel.",
            );
        } else if old_ver.is_empty() || old_ver == new_ver {
            Self::sub(
                ui,
                "A Lunarya Kliens már telepítve van – a telepítő felrakja a legfrissebb buildet. \
                 A világaid és a beállításaid megmaradnak.",
            );
        } else {
            Self::sub(
                ui,
                &format!(
                    "A gépeden a {old_ver} verzió van, ez a telepítő a {new_ver} verzióra frissíti. \
                     A világaid és a beállításaid megmaradnak."
                ),
            );
        }
        ui.add_space(12.0);

        widgets::card_with(ui, Margin::symmetric(18, 8), |ui| {
            ui.horizontal(|ui| {
                ui.set_min_height(50.0);
                ui.vertical(|ui| {
                    ui.add_space(6.0);
                    ui.spacing_mut().item_spacing.y = 1.0;
                    ui.label(RichText::new("Telepítés helye").size(14.0).family(theme::bold()).color(theme::TEXT));
                    let shown = elide_path(&self.dir, 46);
                    ui.label(RichText::new(shown).size(12.0).color(theme::TEXT_FAINT))
                        .on_hover_text(self.dir.display().to_string());
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let resp = ui
                        .add_enabled_ui(!update, |ui| widgets::button(ui, "Tallózás…", false))
                        .inner;
                    let resp = if update {
                        resp.on_disabled_hover_text("Frissítéskor a meglévő helyére települ.")
                    } else {
                        resp
                    };
                    if resp.clicked() {
                        if let Some(p) = setup::pick_folder(self.hwnd, &self.dir) {
                            self.dir = setup::normalize_dir(p);
                        }
                    }
                });
            });
            divider(ui);
            ui.horizontal(|ui| {
                ui.set_min_height(46.0);
                ui.vertical(|ui| {
                    ui.add_space(5.0);
                    ui.spacing_mut().item_spacing.y = 1.0;
                    ui.label(RichText::new("Parancsikon az asztalon").size(14.0).family(theme::bold()).color(theme::TEXT));
                    ui.label(RichText::new("A Start menübe mindenképp bekerül.").size(12.0).color(theme::TEXT_FAINT));
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    widgets::toggle(ui, &mut self.desktop, true);
                });
            });
        });

        ui.add_space(8.0);
        let mb = (size as f32 / 1_048_576.0).max(1.0);
        ui.label(
            RichText::new(format!(
                "Nem kell rendszergazdai jog  ·  {mb:.0} MB  ·  a játékfájlokat a launcher tölti le"
            ))
            .size(12.0)
            .color(theme::TEXT_FAINT),
        );

        let label = if update { "FRISSÍTÉS" } else { "TELEPÍTÉS" };
        if self.bottom_buttons(ui, label, false, None) == Some(true) {
            self.start(ctx);
        }
    }

    fn uninstall_ready(&mut self, ui: &mut egui::Ui, ctx: &egui::Context) {
        Self::kicker(ui, "ELTÁVOLÍTÁS", theme::ERR);
        Self::heading(ui, "Lunarya Kliens");
        Self::sub(
            ui,
            "Eltávolítjuk a Lunarya Launchert, a parancsikonokat és a Windows „Alkalmazások” bejegyzését.",
        );
        ui.add_space(12.0);
        // a régi (1.x) és az új (2.x) launcher adatmappája, amelyik létezik
        let data = [setup::launcher_data_dir(), setup::data_dir()]
            .into_iter()
            .flatten()
            .filter(|d| d.is_dir())
            .map(|d| d.display().to_string())
            .collect::<Vec<_>>();
        let data = if data.is_empty() {
            setup::launcher_data_dir().map(|d| d.display().to_string()).unwrap_or_default()
        } else {
            data.join(", ")
        };
        widgets::card_with(ui, Margin::symmetric(18, 10), |ui| {
            ui.horizontal(|ui| {
                ui.set_min_height(40.0);
                ui.label(RichText::new("A játékadatok törlése is").size(14.0).family(theme::bold()).color(theme::TEXT));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    widgets::toggle(ui, &mut self.delete_data, true);
                });
            });
            ui.add(
                egui::Label::new(
                    RichText::new(format!(
                        "Világok, beállítások, képernyőképek és a letöltött játékfájlok ({data}). \
                         Ha kikapcsolva hagyod, egy újratelepítés után minden megmarad."
                    ))
                    .size(12.0)
                    .color(if self.delete_data { theme::WARN } else { theme::TEXT_FAINT }),
                )
                .wrap(),
            );
        });
        match self.bottom_buttons(ui, "ELTÁVOLÍTÁS", true, Some("Mégse")) {
            Some(true) => self.start(ctx),
            Some(false) => ctx.send_viewport_cmd(ViewportCommand::Close),
            None => {}
        }
    }

    fn working(&mut self, ui: &mut egui::Ui) {
        let uninstall = matches!(self.mode, Mode::Uninstall { .. });
        Self::kicker(
            ui,
            if uninstall { "ELTÁVOLÍTÁS FOLYAMATBAN" } else { "TELEPÍTÉS FOLYAMATBAN" },
            theme::ACCENT_HI,
        );
        Self::heading(ui, "Egy pillanat…");
        Self::sub(ui, if uninstall { "A Lunarya Kliens lekerül a gépedről." } else { "A Lunarya Kliens felkerül a gépedre." });
        ui.add_space(40.0);
        let label = self.shared.lock().map(|s| s.label.clone()).unwrap_or_default();
        let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 12.0), Sense::hover());
        let painter = ui.painter();
        let r = CornerRadius::same(6);
        painter.rect_filled(rect, r, theme::rgba(255, 255, 255, 18));
        let p = self.shown.clamp(0.0, 1.0);
        if p > 0.01 {
            let fill = Rect::from_min_size(rect.min, Vec2::new((rect.width() * p).max(12.0), rect.height()));
            let tex = if uninstall { &self.danger } else { &self.gradient };
            painter.add(egui::Shape::Rect(
                egui::epaint::RectShape::filled(fill, r, Color32::WHITE)
                    .with_texture(tex.id(), Rect::from_min_max(Pos2::ZERO, Pos2::new(p.max(0.05), 1.0))),
            ));
        }
        ui.add_space(6.0);
        ui.horizontal(|ui| {
            ui.label(RichText::new(label).size(13.0).color(theme::TEXT_DIM));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.label(RichText::new(format!("{:.0}%", p * 100.0)).size(13.0).family(theme::bold()).color(theme::TEXT));
            });
        });
    }

    fn done(&mut self, ui: &mut egui::Ui, ctx: &egui::Context) {
        let uninstall = matches!(self.mode, Mode::Uninstall { .. });
        let (rect, _) = ui.allocate_exact_size(Vec2::new(54.0, 54.0), Sense::hover());
        let painter = ui.painter();
        let c = rect.center();
        painter.circle_filled(c, 26.0, if uninstall { theme::rgba(255, 255, 255, 22) } else { theme::ACCENT_DEEP });
        painter.circle_stroke(c, 26.0, Stroke::new(1.0_f32, theme::rgba(201, 196, 255, 90)));
        let s = Stroke::new(3.0_f32, Color32::WHITE);
        painter.line_segment([c + Vec2::new(-10.0, 1.0), c + Vec2::new(-3.0, 8.0)], s);
        painter.line_segment([c + Vec2::new(-3.0, 8.0), c + Vec2::new(11.0, -7.0)], s);
        ui.add_space(6.0);
        if uninstall {
            Self::heading(ui, "Eltávolítva");
            Self::sub(
                ui,
                if self.delete_data {
                    "A Lunarya Kliens és a játékadatai lekerültek a gépedről. Köszönjük, hogy játszottál!"
                } else {
                    "A Lunarya Kliens lekerült a gépedről. A világaid és a beállításaid megmaradtak, \
                     egy újratelepítés után ott folytathatod, ahol abbahagytad."
                },
            );
            if self.bottom_buttons(ui, "BEZÁRÁS", false, None).is_some() {
                ctx.send_viewport_cmd(ViewportCommand::Close);
            }
            return;
        }
        Self::heading(ui, if self.is_update() { "Frissítve!" } else { "Kész!" });
        Self::sub(
            ui,
            if self.desktop {
                "A Lunarya Kliens telepítve. A Start menüből és az asztalról is elindíthatod."
            } else {
                "A Lunarya Kliens telepítve. A Start menüből elindíthatod."
            },
        );
        match self.bottom_buttons(ui, "INDÍTÁS", false, Some("Bezárás")) {
            Some(true) => {
                if let Err(e) = setup::launch(&self.dir) {
                    self.step = Step::Failed(e);
                } else {
                    ctx.send_viewport_cmd(ViewportCommand::Close);
                }
            }
            Some(false) => ctx.send_viewport_cmd(ViewportCommand::Close),
            None => {}
        }
    }

    fn incomplete(&mut self, ui: &mut egui::Ui, ctx: &egui::Context) {
        Self::kicker(ui, "HIÁNYOS TELEPÍTŐ", theme::ERR);
        Self::heading(ui, "Ebből hiányzik a kliens");
        Self::sub(
            ui,
            "Ez a fájl csak a telepítő váza, a Lunarya Kliens nincs benne, ezért nem tud telepíteni. \
             Használd a teljes LunaryaSetup.exe-t (kb. 10 MB) – ezt a python build_all.py \
             készíti el a dist mappába.",
        );
        if self.bottom_buttons(ui, "BEZÁRÁS", false, None).is_some() {
            ctx.send_viewport_cmd(ViewportCommand::Close);
        }
    }

    fn failed(&mut self, ui: &mut egui::Ui, ctx: &egui::Context, msg: &str) {
        Self::kicker(ui, "HIBA", theme::ERR);
        Self::heading(ui, "Ez nem sikerült");
        ui.add_space(4.0);
        widgets::card_with(ui, Margin::symmetric(16, 12), |ui| {
            ui.add(egui::Label::new(RichText::new(msg).size(13.5).color(theme::TEXT)).wrap());
        });
        match self.bottom_buttons(ui, "ÚJRA", false, Some("Bezárás")) {
            Some(true) => self.start(ctx),
            Some(false) => ctx.send_viewport_cmd(ViewportCommand::Close),
            None => {}
        }
    }

    /// Lent jobbra a fő gomb (és mellette egy másodlagos).
    /// `Some(true)`: fő gomb, `Some(false)`: másodlagos.
    fn bottom_buttons(&self, ui: &mut egui::Ui, primary: &str, danger: bool, secondary: Option<&str>) -> Option<bool> {
        let full = ui.max_rect();
        let row = Rect::from_min_max(Pos2::new(full.left(), full.bottom() - 56.0), full.max);
        let mut out = None;
        let mut child = ui.new_child(egui::UiBuilder::new().max_rect(row).layout(Layout::right_to_left(Align::Center)));
        child.spacing_mut().item_spacing.x = 12.0;
        let tex = if danger { &self.danger } else { &self.gradient };
        if widgets::play_button(&mut child, primary, true, Vec2::new(214.0, 52.0), tex).clicked() {
            out = Some(true);
        }
        if let Some(s) = secondary {
            if widgets::button(&mut child, s, false).clicked() {
                out = Some(false);
            }
        }
        out
    }

    fn handle_screenshot(&mut self, ctx: &egui::Context) {
        let Some(path) = self.screenshot.clone() else {
            return;
        };
        if !self.shot_requested {
            if self.frame_no < 12 {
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
                    let _ = buf.save(&path);
                }
                self.screenshot = None;
                ctx.send_viewport_cmd(ViewportCommand::Close);
            }
            None => ctx.request_repaint(),
        }
    }
}

impl eframe::App for SetupApp {
    fn update(&mut self, ctx: &egui::Context, frame: &mut eframe::Frame) {
        self.frame_no += 1;
        if !self.styled {
            self.styled = true;
            self.hwnd = style_native_window(frame);
        }
        // Munka közben nem zárható be (félbemaradt telepítés ne legyen).
        if ctx.input(|i| i.viewport().close_requested()) && self.step == Step::Working && !self.shot_requested {
            ctx.send_viewport_cmd(ViewportCommand::CancelClose);
        }
        if ctx.input(|i| i.key_pressed(egui::Key::Escape)) && self.step != Step::Working {
            ctx.send_viewport_cmd(ViewportCommand::Close);
        }
        self.poll(ctx);
        let time = ctx.input(|i| i.time);
        let focused = ctx.input(|i| i.viewport().focused.unwrap_or(true));
        self.backdrop.paint(ctx, time, focused);

        egui::CentralPanel::default().frame(Frame::new()).show(ctx, |ui| {
            let full = ui.max_rect();
            let title = Rect::from_min_size(full.min, Vec2::new(full.width(), TITLE_H));
            let mut t = ui.new_child(egui::UiBuilder::new().max_rect(title));
            self.title_bar(&mut t);

            let left = Rect::from_min_max(Pos2::new(full.left(), title.bottom()), Pos2::new(full.left() + LEFT_W, full.bottom()));
            self.left(ui, left, time);

            let right = Rect::from_min_max(
                Pos2::new(full.left() + LEFT_W + 10.0, title.bottom() + 22.0),
                Pos2::new(full.right() - 34.0, full.bottom() - 26.0),
            );
            let mut r = ui.new_child(egui::UiBuilder::new().max_rect(right).layout(Layout::top_down(Align::Min)));
            self.right(&mut r, ctx);
        });

        if focused || self.step == Step::Working {
            ctx.request_repaint_after(std::time::Duration::from_millis(33));
        }
        self.handle_screenshot(ctx);
    }
}

fn divider(ui: &mut egui::Ui) {
    let (r, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 1.0), Sense::hover());
    ui.painter()
        .line_segment([r.left_center(), r.right_center()], Stroke::new(1.0_f32, theme::rgba(190, 184, 255, 16)));
}

/// Hosszú útvonal rövidítése a közepéből (…).
fn elide_path(p: &Path, max: usize) -> String {
    let s = p.display().to_string();
    let chars: Vec<char> = s.chars().collect();
    if chars.len() <= max {
        return s;
    }
    let keep = max.saturating_sub(1);
    let head = keep / 3;
    let tail = keep - head;
    let a: String = chars[..head].iter().collect();
    let b: String = chars[chars.len() - tail..].iter().collect();
    format!("{a}…{b}")
}

/// Windows 11: lekerekített sarkok és lila szegély; visszaadja az ablak azonosítóját.
#[cfg(windows)]
fn style_native_window(frame: &eframe::Frame) -> isize {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};

    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(hwnd: isize, attr: u32, value: *const core::ffi::c_void, size: u32) -> i32;
    }
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWCP_ROUND: u32 = 2;

    let Ok(handle) = frame.window_handle() else {
        return 0;
    };
    let RawWindowHandle::Win32(h) = handle.as_raw() else {
        return 0;
    };
    let hwnd = h.hwnd.get();
    let border: u32 = 0x008C_3A46;
    unsafe {
        DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &DWMWCP_ROUND as *const u32 as *const _, 4);
        DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, &border as *const u32 as *const _, 4);
    }
    hwnd
}

#[cfg(not(windows))]
fn style_native_window(_frame: &eframe::Frame) -> isize {
    0
}

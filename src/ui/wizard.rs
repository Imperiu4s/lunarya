//! Új példány varázsló: forrás (üres / modcsomag / importálás) → verzió és betöltő → név.
//! A modcsomagok telepítése (Modrinthről vagy .mrpack fájlból) is innen indul.

use super::instance_ui::{paint_cover, Tab};
use super::theme::{self, mix, p, rgba};
use super::widgets::{self, Btn};
use super::{icons, LauncherApp, Page, UiEvent};
use crate::game::instances::{self, Instance, Loader};
use crate::game::modrinth::{self, ContentKind};
use crate::notifications::Kind;
use crate::progress::Progress;
use eframe::egui::{
    self, Align, Align2, CursorIcon, Frame, Layout, Margin, Pos2, Rect, Response, RichText,
    ScrollArea, Sense, Stroke, StrokeKind, Ui, Vec2,
};
use std::collections::HashSet;
use std::sync::Arc;

#[derive(Clone, Debug)]
pub struct McVersion {
    pub id: String,
    pub release: bool,
    pub date: String,
}

#[derive(Clone, Debug, Default)]
pub struct VersionList {
    pub all: Vec<McVersion>,
    pub fabric: HashSet<String>,
}

/// A Mojang verziólistája és a Fabric által támogatott verziók.
pub async fn fetch_versions() -> anyhow::Result<VersionList> {
    let (m, f) = tokio::join!(crate::game::versions::manifest(), crate::game::fabric::game_versions());
    let all = m?
        .versions
        .into_iter()
        .filter(|v| v.kind == "release" || v.kind == "snapshot")
        .map(|v| McVersion {
            release: v.kind == "release",
            date: v.release_time.get(..10).unwrap_or("").replace('-', ". "),
            id: v.id,
        })
        .collect();
    Ok(VersionList { all, fabric: f.unwrap_or_default().into_iter().collect() })
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Step {
    Source,
    Version,
    Name,
    Import,
}

pub struct Wizard {
    pub step: Step,
    pub loader: Loader,
    pub version: Option<String>,
    pub name: String,
    pub name_edited: bool,
    pub snapshots: bool,
    pub query: String,
    pub error: Option<String>,
}

impl Default for Wizard {
    fn default() -> Self {
        Self {
            step: Step::Source,
            loader: Loader::Fabric,
            version: None,
            name: String::new(),
            name_edited: false,
            snapshots: false,
            query: String::new(),
            error: None,
        }
    }
}

impl Wizard {
    fn default_name(&self) -> String {
        match (&self.version, self.loader) {
            (Some(v), Loader::Fabric) => format!("Fabric {v}"),
            (Some(v), Loader::Vanilla) => format!("Minecraft {v}"),
            (None, _) => "Új példány".into(),
        }
    }
}

/// Egy futó modcsomag-telepítés.
pub struct PackJob {
    pub title: String,
    pub progress: Arc<Progress>,
}

impl LauncherApp {
    /// A varázsló megnyitása (a verziólista betöltése a háttérben indul).
    pub(super) fn new_instance(&mut self, ctx: &egui::Context) {
        self.instance_ui.wizard = Some(Wizard::default());
        self.ensure_versions(ctx);
    }

    fn ensure_versions(&mut self, ctx: &egui::Context) {
        if self.instance_ui.versions.is_some() || self.instance_ui.versions_loading {
            return;
        }
        self.instance_ui.versions_loading = true;
        let (tx, ctx) = (self.tx.clone(), ctx.clone());
        self.rt.spawn(async move {
            let r = fetch_versions().await.map_err(|e| format!("{e:#}"));
            let _ = tx.send(UiEvent::Versions(r));
            ctx.request_repaint();
        });
    }

    /// Modcsomag a Böngészésből: új példányként települ.
    pub(super) fn install_modpack(&mut self, ctx: &egui::Context, hit: &modrinth::Hit) {
        if self.instance_ui.pack_job.is_some() {
            self.toast("Egy modcsomag már települ");
            return;
        }
        let progress = Progress::new();
        self.instance_ui.pack_job = Some(PackJob { title: hit.title.clone(), progress: progress.clone() });
        self.notify(Kind::Info, "Modcsomag telepítése", format!("{} – a Példányok oldalon követheted.", hit.title));
        let (tx, ctx) = (self.tx.clone(), ctx.clone());
        let (id, title, icon) = (hit.project_id.clone(), hit.title.clone(), hit.icon_url.clone());
        self.rt.spawn(async move {
            let r = modrinth::install_modpack(&id, &title, icon, &progress).await.map_err(|e| format!("{e:#}"));
            let _ = tx.send(UiEvent::PackInstalled(r));
            ctx.request_repaint();
        });
    }

    /// Helyi .mrpack fájl importálása.
    fn import_mrpack(&mut self, ctx: &egui::Context, bytes: Vec<u8>, file_name: String) {
        if self.instance_ui.pack_job.is_some() {
            return;
        }
        let progress = Progress::new();
        let title = file_name.trim_end_matches(".mrpack").to_string();
        self.instance_ui.pack_job = Some(PackJob { title: title.clone(), progress: progress.clone() });
        let (tx, ctx) = (self.tx.clone(), ctx.clone());
        self.rt.spawn(async move {
            let r = modrinth::install_mrpack(bytes, None, None, &progress).await.map_err(|e| format!("{e:#}"));
            let _ = tx.send(UiEvent::PackInstalled(r));
            ctx.request_repaint();
        });
    }

    pub(super) fn pack_installed(&mut self, r: Result<Instance, String>) {
        let title = self.instance_ui.pack_job.take().map(|j| j.title).unwrap_or_default();
        match r {
            Ok(inst) => {
                self.notify(Kind::Success, "Modcsomag telepítve", format!("Új példány: {}", inst.name));
                self.open_instance(&inst.id);
                if matches!(self.instance_ui.wizard.as_ref().map(|w| w.step), Some(Step::Import)) {
                    self.instance_ui.wizard = None;
                }
            }
            Err(e) => self.notify(Kind::Error, format!("{title}: a telepítés nem sikerült"), e),
        }
    }

    /// A lista újraolvasása, majd a példány oldalának megnyitása.
    pub(super) fn open_instance(&mut self, id: &str) {
        self.instance_ui.reload(self.install_info.as_ref().map(|s| s.mc_version.as_str()));
        self.instance_ui.select(id);
        self.instance_ui.open = true;
        self.instance_ui.tab = Tab::Overview;
        self.go(Page::Versions);
    }

    pub(super) fn wizard_ui(&mut self, ctx: &egui::Context) {
        let Some(mut w) = self.instance_ui.wizard.take() else { return };
        let t = p();
        // .mrpack ráhúzása (bármelyik lépésnél)
        let dropped = ctx.input(|i| i.raw.dropped_files.clone());
        for f in dropped {
            let name = f
                .path
                .as_ref()
                .and_then(|p| p.file_name())
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or(f.name.clone());
            if !name.to_lowercase().ends_with(".mrpack") {
                w.error = Some("Csak .mrpack fájlt importálhatsz.".into());
                continue;
            }
            let bytes = match (&f.bytes, &f.path) {
                (Some(b), _) => Some(b.to_vec()),
                (None, Some(path)) => std::fs::read(path).ok(),
                _ => None,
            };
            if let Some(bytes) = bytes {
                w.step = Step::Import;
                w.error = None;
                self.import_mrpack(ctx, bytes, name);
            }
        }

        let frame = Frame::new()
            .fill(t.surface)
            .stroke(Stroke::new(1.0_f32, t.border_strong))
            .corner_radius(t.r(18.0))
            .inner_margin(Margin::same(26))
            .shadow(t.shadow(48, 160));
        let mut close = false;
        let mut create = false;
        let resp = egui::Modal::new(egui::Id::new("wizard"))
            .frame(frame)
            .backdrop_color(rgba(4, 3, 14, if t.dark { 170 } else { 110 }))
            .show(ctx, |ui| {
                ui.set_width(640.0);
                ui.spacing_mut().item_spacing.y = 8.0;
                // Fejléc és lépésjelző
                ui.horizontal(|ui| {
                    let (r, _) = ui.allocate_exact_size(Vec2::splat(44.0), Sense::hover());
                    ui.painter().rect_filled(r, t.r(12.0), t.accent_soft(40));
                    icons::paint(ui.painter(), "folder-plus", r.center(), 22.0, t.accent);
                    ui.add_space(4.0);
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 2.0;
                        ui.label(RichText::new("Új példány").font(theme::font_display(20.0)).color(t.text));
                        let sub = match w.step {
                            Step::Source => "Honnan induljon az új példány?",
                            Step::Version => "Válaszd ki a Minecraft-verziót és a betöltőt.",
                            Step::Name => "Adj nevet, és kész is.",
                            Step::Import => "Modcsomag importálása .mrpack fájlból.",
                        };
                        ui.label(RichText::new(sub).size(13.0).color(t.text2));
                    });
                    ui.with_layout(Layout::right_to_left(Align::Min), |ui| {
                        if widgets::icon_button(ui, "x", 32.0, false, 0).clicked() {
                            close = true;
                        }
                    });
                });
                if matches!(w.step, Step::Version | Step::Name) {
                    steps_bar(ui, if w.step == Step::Version { 1 } else { 2 });
                }
                ui.add_space(6.0);
                match w.step {
                    Step::Source => self.wizard_source(ui, &mut w, &mut close),
                    Step::Version => self.wizard_version(ui, &mut w),
                    Step::Name => wizard_name(ui, &mut w),
                    Step::Import => self.wizard_import(ui, &mut w, &mut close),
                }
                if let Some(e) = &w.error {
                    ui.horizontal(|ui| {
                        icons::show(ui, "triangle-alert", 15.0, t.err);
                        ui.label(RichText::new(e.as_str()).size(13.0).color(t.err));
                    });
                }
                // Lábléc
                if matches!(w.step, Step::Version | Step::Name) {
                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        if widgets::button(ui, Some("arrow-left"), "Vissza", Btn::Ghost).clicked() {
                            w.step = if w.step == Step::Name { Step::Version } else { Step::Source };
                            w.error = None;
                        }
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if w.step == Step::Version {
                                let ok = w.version.is_some();
                                if ui.add_enabled_ui(ok, |ui| widgets::button(ui, Some("arrow-right"), "Tovább", Btn::Primary)).inner.clicked() {
                                    if !w.name_edited {
                                        w.name = w.default_name();
                                    }
                                    w.step = Step::Name;
                                }
                            } else if widgets::button(ui, Some("check"), "Létrehozás", Btn::Primary).clicked()
                                || ui.input(|i| i.key_pressed(egui::Key::Enter))
                            {
                                create = true;
                            }
                        });
                    });
                }
            });
        if resp.should_close() {
            close = true;
        }
        if create {
            match instances::create(&w.name, w.version.as_deref().unwrap_or(""), w.loader) {
                Ok(inst) => {
                    self.notify(Kind::Success, "Példány létrehozva", format!("{} · Minecraft {}", inst.name, inst.mc_version));
                    self.open_instance(&inst.id);
                    close = true;
                }
                Err(e) => w.error = Some(format!("{e:#}")),
            }
        }
        if !close {
            self.instance_ui.wizard = Some(w);
        }
    }

    fn wizard_source(&mut self, ui: &mut Ui, w: &mut Wizard, close: &mut bool) {
        let gap = 12.0;
        let tile = Vec2::new((ui.available_width() - gap * 2.0) / 3.0, 170.0);
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = gap;
            if source_tile(ui, tile, "box", "Üres példány", "Tetszőleges verzió, Fabric vagy Vanilla.").clicked() {
                w.step = Step::Version;
            }
            if source_tile(ui, tile, "package", "Modcsomag", "Kész csomagok a Modrinthről, egy kattintással.").clicked() {
                self.browse.kind = ContentKind::Modpack;
                self.browse.category = None;
                self.browse.page = 0;
                self.browse.dirty = true;
                self.go(Page::Browse);
                *close = true;
            }
            if source_tile(ui, tile, "file-archive", "Importálás", "Modrinth-modcsomag (.mrpack) fájlból.").clicked() {
                w.step = Step::Import;
            }
        });
    }

    fn wizard_version(&mut self, ui: &mut Ui, w: &mut Wizard) {
        let t = p();
        let ctx = ui.ctx().clone();
        self.ensure_versions(&ctx);
        ui.horizontal(|ui| {
            let before = w.loader;
            widgets::segmented(ui, &mut w.loader, &[(Loader::Fabric, "Fabric"), (Loader::Vanilla, "Vanilla")]);
            if before != w.loader && w.loader == Loader::Fabric {
                // A választott verzió maradhat, ha a Fabric is támogatja.
                if let (Some(v), Some(Ok(list))) = (&w.version, &self.instance_ui.versions) {
                    if !list.fabric.contains(v) {
                        w.version = None;
                    }
                }
            }
            ui.add_space(8.0);
            let mut snaps = w.snapshots;
            if widgets::toggle(ui, &mut snaps, true).changed() {
                w.snapshots = snaps;
            }
            ui.label(RichText::new("Snapshotok").size(13.0).color(t.text2));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                widgets::search_field(ui, &mut w.query, "Verzió keresése…", 200.0);
            });
        });
        let hint = match w.loader {
            Loader::Fabric => "Fabric: modok, shaderek (Iris) és optimalizálók futtatására.",
            Loader::Vanilla => "Vanilla: az eredeti játék, modok nélkül (textúracsomagok mehetnek).",
        };
        ui.label(RichText::new(hint).size(12.5).color(t.faint));
        let list = match &self.instance_ui.versions {
            None => {
                ui.add_space(40.0);
                ui.vertical_centered(|ui| ui.spinner());
                ui.add_space(40.0);
                return;
            }
            Some(Err(e)) => {
                let e = e.clone();
                widgets::empty_state(ui, "wifi-off", "A verziólista nem tölthető be", &e);
                ui.vertical_centered(|ui| {
                    if widgets::button(ui, Some("refresh-cw"), "Újra", Btn::Secondary).clicked() {
                        self.instance_ui.versions = None;
                    }
                });
                return;
            }
            Some(Ok(list)) => list.clone(),
        };
        let q = w.query.trim().to_lowercase();
        let shown: Vec<&super::wizard::McVersion> = list
            .all
            .iter()
            .filter(|v| v.release || w.snapshots)
            .filter(|v| w.loader == Loader::Vanilla || list.fabric.contains(&v.id))
            .filter(|v| q.is_empty() || v.id.to_lowercase().contains(&q))
            .collect();
        if w.version.is_none() {
            w.version = shown.iter().find(|v| v.release).map(|v| v.id.clone());
        }
        Frame::new()
            .fill(t.card)
            .stroke(Stroke::new(1.0_f32, t.border))
            .corner_radius(t.r(12.0))
            .inner_margin(Margin::same(6))
            .show(ui, |ui| {
                ScrollArea::vertical().max_height(300.0).auto_shrink([false, false]).show(ui, |ui| {
                    ui.spacing_mut().item_spacing.y = 2.0;
                    if shown.is_empty() {
                        widgets::empty_state(ui, "search", "Nincs ilyen verzió", "");
                    }
                    for v in shown {
                        let sel = w.version.as_deref() == Some(v.id.as_str());
                        let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 40.0), Sense::click());
                        let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
                        let painter = ui.painter();
                        if sel {
                            painter.rect_filled(rect, t.r(9.0), t.accent_soft(44));
                        } else if hov > 0.0 {
                            painter.rect_filled(rect, t.r(9.0), t.veil((10.0 * hov) as u8));
                        }
                        let icon = if sel { "circle-check" } else { "circle" };
                        icons::paint(painter, icon, Pos2::new(rect.left() + 20.0, rect.center().y), 16.0, if sel { t.accent } else { t.faint });
                        let name = painter.text(
                            Pos2::new(rect.left() + 40.0, rect.center().y),
                            Align2::LEFT_CENTER,
                            &v.id,
                            theme::font_medium(14.0),
                            if sel { t.text } else { mix(t.text2, t.text, hov) },
                        );
                        let mut x = name.right() + 10.0;
                        if !v.release {
                            x = widgets::badge_at(painter, Pos2::new(x, rect.center().y), "SNAPSHOT", t.warn).right() + 6.0;
                        }
                        if list.fabric.contains(&v.id) {
                            widgets::badge_at(painter, Pos2::new(x, rect.center().y), "FABRIC", t.accent);
                        }
                        painter.text(Pos2::new(rect.right() - 14.0, rect.center().y), Align2::RIGHT_CENTER, &v.date, theme::font(12.0), t.faint);
                        if resp.on_hover_cursor(CursorIcon::PointingHand).clicked() {
                            w.version = Some(v.id.clone());
                        }
                    }
                });
            });
    }

    fn wizard_import(&mut self, ui: &mut Ui, w: &mut Wizard, close: &mut bool) {
        let t = p();
        if let Some(job) = &self.instance_ui.pack_job {
            pack_progress(ui, job);
            ui.add_space(6.0);
            ui.horizontal(|ui| {
                ui.label(RichText::new("Bezárhatod: a telepítés a háttérben folytatódik.").size(12.5).color(t.faint));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if widgets::button(ui, None, "Bezárás", Btn::Secondary).clicked() {
                        *close = true;
                    }
                });
            });
            return;
        }
        let hovering = ui.ctx().input(|i| !i.raw.hovered_files.is_empty());
        let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 190.0), Sense::hover());
        let painter = ui.painter();
        painter.rect(
            rect,
            t.r(14.0),
            if hovering { t.accent_soft(30) } else { t.veil(6) },
            Stroke::new(if hovering { 2.0_f32 } else { 1.0 }, if hovering { t.accent } else { t.border_strong }),
            StrokeKind::Inside,
        );
        icons::paint(painter, "file-archive", rect.center() - Vec2::new(0.0, 30.0), 32.0, t.accent);
        painter.text(rect.center() + Vec2::new(0.0, 10.0), Align2::CENTER_CENTER, "Húzd ide a .mrpack fájlt", theme::font_bold(16.0), t.text);
        painter.text(
            rect.center() + Vec2::new(0.0, 34.0),
            Align2::CENTER_CENTER,
            "Fabric- és Vanilla-modcsomagok; a modok a Modrinthről töltődnek le, ellenőrzéssel.",
            theme::font(12.5),
            t.text2,
        );
        ui.add_space(6.0);
        if widgets::button(ui, Some("arrow-left"), "Vissza", Btn::Ghost).clicked() {
            w.step = Step::Source;
            w.error = None;
        }
    }
}

fn wizard_name(ui: &mut Ui, w: &mut Wizard) {
    let t = p();
    ui.label(RichText::new("Név").font(theme::font_medium(13.5)).color(t.text2));
    let r = widgets::text_field(ui, &mut w.name, "A példány neve", ui.available_width());
    if r.changed() {
        w.name_edited = true;
    }
    if !r.has_focus() && w.name.is_empty() {
        r.request_focus();
    }
    ui.add_space(8.0);
    // Összegzés
    let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 96.0), Sense::hover());
    widgets::card_bg(ui.painter(), rect, 0.0, false);
    let cover = Rect::from_min_size(rect.min + Vec2::splat(12.0), Vec2::splat(72.0));
    let name = if w.name.trim().is_empty() { w.default_name() } else { w.name.trim().to_string() };
    paint_cover(ui.painter(), cover, &name);
    let x = cover.right() + 16.0;
    ui.painter().text(Pos2::new(x, rect.top() + 34.0), Align2::LEFT_CENTER, &name, theme::font_bold(17.0), t.text);
    ui.painter().text(
        Pos2::new(x, rect.top() + 60.0),
        Align2::LEFT_CENTER,
        format!("Minecraft {}  ·  {}", w.version.as_deref().unwrap_or("?"), w.loader.label()),
        theme::font(13.5),
        t.text2,
    );
    ui.label(
        RichText::new("Saját mappát kap: a világai, modjai és beállításai külön maradnak a Lunarya klienstől.")
            .size(12.5)
            .color(t.faint),
    );
}

/// 1–2. lépés jelzése (Verzió → Név).
fn steps_bar(ui: &mut Ui, current: u8) {
    let t = p();
    ui.add_space(4.0);
    ui.horizontal(|ui| {
        ui.spacing_mut().item_spacing.x = 6.0;
        for (i, label) in [(1u8, "Verzió és betöltő"), (2, "Név")] {
            let active = i <= current;
            let (r, _) = ui.allocate_exact_size(Vec2::new(22.0, 22.0), Sense::hover());
            ui.painter().circle_filled(r.center(), 11.0, if active { t.accent } else { t.control });
            ui.painter().text(r.center(), Align2::CENTER_CENTER, i.to_string(), theme::font_bold(11.5), if active { t.on_accent } else { t.faint });
            ui.label(RichText::new(label).font(theme::font_medium(12.5)).color(if i == current { t.text } else { t.faint }));
            if i == 1 {
                let (r, _) = ui.allocate_exact_size(Vec2::new(40.0, 22.0), Sense::hover());
                ui.painter().line_segment([r.left_center(), r.right_center()], Stroke::new(1.5_f32, if current > 1 { t.accent } else { t.border_strong }));
            }
        }
    });
}

fn source_tile(ui: &mut Ui, size: Vec2, icon: &str, title: &str, sub: &str) -> Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(size, Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let painter = ui.painter();
    widgets::card_bg(painter, rect, hov, false);
    let c = Pos2::new(rect.center().x, rect.top() + 48.0);
    painter.rect_filled(Rect::from_center_size(c, Vec2::splat(52.0)), t.r(14.0), t.accent_soft((36.0 + 30.0 * hov) as u8));
    icons::paint(painter, icon, c, 24.0, t.accent);
    painter.text(Pos2::new(rect.center().x, rect.top() + 96.0), Align2::CENTER_CENTER, title, theme::font_bold(15.0), t.text);
    let galley = painter.layout(sub.to_string(), theme::font(12.5), t.text2, rect.width() - 28.0);
    let pos = Pos2::new(rect.center().x - galley.size().x / 2.0, rect.top() + 112.0);
    painter.galley(pos, galley, t.text2);
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// A futó modcsomag-telepítés kártyája (varázsló és Példányok oldal).
pub fn pack_progress(ui: &mut Ui, job: &PackJob) {
    let t = p();
    let snap = job.progress.snapshot();
    widgets::card(ui, |ui| {
        ui.horizontal(|ui| {
            ui.spinner();
            ui.vertical(|ui| {
                ui.spacing_mut().item_spacing.y = 2.0;
                ui.label(RichText::new(&job.title).font(theme::font_bold(14.5)).color(t.text));
                ui.label(RichText::new(&snap.stage).size(12.5).color(t.text2));
            });
        });
        ui.add_space(6.0);
        let (r, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 6.0), Sense::hover());
        widgets::progress_bar(ui.painter(), r, snap.fraction.unwrap_or(0.0), t.accent);
        if !snap.detail.is_empty() {
            ui.label(RichText::new(&snap.detail).size(12.0).color(t.faint));
        }
    });
    ui.ctx().request_repaint_after(std::time::Duration::from_millis(100));
}

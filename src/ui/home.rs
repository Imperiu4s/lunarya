//! Kezdőlap: teljes szélességű hős-kép (parallax), a szerver állapota, nagy Játék gomb,
//! alatta a példányok és a hírek.

use super::theme::{self, mix, p, rgba};
use super::{gc_label, icons, open_folder, widgets, LauncherApp, Page, Phase, PingState};
use crate::branding::NewsItem;
use crate::game::launch;
use crate::paths;
use eframe::egui::{
    self, Align, Align2, Color32, CursorIcon, Layout, Pos2, Rect, Response, RichText, ScrollArea,
    Sense, Stroke, StrokeKind, Ui, UiBuilder, Vec2,
};

/// A hős-kép méretaránya (assets/hero.jpg: 1920×768).
const HERO_ASPECT: f32 = 2.5;

impl LauncherApp {
    pub(super) fn home(&mut self, ui: &mut Ui) {
        let full = ui.max_rect();
        let hero_h = (full.height() * 0.6).clamp(300.0, 540.0);
        let hero = Rect::from_min_size(full.min, Vec2::new(full.width(), hero_h));
        self.paint_hero(ui, hero);
        self.hero_content(ui, hero);

        let below = Rect::from_min_max(Pos2::new(full.left(), hero.bottom() - 28.0), full.max);
        let mut child = ui.new_child(UiBuilder::new().max_rect(below).layout(Layout::top_down(Align::Min)));
        ScrollArea::vertical().auto_shrink([false; 2]).show(&mut child, |ui| {
            egui::Frame::new().inner_margin(egui::Margin::symmetric(40, 0)).show(ui, |ui| {
                ui.set_width(ui.available_width());
                self.home_instances(ui);
                if !self.branding.news.is_empty() {
                    ui.add_space(22.0);
                    widgets::section_title(ui, "Hírek");
                    ui.add_space(4.0);
                    self.news(ui);
                }
                ui.add_space(28.0);
            });
        });
    }

    /// A hős-kép kitöltve, az egérrel finoman mozduló (parallax) kivágással.
    fn paint_hero(&self, ui: &Ui, rect: Rect) {
        let t = p();
        let painter = ui.painter_at(rect);
        let aspect = rect.width() / rect.height();
        let (mut uw, mut vh) = if aspect > HERO_ASPECT { (1.0, HERO_ASPECT / aspect) } else { (aspect / HERO_ASPECT, 1.0) };
        let parallax = self.settings.appearance.parallax && t.animations;
        let (mut mx, mut my) = (0.0, 0.0);
        if parallax {
            let zoom = 1.06;
            uw /= zoom;
            vh /= zoom;
            if let Some(pos) = ui.ctx().pointer_hover_pos() {
                let c = rect.center();
                mx = ((pos.x - c.x) / (rect.width() / 2.0)).clamp(-1.0, 1.0);
                my = ((pos.y - c.y) / (rect.height() / 2.0)).clamp(-1.0, 1.0);
            }
            mx = ui.ctx().animate_value_with_time(egui::Id::new("hero-x"), mx, 0.6);
            my = ui.ctx().animate_value_with_time(egui::Id::new("hero-y"), my, 0.6);
        }
        let cx = 0.5 - mx * (1.0 - uw) / 2.0 * 0.9;
        let cy = (0.45 - my * (1.0 - vh) / 2.0 * 0.9).clamp(vh / 2.0, 1.0 - vh / 2.0);
        let uv = Rect::from_center_size(Pos2::new(cx, cy), Vec2::new(uw, vh));
        painter.image(self.hero.id(), rect, uv, Color32::WHITE);

        // Bal oldalt sötétítés a szöveg olvashatóságáért, alul áttűnés a háttérbe.
        let left = Rect::from_min_max(rect.min, Pos2::new(rect.left() + rect.width() * 0.7, rect.bottom()));
        theme::hgradient(&painter, left, rgba(8, 6, 20, 200), Color32::TRANSPARENT);
        let top = Rect::from_min_max(rect.min, Pos2::new(rect.right(), rect.top() + 70.0));
        theme::vgradient(&painter, top, rgba(0, 0, 0, 70), Color32::TRANSPARENT);
        let fade = Rect::from_min_max(Pos2::new(rect.left(), rect.bottom() - rect.height() * 0.42), rect.max);
        theme::vgradient(&painter, fade, Color32::TRANSPARENT, t.bg);
    }

    /// A hős-kép bal oldala: állapot, cím, Játék gomb, haladás.
    fn hero_content(&mut self, ui: &mut Ui, hero: Rect) {
        let t = p();
        let area = Rect::from_min_size(
            Pos2::new(hero.left() + 48.0, hero.top() + (hero.height() * 0.15).max(36.0)),
            Vec2::new((hero.width() * 0.6).min(640.0), hero.height() * 0.8),
        );
        let mut c = ui.new_child(UiBuilder::new().max_rect(area).layout(Layout::top_down(Align::Min)));
        c.spacing_mut().item_spacing.y = 6.0;
        c.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 8.0;
            self.server_status(ui);
        });
        c.add_space(6.0);
        c.label(
            RichText::new(&self.branding.server.name)
                .font(theme::font_display(54.0))
                .color(Color32::WHITE),
        );
        let ver = self
            .install_info
            .as_ref()
            .map(|s| format!("Minecraft {}", s.mc_version))
            .unwrap_or_else(|| "Minecraft – legújabb".into());
        c.add_space(-8.0);
        c.label(
            RichText::new(format!("{ver}  ·  Fabric  ·  Lunarya kliens"))
                .size(15.5)
                .color(rgba(255, 255, 255, 200)),
        );
        c.add_space(14.0);

        let idle = matches!(self.phase, Phase::Idle);
        c.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 10.0;
            let label = match self.phase {
                Phase::Idle => "Játék",
                Phase::Working { repair: true } => "Ellenőrzés…",
                Phase::Working { .. } => "Indítás…",
                Phase::Running => "Fut",
            };
            if widgets::play_button(ui, label, idle, Vec2::new(210.0, 52.0)).clicked() {
                self.start(ui.ctx(), false);
            }
            if glass_button(ui, "sliders-horizontal").on_hover_text("Példány beállításai").clicked() {
                self.instance_ui.open = true;
                self.instance_ui.tab = super::instance_ui::Tab::Settings;
                self.go(Page::Versions);
            }
            if glass_button(ui, "folder-open").on_hover_text("Játékmappa megnyitása").clicked() {
                open_folder(&paths::get().instance);
            }
        });
        c.add_space(10.0);

        match &self.phase {
            Phase::Working { repair } => {
                let s = self.progress.snapshot();
                let stage = match (s.stage.is_empty(), repair) {
                    (false, _) => s.stage,
                    (true, true) => "Fájlok ellenőrzése…".to_string(),
                    (true, false) => "Előkészítés…".to_string(),
                };
                glass_card(&mut c, 430.0, |ui| {
                    ui.horizontal(|ui| {
                        ui.label(RichText::new(stage).font(theme::font_medium(14.0)).color(Color32::WHITE));
                        if let Some(f) = s.fraction {
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                ui.label(
                                    RichText::new(format!("{:.0}%", f * 100.0))
                                        .font(theme::font_bold(14.0))
                                        .color(Color32::WHITE),
                                );
                            });
                        }
                    });
                    let (r, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 5.0), Sense::hover());
                    match s.fraction {
                        Some(f) => widgets::progress_bar(ui.painter(), r, f, t.accent),
                        None => {
                            // Határozatlan haladás: mozgó szakasz.
                            let k = (ui.input(|i| i.time) as f32 * 0.8).fract();
                            ui.painter().rect_filled(r, t.r(2.5), rgba(255, 255, 255, 30));
                            let w = r.width() * 0.3;
                            let x = r.left() + (r.width() + w) * k - w;
                            let seg = Rect::from_min_max(Pos2::new(x.max(r.left()), r.top()), Pos2::new((x + w).min(r.right()), r.bottom()));
                            ui.painter().rect_filled(seg, t.r(2.5), t.accent);
                            ui.ctx().request_repaint();
                        }
                    }
                    if !s.detail.is_empty() {
                        ui.add(egui::Label::new(RichText::new(s.detail).size(12.0).color(rgba(255, 255, 255, 170))).truncate());
                    }
                });
            }
            Phase::Running => {
                glass_card(&mut c, 430.0, |ui| {
                    ui.horizontal(|ui| {
                        icons::show(ui, "gamepad-2", 18.0, t.ok);
                        ui.label(RichText::new("A játék fut – jó szórakozást!").font(theme::font_medium(14.0)).color(Color32::WHITE));
                    });
                });
            }
            Phase::Idle => {
                let mem_mb = self.settings.effective_memory_mb();
                let gc = gc_label(launch::resolve_gc(self.settings.gc, mem_mb, 25));
                let mem = format!("{:.1} GB", mem_mb as f32 / 1024.0).replace(".0 GB", " GB");
                let mods = self.active_mod_names().len();
                c.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = 6.0;
                    let dim = rgba(255, 255, 255, 190);
                    icons::show(ui, "memory-stick", 15.0, dim);
                    ui.label(RichText::new(format!("{mem} · {gc}")).size(13.0).color(dim));
                    ui.add_space(12.0);
                    icons::show(ui, "puzzle", 15.0, dim);
                    ui.label(RichText::new(format!("{mods} optimalizáló mod")).size(13.0).color(dim))
                        .on_hover_text(self.active_mod_names().join("\n"));
                    if self.install_info.is_none() {
                        ui.add_space(12.0);
                        icons::show(ui, "download", 15.0, dim);
                        ui.label(RichText::new("Első indításkor kb. 700 MB letöltés").size(13.0).color(dim));
                    }
                });
            }
        }
    }

    pub(super) fn active_mod_names(&self) -> Vec<&str> {
        match &self.install_info {
            Some(st) => self
                .branding
                .mods
                .iter()
                .filter(|m| st.mods.iter().any(|f| f.slug == m.slug))
                .map(|m| m.name.as_str())
                .collect(),
            None => self
                .branding
                .mods
                .iter()
                .filter(|m| m.required || !self.settings.disabled_mods.contains(&m.slug))
                .map(|m| m.name.as_str())
                .collect(),
        }
    }

    pub(super) fn server_status(&mut self, ui: &mut Ui) {
        let t = p();
        match &self.ping {
            PingState::Unconfigured => {
                widgets::status_pill(ui, t.faint, "Szervercím még nincs beállítva");
            }
            PingState::Loading => {
                widgets::status_pill(ui, t.warn, "Szerver ellenőrzése…");
            }
            PingState::Online(s) => {
                let text = if s.latency_ms > 0 {
                    format!("Online  ·  {} / {} játékos  ·  {} ms", s.online, s.max, s.latency_ms)
                } else {
                    format!("Online  ·  {} / {} játékos", s.online, s.max)
                };
                widgets::status_pill(ui, t.ok, &text);
            }
            PingState::Offline => {
                widgets::status_pill(ui, t.err, "A szerver most nem érhető el");
            }
        }
        if self.branding.server.is_configured() {
            let addr = self.branding.server.display_address();
            if copy_pill(ui, &addr).on_hover_text("Kattints a cím másolásához").clicked() {
                ui.ctx().copy_text(addr);
                self.toast("Szervercím a vágólapra másolva");
            }
        }
    }

    /// A példánykártyák sora (a kiválasztott a Lunarya példány).
    fn home_instances(&mut self, ui: &mut Ui) {
        ui.horizontal(|ui| {
            widgets::section_title(ui, "Példányaid");
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if widgets::button(ui, Some("layout-grid"), "Összes példány", widgets::Btn::Ghost).clicked() {
                    self.instance_ui.open = false;
                    self.go(Page::Versions);
                }
            });
        });
        ui.add_space(4.0);
        let cards = self.instance_ui.instances.clone();
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 14.0;
            for inst in cards.iter().take(4) {
                let r = self.instance_card(ui, inst, Vec2::new(232.0, 150.0));
                if r.clicked() {
                    self.open_instance(&inst.id);
                }
            }
            if new_card(ui, Vec2::new(150.0, 150.0)).clicked() {
                self.instance_ui.open = false;
                self.go(Page::Versions);
                self.new_instance(ui.ctx());
            }
        });
    }

    fn news(&self, ui: &mut Ui) {
        let items = &self.branding.news;
        let n = items.len().min(3);
        let gap = 14.0;
        let w = ui.available_width();
        let card_w = (w - gap * (n as f32 - 1.0)) / n as f32;
        let (row, _) = ui.allocate_exact_size(Vec2::new(w, 140.0), Sense::hover());
        for (i, item) in items.iter().take(n).enumerate() {
            let rect = Rect::from_min_size(Pos2::new(row.left() + i as f32 * (card_w + gap), row.top()), Vec2::new(card_w, row.height()));
            news_card(ui, rect, item);
        }
    }
}

/// Kerek, üveges ikongomb a hős-képen (a témától függetlenül sötét alapon).
fn glass_button(ui: &mut Ui, icon: &str) -> Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(Vec2::splat(52.0), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    ui.painter().rect(
        rect,
        t.r(14.0),
        rgba(14, 10, 34, (150.0 + 40.0 * hov) as u8),
        Stroke::new(1.0_f32, rgba(255, 255, 255, (30.0 + 40.0 * hov) as u8)),
        StrokeKind::Inside,
    );
    icons::paint(ui.painter(), icon, rect.center(), 20.0, Color32::WHITE);
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// Üveges kártya a hős-képen (haladás, állapot).
fn glass_card(ui: &mut Ui, width: f32, add: impl FnOnce(&mut Ui)) {
    let t = p();
    egui::Frame::new()
        .fill(rgba(14, 10, 34, 170))
        .stroke(Stroke::new(1.0_f32, rgba(255, 255, 255, 30)))
        .corner_radius(t.r(14.0))
        .inner_margin(egui::Margin::symmetric(16, 12))
        .show(ui, |ui| {
            ui.set_width(width - 32.0);
            ui.spacing_mut().item_spacing.y = 8.0;
            add(ui)
        });
}

/// A szervercím kapszulája másolás ikonnal.
fn copy_pill(ui: &mut Ui, text: &str) -> Response {
    let t = p();
    let galley = ui.painter().layout_no_wrap(text.to_owned(), theme::font_medium(13.0), Color32::WHITE);
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(galley.size().x + 44.0, 30.0), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    ui.painter().rect(
        rect,
        t.r(15.0),
        rgba(14, 10, 34, (150.0 + 40.0 * hov) as u8),
        Stroke::new(1.0_f32, rgba(255, 255, 255, (26.0 + 40.0 * hov) as u8)),
        StrokeKind::Inside,
    );
    ui.painter().galley(Pos2::new(rect.left() + 14.0, rect.center().y - galley.size().y / 2.0), galley, Color32::WHITE);
    icons::paint(ui.painter(), "copy", Pos2::new(rect.right() - 17.0, rect.center().y), 14.0, rgba(255, 255, 255, 200));
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// „Új példány” kártya szaggatott kerettel.
fn new_card(ui: &mut Ui, size: Vec2) -> Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(size, Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let painter = ui.painter();
    painter.rect_filled(rect, t.r(14.0), t.veil((8.0 + 8.0 * hov) as u8));
    let color = mix(t.border_strong, t.accent, hov);
    let r = rect.shrink(1.0);
    let dash = |a: Pos2, b: Pos2| {
        painter.extend(egui::Shape::dashed_line(&[a, b], Stroke::new(1.2_f32, color), 6.0, 5.0));
    };
    let k = t.rf(14.0).min(12.0);
    dash(r.left_top() + Vec2::new(k, 0.0), r.right_top() - Vec2::new(k, 0.0));
    dash(r.left_bottom() + Vec2::new(k, 0.0), r.right_bottom() - Vec2::new(k, 0.0));
    dash(r.left_top() + Vec2::new(0.0, k), r.left_bottom() - Vec2::new(0.0, k));
    dash(r.right_top() + Vec2::new(0.0, k), r.right_bottom() - Vec2::new(0.0, k));
    let c = rect.center() - Vec2::new(0.0, 12.0);
    painter.circle_filled(c, 18.0, t.accent_soft((40.0 + 40.0 * hov) as u8));
    icons::paint(painter, "plus", c, 18.0, t.accent);
    painter.text(rect.center() + Vec2::new(0.0, 24.0), Align2::CENTER_CENTER, "Új példány", theme::font_medium(13.5), t.text2);
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

fn news_card(ui: &Ui, rect: Rect, n: &NewsItem) {
    let t = p();
    let painter = ui.painter();
    widgets::card_bg(painter, rect, 0.0, false);
    let x = rect.left() + 18.0;
    let mut y = rect.top() + 16.0;
    if !n.date.is_empty() {
        let b = widgets::badge_at(painter, Pos2::new(x, y + 8.0), &n.date, t.accent);
        y = b.bottom() + 8.0;
    }
    let title = widgets::wrapped_text(painter, Pos2::new(x, y), &n.title, theme::font_bold(15.0), t.text, rect.width() - 36.0, 1);
    let body_top = title.bottom() + 6.0;
    let rows = ((rect.bottom() - 12.0 - body_top) / 18.0).floor().max(1.0) as usize;
    widgets::wrapped_text(painter, Pos2::new(x, body_top), &n.body, theme::font(13.0), t.text2, rect.width() - 36.0, rows);
}

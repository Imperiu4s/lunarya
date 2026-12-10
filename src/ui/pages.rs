//! Az oldalak tartalma: Kezdőlap, Modok, Beállítások, és az alsó indítósáv.

use super::theme::{self, ease_out, rgba};
use super::widgets;
use super::{gc_label, open_folder, LauncherApp, Modal, Phase, PingState};
use crate::branding::NewsItem;
use crate::game::launch;
use crate::paths;
use crate::settings::{self, AfterLaunch, GcMode};
use eframe::egui::{
    self, epaint::RectShape, Align, Align2, Color32, CornerRadius, FontId, Layout, Margin, Pos2,
    Rect, RichText, ScrollArea, Sense, Stroke, StrokeKind, TextEdit, Ui, UiBuilder, Vec2,
};
use std::f32::consts::TAU;

/// A hírkártyák magassága a kezdőlapon.
const NEWS_HEIGHT: f32 = 150.0;

impl LauncherApp {
    // ── Kezdőlap ──────────────────────────────────────────────────────

    pub(super) fn home(&mut self, ui: &mut Ui, time: f32) {
        let avail = ui.available_size();
        let has_news = !self.branding.news.is_empty();
        let news_block = if has_news { NEWS_HEIGHT + 50.0 } else { 0.0 };
        let banner_h = (avail.y - news_block).max(250.0);
        let (banner, _) = ui.allocate_exact_size(Vec2::new(avail.x, banner_h), Sense::hover());
        self.banner(ui, banner, time);
        if has_news {
            ui.add_space(16.0);
            widgets::section_title(ui, "Hírek");
            ui.add_space(2.0);
            let (row, _) = ui.allocate_exact_size(Vec2::new(avail.x, NEWS_HEIGHT), Sense::hover());
            self.news(ui, row);
        }
    }

    /// A kezdőlap nagy szalagja: állapot, cím, rövid infók és a logó.
    fn banner(&mut self, ui: &mut Ui, rect: Rect, time: f32) {
        let painter = ui.painter_at(rect);
        let radius = CornerRadius::same(24);
        painter.add(
            RectShape::filled(rect, radius, Color32::WHITE).with_texture(
                self.banner_tex.id(),
                Rect::from_min_max(Pos2::new(0.25, 0.25), Pos2::new(0.75, 0.75)),
            ),
        );
        let r = (rect.height() * 0.36).min(rect.width() * 0.17).max(70.0);
        let c = Pos2::new(rect.right() - r - 44.0, rect.center().y);
        self.paint_emblem(&painter, c, r, time);
        // Néhány álló csillag a szalagon
        for (fx, fy, size) in [(0.52, 0.16, 6.0), (0.6, 0.78, 4.5), (0.44, 0.58, 3.5), (0.93, 0.12, 5.0)] {
            let p = Pos2::new(rect.left() + rect.width() * fx, rect.top() + rect.height() * fy);
            theme::sparkle(&painter, p, size, rgba(230, 226, 255, 150));
        }
        painter.rect_stroke(rect, radius, Stroke::new(1.0_f32, rgba(201, 196, 255, 40)), StrokeKind::Inside);

        let pad = Vec2::new(40.0, 32.0);
        let inner = rect.shrink2(pad);
        let text_w = (c.x - r * 1.2 - inner.left()).max(320.0);
        let text_rect = Rect::from_min_size(inner.min, Vec2::new(text_w, inner.height() - 64.0));
        let mut child = ui.new_child(UiBuilder::new().max_rect(text_rect).layout(Layout::top_down(Align::Min)));
        child.spacing_mut().item_spacing.y = 6.0;
        child.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 8.0;
            self.server_status(ui);
        });
        child.add_space(4.0);
        let title = child.label(
            RichText::new(self.branding.server.name.to_uppercase())
                .family(theme::display())
                .size(58.0)
                .color(theme::TEXT)
                .extra_letter_spacing(5.0),
        );
        let bar = Rect::from_min_size(
            Pos2::new(title.rect.left() + 3.0, title.rect.bottom() - 4.0),
            Vec2::new(76.0, 4.0),
        );
        child.painter().image(
            self.gradient.id(),
            bar,
            Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
            Color32::WHITE,
        );
        child.add_space(8.0);
        child.label(
            RichText::new("A szerver saját, teljesítményre hangolt Minecraft kliense.")
                .size(16.5)
                .color(theme::TEXT_DIM),
        );
        if let PingState::Online(s) = &self.ping {
            if !s.motd.is_empty() {
                child.add(
                    egui::Label::new(RichText::new(&s.motd).size(13.5).color(theme::TEXT_FAINT).italics())
                        .truncate(),
                );
            }
        }

        // Alul: rövid információk
        let chips = Rect::from_min_max(
            Pos2::new(inner.left(), inner.bottom() - 52.0),
            Pos2::new(inner.left() + text_w, inner.bottom()),
        );
        let mut row = ui.new_child(UiBuilder::new().max_rect(chips).layout(Layout::left_to_right(Align::Center)));
        row.spacing_mut().item_spacing.x = 10.0;
        let ver = match &self.install_info {
            Some(st) => format!("Minecraft {}", st.mc_version),
            None => "Legújabb".to_string(),
        };
        let fabric = self
            .install_info
            .as_ref()
            .map(|st| format!("Fabric Loader {}", st.fabric_loader))
            .unwrap_or_else(|| "Első indításkor települ".into());
        widgets::info_chip(&mut row, "VERZIÓ", &ver, false).on_hover_text(fabric);
        let active = self.active_mod_names();
        widgets::info_chip(&mut row, "OPTIMALIZÁCIÓ", &format!("{} mod aktív", active.len()), false)
            .on_hover_text(active.join("\n"));
        let mem_mb = self.settings.effective_memory_mb();
        let gc = gc_label(launch::resolve_gc(self.settings.gc, mem_mb, 25));
        let mem = format!("{:.1} GB", mem_mb as f32 / 1024.0).replace(".0 GB", " GB");
        widgets::info_chip(&mut row, "MEMÓRIA", &format!("{mem} · {gc}"), false)
            .on_hover_text(format!("{} processzorszál", settings::cpu_threads()));
    }

    fn active_mod_names(&self) -> Vec<&str> {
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

    /// A logó fényudvarral, lassan forgó gyűrűvel és keringő csillagokkal.
    fn paint_emblem(&self, painter: &egui::Painter, c: Pos2, r: f32, t: f32) {
        let pulse = 0.5 + 0.5 * (t * 1.3).sin();
        theme::radial_glow(painter, c, r * 1.55 + 14.0 * pulse, rgba(140, 118, 255, (52.0 + 22.0 * pulse) as u8));
        let ring = r * 1.02;
        painter.circle_stroke(c, ring, Stroke::new(1.0_f32, rgba(190, 184, 255, 26)));
        theme::arc(painter, c, ring, t * 0.45, TAU * 0.22, 2.2, rgba(201, 196, 255, 150));
        theme::arc(painter, c, ring, t * 0.45 + TAU * 0.5, TAU * 0.22, 2.2, rgba(143, 135, 241, 150));
        for (i, (k, speed, size)) in [(1.13, 0.35, 8.0), (1.2, -0.22, 5.5)].into_iter().enumerate() {
            let a = t * speed + i as f32 * 2.2;
            let p = c + r * k * Vec2::new(a.cos(), a.sin());
            let tw = 0.75 + 0.25 * (t * 3.0 + i as f32 * 1.7).sin();
            theme::sparkle(painter, p, size * tw, rgba(230, 226, 255, 220));
        }
        let bob = (t * 1.1).sin() * 4.0;
        painter.image(
            self.logo.id(),
            Rect::from_center_size(c + Vec2::new(0.0, bob), Vec2::splat(r * 1.84)),
            Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
            Color32::WHITE,
        );
    }

    fn news(&self, ui: &mut Ui, row: Rect) {
        let items = &self.branding.news;
        let n = items.len().min(3);
        let gap = 14.0;
        let w = (row.width() - gap * (n as f32 - 1.0)) / n as f32;
        for (i, item) in items.iter().take(n).enumerate() {
            let rect = Rect::from_min_size(
                Pos2::new(row.left() + i as f32 * (w + gap), row.top()),
                Vec2::new(w, row.height()),
            );
            news_card(ui, rect, item);
        }
    }

    pub(super) fn server_status(&mut self, ui: &mut Ui) {
        match &self.ping {
            PingState::Unconfigured => {
                widgets::status_pill(ui, theme::TEXT_FAINT, "Szervercím még nincs beállítva");
            }
            PingState::Loading => {
                widgets::status_pill(ui, theme::WARN, "Szerver ellenőrzése…");
            }
            PingState::Online(s) => {
                let text = if s.latency_ms > 0 {
                    format!("Online  ·  {} / {} játékos  ·  {} ms", s.online, s.max, s.latency_ms)
                } else {
                    format!("Online  ·  {} / {} játékos", s.online, s.max)
                };
                widgets::status_pill(ui, theme::OK, &text);
            }
            PingState::Offline => {
                widgets::status_pill(ui, theme::ERR, "A szerver jelenleg nem érhető el");
            }
        }
        if self.branding.server.is_configured() {
            let addr = self.branding.server.display_address();
            if widgets::link_pill(ui, &addr)
                .on_hover_text("Kattints a cím másolásához")
                .clicked()
            {
                ui.ctx().copy_text(addr);
                self.notify("Szervercím a vágólapra másolva");
            }
        }
    }

    // ── Indítósáv (minden oldalon alul) ─────────────────────────────

    pub(super) fn launch_bar(&mut self, ui: &mut Ui) {
        let rect = ui.max_rect();
        let painter = ui.painter();
        painter.rect_filled(rect, 0.0, rgba(6, 4, 20, 150));
        painter.line_segment(
            [rect.left_top(), rect.right_top()],
            Stroke::new(1.0_f32, rgba(190, 184, 255, 18)),
        );
        let inner = rect.shrink2(Vec2::new(28.0, 0.0));
        let cy = inner.center().y;

        let acc = Rect::from_min_size(Pos2::new(inner.left(), cy - 26.0), Vec2::new(250.0, 52.0));
        let name = self.session.as_ref().map(|s| s.username.clone()).unwrap_or_default();
        if ui
            .put(acc, |ui: &mut Ui| widgets::account_chip(ui, &name, acc.size()))
            .clicked()
        {
            self.modal = Some(if name.is_empty() { Modal::login() } else { Modal::Account });
        }

        let play = Rect::from_min_size(Pos2::new(inner.right() - 260.0, cy - 29.0), Vec2::new(260.0, 58.0));
        let idle = matches!(self.phase, Phase::Idle);
        let gradient = self.gradient.clone();
        if ui
            .put(play, |ui: &mut Ui| widgets::play_button(ui, "JÁTÉK", idle, play.size(), &gradient))
            .clicked()
        {
            self.start(ui.ctx(), false);
        }

        let mid = Rect::from_min_max(
            Pos2::new(acc.right() + 28.0, inner.top()),
            Pos2::new(play.left() - 28.0, inner.bottom()),
        );
        self.launch_status(ui, mid);
    }

    fn launch_status(&self, ui: &Ui, rect: Rect) {
        let (line, sub, fraction) = match &self.phase {
            Phase::Working { repair } => {
                let s = self.progress.snapshot();
                let stage = match (s.stage.is_empty(), repair) {
                    (false, _) => s.stage,
                    (true, true) => "Fájlok ellenőrzése…".to_string(),
                    (true, false) => "Előkészítés…".to_string(),
                };
                (stage, s.detail, s.fraction)
            }
            Phase::Running => (
                "A játék fut – jó szórakozást!".to_string(),
                "A launcher a játék bezárása után visszatér.".to_string(),
                None,
            ),
            Phase::Idle => match &self.install_info {
                Some(st) => (
                    "Minden kész az indításhoz".to_string(),
                    format!(
                        "Minecraft {}  ·  {} optimalizáló mod  ·  {}",
                        st.mc_version,
                        self.active_mod_names().len(),
                        self.branding.server.display_address()
                    ),
                    None,
                ),
                None => (
                    "Első indítás".to_string(),
                    "A launcher letölti és beállítja a játékot (egyszeri, kb. 700 MB).".to_string(),
                    None,
                ),
            },
        };
        let painter = ui.painter_at(rect);
        let width = rect.width();
        let has_bar = fraction.is_some();
        let top = rect.center().y - if has_bar { 22.0 } else { 18.0 };
        let mut line_w = width;
        if let Some(f) = fraction {
            let pct = painter.text(
                Pos2::new(rect.right(), top + 9.0),
                Align2::RIGHT_CENTER,
                format!("{:.0}%", f * 100.0),
                FontId::new(14.0, theme::bold()),
                theme::ACCENT_HI,
            );
            line_w = (pct.left() - rect.left() - 12.0).max(40.0);
        }
        widgets::wrapped_text(
            &painter,
            Pos2::new(rect.left(), top),
            &line,
            FontId::new(15.0, theme::bold()),
            theme::TEXT,
            line_w,
            1,
        );
        let mut y = top + 24.0;
        if let Some(f) = fraction {
            // Egyszerű, mozgó effektek nélküli haladásjelző
            let track = Rect::from_min_size(Pos2::new(rect.left(), y), Vec2::new(width, 5.0));
            painter.rect_filled(track, CornerRadius::same(3), rgba(255, 255, 255, 18));
            let mut fill = track;
            fill.set_width(width * f.clamp(0.0, 1.0));
            painter.rect_filled(fill, CornerRadius::same(3), theme::ACCENT);
            y += 13.0;
        }
        if !sub.is_empty() {
            widgets::wrapped_text(
                &painter,
                Pos2::new(rect.left(), y),
                &sub,
                FontId::proportional(12.5),
                theme::TEXT_FAINT,
                width,
                1,
            );
        }
    }

    // ── Modok ─────────────────────────────────────────────────────────

    pub(super) fn mods_page(&mut self, ui: &mut Ui) {
        ScrollArea::vertical().auto_shrink([false; 2]).show(ui, |ui| {
            page_header(
                ui,
                "Modok",
                "A launcher mindig a játékverzióhoz illő legfrissebb kiadásokat tölti le a Modrinthről. \
                 A saját modjaidat nyugodtan bemásolhatod a mods mappába – azokhoz nem nyúl.",
            );
            self.client_card(ui);
            ui.add_space(22.0);

            let mods = self.branding.mods.clone();
            let installed = self.install_info.clone();
            let available = |slug: &str| installed.as_ref().is_none_or(|st| st.mods.iter().any(|f| f.slug == slug));
            let active = mods
                .iter()
                .filter(|m| (m.required || !self.settings.disabled_mods.contains(&m.slug)) && available(&m.slug))
                .count();
            ui.horizontal(|ui| {
                widgets::section_title(ui, "Teljesítmény modok");
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.label(
                        RichText::new(format!("{active} / {} aktív", mods.len()))
                            .size(13.0)
                            .color(theme::TEXT_DIM),
                    );
                });
            });
            ui.add_space(4.0);

            let gap = 12.0;
            let card_h = 86.0;
            let w = ui.available_width();
            let card_w = ((w - gap) / 2.0).floor();
            for pair in mods.chunks(2) {
                let (row, _) = ui.allocate_exact_size(Vec2::new(w, card_h), Sense::hover());
                for (i, m) in pair.iter().enumerate() {
                    let rect = Rect::from_min_size(
                        Pos2::new(row.left() + i as f32 * (card_w + gap), row.top()),
                        Vec2::new(card_w, card_h),
                    );
                    let enabled = m.required || !self.settings.disabled_mods.contains(&m.slug);
                    let (badge, color, hint) = if m.required {
                        ("KÖTELEZŐ", theme::ACCENT_HI, "A kliens működéséhez szükséges".to_string())
                    } else if !enabled {
                        ("KI", theme::TEXT_FAINT, "A következő indításkor nem töltődik be".to_string())
                    } else if !available(&m.slug) {
                        (
                            "NEM ELÉRHETŐ",
                            theme::WARN,
                            format!(
                                "Még nincs kiadása a Minecraft {} verzióhoz – amint lesz, a launcher letölti",
                                installed.as_ref().map(|s| s.mc_version.as_str()).unwrap_or("")
                            ),
                        )
                    } else {
                        ("AKTÍV", theme::OK, "Telepítve és bekapcsolva".to_string())
                    };
                    let hover = ui.rect_contains_pointer(rect);
                    let hov = ui.ctx().animate_bool_responsive(ui.id().with(("mod", &m.slug)), hover);
                    let painter = ui.painter();
                    widgets::card_bg(painter, rect, hov);
                    let name = painter.text(
                        Pos2::new(rect.left() + 18.0, rect.top() + 24.0),
                        Align2::LEFT_CENTER,
                        &m.name,
                        FontId::new(15.0, theme::bold()),
                        if enabled { theme::TEXT } else { theme::TEXT_DIM },
                    );
                    let b = widgets::badge_at(painter, Pos2::new(name.right() + 10.0, name.center().y), badge, color);
                    widgets::wrapped_text(
                        painter,
                        Pos2::new(rect.left() + 18.0, rect.top() + 40.0),
                        &m.info,
                        FontId::proportional(12.5),
                        theme::TEXT_FAINT,
                        rect.width() - 18.0 - 84.0,
                        2,
                    );
                    ui.interact(b, ui.id().with(("badge", &m.slug)), Sense::hover())
                        .on_hover_text(hint);
                    let t = Rect::from_center_size(
                        Pos2::new(rect.right() - 41.0, rect.center().y),
                        Vec2::new(46.0, 26.0),
                    );
                    let mut on = enabled;
                    // Saját al-UI: nem mozdítja el a rács elrendezési kurzorát.
                    let mut cell = ui.new_child(UiBuilder::new().max_rect(t));
                    let changed = widgets::toggle(&mut cell, &mut on, !m.required).changed();
                    if changed {
                        self.settings.disabled_mods.retain(|s| s != &m.slug);
                        if !on {
                            self.settings.disabled_mods.push(m.slug.clone());
                        }
                    }
                }
                ui.add_space(gap - ui.spacing().item_spacing.y);
            }

            ui.add_space(10.0);
            ui.horizontal(|ui| {
                if widgets::button(ui, "Mods mappa megnyitása", false).clicked() {
                    open_folder(&paths::get().instance.join("mods"));
                }
                let idle = matches!(self.phase, Phase::Idle);
                if ui
                    .add_enabled_ui(idle, |ui| widgets::button(ui, "Fájlok ellenőrzése és javítása", false))
                    .inner
                    .clicked()
                {
                    self.start(ui.ctx(), true);
                }
            });
            ui.add_space(6.0);
            ui.label(
                RichText::new(
                    "+ hangolt Java (GC, JIT), dedikált GPU, magasabb prioritás és FPS-barát alapbeállítások az első indításkor",
                )
                .size(12.5)
                .color(theme::TEXT_FAINT),
            );
            ui.add_space(10.0);
        });
    }

    /// A beépített Lunarya kliens bemutatása (nem kapcsolható ki).
    fn client_card(&self, ui: &mut Ui) {
        let w = ui.available_width();
        let (rect, _) = ui.allocate_exact_size(Vec2::new(w, 118.0), Sense::hover());
        let painter = ui.painter();
        widgets::card_bg(painter, rect, 0.0);
        let ic = Pos2::new(rect.left() + 52.0, rect.center().y);
        theme::radial_glow(painter, ic, 46.0, rgba(150, 130, 255, 70));
        painter.image(
            self.logo.id(),
            Rect::from_center_size(ic, Vec2::splat(68.0)),
            Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
            Color32::WHITE,
        );
        let x = rect.left() + 104.0;
        let title = painter.text(
            Pos2::new(x, rect.top() + 26.0),
            Align2::LEFT_CENTER,
            "Lunarya kliens",
            FontId::new(18.0, theme::bold()),
            theme::TEXT,
        );
        widgets::badge_at(painter, Pos2::new(title.right() + 10.0, title.center().y), "BEÉPÍTETT", theme::ACCENT_HI);
        widgets::wrapped_text(
            painter,
            Pos2::new(x, rect.top() + 44.0),
            "Saját főmenü egy kattintásos csatlakozással, Lunarya betöltőképernyő, és a játékban \
             modulok: FPS, CPS, billentyűk, koordináták, ping, páncél, hatások, nagyítás, futás \
             rögzítése, teljes fényerő és még több – szabadon elrendezhető, testreszabható HUD-dal.",
            FontId::proportional(13.0),
            theme::TEXT_DIM,
            rect.right() - x - 190.0,
            3,
        );
        // Billentyű-tipp jobb oldalt
        let key = Rect::from_center_size(Pos2::new(rect.right() - 92.0, rect.center().y - 8.0), Vec2::new(132.0, 34.0));
        painter.rect_filled(key, CornerRadius::same(9), rgba(255, 255, 255, 14));
        painter.rect_stroke(key, CornerRadius::same(9), Stroke::new(1.0_f32, rgba(201, 196, 255, 70)), StrokeKind::Inside);
        painter.line_segment(
            [key.left_bottom() + Vec2::new(8.0, -2.0), key.right_bottom() + Vec2::new(-8.0, -2.0)],
            Stroke::new(1.0_f32, rgba(201, 196, 255, 40)),
        );
        painter.text(key.center(), Align2::CENTER_CENTER, "JOBB SHIFT", FontId::new(13.0, theme::bold()), theme::TEXT);
        painter.text(
            Pos2::new(key.center().x, key.bottom() + 14.0),
            Align2::CENTER_CENTER,
            "modulmenü a játékban",
            FontId::proportional(11.5),
            theme::TEXT_FAINT,
        );
    }

    // ── Beállítások ──────────────────────────────────────────────────

    pub(super) fn settings_page(&mut self, ui: &mut Ui) {
        let total_mb = settings::total_memory_mb() as u32;
        let max_mb = total_mb.saturating_sub(2048).clamp(2048, 32768);
        let recommended = settings::recommended_memory_mb();

        ScrollArea::vertical().auto_shrink([false; 2]).show(ui, |ui| {
            page_header(ui, "Beállítások", "A változások azonnal mentődnek és a következő indításkor érvényesek.");

            widgets::section_title(ui, "Teljesítmény");
            widgets::card_with(ui, Margin::symmetric(22, 6), |ui| {
                let mut auto = self.settings.memory_mb == 0;
                row(
                    ui,
                    "Memória (RAM)",
                    &format!(
                        "Ajánlott: {:.0} GB · a gépben: {:.1} GB. Túl sok RAM nem gyorsít.",
                        recommended as f32 / 1024.0,
                        total_mb as f32 / 1024.0
                    ),
                    |ui| {
                        if widgets::toggle(ui, &mut auto, true).changed() {
                            self.settings.memory_mb = if auto { 0 } else { recommended };
                        }
                        ui.label(RichText::new("Auto").size(13.5).color(theme::TEXT_DIM));
                        ui.add_space(10.0);
                        let mut mem = self.settings.effective_memory_mb().min(max_mb);
                        let slider = egui::Slider::new(&mut mem, 1024..=max_mb)
                            .step_by(512.0)
                            .custom_formatter(|v, _| format!("{:.1} GB", v / 1024.0));
                        if ui.add_enabled(!auto, slider).changed() && !auto {
                            self.settings.memory_mb = mem;
                        }
                    },
                );
                divider(ui);
                row(ui, "Szemétgyűjtő (GC)", "Az akadásmentesség hangolása", |ui| {
                    egui::ComboBox::from_id_salt("gc")
                        .width(290.0)
                        .selected_text(gc_option_label(self.settings.gc))
                        .show_ui(ui, |ui| {
                            for g in [GcMode::Auto, GcMode::G1, GcMode::Zgc] {
                                ui.selectable_value(&mut self.settings.gc, g, gc_option_label(g));
                            }
                        });
                });
                divider(ui);
                row(
                    ui,
                    "Magasabb prioritás",
                    "A Windows ütemező előnyben részesíti a játékot",
                    |ui| {
                        widgets::toggle(ui, &mut self.settings.high_priority, true);
                    },
                );
                divider(ui);
                row(
                    ui,
                    "Dedikált videókártya",
                    "Hibrid grafikás laptopokon a nagy teljesítményű GPU-t használja",
                    |ui| {
                        widgets::toggle(ui, &mut self.settings.prefer_dgpu, true);
                    },
                );
            });

            ui.add_space(18.0);
            widgets::section_title(ui, "Játék");
            widgets::card_with(ui, Margin::symmetric(22, 6), |ui| {
                let addr = self.branding.server.display_address();
                row(
                    ui,
                    "Automatikus csatlakozás",
                    &format!("Indítás után rögtön belép ide: {addr}"),
                    |ui| {
                        widgets::toggle(ui, &mut self.settings.auto_join, true);
                    },
                );
                divider(ui);
                row(ui, "Teljes képernyő", "A játék teljes képernyőn indul", |ui| {
                    widgets::toggle(ui, &mut self.settings.fullscreen, true);
                });
                divider(ui);
                row(ui, "Ablakméret", "0 = a játék alapértéke", |ui| {
                    ui.add(
                        egui::DragValue::new(&mut self.settings.window_height)
                            .range(0..=4320)
                            .suffix(" px"),
                    );
                    ui.label(RichText::new("×").color(theme::TEXT_DIM));
                    ui.add(
                        egui::DragValue::new(&mut self.settings.window_width)
                            .range(0..=7680)
                            .suffix(" px"),
                    );
                });
                divider(ui);
                row(ui, "A játék indítása után", "Mit csináljon a launcher", |ui| {
                    egui::ComboBox::from_id_salt("after")
                        .width(290.0)
                        .selected_text(after_label(self.settings.after_launch))
                        .show_ui(ui, |ui| {
                            for a in [AfterLaunch::Minimize, AfterLaunch::Close, AfterLaunch::KeepOpen] {
                                ui.selectable_value(&mut self.settings.after_launch, a, after_label(a));
                            }
                        });
                });
            });

            ui.add_space(18.0);
            widgets::section_title(ui, "Haladó");
            widgets::card_with(ui, Margin::symmetric(22, 6), |ui| {
                row(ui, "Java", "Üresen: beépített, optimalizált Java", |ui| {
                    ui.add(
                        TextEdit::singleline(&mut self.settings.java_path)
                            .hint_text("pl. C:\\Program Files\\Java\\bin\\javaw.exe")
                            .desired_width(380.0)
                            .margin(Margin::symmetric(10, 7)),
                    );
                });
                divider(ui);
                row(ui, "Extra JVM kapcsolók", "Csak ha tudod, mit csinálsz", |ui| {
                    ui.add(
                        TextEdit::singleline(&mut self.settings.extra_jvm_args)
                            .hint_text("pl. -Dfoo=bar")
                            .desired_width(380.0)
                            .margin(Margin::symmetric(10, 7)),
                    );
                });
                divider(ui);
                ui.add_space(12.0);
                ui.horizontal_wrapped(|ui| {
                    let idle = matches!(self.phase, Phase::Idle);
                    if ui
                        .add_enabled_ui(idle, |ui| widgets::button(ui, "Fájlok ellenőrzése és javítása", false))
                        .inner
                        .clicked()
                    {
                        self.start(ui.ctx(), true);
                    }
                    if widgets::button(ui, "Játékmappa", false).clicked() {
                        open_folder(&paths::get().instance);
                    }
                    if widgets::button(ui, "Képernyőképek", false).clicked() {
                        open_folder(&paths::get().instance.join("screenshots"));
                    }
                    if widgets::button(ui, "Naplók", false).clicked() {
                        open_folder(&paths::get().logs);
                    }
                });
                ui.add_space(12.0);
            });

            widgets::section_title(ui, "Névjegy");
            widgets::card_with(ui, Margin::symmetric(22, 6), |ui| {
                row(
                    ui,
                    "Lunarya Launcher",
                    "Optimalizált Minecraft-kliens a Lunarya szerverhez",
                    |ui| {
                        ui.label(
                            RichText::new(format!("v{}", env!("CARGO_PKG_VERSION")))
                                .size(13.5)
                                .color(theme::TEXT_DIM),
                        );
                    },
                );
                divider(ui);
                row(ui, "Készítők", "A launcher és a Lunarya kliens fejlesztői", |ui| {
                    ui.label(
                        RichText::new(crate::branding::AUTHORS)
                            .size(15.0)
                            .family(theme::bold())
                            .color(theme::ACCENT_HI),
                    );
                });
            });
            ui.add_space(12.0);
        });
    }
}

fn news_card(ui: &Ui, rect: Rect, n: &NewsItem) {
    let painter = ui.painter();
    widgets::card_bg(painter, rect, 0.0);
    let x = rect.left() + 20.0;
    let mut y = rect.top() + 18.0;
    if !n.date.is_empty() {
        let b = widgets::badge_at(painter, Pos2::new(x, y + 9.0), &n.date, theme::ACCENT_HI);
        y = b.bottom() + 10.0;
    }
    let t = widgets::wrapped_text(
        painter,
        Pos2::new(x, y),
        &n.title,
        FontId::new(16.0, theme::bold()),
        theme::TEXT,
        rect.width() - 40.0,
        1,
    );
    let body_top = t.bottom() + 6.0;
    let rows = ((rect.bottom() - 14.0 - body_top) / 19.0).floor().max(1.0) as usize;
    widgets::wrapped_text(
        painter,
        Pos2::new(x, body_top),
        &n.body,
        FontId::proportional(13.5),
        theme::TEXT_DIM,
        rect.width() - 40.0,
        rows,
    );
}

fn page_header(ui: &mut Ui, title: &str, sub: &str) {
    ui.add_space(4.0);
    ui.label(
        RichText::new(title)
            .family(theme::display())
            .size(32.0)
            .color(theme::TEXT),
    );
    ui.label(RichText::new(sub).size(14.0).color(theme::TEXT_DIM));
    ui.add_space(14.0);
}

/// Beállítás-sor: balra cím és leírás, jobbra a vezérlő(k) jobbra igazítva.
fn row(ui: &mut Ui, title: &str, sub: &str, control: impl FnOnce(&mut Ui)) {
    ui.horizontal(|ui| {
        ui.set_min_height(62.0);
        let w = (ui.available_width() * 0.45).clamp(220.0, 420.0);
        ui.vertical(|ui| {
            ui.set_width(w);
            ui.add_space(11.0);
            ui.spacing_mut().item_spacing.y = 2.0;
            ui.label(RichText::new(title).size(15.0).family(theme::bold()).color(theme::TEXT));
            ui.label(RichText::new(sub).size(12.5).color(theme::TEXT_FAINT));
        });
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
            ui.spacing_mut().item_spacing.x = 8.0;
            control(ui)
        });
    });
}

fn divider(ui: &mut Ui) {
    let (r, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 1.0), Sense::hover());
    ui.painter().line_segment(
        [r.left_center(), r.right_center()],
        Stroke::new(1.0_f32, rgba(190, 184, 255, 16)),
    );
}

pub(super) fn page_fade(t: f32) -> f32 {
    ease_out(t / 0.28)
}

fn gc_option_label(g: GcMode) -> &'static str {
    match g {
        GcMode::Auto => "Automatikus (ajánlott)",
        GcMode::G1 => "G1GC – stabil, gyengébb gépekre",
        GcMode::Zgc => "Generational ZGC – erős gépekre",
    }
}

fn after_label(a: AfterLaunch) -> &'static str {
    match a {
        AfterLaunch::Minimize => "Tálcára kicsinyítés",
        AfterLaunch::Close => "Bezárás (legkevesebb RAM)",
        AfterLaunch::KeepOpen => "Nyitva marad",
    }
}

//! Gardrób: a karakter előnézete (forgatható), a köpenyek felvétele, a skin modellje
//! és új skin feltöltése (PNG ráhúzásával). Minden a Lunarya Központ-fiókhoz tartozik.

use super::theme::{self, mix, p, rgba};
use super::widgets::{self, Btn, Skin};
use super::{icons, LauncherApp, Modal, UiEvent};
use crate::center::{self, Cosmetics};
use crate::notifications::Kind;
use eframe::egui::{
    self, Align, Align2, Color32, CursorIcon, Layout, Margin, Pos2, Rect, Response, RichText,
    ScrollArea, Sense, Stroke, StrokeKind, Ui, UiBuilder, Vec2,
};

#[derive(Default, Clone, Copy, PartialEq, Eq)]
pub enum Tab {
    #[default]
    Capes,
    Skin,
}

#[derive(Default)]
pub struct State {
    pub tab: Tab,
    pub cosmetics: Option<Result<Cosmetics, String>>,
    pub loading: bool,
    pub busy: bool,
    /// A karakter forgatási szöge (0 = elölről, π = hátulról).
    pub angle: f32,
    pub target_angle: f32,
    /// Egy húzással elkezdett forgatás.
    drag_from: Option<f32>,
}

pub enum WardrobeOp {
    Equip(Option<String>),
    Model(bool),
    Upload(Vec<u8>, bool),
}

/// Eredmény a háttérfeladatból.
pub enum WardrobeEvent {
    Loaded(Result<Cosmetics, String>),
    Done(Result<String, String>),
}

impl LauncherApp {
    pub(super) fn wardrobe_page(&mut self, ui: &mut Ui) {
        let t = p();
        let ctx = ui.ctx().clone();
        let full = ui.max_rect().shrink2(Vec2::new(40.0, 24.0));
        let Some(s) = self.session.clone() else {
            let mut c = ui.new_child(UiBuilder::new().max_rect(full).layout(Layout::top_down(Align::Center)));
            c.add_space(full.height() * 0.2);
            widgets::empty_state(&mut c, "shirt", "Lépj be a gardróbhoz", "A skined és a köpenyeid a Lunarya Központ-fiókodhoz tartoznak.");
            if widgets::button(&mut c, Some("log-in"), "Belépés", Btn::Primary).clicked() {
                self.modal = Some(Modal::login());
            }
            return;
        };
        if self.wardrobe.cosmetics.is_none() && !self.wardrobe.loading && !s.token.is_empty() {
            self.load_cosmetics(&ctx);
        }
        self.handle_skin_drop(&ctx);

        // Jobb oldalt a nagy karakter-előnézet
        let preview_w = (full.width() * 0.4).clamp(300.0, 460.0);
        let preview = Rect::from_min_max(Pos2::new(full.right() - preview_w, full.top()), full.max);
        let left = Rect::from_min_max(full.min, Pos2::new(preview.left() - 24.0, full.bottom()));
        let skin = self.skin(&ctx, &s.username);
        let cape_url = self.equipped_cape_url();
        let cape = cape_url.and_then(|u| self.remote_image_raw(&ctx, &u));
        self.character_preview(ui, preview, skin.as_ref(), cape.as_ref(), &s.username);

        let mut l = ui.new_child(UiBuilder::new().max_rect(left).layout(Layout::top_down(Align::Min)));
        l.horizontal(|ui| {
            ui.vertical(|ui| widgets::page_title(ui, "Gardrób", "A skined és a köpenyeid – a szerveren mindenki így lát."));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if widgets::button(ui, Some("store"), "Bolt", Btn::Secondary).clicked() {
                    self.open_center("/bolt");
                }
            });
        });
        l.add_space(14.0);
        widgets::segmented(&mut l, &mut self.wardrobe.tab, &[(Tab::Capes, "Köpenyek"), (Tab::Skin, "Skin")]);
        l.add_space(14.0);
        ScrollArea::vertical().auto_shrink([false; 2]).show(&mut l, |ui| match self.wardrobe.tab {
            Tab::Capes => self.capes_tab(ui, &s),
            Tab::Skin => self.skin_tab(ui, skin.as_ref()),
        });
        let _ = t;
    }

    fn equipped_cape_url(&self) -> Option<String> {
        let Some(Ok(c)) = &self.wardrobe.cosmetics else { return None };
        let id = c.equipped.as_ref()?;
        c.items.iter().find(|i| &i.id == id)?.texture.clone()
    }

    /// Távoli kép teljes méretben, éles (pixeles) szűréssel – köpenyekhez.
    fn remote_image_raw(&mut self, ctx: &egui::Context, url: &str) -> Option<egui::TextureHandle> {
        let key = format!("raw:{url}");
        match self.images.get(&key) {
            Some(super::Img::Ready(t)) => return Some(t.clone()),
            Some(_) => return None,
            None => {}
        }
        self.images.insert(key.clone(), super::Img::Loading);
        let (tx, ctx, url) = (self.tx.clone(), ctx.clone(), url.to_string());
        self.rt.spawn(async move {
            let img = match center::image_bytes(&url).await {
                Ok(bytes) => image::load_from_memory(&bytes).ok().map(|i| {
                    let rgba = i.to_rgba8();
                    egui::ColorImage::from_rgba_unmultiplied([rgba.width() as usize, rgba.height() as usize], rgba.as_raw())
                }),
                Err(_) => None,
            };
            let _ = tx.send(UiEvent::RawImage { key, img });
            ctx.request_repaint();
        });
        None
    }

    fn load_cosmetics(&mut self, ctx: &egui::Context) {
        let Some(s) = self.session.clone() else { return };
        self.wardrobe.loading = true;
        let (tx, ctx, base) = (self.tx.clone(), ctx.clone(), self.branding.center.base());
        self.rt.spawn(async move {
            let r = center::cosmetics(&base, &s).await.map_err(|e| format!("{e:#}"));
            let _ = tx.send(UiEvent::Wardrobe(WardrobeEvent::Loaded(r)));
            ctx.request_repaint();
        });
    }

    pub(super) fn wardrobe_event(&mut self, ctx: &egui::Context, ev: WardrobeEvent) {
        match ev {
            WardrobeEvent::Loaded(r) => {
                self.wardrobe.loading = false;
                self.wardrobe.cosmetics = Some(r);
            }
            WardrobeEvent::Done(r) => {
                self.wardrobe.busy = false;
                match r {
                    Ok(msg) => {
                        self.notify(Kind::Success, msg, "");
                        // A skin és a köpeny újratöltése.
                        if let Some(s) = &self.session {
                            self.skins.remove(&s.username.to_lowercase());
                        }
                        self.wardrobe.cosmetics = None;
                        self.load_cosmetics(ctx);
                    }
                    Err(e) => self.notify(Kind::Error, "A módosítás nem sikerült", e),
                }
            }
        }
    }

    fn wardrobe_action(&mut self, ctx: &egui::Context, op: WardrobeOp) {
        let Some(s) = self.session.clone() else { return };
        if s.token.is_empty() || self.wardrobe.busy {
            return;
        }
        self.wardrobe.busy = true;
        let (tx, ctx, base) = (self.tx.clone(), ctx.clone(), self.branding.center.base());
        self.rt.spawn(async move {
            let r = match op {
                WardrobeOp::Equip(id) => center::equip_cape(&base, &s, id.as_deref())
                    .await
                    .map(|_| if id.is_some() { "Köpeny felvéve".to_string() } else { "Köpeny levéve".to_string() }),
                WardrobeOp::Model(slim) => center::set_skin_model(&base, &s, slim)
                    .await
                    .map(|_| format!("Modell: {}", if slim { "vékony (Alex)" } else { "klasszikus (Steve)" })),
                WardrobeOp::Upload(png, slim) => center::upload_skin(&base, &s, &png, slim).await.map(|_| "Új skin feltöltve".to_string()),
            };
            let _ = tx.send(UiEvent::Wardrobe(WardrobeEvent::Done(r.map_err(|e| format!("{e:#}")))));
            ctx.request_repaint();
        });
    }

    /// Ráhúzott PNG-fájl: új skin (a Skin fülön).
    fn handle_skin_drop(&mut self, ctx: &egui::Context) {
        let dropped = ctx.input(|i| i.raw.dropped_files.clone());
        let Some(file) = dropped.into_iter().next() else { return };
        let bytes = match (&file.bytes, &file.path) {
            (Some(b), _) => Some(b.to_vec()),
            (None, Some(path)) => std::fs::read(path).ok(),
            _ => None,
        };
        let Some(bytes) = bytes else { return };
        match image::load_from_memory_with_format(&bytes, image::ImageFormat::Png) {
            Ok(img) if img.width() == 64 && img.height() == 64 && bytes.len() <= 48 * 1024 => {
                let slim = self.skin_is_slim();
                self.wardrobe.tab = Tab::Skin;
                self.wardrobe_action(ctx, WardrobeOp::Upload(bytes, slim));
            }
            Ok(img) => self.notify(
                Kind::Error,
                "Nem megfelelő skin",
                format!("A kép {}×{} pixeles; 64×64-es PNG kell (legfeljebb 48 KB).", img.width(), img.height()),
            ),
            Err(_) => self.notify(Kind::Error, "Nem megfelelő skin", "Csak PNG-képet tölthetsz fel."),
        }
    }

    fn skin_is_slim(&self) -> bool {
        let Some(s) = &self.session else { return false };
        matches!(self.skins.get(&s.username.to_lowercase()), Some(super::SkinSlot::Ready(sk)) if sk.slim)
    }

    fn capes_tab(&mut self, ui: &mut Ui, s: &crate::center::Session) {
        let t = p();
        let ctx = ui.ctx().clone();
        if s.token.is_empty() {
            widgets::empty_state(ui, "lock", "Nem elérhető", "A köpenyekhez valódi belépés kell.");
            return;
        }
        match self.wardrobe.cosmetics.clone() {
            None => {
                ui.add_space(30.0);
                ui.vertical_centered(|ui| ui.spinner());
            }
            Some(Err(e)) => {
                widgets::empty_state(ui, "wifi-off", "A Központ nem érhető el", &e);
                ui.vertical_centered(|ui| {
                    if widgets::button(ui, Some("refresh-cw"), "Újra", Btn::Secondary).clicked() {
                        self.load_cosmetics(&ctx);
                    }
                });
            }
            Some(Ok(c)) => {
                let capes: Vec<_> = c.items.iter().filter(|i| i.kind == "cape").cloned().collect();
                let w = ui.available_width();
                let tile = Vec2::new(150.0, 190.0);
                let cols = ((w + 12.0) / (tile.x + 12.0)).floor().max(1.0) as usize;
                let mut all: Vec<Option<crate::center::Cosmetic>> = vec![None];
                all.extend(capes.into_iter().map(Some));
                let mut op = None;
                for row in all.chunks(cols) {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 12.0;
                        for item in row {
                            let equipped = match item {
                                None => c.equipped.is_none(),
                                Some(i) => c.equipped.as_deref() == Some(i.id.as_str()),
                            };
                            let tex = item.as_ref().and_then(|i| i.texture.clone()).and_then(|u| self.remote_image_raw(&ctx, &u));
                            let name = item.as_ref().map(|i| i.name.as_str()).unwrap_or("Nincs köpeny");
                            if cape_tile(ui, tile, name, tex.as_ref(), equipped, self.wardrobe.busy).clicked() && !equipped {
                                op = Some(WardrobeOp::Equip(item.as_ref().map(|i| i.id.clone())));
                            }
                        }
                    });
                    ui.add_space(4.0);
                }
                if all.len() == 1 {
                    ui.add_space(10.0);
                    widgets::card(ui, |ui| {
                        ui.horizontal(|ui| {
                            icons::show(ui, "gift", 20.0, t.accent);
                            ui.vertical(|ui| {
                                ui.label(RichText::new("Még nincs köpenyed").font(theme::font_bold(14.0)).color(t.text));
                                ui.label(
                                    RichText::new("Köpenyt a Központ boltjában vehetsz kreditért, vagy eseményeken nyerhetsz.")
                                        .size(13.0)
                                        .color(t.text2),
                                );
                            });
                        });
                    });
                }
                if let Some(op) = op {
                    self.wardrobe_action(&ctx, op);
                }
            }
        }
    }

    fn skin_tab(&mut self, ui: &mut Ui, skin: Option<&Skin>) {
        let t = p();
        let ctx = ui.ctx().clone();
        let slim = skin.is_some_and(|s| s.slim);
        let mut model = slim;
        widgets::card(ui, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Karaktermodell").font(theme::font_medium(14.0)).color(t.text));
                    ui.label(RichText::new("A karok szélessége: klasszikus (4 px) vagy vékony (3 px).").size(12.5).color(t.text2));
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if widgets::segmented(ui, &mut model, &[(false, "Klasszikus"), (true, "Vékony")]) && skin.is_some() {
                        self.wardrobe_action(&ctx, WardrobeOp::Model(model));
                    }
                });
            });
        });
        ui.add_space(10.0);
        // Feltöltés: ráhúzás
        let hovering = ctx.input(|i| !i.raw.hovered_files.is_empty());
        let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 150.0), Sense::hover());
        let painter = ui.painter();
        painter.rect(
            rect,
            t.r(14.0),
            if hovering { t.accent_soft(30) } else { t.veil(6) },
            Stroke::new(if hovering { 2.0_f32 } else { 1.0 }, if hovering { t.accent } else { t.border_strong }),
            StrokeKind::Inside,
        );
        icons::paint(painter, if self.wardrobe.busy { "hourglass" } else { "upload" }, rect.center() - Vec2::new(0.0, 26.0), 26.0, t.accent);
        painter.text(
            rect.center() + Vec2::new(0.0, 8.0),
            Align2::CENTER_CENTER,
            if self.wardrobe.busy { "Feltöltés…" } else { "Húzd ide a skin PNG-fájlját" },
            theme::font_bold(15.0),
            t.text,
        );
        painter.text(
            rect.center() + Vec2::new(0.0, 30.0),
            Align2::CENTER_CENTER,
            "64×64 pixeles PNG, legfeljebb 48 KB",
            theme::font(12.5),
            t.text2,
        );
        ui.add_space(10.0);
        ui.horizontal_wrapped(|ui| {
            if widgets::button(ui, Some("image"), "Skin-könyvtár a Központban", Btn::Secondary).clicked() {
                self.open_center("/fiok/skin");
            }
            if widgets::button(ui, Some("refresh-cw"), "Előnézet frissítése", Btn::Ghost).clicked() {
                if let Some(s) = &self.session {
                    self.skins.remove(&s.username.to_lowercase());
                }
            }
        });
        let _ = rgba;
    }

    /// Nagy, forgatható karakter-előnézet (húzással vagy a gombbal fordítható).
    fn character_preview(&mut self, ui: &mut Ui, rect: Rect, skin: Option<&Skin>, cape: Option<&egui::TextureHandle>, name: &str) {
        let t = p();
        let painter = ui.painter_at(rect);
        painter.rect(rect, t.r(18.0), t.surface, Stroke::new(1.0_f32, t.border), StrokeKind::Inside);
        theme::radial_glow(&painter, rect.center() + Vec2::new(0.0, -20.0), rect.width() * 0.55, t.accent_soft(if t.dark { 60 } else { 40 }));
        // Talaj-ellipszis
        let ground = Pos2::new(rect.center().x, rect.bottom() - 90.0);
        painter.add(egui::Shape::ellipse_filled(ground, Vec2::new(70.0, 12.0), rgba(0, 0, 0, if t.dark { 90 } else { 40 })));

        let resp = ui.interact(rect, ui.id().with("char"), Sense::click_and_drag());
        if resp.drag_started() {
            self.wardrobe.drag_from = Some(self.wardrobe.angle);
        }
        if resp.dragged() {
            let dx = resp.drag_delta().x;
            self.wardrobe.angle += dx * 0.012;
            self.wardrobe.target_angle = self.wardrobe.angle;
        }
        if resp.drag_stopped() {
            // A legközelebbi nézetbe (elöl / hátul) áll be.
            let half = std::f32::consts::PI;
            self.wardrobe.target_angle = (self.wardrobe.angle / half).round() * half;
            self.wardrobe.drag_from = None;
        }
        if !resp.dragged() {
            let d = self.wardrobe.target_angle - self.wardrobe.angle;
            if d.abs() > 0.001 {
                self.wardrobe.angle += d * if t.animations { 0.18 } else { 1.0 };
                ui.ctx().request_repaint();
            } else {
                self.wardrobe.angle = self.wardrobe.target_angle;
            }
        }
        let cos = self.wardrobe.angle.cos();
        let back = cos < 0.0;
        let scale_x = cos.abs().max(0.08);

        let px = ((rect.height() - 200.0) / 32.0).clamp(6.0, 12.0);
        let top = Pos2::new(rect.center().x, ground.y - 32.0 * px);
        match skin {
            Some(s) => {
                // Vízszintes „forgatás”: a karaktert a középvonala körül összenyomjuk.
                widgets::paint_body(&painter, top, px, s, back, scale_x);
                if let (true, Some(cape)) = (back, cape) {
                    paint_cape(&painter, top, px, cape, scale_x);
                }
            }
            None => {
                let r = Rect::from_center_size(Pos2::new(rect.center().x, ground.y - 16.0 * px), Vec2::new(16.0 * px * scale_x, 32.0 * px));
                painter.rect_filled(r, t.r(12.0), t.veil(10));
                icons::paint(&painter, "user-round", r.center(), 48.0, t.faint);
            }
        }
        painter.text(Pos2::new(rect.center().x, rect.bottom() - 56.0), Align2::CENTER_CENTER, name, theme::font_heading(18.0), t.text);
        // Forgatás gomb
        let br = Rect::from_center_size(Pos2::new(rect.center().x, rect.bottom() - 26.0), Vec2::new(150.0, 30.0));
        let mut c = ui.new_child(UiBuilder::new().max_rect(br).layout(Layout::left_to_right(Align::Center)));
        if widgets::button(&mut c, Some("rotate-ccw"), if back { "Elölnézet" } else { "Hátulnézet" }, Btn::Ghost).clicked() {
            let half = std::f32::consts::PI;
            self.wardrobe.target_angle = (self.wardrobe.angle / half).round() * half + half;
        }
        let _ = (mix, CursorIcon::Grab, Margin::ZERO, Color32::WHITE);
    }
}

/// A köpeny hátulnézetben, a vállaktól lógva (10×16 pixel).
fn paint_cape(painter: &egui::Painter, top: Pos2, px: f32, cape: &egui::TextureHandle, squash: f32) {
    let size = cape.size_vec2();
    // A köpenytextúra 64×32-es rácsú (nagyobb felbontásnál arányosan).
    let (u, v) = (size.x / 64.0, size.y / 32.0);
    let uv = Rect::from_min_size(
        Pos2::new(1.0 * u / size.x, 1.0 * v / size.y),
        Vec2::new(10.0 * u / size.x, 16.0 * v / size.y),
    );
    let r = Rect::from_min_size(top + Vec2::new(-5.0 * px * squash, 8.0 * px), Vec2::new(10.0 * px * squash, 16.0 * px));
    painter.add(egui::epaint::RectShape::filled(r, 0.0, Color32::WHITE).with_texture(cape.id(), uv));
}

/// Egy köpeny csempéje: előnézet, név, „Felvéve” jelzés.
fn cape_tile(ui: &mut Ui, size: Vec2, name: &str, tex: Option<&egui::TextureHandle>, equipped: bool, busy: bool) -> Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(size, if busy { Sense::hover() } else { Sense::click() });
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let painter = ui.painter();
    widgets::card_bg(painter, rect, hov, equipped);
    let area = Rect::from_min_max(rect.min + Vec2::splat(10.0), Pos2::new(rect.right() - 10.0, rect.bottom() - 46.0));
    painter.rect_filled(area, t.r(10.0), t.veil(8));
    match tex {
        Some(tex) => {
            let s = tex.size_vec2();
            let (u, v) = (s.x / 64.0, s.y / 32.0);
            let uv = Rect::from_min_size(Pos2::new(u / s.x, v / s.y), Vec2::new(10.0 * u / s.x, 16.0 * v / s.y));
            let h = area.height() - 16.0;
            let r = Rect::from_center_size(area.center(), Vec2::new(h * 10.0 / 16.0, h));
            painter.add(egui::epaint::RectShape::filled(r, 0.0, Color32::WHITE).with_texture(tex.id(), uv));
        }
        None => icons::paint(painter, "x", area.center(), 26.0, t.faint),
    }
    widgets::wrapped_text(painter, Pos2::new(rect.left() + 12.0, rect.bottom() - 40.0), name, theme::font_bold(13.5), t.text, rect.width() - 24.0, 1);
    if equipped {
        widgets::badge_at(painter, Pos2::new(rect.left() + 12.0, rect.bottom() - 14.0), "FELVÉVE", t.ok);
    } else {
        painter.text(Pos2::new(rect.left() + 12.0, rect.bottom() - 14.0), Align2::LEFT_CENTER, "Felvétel", theme::font(12.0), mix(t.faint, t.accent, hov));
    }
    if busy {
        resp
    } else {
        resp.on_hover_cursor(CursorIcon::PointingHand)
    }
}

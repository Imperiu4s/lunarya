//! A felső sávból nyíló panelek: fiókmenü (gyorsbeállításokkal), értesítések és a
//! közösségi panel (barátok a Lunarya Központból).

use super::chrome::TOP_HEIGHT;
use super::theme::{self, mix, p};
use super::widgets::{self, Btn};
use super::{icons, kind_icon, open_folder, Confirmed, LauncherApp, Modal, Overlay, Page, UiEvent};
use crate::center::{self, Friend};
use crate::notifications;
use crate::paths;
use crate::settings::ThemeMode;
use eframe::egui::{
    self, Align, Align2, Color32, CursorIcon, Frame, Key, Layout, Margin, Pos2, Rect, Response,
    RichText, ScrollArea, Sense, Stroke, Ui, Vec2,
};

#[derive(Default, Clone, Copy, PartialEq, Eq)]
pub enum SocialTab {
    #[default]
    Friends,
    Requests,
}

#[derive(Default)]
pub struct SocialState {
    pub tab: SocialTab,
    pub filter: String,
    pub add: String,
    pub busy: bool,
    pub error: Option<String>,
}

pub enum FriendOp {
    Add(String),
    Accept(i64, String),
    Remove(i64, String),
}

const SOCIAL_WIDTH: f32 = 380.0;

impl LauncherApp {
    pub(super) fn overlays(&mut self, ctx: &egui::Context) {
        let Some(o) = self.overlay else { return };
        if ctx.input(|i| i.key_pressed(Key::Escape)) && self.modal.is_none() {
            self.overlay = None;
            return;
        }
        let rect = match o {
            Overlay::Account => self.account_panel(ctx),
            Overlay::Notifications => self.notifications_panel(ctx),
            Overlay::Social => self.social_panel(ctx),
        };
        // Máshova kattintva bezárul (kivéve ha közben felugró ablak nyílt).
        let clicked_outside = ctx.input(|i| {
            i.pointer.any_pressed() && i.pointer.interact_pos().is_some_and(|pos| !rect.contains(pos) && pos.y > TOP_HEIGHT)
        });
        if clicked_outside && self.frame_no != self.overlay_frame && self.modal.is_none() {
            self.overlay = None;
        }
    }

    /// Lenyíló panel a jobb felső sarokban.
    fn dropdown(&mut self, ctx: &egui::Context, id: &str, width: f32, right: f32, add: impl FnOnce(&mut Self, &mut Ui)) -> Rect {
        let t = p();
        let screen = ctx.screen_rect();
        let k = ctx.animate_bool_with_time(egui::Id::new(("dd", id)), true, if t.animations { 0.14 } else { 0.0 });
        let pos = Pos2::new(screen.right() - width - right, TOP_HEIGHT + 6.0 - 6.0 * (1.0 - k));
        let resp = egui::Area::new(egui::Id::new(("overlay", id)))
            .order(egui::Order::Foreground)
            .fixed_pos(pos)
            .show(ctx, |ui| {
                ui.multiply_opacity(k);
                Frame::new()
                    .fill(t.surface)
                    .stroke(Stroke::new(1.0_f32, t.border_strong))
                    .corner_radius(t.r(14.0))
                    .inner_margin(Margin::same(14))
                    .shadow(t.shadow(32, 150))
                    .show(ui, |ui| {
                        ui.set_width(width - 28.0);
                        add(self, ui);
                    });
            });
        resp.response.rect
    }

    // ── Fiókmenü ──────────────────────────────────────────────────────

    fn account_panel(&mut self, ctx: &egui::Context) -> Rect {
        let Some(s) = self.session.clone() else {
            self.overlay = None;
            return Rect::NOTHING;
        };
        let skin = self.skin(ctx, &s.username);
        self.dropdown(ctx, "account", 320.0, 150.0, |app, ui| {
            let t = p();
            ui.spacing_mut().item_spacing.y = 4.0;
            // Fiókkártya
            Frame::new().fill(t.card).corner_radius(t.r(12.0)).inner_margin(Margin::same(12)).show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.horizontal(|ui| {
                    let (r, _) = ui.allocate_exact_size(Vec2::splat(46.0), Sense::hover());
                    widgets::avatar(ui.painter(), r, &s.username, skin.as_ref());
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 2.0;
                        ui.horizontal(|ui| {
                            ui.label(RichText::new(&s.username).font(theme::font_bold(16.0)).color(t.text));
                            if let Some(rank) = &s.rank {
                                widgets::badge(ui, &rank.to_uppercase(), t.accent);
                            }
                        });
                        ui.label(RichText::new("Lunarya Központ-fiók").size(12.5).color(t.text2));
                    });
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if widgets::button(ui, None, "Váltás", Btn::Secondary).on_hover_text("Belépés másik fiókkal").clicked() {
                            app.logout();
                            app.modal = Some(Modal::login());
                        }
                    });
                });
            });
            ui.add_space(6.0);
            if menu_row(ui, "chart-column", "Statisztika").clicked() {
                app.go(Page::Stats);
            }
            if menu_row(ui, "settings", "Beállítások").clicked() {
                app.go(Page::Settings);
            }
            if menu_row(ui, "shirt", "Gardrób").clicked() {
                app.go(Page::Wardrobe);
            }
            if menu_row(ui, "external-link", "Lunarya Központ").clicked() {
                app.open_center("/fiok");
                app.overlay = None;
            }
            ui.add_space(8.0);
            widgets::caption(ui, "Gyorsbeállítások");
            ui.add_space(2.0);
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 8.0;
                let w = (ui.available_width() - 8.0) / 2.0;
                let dark = t.dark;
                if quick_tile(ui, "moon", "Sötét mód", dark, w).clicked() {
                    app.settings.appearance.mode = if dark { ThemeMode::Light } else { ThemeMode::Dark };
                }
                let aj = app.settings.auto_join;
                if quick_tile(ui, "server", "Auto-csatlakozás", aj, w)
                    .on_hover_text("Indítás után rögtön belép a szerverre")
                    .clicked()
                {
                    app.settings.auto_join = !aj;
                }
            });
            ui.add_space(8.0);
            widgets::divider(ui);
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                if widgets::button(ui, Some("folder-open"), "Launcher mappa", Btn::Ghost).clicked() {
                    open_folder(&paths::get().root);
                }
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if widgets::button(ui, Some("log-out"), "Kijelentkezés", Btn::Ghost).clicked() {
                        app.logout();
                    }
                });
            });
        })
    }

    // ── Értesítések ───────────────────────────────────────────────────

    fn notifications_panel(&mut self, ctx: &egui::Context) -> Rect {
        let right = if self.session.is_some() { 196.0 } else { 236.0 };
        self.dropdown(ctx, "notifications", 370.0, right, |app, ui| {
            let t = p();
            ui.horizontal(|ui| {
                ui.label(RichText::new("Értesítések").font(theme::font_heading(16.0)).color(t.text));
                if !app.notices.items.is_empty() {
                    ui.label(RichText::new(app.notices.items.len().to_string()).size(13.0).color(t.faint));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if widgets::button(ui, None, "Összes törlése", Btn::Ghost).clicked() {
                            app.notices.clear();
                        }
                    });
                }
            });
            ui.add_space(6.0);
            if app.notices.items.is_empty() {
                widgets::empty_state(ui, "bell", "Nincs értesítésed", "Itt jelennek meg a telepítések, frissítések és jelölések.");
                return;
            }
            ScrollArea::vertical().max_height(420.0).show(ui, |ui| {
                ui.spacing_mut().item_spacing.y = 6.0;
                for n in &app.notices.items {
                    let (icon, color) = kind_icon(n.kind);
                    Frame::new().fill(t.card).corner_radius(t.r(10.0)).inner_margin(Margin::same(10)).show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        ui.horizontal(|ui| {
                            let (r, _) = ui.allocate_exact_size(Vec2::splat(34.0), Sense::hover());
                            ui.painter().rect_filled(r, t.r(9.0), color.gamma_multiply(0.16));
                            icons::paint(ui.painter(), icon, r.center(), 17.0, color);
                            ui.vertical(|ui| {
                                ui.spacing_mut().item_spacing.y = 1.0;
                                ui.horizontal(|ui| {
                                    ui.add(egui::Label::new(RichText::new(&n.title).font(theme::font_bold(13.5)).color(t.text)).truncate());
                                    ui.with_layout(Layout::right_to_left(Align::Min), |ui| {
                                        ui.label(RichText::new(notifications::ago(n.at)).size(11.5).color(t.faint));
                                    });
                                });
                                if !n.body.is_empty() {
                                    ui.add(egui::Label::new(RichText::new(&n.body).size(12.5).color(t.text2)).wrap());
                                }
                            });
                        });
                    });
                }
            });
        })
    }

    // ── Közösség ──────────────────────────────────────────────────────

    fn social_panel(&mut self, ctx: &egui::Context) -> Rect {
        let t = p();
        let screen = ctx.screen_rect();
        let k = ctx.animate_bool_with_time(egui::Id::new("social-slide"), true, if t.animations { 0.18 } else { 0.0 });
        let k = theme::ease_out(k);
        let rect = Rect::from_min_max(
            Pos2::new(screen.right() - SOCIAL_WIDTH + SOCIAL_WIDTH * (1.0 - k), TOP_HEIGHT),
            Pos2::new(screen.right() + SOCIAL_WIDTH * (1.0 - k), screen.bottom()),
        );
        egui::Area::new(egui::Id::new("social"))
            .order(egui::Order::Foreground)
            .fixed_pos(rect.min)
            .show(ctx, |ui| {
                Frame::new()
                    .fill(t.surface)
                    .stroke(Stroke::new(1.0_f32, t.border_strong))
                    .inner_margin(Margin::same(16))
                    .shadow(t.shadow(40, 140))
                    .show(ui, |ui| {
                        ui.set_width(SOCIAL_WIDTH - 32.0);
                        ui.set_height(rect.height() - 32.0);
                        self.social_contents(ui);
                    });
            });
        rect
    }

    fn social_contents(&mut self, ui: &mut Ui) {
        let t = p();
        let ctx = ui.ctx().clone();
        // Fejléc
        ui.horizontal(|ui| {
            ui.label(RichText::new("Közösség").font(theme::font_heading(18.0)).color(t.text));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if widgets::icon_button(ui, "x", 32.0, false, 0).on_hover_text("Bezárás").clicked() {
                    self.overlay = None;
                }
                if widgets::icon_button(ui, "refresh-cw", 32.0, false, 0).on_hover_text("Frissítés").clicked() {
                    self.last_friends = None;
                    self.refresh_friends(&ctx);
                }
            });
        });
        ui.add_space(8.0);
        let Some(s) = self.session.clone() else {
            widgets::empty_state(ui, "users", "Lépj be a barátaidhoz", "A barátlistád a Lunarya Központ-fiókodhoz tartozik.");
            ui.vertical_centered(|ui| {
                if widgets::button(ui, Some("log-in"), "Belépés", Btn::Primary).clicked() {
                    self.modal = Some(Modal::login());
                }
            });
            return;
        };
        // Saját profil
        let me = self.skin(&ctx, &s.username);
        Frame::new().fill(t.card).corner_radius(t.r(12.0)).inner_margin(Margin::same(10)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal(|ui| {
                let (r, _) = ui.allocate_exact_size(Vec2::splat(38.0), Sense::hover());
                widgets::avatar(ui.painter(), r, &s.username, me.as_ref());
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 1.0;
                    ui.label(RichText::new(&s.username).font(theme::font_bold(14.5)).color(t.text));
                    ui.horizontal(|ui| {
                        let (d, _) = ui.allocate_exact_size(Vec2::splat(8.0), Sense::hover());
                        ui.painter().circle_filled(d.center(), 3.5, t.ok);
                        ui.label(RichText::new("Online a launcherben").size(12.0).color(t.text2));
                    });
                });
            });
        });
        ui.add_space(10.0);

        // Barát hozzáadása
        let mut submit = false;
        ui.horizontal(|ui| {
            let r = widgets::text_field(ui, &mut self.social.add, "Játékosnév hozzáadása", ui.available_width() - 44.0);
            if r.lost_focus() && ui.input(|i| i.key_pressed(Key::Enter)) {
                submit = true;
            }
            let enabled = !self.social.busy && self.social.add.trim().len() >= 3;
            if ui.add_enabled_ui(enabled, |ui| widgets::icon_button(ui, "user-plus", 36.0, false, 0)).inner.on_hover_text("Jelölés küldése").clicked() {
                submit = true;
            }
        });
        if submit && !self.social.busy && self.social.add.trim().len() >= 3 {
            let name = self.social.add.trim().to_string();
            self.friend_action(&ctx, FriendOp::Add(name));
        }
        if let Some(e) = self.social.error.clone() {
            ui.horizontal(|ui| {
                icons::show(ui, "circle-alert", 14.0, t.err);
                ui.add(egui::Label::new(RichText::new(e).size(12.5).color(t.err)).wrap());
            });
        }
        ui.add_space(8.0);

        let friends = self.friends.clone().unwrap_or_default();
        let requests = friends.incoming.len() + friends.outgoing.len();
        let tabs = [
            (SocialTab::Friends, format!("Barátok ({})", friends.friends.len())),
            (SocialTab::Requests, format!("Jelölések ({requests})")),
        ];
        let tab_refs: Vec<(SocialTab, &str)> = tabs.iter().map(|(k, l)| (*k, l.as_str())).collect();
        widgets::segmented(ui, &mut self.social.tab, &tab_refs);
        ui.add_space(8.0);

        if s.token.is_empty() {
            widgets::empty_state(ui, "lock", "Nem elérhető", "A barátlistához valódi belépés kell.");
            return;
        }
        if self.friends.is_none() {
            match &self.friends_error {
                Some(e) => widgets::empty_state(ui, "wifi-off", "A Központ nem érhető el", e),
                None => {
                    ui.add_space(30.0);
                    ui.vertical_centered(|ui| ui.spinner());
                }
            }
            return;
        }

        let mut op: Option<FriendOp> = None;
        let h = ui.available_height() - 40.0;
        ScrollArea::vertical().max_height(h.max(120.0)).auto_shrink([false, true]).show(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 2.0;
            match self.social.tab {
                SocialTab::Friends => {
                    if friends.friends.is_empty() {
                        widgets::empty_state(ui, "users", "Még nincsenek barátaid", "Írd be egy játékos nevét fent, és küldj jelölést.");
                    }
                    if friends.friends.len() > 6 {
                        widgets::search_field(ui, &mut self.social.filter, "Barátok keresése…", ui.available_width());
                        ui.add_space(4.0);
                    }
                    let q = self.social.filter.trim().to_lowercase();
                    let online = friends.friends.iter().filter(|f| f.online).count();
                    if !friends.friends.is_empty() {
                        widgets::caption(ui, &format!("Online – {online}"));
                    }
                    let mut shown_offline_caption = false;
                    for f in friends.friends.iter().filter(|f| q.is_empty() || f.username.to_lowercase().contains(&q)) {
                        if !f.online && !shown_offline_caption {
                            shown_offline_caption = true;
                            ui.add_space(6.0);
                            widgets::caption(ui, &format!("Offline – {}", friends.friends.len() - online));
                        }
                        if let Some(o) = self.friend_row(ui, f, RowKind::Friend) {
                            op = Some(o);
                        }
                    }
                }
                SocialTab::Requests => {
                    if requests == 0 {
                        widgets::empty_state(ui, "inbox", "Nincs függő jelölés", "");
                    }
                    if !friends.incoming.is_empty() {
                        widgets::caption(ui, "Beérkezett");
                        for f in &friends.incoming {
                            if let Some(o) = self.friend_row(ui, f, RowKind::Incoming) {
                                op = Some(o);
                            }
                        }
                        ui.add_space(6.0);
                    }
                    if !friends.outgoing.is_empty() {
                        widgets::caption(ui, "Elküldött");
                        for f in &friends.outgoing {
                            if let Some(o) = self.friend_row(ui, f, RowKind::Outgoing) {
                                op = Some(o);
                            }
                        }
                    }
                }
            }
        });
        if let Some(op) = op {
            match op {
                FriendOp::Remove(id, name) if self.social.tab == SocialTab::Friends => {
                    self.modal = Some(Modal::Confirm {
                        title: format!("Törlöd {name} barátot?"),
                        body: "A barátságot bármikor újra kezdeményezheted.".into(),
                        action: Confirmed::RemoveFriend(id, name),
                    });
                }
                other => self.friend_action(&ctx, other),
            }
        }
        ui.with_layout(Layout::bottom_up(Align::Min), |ui| {
            if widgets::button(ui, Some("external-link"), "Barátok a Központban", Btn::Ghost).clicked() {
                self.open_center("/baratok");
            }
        });
    }

    fn friend_row(&mut self, ui: &mut Ui, f: &Friend, kind: RowKind) -> Option<FriendOp> {
        let t = p();
        let skin = self.skin(ui.ctx(), &f.username);
        let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 50.0), Sense::hover());
        let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
        let painter = ui.painter();
        if hov > 0.0 {
            painter.rect_filled(rect, t.r(10.0), t.veil((10.0 * hov) as u8));
        }
        let head = Rect::from_center_size(Pos2::new(rect.left() + 26.0, rect.center().y), Vec2::splat(34.0));
        widgets::avatar(painter, head, &f.username, skin.as_ref());
        if kind == RowKind::Friend {
            let dot = head.right_bottom() + Vec2::new(-1.0, -1.0);
            painter.circle_filled(dot, 5.5, t.surface);
            painter.circle_filled(dot, 3.8, if f.online { t.ok } else { t.faint });
        }
        let name = painter.text(
            Pos2::new(rect.left() + 54.0, rect.center().y - 8.0),
            Align2::LEFT_CENTER,
            &f.username,
            theme::font_bold(14.0),
            t.text,
        );
        if let Some(rank) = &f.rank {
            widgets::badge_at(painter, Pos2::new(name.right() + 6.0, name.center().y), &rank.to_uppercase(), t.accent);
        }
        let status = match kind {
            RowKind::Friend if f.online => match &f.server {
                Some(srv) if !srv.is_empty() => format!("Online · {srv}"),
                _ => "Online".to_string(),
            },
            RowKind::Friend => match f.last_seen_at {
                Some(ms) => format!("Utoljára: {}", notifications::ago(ms / 1000)),
                None => "Offline".into(),
            },
            RowKind::Incoming => "Barátnak jelölt".into(),
            RowKind::Outgoing => "Függőben".into(),
        };
        painter.text(
            Pos2::new(rect.left() + 54.0, rect.center().y + 10.0),
            Align2::LEFT_CENTER,
            status,
            theme::font(12.0),
            if kind == RowKind::Friend && f.online { t.ok } else { t.text2 },
        );
        let mut c = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(Rect::from_min_max(Pos2::new(rect.right() - 90.0, rect.top()), Pos2::new(rect.right() - 6.0, rect.bottom())))
                .layout(Layout::right_to_left(Align::Center)),
        );
        c.spacing_mut().item_spacing.x = 4.0;
        let busy = self.social.busy;
        let mut op = None;
        match kind {
            RowKind::Friend => {
                if hov > 0.05 && !busy && widgets::icon_button(&mut c, "user-minus", 30.0, false, 0).on_hover_text("Barát törlése").clicked() {
                    op = Some(FriendOp::Remove(f.id, f.username.clone()));
                }
            }
            RowKind::Incoming => {
                if widgets::icon_button(&mut c, "x", 30.0, false, 0).on_hover_text("Elutasítás").clicked() && !busy {
                    op = Some(FriendOp::Remove(f.id, f.username.clone()));
                }
                if widgets::icon_button(&mut c, "check", 30.0, true, 0).on_hover_text("Elfogadás").clicked() && !busy {
                    op = Some(FriendOp::Accept(f.id, f.username.clone()));
                }
            }
            RowKind::Outgoing => {
                if widgets::icon_button(&mut c, "x", 30.0, false, 0).on_hover_text("Visszavonás").clicked() && !busy {
                    op = Some(FriendOp::Remove(f.id, f.username.clone()));
                }
            }
        }
        op
    }

    /// Barátjelölés, elfogadás, törlés a Központban.
    pub(super) fn friend_action(&mut self, ctx: &egui::Context, op: FriendOp) {
        let Some(s) = self.session.clone() else { return };
        self.social.busy = true;
        self.social.error = None;
        let (tx, ctx, base) = (self.tx.clone(), ctx.clone(), self.branding.center.base());
        if matches!(op, FriendOp::Add(_)) {
            self.social.add.clear();
        }
        self.rt.spawn(async move {
            let r = match op {
                FriendOp::Add(name) => center::add_friend(&base, &s, &name).await.map(|status| {
                    if status == "accepted" {
                        format!("{name} és te mostantól barátok vagytok")
                    } else {
                        format!("Jelölés elküldve: {name}")
                    }
                }),
                FriendOp::Accept(id, name) => center::accept_friend(&base, &s, id).await.map(|_| format!("{name} mostantól a barátod")),
                FriendOp::Remove(id, _) => center::remove_friend(&base, &s, id).await.map(|_| "Kész".to_string()),
            };
            let _ = tx.send(UiEvent::FriendDone(r.map_err(|e| format!("{e:#}"))));
            ctx.request_repaint();
        });
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum RowKind {
    Friend,
    Incoming,
    Outgoing,
}

/// Menüsor ikonnal, felirattal és nyíllal.
fn menu_row(ui: &mut Ui, icon: &str, label: &str) -> Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 38.0), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let painter = ui.painter();
    if hov > 0.0 {
        painter.rect_filled(rect, t.r(9.0), t.veil((12.0 * hov) as u8));
    }
    icons::paint(painter, icon, Pos2::new(rect.left() + 18.0, rect.center().y), 17.0, mix(t.text2, t.text, hov));
    painter.text(Pos2::new(rect.left() + 38.0, rect.center().y), Align2::LEFT_CENTER, label, theme::font_medium(14.0), t.text);
    icons::paint(painter, "chevron-right", Pos2::new(rect.right() - 14.0, rect.center().y), 15.0, t.faint);
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// Nagy, kapcsolható csempe (bekapcsolva kiemelőszínű).
fn quick_tile(ui: &mut Ui, icon: &str, label: &str, on: bool, width: f32) -> Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(width, 66.0), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let k = ui.ctx().animate_bool_responsive(resp.id.with("on"), on);
    let painter = ui.painter();
    let fill = mix(mix(t.card, t.control, hov), t.accent, k);
    painter.rect_filled(rect, t.r(12.0), fill);
    let fg = mix(t.text, t.on_accent, k);
    icons::paint(painter, icon, Pos2::new(rect.left() + 22.0, rect.top() + 22.0), 18.0, fg);
    painter.text(Pos2::new(rect.left() + 13.0, rect.bottom() - 17.0), Align2::LEFT_CENTER, label, theme::font_medium(13.0), fg);
    painter.text(
        Pos2::new(rect.right() - 12.0, rect.top() + 22.0),
        Align2::RIGHT_CENTER,
        if on { "BE" } else { "KI" },
        theme::font_bold(10.5),
        fg.gamma_multiply(0.8),
    );
    let _ = Color32::WHITE;
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

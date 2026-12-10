//! Saját ablakkeret: felső sáv (logó, fülek, közösség, értesítések, fiók, ablakgombok),
//! a széleken átméretezés és Windows 11 alatt lekerekített sarkok (DWM).

use super::theme::{self, mix, p};
use super::{icons, widgets, LauncherApp, Overlay, Page};
use eframe::egui::{
    self, viewport::ResizeDirection, Align2, Color32, CursorIcon, Pos2, Rect, Sense, Stroke, Ui,
    UiBuilder, Vec2, ViewportCommand,
};

pub const TOP_HEIGHT: f32 = 60.0;
const EDGE: f32 = 5.0;
const CORNER: f32 = 14.0;

/// Megnézi, hogy az egér az ablak szélén van-e; ha igen, átméretező kurzort
/// mutat, kattintásra pedig az operációs rendszerre bízza az átméretezést.
/// Igazat ad vissza, ha a szél „elkapta” az egeret (ilyenkor a címsor nem húz).
pub fn resize_edges(ctx: &egui::Context) -> bool {
    let (maximized, fullscreen) =
        ctx.input(|i| (i.viewport().maximized.unwrap_or(false), i.viewport().fullscreen.unwrap_or(false)));
    if maximized || fullscreen {
        return false;
    }
    let screen = ctx.screen_rect();
    let Some(pos) = ctx.input(|i| i.pointer.latest_pos()) else {
        return false;
    };
    if !screen.contains(pos) || ctx.dragged_id().is_some() {
        return false;
    }
    let left = pos.x - screen.left() < EDGE;
    let right = screen.right() - pos.x < EDGE;
    let top = pos.y - screen.top() < EDGE;
    let bottom = screen.bottom() - pos.y < EDGE;
    let near_left = pos.x - screen.left() < CORNER;
    let near_right = screen.right() - pos.x < CORNER;
    let near_top = pos.y - screen.top() < CORNER;
    let near_bottom = screen.bottom() - pos.y < CORNER;

    let dir = if (top && near_left) || (left && near_top) {
        ResizeDirection::NorthWest
    } else if (top && near_right) || (right && near_top) {
        ResizeDirection::NorthEast
    } else if (bottom && near_left) || (left && near_bottom) {
        ResizeDirection::SouthWest
    } else if (bottom && near_right) || (right && near_bottom) {
        ResizeDirection::SouthEast
    } else if left {
        ResizeDirection::West
    } else if right {
        ResizeDirection::East
    } else if top {
        ResizeDirection::North
    } else if bottom {
        ResizeDirection::South
    } else {
        return false;
    };
    let cursor = match dir {
        ResizeDirection::North | ResizeDirection::South => CursorIcon::ResizeVertical,
        ResizeDirection::East | ResizeDirection::West => CursorIcon::ResizeHorizontal,
        ResizeDirection::NorthWest | ResizeDirection::SouthEast => CursorIcon::ResizeNwSe,
        ResizeDirection::NorthEast | ResizeDirection::SouthWest => CursorIcon::ResizeNeSw,
    };
    ctx.set_cursor_icon(cursor);
    if ctx.input(|i| i.pointer.primary_pressed()) {
        ctx.send_viewport_cmd(ViewportCommand::BeginResize(dir));
    }
    true
}

/// Húzással mozgatja az ablakot, dupla kattintással teljes méretre vált.
fn drag_area(ui: &mut Ui, rect: Rect, edge_grabbed: bool) {
    let ctx = ui.ctx().clone();
    let maximized = ctx.input(|i| i.viewport().maximized.unwrap_or(false));
    let bg = ui.interact(rect, ui.id().with("drag"), Sense::click_and_drag());
    if !edge_grabbed {
        if bg.double_clicked() {
            ctx.send_viewport_cmd(ViewportCommand::Maximized(!maximized));
        } else if bg.drag_started_by(egui::PointerButton::Primary) {
            ctx.send_viewport_cmd(ViewportCommand::StartDrag);
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum WindowButton {
    Minimize,
    Maximize,
    Restore,
    Close,
}

/// Ablakvezérlő gomb (kis méret, teljes méret, bezárás).
fn window_button(ui: &mut Ui, kind: WindowButton) -> egui::Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(44.0, 36.0), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let painter = ui.painter();
    if hov > 0.0 {
        let bg = if kind == WindowButton::Close {
            theme::rgba(232, 17, 35, (230.0 * hov) as u8)
        } else {
            t.veil((16.0 * hov) as u8)
        };
        painter.rect_filled(rect, t.r(8.0), bg);
    }
    let c = rect.center();
    let col = if kind == WindowButton::Close {
        mix(t.text2, Color32::WHITE, hov)
    } else {
        mix(t.text2, t.text, hov)
    };
    let s = Stroke::new(1.2_f32, col);
    match kind {
        WindowButton::Minimize => {
            painter.line_segment([c + Vec2::new(-5.5, 0.0), c + Vec2::new(5.5, 0.0)], s);
        }
        WindowButton::Maximize => {
            painter.rect_stroke(Rect::from_center_size(c, Vec2::splat(10.0)), 2.0, s, egui::StrokeKind::Middle);
        }
        WindowButton::Restore => {
            painter.rect_stroke(
                Rect::from_center_size(c + Vec2::new(-1.5, 1.5), Vec2::splat(8.5)),
                2.0,
                s,
                egui::StrokeKind::Middle,
            );
            painter.line_segment([c + Vec2::new(-1.0, -4.5), c + Vec2::new(4.5, -4.5)], s);
            painter.line_segment([c + Vec2::new(4.5, -4.5), c + Vec2::new(4.5, 1.0)], s);
        }
        WindowButton::Close => {
            painter.line_segment([c + Vec2::new(-5.0, -5.0), c + Vec2::new(5.0, 5.0)], s);
            painter.line_segment([c + Vec2::new(5.0, -5.0), c + Vec2::new(-5.0, 5.0)], s);
        }
    }
    resp
}

impl LauncherApp {
    /// A felső sáv: balra logó és név, középen a fülek, jobbra a közösség, az értesítések,
    /// a fiók és az ablakgombok. Az üres része húzható.
    pub(super) fn top_bar(&mut self, ui: &mut Ui, edge_grabbed: bool) {
        let t = p();
        let rect = ui.max_rect();
        let ctx = ui.ctx().clone();
        ui.painter().line_segment([rect.left_bottom(), rect.right_bottom()], Stroke::new(1.0_f32, t.border));
        drag_area(ui, rect, edge_grabbed);
        let cy = rect.center().y;

        // Logó és név
        let ic = Pos2::new(rect.left() + 34.0, cy);
        ui.painter().image(
            self.icon.id(),
            Rect::from_center_size(ic, Vec2::splat(30.0)),
            Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
            Color32::WHITE,
        );
        let name = ui.painter().text(
            Pos2::new(rect.left() + 56.0, cy),
            Align2::LEFT_CENTER,
            &self.branding.server.name,
            theme::font_display(18.0),
            t.text,
        );
        let logo_hit = Rect::from_min_max(Pos2::new(rect.left() + 12.0, rect.top() + 10.0), Pos2::new(name.right() + 6.0, rect.bottom() - 10.0));
        if ui.interact(logo_hit, ui.id().with("logo"), Sense::click()).on_hover_cursor(CursorIcon::PointingHand).clicked() {
            self.go(Page::Home);
        }

        // Fülek középen (ha nem férnek el, a logó után kezdődnek).
        let widths: f32 = Page::TABS
            .iter()
            .map(|(_, _, l)| ui.painter().layout_no_wrap(l.to_string(), theme::font_medium(14.0), t.text).size().x + 52.0)
            .sum::<f32>()
            + 4.0 * (Page::TABS.len() as f32 - 1.0);
        let right_w = 3.0 * 44.0 + 3.0 * 40.0 + 40.0;
        let x0 = (rect.center().x - widths / 2.0).max(name.right() + 28.0).min(rect.right() - right_w - widths - 12.0);
        let mut tabs = ui.new_child(
            UiBuilder::new()
                .max_rect(Rect::from_min_size(Pos2::new(x0, cy - 18.0), Vec2::new(widths + 4.0, 36.0)))
                .layout(egui::Layout::left_to_right(egui::Align::Center)),
        );
        tabs.spacing_mut().item_spacing.x = 4.0;
        let current = match self.page {
            Page::Settings | Page::Stats => None,
            p => Some(p),
        };
        for (page, icon, label) in Page::TABS {
            if widgets::tab(&mut tabs, icon, label, current == Some(page)).clicked() {
                if page == Page::Versions {
                    self.instance_ui.open = false;
                }
                self.go(page);
            }
        }

        // Jobb oldal: ablakgombok, elválasztó, fiók, értesítések, közösség
        let maximized = ctx.input(|i| i.viewport().maximized.unwrap_or(false));
        let mut right = ui.new_child(
            UiBuilder::new()
                .max_rect(Rect::from_min_max(Pos2::new(rect.right() - right_w - 20.0, rect.top()), Pos2::new(rect.right() - 8.0, rect.bottom())))
                .layout(egui::Layout::right_to_left(egui::Align::Center)),
        );
        right.spacing_mut().item_spacing.x = 2.0;
        if window_button(&mut right, WindowButton::Close).on_hover_text("Bezárás").clicked() {
            ctx.send_viewport_cmd(ViewportCommand::Close);
        }
        let (kind, hint) = if maximized {
            (WindowButton::Restore, "Előző méret")
        } else {
            (WindowButton::Maximize, "Teljes méret")
        };
        if window_button(&mut right, kind).on_hover_text(hint).clicked() {
            ctx.send_viewport_cmd(ViewportCommand::Maximized(!maximized));
        }
        if window_button(&mut right, WindowButton::Minimize).on_hover_text("Kis méret").clicked() {
            ctx.send_viewport_cmd(ViewportCommand::Minimized(true));
        }
        right.add_space(8.0);
        let (sep, _) = right.allocate_exact_size(Vec2::new(1.0, 22.0), Sense::hover());
        right.painter().rect_filled(sep, 0.0, t.border_strong);
        right.add_space(8.0);
        right.spacing_mut().item_spacing.x = 4.0;

        // Fiók: skinfej online ponttal, vagy Belépés gomb
        match self.session.clone() {
            Some(s) => {
                let skin = self.skin(&ctx, &s.username);
                let (r, resp) = right.allocate_exact_size(Vec2::splat(40.0), Sense::click());
                let hov = right.ctx().animate_bool_responsive(resp.id, resp.hovered());
                let open = self.overlay == Some(Overlay::Account);
                let painter = right.painter();
                if hov > 0.0 || open {
                    painter.rect_filled(r, t.r(10.0), t.veil(if open { 18 } else { (12.0 * hov) as u8 }));
                }
                let head = Rect::from_center_size(r.center(), Vec2::splat(28.0));
                widgets::avatar(painter, head, &s.username, skin.as_ref());
                let dot = head.right_bottom() + Vec2::new(-1.0, -1.0);
                painter.circle_filled(dot, 5.5, t.surface);
                painter.circle_filled(dot, 3.8, t.ok);
                if resp.on_hover_text(format!("{} – fiók", s.username)).on_hover_cursor(CursorIcon::PointingHand).clicked() {
                    self.toggle_overlay(Overlay::Account);
                }
            }
            None => {
                if widgets::button(&mut right, Some("log-in"), "Belépés", widgets::Btn::Primary).clicked() {
                    self.modal = Some(super::Modal::login());
                }
            }
        }
        let unread = self.notices.unread();
        if widgets::icon_button(&mut right, "bell", 40.0, self.overlay == Some(Overlay::Notifications), unread)
            .on_hover_text("Értesítések")
            .clicked()
        {
            self.toggle_overlay(Overlay::Notifications);
        }
        let requests = self.friends.as_ref().map_or(0, |f| f.incoming.len());
        if widgets::icon_button(&mut right, "users", 40.0, self.overlay == Some(Overlay::Social), requests)
            .on_hover_text("Közösség")
            .clicked()
        {
            self.toggle_overlay(Overlay::Social);
            if self.overlay == Some(Overlay::Social) {
                self.refresh_friends(&ctx);
            }
        }
        let _ = icons::paint;
    }
}

/// Vékony keret az ablak szélén (ha nincs teljes méretben, és a DWM nem rajzol szegélyt).
pub fn window_outline(ctx: &egui::Context) {
    if ctx.input(|i| i.viewport().maximized.unwrap_or(false)) {
        return;
    }
    let rect = ctx.screen_rect();
    ctx.layer_painter(egui::LayerId::new(egui::Order::Foreground, egui::Id::new("outline")))
        .rect_stroke(rect, 0.0, Stroke::new(1.0_f32, p().border_strong), egui::StrokeKind::Inside);
}

/// Windows 11: lekerekített sarkok és halvány ablakszegély a DWM-en keresztül.
/// Régebbi Windowson a hívás egyszerűen hatástalan.
/// Igazat ad, ha a lekerekítés sikerült (ilyenkor a DWM rajzolja a szegélyt).
#[cfg(windows)]
pub fn style_native_window(frame: &eframe::Frame) -> bool {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};

    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(hwnd: isize, attr: u32, value: *const core::ffi::c_void, size: u32) -> i32;
    }
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWCP_ROUND: u32 = 2;

    let Ok(handle) = frame.window_handle() else {
        return false;
    };
    let RawWindowHandle::Win32(h) = handle.as_raw() else {
        return false;
    };
    let hwnd = h.hwnd.get();
    // COLORREF: 0x00BBGGRR
    let border: u32 = 0x0046_3A3C;
    // SAFETY: érvényes ablakleíró, a paraméterek a hívás idejére élnek.
    unsafe {
        let r = DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &DWMWCP_ROUND as *const u32 as *const _, 4);
        if r != 0 {
            log::debug!("DWM sarok beállítás nem támogatott ({r:#x})");
            return false;
        }
        DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, &border as *const u32 as *const _, 4);
    }
    true
}

#[cfg(not(windows))]
pub fn style_native_window(_frame: &eframe::Frame) -> bool {
    false
}

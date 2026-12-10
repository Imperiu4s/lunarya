//! Saját ablakkeret: címsor navigációval, ablakgombok, széleken átméretezés
//! és Windows 11 alatt lekerekített sarkok (DWM).

use super::theme::{self, rgba};
use super::widgets::{self, NavIcon, WindowButton};
use eframe::egui::{
    self, viewport::ResizeDirection, Align, Align2, CursorIcon, FontId, Layout, Pos2, Rect, Sense,
    Stroke, TextureHandle, Ui, Vec2, ViewportCommand,
};

pub const TITLE_HEIGHT: f32 = 46.0;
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

/// Az oldalsáv szélessége.
pub const RAIL_WIDTH: f32 = 92.0;

/// Húzással mozgatja az ablakot, dupla kattintással teljes méretre vált.
fn drag_area(ui: &mut Ui, rect: Rect, id: &str, edge_grabbed: bool) {
    let ctx = ui.ctx().clone();
    let maximized = ctx.input(|i| i.viewport().maximized.unwrap_or(false));
    let bg = ui.interact(rect, ui.id().with(id), Sense::click_and_drag());
    if !edge_grabbed {
        if bg.double_clicked() {
            ctx.send_viewport_cmd(ViewportCommand::Maximized(!maximized));
        } else if bg.drag_started_by(egui::PointerButton::Primary) {
            ctx.send_viewport_cmd(ViewportCommand::StartDrag);
        }
    }
}

/// A címsor: balra a felirat, jobbra az ablakgombok; a többi része húzható.
pub fn title_bar(ui: &mut Ui, edge_grabbed: bool) {
    let rect = ui.max_rect();
    let ctx = ui.ctx().clone();
    let maximized = ctx.input(|i| i.viewport().maximized.unwrap_or(false));
    drag_area(ui, rect, "titlebar-drag", edge_grabbed);

    let painter = ui.painter();
    let name = painter.text(
        Pos2::new(rect.left() + 28.0, rect.center().y),
        Align2::LEFT_CENTER,
        "LUNARYA",
        FontId::new(15.0, theme::display()),
        theme::TEXT,
    );
    painter.text(
        Pos2::new(name.right() + 8.0, rect.center().y + 1.0),
        Align2::LEFT_CENTER,
        "LAUNCHER",
        FontId::new(10.0, theme::bold()),
        theme::TEXT_FAINT,
    );

    let buttons_rect = Rect::from_min_max(
        Pos2::new(rect.right() - 3.0 * 46.0 - 12.0, rect.top() + 4.0),
        Pos2::new(rect.right() - 8.0, rect.bottom() - 4.0),
    );
    let mut btn_ui = ui.new_child(
        egui::UiBuilder::new()
            .max_rect(buttons_rect)
            .layout(Layout::right_to_left(Align::Center)),
    );
    btn_ui.spacing_mut().item_spacing.x = 2.0;
    if widgets::window_button(&mut btn_ui, WindowButton::Close)
        .on_hover_text("Bezárás")
        .clicked()
    {
        ctx.send_viewport_cmd(ViewportCommand::Close);
    }
    let (kind, hint) = if maximized {
        (WindowButton::Restore, "Előző méret")
    } else {
        (WindowButton::Maximize, "Teljes méret")
    };
    if widgets::window_button(&mut btn_ui, kind).on_hover_text(hint).clicked() {
        ctx.send_viewport_cmd(ViewportCommand::Maximized(!maximized));
    }
    if widgets::window_button(&mut btn_ui, WindowButton::Minimize)
        .on_hover_text("Kis méret")
        .clicked()
    {
        ctx.send_viewport_cmd(ViewportCommand::Minimized(true));
    }
}

/// Mit kértek az oldalsávon.
pub enum RailAction {
    Page(usize),
    OpenFolder,
}

/// Bal oldali navigációs sáv: logó, oldalak, alul a játékmappa és a verzió.
pub fn nav_rail(
    ui: &mut Ui,
    icon: &TextureHandle,
    pages: &[(NavIcon, &str)],
    selected: usize,
    edge_grabbed: bool,
) -> Option<RailAction> {
    let rect = ui.max_rect();
    let painter = ui.painter().clone();
    painter.rect_filled(rect, 0.0, rgba(6, 4, 20, 150));
    painter.line_segment(
        [rect.right_top(), rect.right_bottom()],
        Stroke::new(1.0_f32, rgba(190, 184, 255, 18)),
    );

    // A logó körüli rész is húzható (mint a címsor).
    let top = Rect::from_min_size(rect.min, Vec2::new(rect.width(), 84.0));
    drag_area(ui, top, "rail-drag", edge_grabbed);
    let ic = Pos2::new(rect.center().x, rect.top() + 42.0);
    theme::radial_glow(&painter, ic, 40.0, rgba(150, 130, 255, 70));
    painter.image(
        icon.id(),
        Rect::from_center_size(ic, Vec2::splat(46.0)),
        Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
        egui::Color32::WHITE,
    );

    let mut action = None;
    let mut nav = ui.new_child(
        egui::UiBuilder::new()
            .max_rect(Rect::from_min_max(
                Pos2::new(rect.left(), rect.top() + 100.0),
                Pos2::new(rect.right(), rect.bottom() - 110.0),
            ))
            .layout(Layout::top_down(Align::Center)),
    );
    nav.spacing_mut().item_spacing.y = 8.0;
    for (i, (kind, label)) in pages.iter().enumerate() {
        if widgets::nav_item(&mut nav, *kind, label, i == selected).clicked() {
            action = Some(RailAction::Page(i));
        }
    }

    let mut bottom = ui.new_child(
        egui::UiBuilder::new()
            .max_rect(Rect::from_min_max(
                Pos2::new(rect.left(), rect.bottom() - 104.0),
                Pos2::new(rect.right(), rect.bottom() - 10.0),
            ))
            .layout(Layout::top_down(Align::Center)),
    );
    bottom.spacing_mut().item_spacing.y = 6.0;
    if widgets::nav_item(&mut bottom, NavIcon::Folder, "Mappa", false)
        .on_hover_text("A játékmappa megnyitása (modok, képernyőképek, mentések)")
        .clicked()
    {
        action = Some(RailAction::OpenFolder);
    }
    bottom
        .label(
            egui::RichText::new(format!("v{}", env!("CARGO_PKG_VERSION")))
                .size(11.0)
                .color(theme::TEXT_FAINT),
        )
        .on_hover_text(format!("Készítők: {}", crate::branding::AUTHORS));
    action
}

/// Vékony keret az ablak szélén (ha nincs teljes méretben), hogy a sötét
/// ablak ne olvadjon bele a sötét asztalháttérbe.
pub fn window_outline(ctx: &egui::Context) {
    if ctx.input(|i| i.viewport().maximized.unwrap_or(false)) {
        return;
    }
    let rect = ctx.screen_rect();
    ctx.layer_painter(egui::LayerId::new(egui::Order::Foreground, egui::Id::new("outline")))
        .rect_stroke(
            rect,
            0.0,
            Stroke::new(1.0_f32, rgba(190, 184, 255, 40)),
            egui::StrokeKind::Inside,
        );
}

/// Windows 11: lekerekített sarkok és lila ablakszegély a DWM-en keresztül.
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
    let border: u32 = 0x008C_3A46;
    unsafe {
        let r = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &DWMWCP_ROUND as *const u32 as *const _,
            4,
        );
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

//! Saját rajzolású vezérlők a Lunarya arculathoz.

use super::theme::{self, rgba};
use eframe::egui::{
    self,
    epaint::RectShape,
    text::{LayoutJob, TextWrapping},
    Align2, Color32, CornerRadius, CursorIcon, FontId, Frame, Margin, Pos2, Rect, Response,
    RichText, Sense, Stroke, StrokeKind, TextFormat, TextureHandle, Ui, Vec2,
};

pub fn card_with<R>(ui: &mut Ui, margin: Margin, add: impl FnOnce(&mut Ui) -> R) -> R {
    Frame::new()
        .fill(theme::card_fill())
        .stroke(theme::card_stroke())
        .corner_radius(CornerRadius::same(18))
        .inner_margin(margin)
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add(ui)
        })
        .inner
}

pub fn section_title(ui: &mut Ui, text: &str) {
    ui.label(
        RichText::new(text)
            .family(theme::bold())
            .size(18.0)
            .color(theme::TEXT),
    );
}

/// A nagy JÁTÉK gomb. Ha nem kattintható (betöltés vagy futó játék),
/// animáció nélkül, egyszerűen szürke.
pub fn play_button(ui: &mut Ui, label: &str, enabled: bool, size: Vec2, gradient: &TextureHandle) -> Response {
    let sense = if enabled { Sense::click() } else { Sense::hover() };
    let (rect, resp) = ui.allocate_exact_size(size, sense);
    if !ui.is_rect_visible(rect) {
        return resp;
    }
    let painter = ui.painter();
    let radius = CornerRadius::same(16);
    if !enabled {
        painter.rect_filled(rect, radius, Color32::from_rgb(52, 49, 70));
        painter.rect_stroke(rect, radius, Stroke::new(1.0_f32, rgba(255, 255, 255, 22)), StrokeKind::Inside);
        painter.text(
            rect.center(),
            Align2::CENTER_CENTER,
            label,
            FontId::new(22.0, theme::display()),
            Color32::from_gray(140),
        );
        return resp;
    }
    let hovered = resp.hovered();
    let pressed = resp.is_pointer_button_down_on();
    let hover_t = ui.ctx().animate_bool_responsive(resp.id, hovered);
    let glow = egui::Shadow {
        offset: [0, 10],
        blur: (22.0 + 14.0 * hover_t) as u8,
        spread: 0,
        color: rgba(130, 110, 255, (60.0 + 60.0 * hover_t) as u8),
    };
    painter.add(glow.as_shape(rect, radius));
    let tint = if pressed {
        Color32::from_gray(205)
    } else {
        Color32::from_gray((236.0 + 19.0 * hover_t) as u8)
    };
    let uv = Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0));
    painter.add(RectShape::filled(rect, radius, tint).with_texture(gradient.id(), uv));
    painter.rect_stroke(
        rect,
        radius,
        Stroke::new(1.0_f32, rgba(255, 255, 255, (50.0 + 60.0 * hover_t) as u8)),
        StrokeKind::Inside,
    );
    painter.text(
        rect.center() + Vec2::new(0.0, if pressed { 1.0 } else { 0.0 }),
        Align2::CENTER_CENTER,
        label,
        FontId::new(22.0, theme::display()),
        Color32::WHITE,
    );
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// Az oldalsáv ikonjai (saját rajzolásúak, így élesek minden méretben).
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum NavIcon {
    Home,
    Mods,
    Settings,
    Folder,
}

pub fn paint_nav_icon(painter: &egui::Painter, c: Pos2, icon: NavIcon, color: Color32) {
    let s = Stroke::new(1.8_f32, color);
    match icon {
        NavIcon::Home => {
            let roof = vec![c + Vec2::new(-10.0, -1.0), c + Vec2::new(0.0, -10.0), c + Vec2::new(10.0, -1.0)];
            painter.add(egui::Shape::line(roof, s));
            let body = vec![
                c + Vec2::new(-7.0, -3.5),
                c + Vec2::new(-7.0, 9.0),
                c + Vec2::new(7.0, 9.0),
                c + Vec2::new(7.0, -3.5),
            ];
            painter.add(egui::Shape::line(body, s));
            painter.rect_filled(
                Rect::from_min_max(c + Vec2::new(-2.2, 3.0), c + Vec2::new(2.2, 9.0)),
                CornerRadius::same(1),
                color,
            );
        }
        NavIcon::Mods => {
            // Izometrikus kocka
            let top = c + Vec2::new(0.0, -10.0);
            let l = c + Vec2::new(-9.0, -5.0);
            let r = c + Vec2::new(9.0, -5.0);
            let lb = c + Vec2::new(-9.0, 5.5);
            let rb = c + Vec2::new(9.0, 5.5);
            let bot = c + Vec2::new(0.0, 10.5);
            painter.add(egui::Shape::closed_line(vec![top, r, rb, bot, lb, l], s));
            painter.add(egui::Shape::line(vec![l, c, r], s));
            painter.line_segment([c, bot], s);
        }
        NavIcon::Settings => {
            for i in 0..8 {
                let a = i as f32 * std::f32::consts::TAU / 8.0;
                let d = Vec2::new(a.cos(), a.sin());
                painter.line_segment([c + d * 7.0, c + d * 10.5], Stroke::new(3.2_f32, color));
            }
            painter.circle_stroke(c, 7.2, s);
            painter.circle_stroke(c, 2.8, s);
        }
        NavIcon::Folder => {
            let pts = vec![
                c + Vec2::new(-10.0, -7.0),
                c + Vec2::new(-3.5, -7.0),
                c + Vec2::new(-1.5, -4.5),
                c + Vec2::new(10.0, -4.5),
                c + Vec2::new(10.0, 8.0),
                c + Vec2::new(-10.0, 8.0),
            ];
            painter.add(egui::Shape::closed_line(pts, s));
            painter.line_segment([c + Vec2::new(-10.0, -1.0), c + Vec2::new(10.0, -1.0)], s);
        }
    }
}

/// Oldalsáv-gomb: ikon, alatta felirat; kiválasztva lila háttérrel.
pub fn nav_item(ui: &mut Ui, icon: NavIcon, label: &str, selected: bool) -> Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(68.0, 62.0), Sense::click());
    let sel = ui.ctx().animate_bool_responsive(resp.id.with("sel"), selected);
    let hov = ui.ctx().animate_bool_responsive(resp.id.with("hov"), resp.hovered());
    let painter = ui.painter();
    let radius = CornerRadius::same(14);
    if sel > 0.0 {
        painter.rect_filled(rect, radius, rgba(143, 135, 241, (46.0 * sel) as u8));
        painter.rect_stroke(
            rect,
            radius,
            Stroke::new(1.0_f32, rgba(201, 196, 255, (60.0 * sel) as u8)),
            StrokeKind::Inside,
        );
    }
    if hov > 0.0 && !selected {
        painter.rect_filled(rect, radius, rgba(255, 255, 255, (12.0 * hov) as u8));
    }
    let color = lerp_color(theme::TEXT_FAINT, theme::TEXT, sel.max(hov * 0.7));
    paint_nav_icon(painter, rect.center() + Vec2::new(0.0, -8.0), icon, color);
    painter.text(
        rect.center() + Vec2::new(0.0, 17.0),
        Align2::CENTER_CENTER,
        label,
        FontId::new(11.5, theme::bold()),
        color,
    );
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum WindowButton {
    Minimize,
    Maximize,
    Restore,
    Close,
}

/// Ablakvezérlő gomb (kis méret, teljes méret, bezárás) saját ikonnal.
pub fn window_button(ui: &mut Ui, kind: WindowButton) -> Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(46.0, 40.0), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let painter = ui.painter();
    if hov > 0.0 {
        let bg = if kind == WindowButton::Close {
            rgba(232, 17, 35, (220.0 * hov) as u8)
        } else {
            rgba(255, 255, 255, (22.0 * hov) as u8)
        };
        painter.rect_filled(rect, CornerRadius::same(8), bg);
    }
    let c = rect.center();
    let col = lerp_color(theme::TEXT_DIM, Color32::WHITE, hov);
    let s = Stroke::new(1.2_f32, col);
    match kind {
        WindowButton::Minimize => {
            painter.line_segment([c + Vec2::new(-5.5, 0.0), c + Vec2::new(5.5, 0.0)], s);
        }
        WindowButton::Maximize => {
            painter.rect_stroke(
                Rect::from_center_size(c, Vec2::splat(10.0)),
                CornerRadius::same(2),
                s,
                StrokeKind::Middle,
            );
        }
        WindowButton::Restore => {
            painter.rect_stroke(
                Rect::from_center_size(c + Vec2::new(-1.5, 1.5), Vec2::splat(8.5)),
                CornerRadius::same(2),
                s,
                StrokeKind::Middle,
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

/// Kapcsoló (be/ki) animált gombbal.
pub fn toggle(ui: &mut Ui, on: &mut bool, enabled: bool) -> Response {
    let (rect, mut resp) =
        ui.allocate_exact_size(Vec2::new(46.0, 26.0), if enabled { Sense::click() } else { Sense::hover() });
    if enabled && resp.clicked() {
        *on = !*on;
        resp.mark_changed();
    }
    let t = ui.ctx().animate_bool_responsive(resp.id, *on);
    let painter = ui.painter();
    let radius = CornerRadius::same(13);
    let mut bg = lerp_color(rgba(255, 255, 255, 26), theme::ACCENT_DEEP, t);
    let mut knob = lerp_color(theme::TEXT_DIM, Color32::WHITE, t);
    if !enabled {
        bg = bg.gamma_multiply(0.55);
        knob = knob.gamma_multiply(0.6);
    }
    painter.rect_filled(rect, radius, bg);
    painter.rect_stroke(
        rect,
        radius,
        Stroke::new(1.0_f32, lerp_color(rgba(190, 184, 255, 40), theme::ACCENT_HI, t * 0.6)),
        StrokeKind::Inside,
    );
    let x = egui::lerp(rect.left() + 13.0..=rect.right() - 13.0, t);
    let c = Pos2::new(x, rect.center().y);
    painter.circle_filled(c + Vec2::new(0.0, 1.0), 9.5, rgba(0, 0, 0, 50));
    painter.circle_filled(c, 9.0, knob);
    if enabled {
        resp.on_hover_cursor(CursorIcon::PointingHand)
    } else {
        resp
    }
}

/// Kerek avatar a név kezdőbetűjével; a szín a névből adódik.
pub fn avatar(painter: &egui::Painter, center: Pos2, radius: f32, name: &str) {
    const PALETTE: [Color32; 6] = [
        Color32::from_rgb(124, 108, 246),
        Color32::from_rgb(168, 98, 230),
        Color32::from_rgb(92, 128, 240),
        Color32::from_rgb(196, 110, 200),
        Color32::from_rgb(110, 96, 214),
        Color32::from_rgb(76, 150, 220),
    ];
    let hash = name
        .bytes()
        .fold(0u32, |h, b| h.wrapping_mul(31).wrapping_add(b.to_ascii_lowercase() as u32));
    let color = PALETTE[(hash % PALETTE.len() as u32) as usize];
    painter.circle_filled(center, radius, color);
    painter.circle_stroke(center, radius, Stroke::new(1.5_f32, rgba(255, 255, 255, 60)));
    let initial: String = name.chars().next().map(|c| c.to_uppercase().collect()).unwrap_or_default();
    painter.text(
        center,
        Align2::CENTER_CENTER,
        initial,
        FontId::new(radius * 1.05, theme::bold()),
        Color32::WHITE,
    );
}

/// Kis, színes címke (pl. AKTÍV, KÖTELEZŐ).
pub fn badge(ui: &mut Ui, text: &str, color: Color32) -> Response {
    let galley = badge_galley(ui.painter(), text, color);
    let (rect, resp) = ui.allocate_exact_size(galley.size() + Vec2::new(18.0, 8.0), Sense::hover());
    paint_badge(ui.painter(), rect, galley, color);
    resp
}

/// Címke rajzolása elrendezés nélkül; `left_center` a bal szélének közepe.
pub fn badge_at(painter: &egui::Painter, left_center: Pos2, text: &str, color: Color32) -> Rect {
    let galley = badge_galley(painter, text, color);
    let size = galley.size() + Vec2::new(18.0, 8.0);
    let rect = Rect::from_min_size(Pos2::new(left_center.x, left_center.y - size.y / 2.0), size);
    paint_badge(painter, rect, galley, color);
    rect
}

fn badge_galley(painter: &egui::Painter, text: &str, color: Color32) -> std::sync::Arc<egui::Galley> {
    painter.layout_job(LayoutJob::single_section(
        text.to_owned(),
        TextFormat {
            font_id: FontId::new(10.5, theme::bold()),
            color,
            extra_letter_spacing: 0.8,
            ..Default::default()
        },
    ))
}

fn paint_badge(p: &egui::Painter, rect: Rect, galley: std::sync::Arc<egui::Galley>, color: Color32) {
    let radius = CornerRadius::same(99);
    p.rect_filled(rect, radius, color.gamma_multiply(0.15));
    p.rect_stroke(rect, radius, Stroke::new(1.0_f32, color.gamma_multiply(0.45)), StrokeKind::Inside);
    p.galley(rect.center() - galley.size() / 2.0, galley, color);
}

/// Kattintható kapszula (pl. a szervercím másolásához) kis másolás-ikonnal.
pub fn link_pill(ui: &mut Ui, text: &str) -> Response {
    let galley = ui
        .painter()
        .layout_no_wrap(text.to_owned(), FontId::new(13.5, theme::bold()), theme::ACCENT_HI);
    let size = Vec2::new(galley.size().x + 50.0, 32.0);
    let (rect, resp) = ui.allocate_exact_size(size, Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let p = ui.painter();
    let radius = CornerRadius::same(99);
    p.rect_filled(rect, radius, rgba(143, 135, 241, (34.0 + 26.0 * hov) as u8));
    p.rect_stroke(
        rect,
        radius,
        Stroke::new(1.0_f32, rgba(190, 184, 255, (60.0 + 60.0 * hov) as u8)),
        StrokeKind::Inside,
    );
    p.galley(Pos2::new(rect.left() + 14.0, rect.center().y - galley.size().y / 2.0), galley, theme::ACCENT_HI);
    // Másolás ikon: két egymásra csúsztatott lap
    let c = Pos2::new(rect.right() - 20.0, rect.center().y);
    let s = Stroke::new(1.3_f32, theme::ACCENT_HI);
    p.rect_stroke(
        Rect::from_min_size(c + Vec2::new(-5.0, -3.0), Vec2::new(7.0, 8.0)),
        CornerRadius::same(2),
        s,
        StrokeKind::Middle,
    );
    p.line_segment([c + Vec2::new(-2.0, -6.0), c + Vec2::new(5.0, -6.0)], s);
    p.line_segment([c + Vec2::new(5.0, -6.0), c + Vec2::new(5.0, 2.0)], s);
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// Állapotjelző kapszula pulzáló színes ponttal (saját rajzolású, fix magasságú).
pub fn status_pill(ui: &mut Ui, dot: Color32, text: &str) -> Response {
    let font = FontId::new(13.5, theme::bold());
    let galley = ui.painter().layout_no_wrap(text.to_owned(), font, theme::TEXT);
    let size = Vec2::new(galley.size().x + 42.0, 32.0);
    let (rect, resp) = ui.allocate_exact_size(size, Sense::hover());
    let p = ui.painter();
    let time = ui.input(|i| i.time) as f32;
    p.rect_filled(rect, CornerRadius::same(99), rgba(8, 6, 24, 150));
    p.rect_stroke(rect, CornerRadius::same(99), Stroke::new(1.0_f32, rgba(255, 255, 255, 24)), StrokeKind::Inside);
    let dc = rect.left_center() + Vec2::new(17.0, 0.0);
    let pulse = 0.5 + 0.5 * (time * 2.4).sin();
    p.circle_filled(dc, 6.0 + 2.5 * pulse, dot.gamma_multiply(0.12 + 0.12 * pulse));
    p.circle_filled(dc, 4.0, dot);
    p.galley(Pos2::new(rect.left() + 30.0, rect.center().y - galley.size().y / 2.0), galley, theme::TEXT);
    resp
}

/// Kis információs „kapszula” a kezdőlap szalagján; kattintható, ha `click`.
pub fn info_chip(ui: &mut Ui, caption: &str, value: &str, click: bool) -> Response {
    let cap = ui.painter().layout_job(LayoutJob::single_section(
        caption.to_owned(),
        TextFormat {
            font_id: FontId::new(10.5, theme::bold()),
            color: theme::TEXT_FAINT,
            extra_letter_spacing: 1.0,
            ..Default::default()
        },
    ));
    let val = ui
        .painter()
        .layout_no_wrap(value.to_owned(), FontId::new(14.0, theme::bold()), theme::TEXT);
    let size = Vec2::new(cap.size().x.max(val.size().x) + 32.0, 52.0);
    let (rect, resp) = ui.allocate_exact_size(size, if click { Sense::click() } else { Sense::hover() });
    let hov = if click {
        ui.ctx().animate_bool_responsive(resp.id, resp.hovered())
    } else {
        0.0
    };
    let p = ui.painter();
    let radius = CornerRadius::same(14);
    p.rect_filled(rect, radius, rgba(8, 6, 24, (130.0 + 40.0 * hov) as u8));
    p.rect_stroke(
        rect,
        radius,
        Stroke::new(1.0_f32, rgba(201, 196, 255, (26.0 + 60.0 * hov) as u8)),
        StrokeKind::Inside,
    );
    p.galley(Pos2::new(rect.left() + 16.0, rect.top() + 10.0), cap, theme::TEXT_FAINT);
    p.galley(Pos2::new(rect.left() + 16.0, rect.top() + 26.0), val, theme::TEXT);
    if click {
        resp.on_hover_cursor(CursorIcon::PointingHand)
    } else {
        resp
    }
}

/// A megadott szélességre tördelt szöveg (legfeljebb `max_rows` sor, „…” a végén).
pub fn wrapped_text(
    painter: &egui::Painter,
    pos: Pos2,
    text: &str,
    font: FontId,
    color: Color32,
    max_width: f32,
    max_rows: usize,
) -> Rect {
    let mut job = LayoutJob::single_section(
        text.to_owned(),
        TextFormat {
            font_id: font,
            color,
            ..Default::default()
        },
    );
    job.wrap = TextWrapping {
        max_width,
        max_rows,
        break_anywhere: false,
        overflow_character: Some('…'),
    };
    let galley = painter.layout_job(job);
    let r = Rect::from_min_size(pos, galley.size());
    painter.galley(pos, galley, color);
    r
}

/// Kártya-háttér egy adott téglalapban (rajzolás, elrendezés nélkül).
pub fn card_bg(painter: &egui::Painter, rect: Rect, hover: f32) {
    let radius = CornerRadius::same(16);
    painter.rect_filled(rect, radius, theme::card_fill());
    let stroke = rgba(190, 184, 255, (28.0 + 40.0 * hover) as u8);
    painter.rect_stroke(rect, radius, Stroke::new(1.0_f32, stroke), StrokeKind::Inside);
}

/// Fiókválasztó „kapszula”: avatar + név + lefelé nyíl.
pub fn account_chip(ui: &mut Ui, name: &str, size: Vec2) -> Response {
    let (rect, resp) = ui.allocate_exact_size(size, Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let painter = ui.painter();
    let radius = CornerRadius::same(16);
    painter.rect_filled(rect, radius, rgba(255, 255, 255, (12.0 + 12.0 * hov) as u8));
    painter.rect_stroke(
        rect,
        radius,
        Stroke::new(1.0_f32, rgba(190, 184, 255, (30.0 + 50.0 * hov) as u8)),
        StrokeKind::Inside,
    );
    let ac = rect.left_center() + Vec2::new(26.0, 0.0);
    if name.is_empty() {
        painter.circle_stroke(ac, 16.0, Stroke::new(1.5_f32, theme::TEXT_FAINT));
        painter.text(ac, Align2::CENTER_CENTER, "+", FontId::new(18.0, theme::bold()), theme::TEXT_DIM);
    } else {
        avatar(painter, ac, 16.0, name);
    }
    let (title, sub) = if name.is_empty() {
        ("Belépés", "Lunarya Központ-fiók")
    } else {
        (name, "Központ-fiók · kezelés")
    };
    painter.text(
        rect.left_center() + Vec2::new(52.0, -8.0),
        Align2::LEFT_CENTER,
        title,
        FontId::new(15.0, theme::bold()),
        theme::TEXT,
    );
    painter.text(
        rect.left_center() + Vec2::new(52.0, 10.0),
        Align2::LEFT_CENTER,
        sub,
        FontId::proportional(11.5),
        theme::TEXT_FAINT,
    );
    let ch = rect.right_center() + Vec2::new(-20.0, 0.0);
    let s = Stroke::new(1.6_f32, theme::TEXT_DIM);
    painter.line_segment([ch + Vec2::new(-4.5, -2.0), ch + Vec2::new(0.0, 2.5)], s);
    painter.line_segment([ch + Vec2::new(0.0, 2.5), ch + Vec2::new(4.5, -2.0)], s);
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// Lekerekített gomb; `primary` esetén lila kitöltéssel.
pub fn button(ui: &mut Ui, text: &str, primary: bool) -> Response {
    let mut b = egui::Button::new(RichText::new(text).size(14.0).color(theme::TEXT))
        .min_size(Vec2::new(0.0, 36.0))
        .corner_radius(CornerRadius::same(18));
    if primary {
        b = b
            .fill(theme::ACCENT_DEEP)
            .stroke(Stroke::new(1.0_f32, rgba(201, 196, 255, 90)));
    }
    let resp = ui.add(b);
    if resp.enabled() {
        resp.on_hover_cursor(CursorIcon::PointingHand)
    } else {
        resp
    }
}

pub fn lerp_color(a: Color32, b: Color32, t: f32) -> Color32 {
    let t = t.clamp(0.0, 1.0);
    let l = |x: u8, y: u8| (x as f32 + (y as f32 - x as f32) * t).round() as u8;
    Color32::from_rgba_unmultiplied(l(a.r(), b.r()), l(a.g(), b.g()), l(a.b(), b.b()), l(a.a(), b.a()))
}

//! Saját rajzolású vezérlők. Minden szín és lekerekítés a téma palettájából jön,
//! így a sötét, világos és saját téma, a kiemelőszín és a sarkok mindenhol érvényesek.

use super::icons;
use super::theme::{self, mix, p};
use eframe::egui::{
    self,
    text::{LayoutJob, TextWrapping},
    Align2, Color32, CursorIcon, FontId, Frame, Margin, Pos2, Rect, Response, Sense, Stroke,
    StrokeKind, TextEdit, TextFormat, TextureHandle, Ui, Vec2,
};

// ── Kártyák, címek ───────────────────────────────────────────────────

pub fn card_frame() -> Frame {
    let t = p();
    Frame::new()
        .fill(t.card)
        .stroke(Stroke::new(1.0_f32, t.border))
        .corner_radius(t.r(14.0))
        .inner_margin(Margin::same(18))
}

pub fn card<R>(ui: &mut Ui, add: impl FnOnce(&mut Ui) -> R) -> R {
    card_frame()
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add(ui)
        })
        .inner
}

/// Kártya-háttér egy adott téglalapban (elrendezés nélkül).
pub fn card_bg(painter: &egui::Painter, rect: Rect, hover: f32, selected: bool) {
    let t = p();
    let fill = mix(t.card, t.control, hover * 0.6);
    let stroke = if selected {
        Stroke::new(1.5_f32, t.accent)
    } else {
        Stroke::new(1.0_f32, mix(t.border, t.border_strong, hover))
    };
    painter.rect(rect, t.r(14.0), fill, stroke, StrokeKind::Inside);
}

pub fn section_title(ui: &mut Ui, text: &str) -> Response {
    let t = p();
    ui.label(egui::RichText::new(text).font(theme::font_heading(16.0)).color(t.text))
}

/// Kis, halvány, nagybetűs felirat (csoportcím).
pub fn caption(ui: &mut Ui, text: &str) -> Response {
    let t = p();
    ui.label(
        egui::RichText::new(text.to_uppercase())
            .font(theme::font_bold(11.0))
            .color(t.faint)
            .extra_letter_spacing(0.8),
    )
}

pub fn page_title(ui: &mut Ui, title: &str, sub: &str) {
    let t = p();
    ui.label(egui::RichText::new(title).font(theme::font_display(26.0)).color(t.text));
    if !sub.is_empty() {
        ui.add_space(-4.0);
        ui.label(egui::RichText::new(sub).size(14.0).color(t.text2));
    }
}

pub fn divider(ui: &mut Ui) {
    let (r, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 1.0), Sense::hover());
    ui.painter().line_segment([r.left_center(), r.right_center()], Stroke::new(1.0_f32, p().border));
}

// ── Gombok ───────────────────────────────────────────────────────────

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Btn {
    /// Kiemelőszínű, fő művelet.
    Primary,
    /// Szürke, másodlagos.
    Secondary,
    /// Háttér nélküli.
    Ghost,
    /// Piros, veszélyes művelet.
    Danger,
}

/// Gomb opcionális Lucide ikonnal.
pub fn button(ui: &mut Ui, icon: Option<&str>, text: &str, kind: Btn) -> Response {
    button_sized(ui, icon, text, kind, 34.0)
}

pub fn button_sized(ui: &mut Ui, icon: Option<&str>, text: &str, kind: Btn, height: f32) -> Response {
    let t = p();
    let font = theme::font_medium(if height >= 40.0 { 15.0 } else { 13.5 });
    let galley = ui.painter().layout_no_wrap(text.to_owned(), font, t.text);
    let icon_w = if icon.is_some() { 16.0 + if text.is_empty() { 0.0 } else { 8.0 } } else { 0.0 };
    let pad = if text.is_empty() { (height - 16.0) / 2.0 } else { 14.0 };
    let size = Vec2::new(galley.size().x + icon_w + pad * 2.0, height);
    let enabled = ui.is_enabled();
    let (rect, resp) = ui.allocate_exact_size(size, Sense::click());
    if !ui.is_rect_visible(rect) {
        return resp;
    }
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered() && enabled);
    let down = resp.is_pointer_button_down_on();
    let (mut fill, mut fg, stroke) = match kind {
        Btn::Primary => (
            mix(t.accent, Color32::WHITE, 0.10 * hov),
            t.on_accent,
            Stroke::NONE,
        ),
        Btn::Secondary => (mix(t.control, t.control_hover, hov), t.text, Stroke::new(1.0_f32, t.border)),
        Btn::Ghost => (t.veil((14.0 * hov) as u8), mix(t.text2, t.text, hov), Stroke::NONE),
        Btn::Danger => (
            mix(t.err.gamma_multiply(0.16), t.err.gamma_multiply(0.28), hov),
            t.err,
            Stroke::new(1.0_f32, t.err.gamma_multiply(0.4)),
        ),
    };
    if down && enabled {
        fill = mix(fill, Color32::BLACK, 0.12);
    }
    if !enabled {
        fill = fill.gamma_multiply(0.5);
        fg = fg.gamma_multiply(0.5);
    }
    let painter = ui.painter();
    painter.rect(rect, t.r(height.min(40.0) * 0.28), fill, stroke, StrokeKind::Inside);
    let mut x = rect.center().x - (galley.size().x + icon_w) / 2.0;
    if let Some(name) = icon {
        icons::paint(painter, name, Pos2::new(x + 8.0, rect.center().y), 16.0, fg);
        x += icon_w;
    }
    if !text.is_empty() {
        painter.galley(Pos2::new(x, rect.center().y - galley.size().y / 2.0), galley, fg);
    }
    if enabled {
        resp.on_hover_cursor(CursorIcon::PointingHand)
    } else {
        resp
    }
}

/// Négyzetes ikongomb (felső sáv, eszköztárak). `badge` > 0 esetén piros számláló a sarkában.
pub fn icon_button(ui: &mut Ui, icon: &str, size: f32, active: bool, badge: usize) -> Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(Vec2::splat(size), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let act = ui.ctx().animate_bool_responsive(resp.id.with("a"), active);
    let painter = ui.painter();
    let bg = mix(t.veil((12.0 * hov) as u8), t.accent_soft(40), act);
    painter.rect_filled(rect, t.r(10.0), bg);
    let fg = mix(mix(t.text2, t.text, hov), t.accent, act);
    icons::paint(painter, icon, rect.center(), (size * 0.5).round().clamp(14.0, 22.0), fg);
    if badge > 0 {
        let label = if badge > 9 { "9+".to_string() } else { badge.to_string() };
        let c = rect.right_top() + Vec2::new(-8.0, 8.0);
        let g = painter.layout_no_wrap(label, theme::font_bold(9.5), Color32::WHITE);
        let w = (g.size().x + 8.0).max(16.0);
        let br = Rect::from_center_size(c, Vec2::new(w, 16.0));
        painter.rect(br, 8.0, t.err, Stroke::new(2.0_f32, t.surface), StrokeKind::Outside);
        painter.galley(br.center() - g.size() / 2.0, g, Color32::WHITE);
    }
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// Felső navigációs fül: ikon és felirat, a kiválasztott kitöltött pirula.
pub fn tab(ui: &mut Ui, icon: &str, label: &str, selected: bool) -> Response {
    let t = p();
    let font = theme::font_medium(14.0);
    let g = ui.painter().layout_no_wrap(label.to_owned(), font, t.text);
    let size = Vec2::new(g.size().x + 16.0 + 8.0 + 28.0, 36.0);
    let (rect, resp) = ui.allocate_exact_size(size, Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let sel = ui.ctx().animate_bool_responsive(resp.id.with("s"), selected);
    let painter = ui.painter();
    if sel > 0.0 || hov > 0.0 {
        let bg = mix(t.veil((10.0 * hov) as u8), t.veil(if t.dark { 20 } else { 14 }), sel);
        painter.rect_filled(rect, t.r(18.0), bg);
    }
    let fg = mix(mix(t.text2, t.text, hov), t.text, sel);
    let ic = mix(fg, t.accent, sel);
    icons::paint(painter, icon, Pos2::new(rect.left() + 14.0 + 8.0, rect.center().y), 16.0, ic);
    painter.galley(Pos2::new(rect.left() + 14.0 + 24.0, rect.center().y - g.size().y / 2.0), g, fg);
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// Oldalsáv-elem (beállítások, példány fülei): ikon és felirat, kiválasztva kiemelve.
pub fn side_item(ui: &mut Ui, icon: &str, label: &str, selected: bool) -> Response {
    let t = p();
    let w = ui.available_width();
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(w, 36.0), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let sel = ui.ctx().animate_bool_responsive(resp.id.with("s"), selected);
    let painter = ui.painter();
    let bg = mix(t.veil((10.0 * hov) as u8), t.accent_soft(if t.dark { 38 } else { 30 }), sel);
    painter.rect_filled(rect, t.r(9.0), bg);
    let fg = mix(mix(t.text2, t.text, hov), t.text, sel);
    icons::paint(painter, icon, Pos2::new(rect.left() + 20.0, rect.center().y), 16.0, mix(fg, t.accent, sel));
    painter.text(
        Pos2::new(rect.left() + 38.0, rect.center().y),
        Align2::LEFT_CENTER,
        label,
        theme::font_medium(13.5),
        fg,
    );
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

/// Szegmentált választó (pl. Rendszer / Sötét / Világos). Igaz, ha változott.
pub fn segmented<T: PartialEq + Copy>(ui: &mut Ui, value: &mut T, options: &[(T, &str)]) -> bool {
    let t = p();
    let font = theme::font_medium(13.0);
    let widths: Vec<f32> = options
        .iter()
        .map(|(_, l)| ui.painter().layout_no_wrap(l.to_string(), font.clone(), t.text).size().x + 26.0)
        .collect();
    let total: f32 = widths.iter().sum::<f32>() + 6.0;
    let (rect, _) = ui.allocate_exact_size(Vec2::new(total, 34.0), Sense::hover());
    let painter = ui.painter().clone();
    painter.rect(rect, t.r(10.0), t.control, Stroke::new(1.0_f32, t.border), StrokeKind::Inside);
    let mut x = rect.left() + 3.0;
    let mut changed = false;
    for ((v, label), w) in options.iter().zip(widths) {
        let r = Rect::from_min_size(Pos2::new(x, rect.top() + 3.0), Vec2::new(w, rect.height() - 6.0));
        let resp = ui.interact(r, ui.id().with(("seg", label)), Sense::click());
        let selected = *value == *v;
        let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
        if selected {
            painter.rect_filled(r, t.r(8.0), t.accent);
        } else if hov > 0.0 {
            painter.rect_filled(r, t.r(8.0), t.veil((12.0 * hov) as u8));
        }
        let fg = if selected { t.on_accent } else { mix(t.text2, t.text, hov) };
        painter.text(r.center(), Align2::CENTER_CENTER, *label, font.clone(), fg);
        if resp.on_hover_cursor(CursorIcon::PointingHand).clicked() && !selected {
            *value = *v;
            changed = true;
        }
        x += w;
    }
    changed
}

/// A nagy JÁTÉK gomb (kiemelőszínű, lejátszás ikonnal).
pub fn play_button(ui: &mut Ui, label: &str, enabled: bool, size: Vec2) -> Response {
    let t = p();
    let sense = if enabled { Sense::click() } else { Sense::hover() };
    let (rect, resp) = ui.allocate_exact_size(size, sense);
    if !ui.is_rect_visible(rect) {
        return resp;
    }
    let painter = ui.painter();
    let radius = t.r(14.0);
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered() && enabled);
    if enabled {
        let glow = egui::Shadow {
            offset: [0, 8],
            blur: (18.0 + 12.0 * hov) as u8,
            spread: 0,
            color: t.accent_soft((70.0 + 50.0 * hov) as u8),
        };
        painter.add(glow.as_shape(rect, radius));
    }
    let mut fill = if enabled { mix(t.accent, Color32::WHITE, 0.1 * hov) } else { mix(t.control, t.bg, 0.2) };
    if resp.is_pointer_button_down_on() && enabled {
        fill = mix(fill, Color32::BLACK, 0.12);
    }
    painter.rect_filled(rect, radius, fill);
    let fg = if enabled { t.on_accent } else { t.faint };
    let font = theme::font_heading(18.0);
    let g = painter.layout_no_wrap(label.to_owned(), font, fg);
    let total = 20.0 + 10.0 + g.size().x;
    let x = rect.center().x - total / 2.0;
    icons::paint(painter, "play", Pos2::new(x + 10.0, rect.center().y), 20.0, fg);
    painter.galley(Pos2::new(x + 30.0, rect.center().y - g.size().y / 2.0), g, fg);
    if enabled {
        resp.on_hover_cursor(CursorIcon::PointingHand)
    } else {
        resp
    }
}

// ── Bemenetek ────────────────────────────────────────────────────────

/// Kapcsoló (be/ki) animált gombbal.
pub fn toggle(ui: &mut Ui, on: &mut bool, enabled: bool) -> Response {
    let t = p();
    let (rect, mut resp) =
        ui.allocate_exact_size(Vec2::new(40.0, 22.0), if enabled { Sense::click() } else { Sense::hover() });
    if enabled && resp.clicked() {
        *on = !*on;
        resp.mark_changed();
    }
    let k = ui.ctx().animate_bool_responsive(resp.id, *on);
    let painter = ui.painter();
    let radius = t.r(11.0);
    let mut bg = mix(t.control_hover, t.accent, k);
    let mut knob = mix(t.text2, Color32::WHITE, k);
    if !enabled {
        bg = bg.gamma_multiply(0.5);
        knob = knob.gamma_multiply(0.6);
    }
    painter.rect(rect, radius, bg, Stroke::new(1.0_f32, mix(t.border, Color32::TRANSPARENT, k)), StrokeKind::Inside);
    let x = egui::lerp(rect.left() + 11.0..=rect.right() - 11.0, k);
    let c = Pos2::new(x, rect.center().y);
    if t.round > 0.2 {
        painter.circle_filled(c, 8.0, knob);
    } else {
        painter.rect_filled(Rect::from_center_size(c, Vec2::splat(15.0)), t.r(3.0), knob);
    }
    if enabled {
        resp.on_hover_cursor(CursorIcon::PointingHand)
    } else {
        resp
    }
}

/// Keresőmező nagyító ikonnal.
pub fn search_field(ui: &mut Ui, text: &mut String, hint: &str, width: f32) -> Response {
    let t = p();
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, 34.0), Sense::hover());
    ui.painter().rect(rect, t.r(10.0), t.control, Stroke::new(1.0_f32, t.border), StrokeKind::Inside);
    icons::paint(ui.painter(), "search", Pos2::new(rect.left() + 18.0, rect.center().y), 15.0, t.faint);
    let inner = Rect::from_min_max(Pos2::new(rect.left() + 32.0, rect.top()), Pos2::new(rect.right() - 6.0, rect.bottom()));
    let mut child = ui.new_child(egui::UiBuilder::new().max_rect(inner).layout(egui::Layout::left_to_right(egui::Align::Center)));
    let resp = child.add(
        TextEdit::singleline(text)
            .hint_text(egui::RichText::new(hint).color(t.faint))
            .frame(false)
            .desired_width(inner.width() - 26.0)
            .margin(Margin::symmetric(4, 6))
            .char_limit(80),
    );
    if !text.is_empty() {
        let x = Rect::from_center_size(Pos2::new(rect.right() - 16.0, rect.center().y), Vec2::splat(20.0));
        let xr = ui.interact(x, resp.id.with("clear"), Sense::click());
        icons::paint(ui.painter(), "x", x.center(), 14.0, if xr.hovered() { t.text } else { t.faint });
        if xr.on_hover_cursor(CursorIcon::PointingHand).clicked() {
            text.clear();
        }
    }
    resp
}

/// Egysoros szövegmező a téma stílusában.
pub fn text_field(ui: &mut Ui, text: &mut String, hint: &str, width: f32) -> Response {
    let t = p();
    ui.add(
        TextEdit::singleline(text)
            .hint_text(egui::RichText::new(hint).color(t.faint))
            .desired_width(width)
            .margin(Margin::symmetric(10, 8)),
    )
}

// ── Kijelzők ─────────────────────────────────────────────────────────

/// Kis, színes címke (pl. AKTÍV, KÖTELEZŐ).
pub fn badge(ui: &mut Ui, text: &str, color: Color32) -> Response {
    let galley = badge_galley(ui.painter(), text, color);
    let (rect, resp) = ui.allocate_exact_size(galley.size() + Vec2::new(14.0, 6.0), Sense::hover());
    paint_badge(ui.painter(), rect, galley, color);
    resp
}

/// Címke rajzolása elrendezés nélkül; `left_center` a bal szélének közepe.
pub fn badge_at(painter: &egui::Painter, left_center: Pos2, text: &str, color: Color32) -> Rect {
    let galley = badge_galley(painter, text, color);
    let size = galley.size() + Vec2::new(14.0, 6.0);
    let rect = Rect::from_min_size(Pos2::new(left_center.x, left_center.y - size.y / 2.0), size);
    paint_badge(painter, rect, galley, color);
    rect
}

fn badge_galley(painter: &egui::Painter, text: &str, color: Color32) -> std::sync::Arc<egui::Galley> {
    painter.layout_job(LayoutJob::single_section(
        text.to_owned(),
        TextFormat {
            font_id: theme::font_bold(10.0),
            color,
            extra_letter_spacing: 0.6,
            ..Default::default()
        },
    ))
}

fn paint_badge(painter: &egui::Painter, rect: Rect, galley: std::sync::Arc<egui::Galley>, color: Color32) {
    let t = p();
    let radius = t.r(6.0);
    painter.rect_filled(rect, radius, color.gamma_multiply(0.16));
    painter.galley(rect.center() - galley.size() / 2.0, galley, color);
}

/// Állapotjelző: színes pont és szöveg egy halvány kapszulában.
pub fn status_pill(ui: &mut Ui, dot: Color32, text: &str) -> Response {
    let t = p();
    let galley = ui.painter().layout_no_wrap(text.to_owned(), theme::font_medium(13.0), Color32::WHITE);
    let size = Vec2::new(galley.size().x + 36.0, 30.0);
    let (rect, resp) = ui.allocate_exact_size(size, Sense::hover());
    let painter = ui.painter();
    painter.rect(
        rect,
        t.r(15.0),
        theme::rgba(8, 6, 22, 150),
        Stroke::new(1.0_f32, theme::rgba(255, 255, 255, 26)),
        StrokeKind::Inside,
    );
    let dc = rect.left_center() + Vec2::new(16.0, 0.0);
    painter.circle_filled(dc, 6.5, dot.gamma_multiply(0.25));
    painter.circle_filled(dc, 3.5, dot);
    painter.galley(Pos2::new(rect.left() + 28.0, rect.center().y - galley.size().y / 2.0), galley, Color32::WHITE);
    resp
}

/// Haladásjelző sáv.
pub fn progress_bar(painter: &egui::Painter, rect: Rect, f: f32, color: Color32) {
    let t = p();
    let r = t.r(rect.height() / 2.0);
    painter.rect_filled(rect, r, t.veil(22));
    let mut fill = rect;
    fill.set_width(rect.width() * f.clamp(0.0, 1.0));
    if fill.width() > 0.5 {
        painter.rect_filled(fill, r, color);
    }
}

/// Üres állapot: nagy ikon, cím és magyarázat középre igazítva.
pub fn empty_state(ui: &mut Ui, icon: &str, title: &str, sub: &str) {
    let t = p();
    ui.vertical_centered(|ui| {
        ui.add_space(26.0);
        let (r, _) = ui.allocate_exact_size(Vec2::splat(56.0), Sense::hover());
        ui.painter().rect_filled(r, t.r(16.0), t.veil(10));
        icons::paint(ui.painter(), icon, r.center(), 26.0, t.faint);
        ui.add_space(6.0);
        ui.label(egui::RichText::new(title).font(theme::font_bold(15.0)).color(t.text));
        if !sub.is_empty() {
            ui.label(egui::RichText::new(sub).size(13.0).color(t.text2));
        }
        ui.add_space(26.0);
    });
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
        max_width: max_width.max(10.0),
        max_rows,
        break_anywhere: false,
        overflow_character: Some('…'),
    };
    let galley = painter.layout_job(job);
    let r = Rect::from_min_size(pos, galley.size());
    painter.galley(pos, galley, color);
    r
}

// ── Játékos megjelenítése ────────────────────────────────────────────

/// Egy betöltött Minecraft-skin (64×64 vagy régi 64×32).
#[derive(Clone)]
pub struct Skin {
    pub tex: TextureHandle,
    pub height: f32,
    pub slim: bool,
}

impl Skin {
    fn uv(&self, x: f32, y: f32, w: f32, h: f32) -> Rect {
        Rect::from_min_size(Pos2::new(x / 64.0, y / self.height), Vec2::new(w / 64.0, h / self.height))
    }
}

/// Skinfej (arc + kalapréteg); skin nélkül a név kezdőbetűje színes alapon.
pub fn avatar(painter: &egui::Painter, rect: Rect, name: &str, skin: Option<&Skin>) {
    let t = p();
    let radius = t.r(rect.width() * 0.22);
    match skin {
        Some(s) => {
            let face = egui::epaint::RectShape::filled(rect, radius, Color32::WHITE)
                .with_texture(s.tex.id(), s.uv(8.0, 8.0, 8.0, 8.0));
            painter.add(face);
            let hat = egui::epaint::RectShape::filled(rect, radius, Color32::WHITE)
                .with_texture(s.tex.id(), s.uv(40.0, 8.0, 8.0, 8.0));
            painter.add(hat);
        }
        None => {
            const COLORS: [Color32; 6] = [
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
            painter.rect_filled(rect, radius, COLORS[(hash % COLORS.len() as u32) as usize]);
            let initial: String = name.chars().next().map(|c| c.to_uppercase().collect()).unwrap_or_default();
            painter.text(
                rect.center(),
                Align2::CENTER_CENTER,
                initial,
                theme::font_bold(rect.height() * 0.5),
                Color32::WHITE,
            );
        }
    }
}

/// A karakter elölnézetből (fej, test, karok, lábak és a második rétegek).
/// `squash` (0–1) vízszintesen összenyomja a karaktert: így látszik forgásnak.
pub fn paint_body(painter: &egui::Painter, top_center: Pos2, scale: f32, s: &Skin, back: bool, squash: f32) {
    let legacy = s.height < 64.0;
    let arm_w = if s.slim { 3.0 } else { 4.0 };
    // A kar hátoldala a textúrán: elöl + szélesség + 4 px oldallap.
    // (képernyő x, y, szélesség, magasság) pixelben, (uv x, y) az elülső vagy hátsó oldalra
    struct Part {
        x: f32,
        y: f32,
        w: f32,
        h: f32,
        front: (f32, f32),
        back: (f32, f32),
        layer: Option<((f32, f32), (f32, f32))>,
        flip: bool,
    }
    let parts = [
        // fej
        Part { x: -4.0, y: 0.0, w: 8.0, h: 8.0, front: (8.0, 8.0), back: (24.0, 8.0), layer: Some(((40.0, 8.0), (56.0, 8.0))), flip: false },
        // test
        Part { x: -4.0, y: 8.0, w: 8.0, h: 12.0, front: (20.0, 20.0), back: (32.0, 20.0), layer: Some(((20.0, 36.0), (32.0, 36.0))), flip: false },
        // jobb kar (a néző bal oldalán)
        Part { x: -4.0 - arm_w, y: 8.0, w: arm_w, h: 12.0, front: (44.0, 20.0), back: (44.0 + arm_w + 4.0, 20.0), layer: Some(((44.0, 36.0), (44.0 + arm_w + 4.0, 36.0))), flip: false },
        // bal kar
        Part {
            x: 4.0,
            y: 8.0,
            w: arm_w,
            h: 12.0,
            front: if legacy { (44.0, 20.0) } else { (36.0, 52.0) },
            back: if legacy { (44.0 + arm_w + 4.0, 20.0) } else { (36.0 + arm_w + 4.0, 52.0) },
            layer: if legacy { None } else { Some(((52.0, 52.0), (52.0 + arm_w + 4.0, 52.0))) },
            flip: legacy,
        },
        // jobb láb
        Part { x: -4.0, y: 20.0, w: 4.0, h: 12.0, front: (4.0, 20.0), back: (12.0, 20.0), layer: Some(((4.0, 36.0), (12.0, 36.0))), flip: false },
        // bal láb
        Part {
            x: 0.0,
            y: 20.0,
            w: 4.0,
            h: 12.0,
            front: if legacy { (4.0, 20.0) } else { (20.0, 52.0) },
            back: if legacy { (12.0, 20.0) } else { (28.0, 52.0) },
            layer: if legacy { None } else { Some(((4.0, 52.0), (12.0, 52.0))) },
            flip: legacy,
        },
    ];
    let draw = |x: f32, y: f32, w: f32, h: f32, uv: (f32, f32), flip: bool, grow: f32| {
        // Hátulnézetben a test vízszintesen tükrözve látszik.
        let sx = if back { -(x + w) } else { x };
        let r = Rect::from_min_size(
            top_center + Vec2::new((sx * scale - grow) * squash, y * scale - grow),
            Vec2::new((w * scale + grow * 2.0) * squash, h * scale + grow * 2.0),
        );
        let mut u = s.uv(uv.0, uv.1, w, h);
        if flip {
            u = Rect::from_min_max(Pos2::new(u.max.x, u.min.y), Pos2::new(u.min.x, u.max.y));
        }
        painter.add(egui::epaint::RectShape::filled(r, 0.0, Color32::WHITE).with_texture(s.tex.id(), u));
    };
    for part in &parts {
        let uv = if back { part.back } else { part.front };
        draw(part.x, part.y, part.w, part.h, uv, part.flip, 0.0);
    }
    for part in &parts {
        if let Some((f, b)) = part.layer {
            draw(part.x, part.y, part.w, part.h, if back { b } else { f }, part.flip, scale * 0.25);
        }
    }
}

/// A kiválasztható kiemelőszín-minták.
pub const ACCENTS: [([u8; 3], &str); 8] = [
    ([123, 108, 255], "Lunarya lila"),
    ([59, 130, 246], "Kék"),
    ([14, 165, 233], "Égkék"),
    ([20, 184, 166], "Türkiz"),
    ([34, 197, 94], "Zöld"),
    ([234, 179, 8], "Arany"),
    ([249, 115, 22], "Narancs"),
    ([236, 72, 153], "Rózsaszín"),
];

/// Kerek színminta; kiválasztva gyűrűvel.
pub fn swatch(ui: &mut Ui, color: Color32, selected: bool) -> Response {
    let t = p();
    let (rect, resp) = ui.allocate_exact_size(Vec2::splat(28.0), Sense::click());
    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
    let painter = ui.painter();
    let r = 10.0 + 1.5 * hov;
    if t.round > 0.2 {
        painter.circle_filled(rect.center(), r, color);
        if selected {
            painter.circle_stroke(rect.center(), 13.0, Stroke::new(2.0_f32, t.text));
        }
    } else {
        painter.rect_filled(Rect::from_center_size(rect.center(), Vec2::splat(r * 2.0)), 0.0, color);
        if selected {
            painter.rect_stroke(Rect::from_center_size(rect.center(), Vec2::splat(26.0)), 0.0, Stroke::new(2.0_f32, t.text), StrokeKind::Inside);
        }
    }
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

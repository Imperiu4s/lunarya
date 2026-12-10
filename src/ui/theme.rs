//! A launcher témarendszere: futás közben váltható paletta (sötét, világos, saját téma),
//! kiemelőszín, sarkok és betűtípus. Minden rajzoló kód a `p()` palettából dolgozik.

use crate::settings::{Appearance, Corners, FontChoice, ThemeMode, UiStyle};
use eframe::egui::{
    self, Color32, CornerRadius, FontData, FontDefinitions, FontFamily, FontId, Mesh, Pos2, Shape,
    Stroke, TextStyle, Vec2,
};
use std::sync::{Arc, RwLock};

// Az indítási animáció (splash) rögzített márkaszínei.
pub const ACCENT: Color32 = Color32::from_rgb(143, 135, 241);
pub const ACCENT_HI: Color32 = Color32::from_rgb(201, 196, 255);
pub const TEXT_DIM: Color32 = Color32::from_rgb(165, 160, 212);
pub const TEXT_FAINT: Color32 = Color32::from_rgb(112, 107, 162);

/// Átlátszó szín CSS-szerű (gamma-térbeli) keveréssel. Az egui saját
/// `from_rgba_unmultiplied`-je lineáris térben szoroz, így a halvány fehér
/// rétegek a vártnál jóval világosabbak lennének.
pub fn rgba(r: u8, g: u8, b: u8, a: u8) -> Color32 {
    let m = |c: u8| ((c as u16 * a as u16 + 127) / 255) as u8;
    Color32::from_rgba_premultiplied(m(r), m(g), m(b), a)
}

fn rgb(c: [u8; 3]) -> Color32 {
    Color32::from_rgb(c[0], c[1], c[2])
}

/// Az aktuális színek és formák.
#[derive(Clone, Copy, Debug)]
pub struct Palette {
    pub dark: bool,
    pub blocky: bool,
    /// Az ablak háttere.
    pub bg: Color32,
    /// Felső sáv, oldalsávok, lenyíló panelek.
    pub surface: Color32,
    /// Kártyák, sorok.
    pub card: Color32,
    /// Gombok, mezők, kapcsolók háttere.
    pub control: Color32,
    pub control_hover: Color32,
    pub text: Color32,
    pub text2: Color32,
    pub faint: Color32,
    pub accent: Color32,
    /// Szöveg a kiemelőszínű háttéren.
    pub on_accent: Color32,
    pub border: Color32,
    pub border_strong: Color32,
    pub ok: Color32,
    pub warn: Color32,
    pub err: Color32,
    /// A sarkok szorzója (0 = szögletes).
    pub round: f32,
    pub animations: bool,
}

impl Palette {
    /// Lekerekítés a téma sarok-beállításával.
    pub fn r(&self, base: f32) -> CornerRadius {
        CornerRadius::same((base * self.round).round().clamp(0.0, 255.0) as u8)
    }

    pub fn rf(&self, base: f32) -> f32 {
        base * self.round
    }

    /// A kiemelőszín halvány változata (kijelölt elemek háttere).
    pub fn accent_soft(&self, a: u8) -> Color32 {
        rgba(self.accent.r(), self.accent.g(), self.accent.b(), a)
    }

    /// Fehér (sötét témában) vagy fekete (világosban) átlátszó réteg.
    pub fn veil(&self, a: u8) -> Color32 {
        if self.dark {
            rgba(255, 255, 255, a)
        } else {
            rgba(20, 16, 60, a)
        }
    }

    pub fn shadow(&self, blur: u8, alpha: u8) -> egui::Shadow {
        egui::Shadow {
            offset: [0, (blur / 3) as i8],
            blur,
            spread: 0,
            color: rgba(0, 0, 0, if self.dark { alpha } else { alpha / 3 }),
        }
    }
}

const DARK: Palette = Palette {
    dark: true,
    blocky: false,
    bg: Color32::from_rgb(13, 11, 27),
    surface: Color32::from_rgb(19, 16, 39),
    card: Color32::from_rgb(24, 21, 48),
    control: Color32::from_rgb(33, 29, 63),
    control_hover: Color32::from_rgb(43, 38, 80),
    text: Color32::from_rgb(238, 236, 255),
    text2: Color32::from_rgb(168, 163, 212),
    faint: Color32::from_rgb(112, 107, 158),
    accent: Color32::from_rgb(123, 108, 255),
    on_accent: Color32::WHITE,
    border: Color32::from_rgba_premultiplied(17, 16, 20, 20),
    border_strong: Color32::from_rgba_premultiplied(40, 38, 48, 48),
    ok: Color32::from_rgb(74, 222, 128),
    warn: Color32::from_rgb(252, 211, 77),
    err: Color32::from_rgb(248, 113, 113),
    round: 1.0,
    animations: true,
};

const LIGHT: Palette = Palette {
    dark: false,
    blocky: false,
    bg: Color32::from_rgb(241, 240, 250),
    surface: Color32::from_rgb(255, 255, 255),
    card: Color32::from_rgb(255, 255, 255),
    control: Color32::from_rgb(233, 231, 246),
    control_hover: Color32::from_rgb(222, 219, 242),
    text: Color32::from_rgb(26, 23, 56),
    text2: Color32::from_rgb(86, 82, 128),
    faint: Color32::from_rgb(138, 134, 172),
    accent: Color32::from_rgb(104, 86, 240),
    on_accent: Color32::WHITE,
    border: Color32::from_rgba_premultiplied(3, 2, 9, 22),
    border_strong: Color32::from_rgba_premultiplied(6, 5, 18, 44),
    ok: Color32::from_rgb(22, 163, 74),
    warn: Color32::from_rgb(202, 138, 4),
    err: Color32::from_rgb(220, 38, 38),
    round: 1.0,
    animations: true,
};

static PALETTE: RwLock<Palette> = RwLock::new(DARK);

/// Az aktuális paletta (olcsó másolat).
pub fn p() -> Palette {
    *PALETTE.read().unwrap_or_else(|e| e.into_inner())
}

/// A betűtípus-családok, amiket a rajzoló kód használ.
pub fn medium() -> FontFamily {
    FontFamily::Name("medium".into())
}
/// Félkövér szöveg.
pub fn bold() -> FontFamily {
    FontFamily::Name("bold".into())
}
/// Címsor (Sora Semibold).
pub fn heading() -> FontFamily {
    FontFamily::Name("heading".into())
}
/// Nagy cím (Sora Bold).
pub fn display() -> FontFamily {
    FontFamily::Name("display".into())
}

pub fn font(size: f32) -> FontId {
    FontId::proportional(size)
}
pub fn font_medium(size: f32) -> FontId {
    FontId::new(size, medium())
}
pub fn font_bold(size: f32) -> FontId {
    FontId::new(size, bold())
}
pub fn font_heading(size: f32) -> FontId {
    FontId::new(size, heading())
}
pub fn font_display(size: f32) -> FontId {
    FontId::new(size, display())
}

/// A rendszer sötét/világos beállítása (System módhoz).
fn system_is_dark(ctx: &egui::Context) -> bool {
    !matches!(ctx.system_theme(), Some(egui::Theme::Light))
}

/// Kiszámolja a palettát a beállításokból.
pub fn resolve(a: &Appearance, ctx: &egui::Context) -> Palette {
    let dark = match a.mode {
        ThemeMode::Dark => true,
        ThemeMode::Light => false,
        ThemeMode::System => system_is_dark(ctx),
    };
    let mut pal = if a.custom_enabled {
        let c = &a.custom;
        let bg = rgb(c.background);
        let lum = 0.299 * bg.r() as f32 + 0.587 * bg.g() as f32 + 0.114 * bg.b() as f32;
        let dark = lum < 128.0;
        let alpha = (c.border_opacity.min(100) as f32 * 2.55) as u8;
        let border = rgba(c.border[0], c.border[1], c.border[2], alpha);
        let strong = rgba(
            c.border[0],
            c.border[1],
            c.border[2],
            alpha.saturating_mul(2).max(30),
        );
        let control = rgb(c.controls);
        Palette {
            dark,
            bg,
            surface: rgb(c.surface),
            card: rgb(c.cards),
            control,
            control_hover: mix(control, if dark { Color32::WHITE } else { Color32::BLACK }, 0.08),
            text: rgb(c.text),
            text2: rgb(c.secondary_text),
            faint: mix(rgb(c.secondary_text), bg, 0.35),
            accent: rgb(c.accent),
            border,
            border_strong: strong,
            ..if dark { DARK } else { LIGHT }
        }
    } else if dark {
        DARK
    } else {
        LIGHT
    };
    if let Some(acc) = a.accent {
        if !a.custom_enabled {
            pal.accent = rgb(acc);
        }
    }
    let lum = 0.299 * pal.accent.r() as f32 + 0.587 * pal.accent.g() as f32 + 0.114 * pal.accent.b() as f32;
    pal.on_accent = if lum > 170.0 { Color32::from_rgb(20, 18, 40) } else { Color32::WHITE };
    pal.blocky = a.style == UiStyle::Blocky;
    pal.round = match (a.style, a.corners) {
        (UiStyle::Blocky, _) | (_, Corners::Square) => 0.0,
        (_, Corners::Subtle) => 0.5,
        (_, Corners::Default) => 1.0,
        (_, Corners::Round) => 1.7,
    };
    pal.animations = a.animations;
    pal
}

/// Két szín keveréke.
pub fn mix(a: Color32, b: Color32, t: f32) -> Color32 {
    let t = t.clamp(0.0, 1.0);
    let l = |x: u8, y: u8| (x as f32 + (y as f32 - x as f32) * t).round() as u8;
    // A komponensek előszorzottak: úgy is keverjük őket.
    Color32::from_rgba_premultiplied(l(a.r(), b.r()), l(a.g(), b.g()), l(a.b(), b.b()), l(a.a(), b.a()))
}

/// A téma alkalmazása: paletta, egui stílus és (ha változott) betűtípus.
pub fn apply(ctx: &egui::Context, a: &Appearance) {
    let pal = resolve(a, ctx);
    *PALETTE.write().unwrap_or_else(|e| e.into_inner()) = pal;
    install_fonts(ctx, a.font);
    ctx.set_theme(if pal.dark { egui::Theme::Dark } else { egui::Theme::Light });
    let style_for = |style: &mut egui::Style| {
        style.text_styles = [
            (TextStyle::Heading, FontId::new(22.0, heading())),
            (TextStyle::Body, FontId::proportional(14.0)),
            (TextStyle::Button, FontId::new(14.0, medium())),
            (TextStyle::Small, FontId::proportional(12.0)),
            (TextStyle::Monospace, FontId::monospace(12.5)),
        ]
        .into();
        let sp = &mut style.spacing;
        sp.item_spacing = Vec2::new(10.0, 10.0);
        sp.button_padding = Vec2::new(14.0, 7.0);
        sp.interact_size.y = 30.0;
        sp.slider_width = 260.0;
        sp.combo_width = 220.0;
        sp.scroll = egui::style::ScrollStyle::thin();
        style.animation_time = if pal.animations { 0.16 } else { 0.0 };

        let v = &mut style.visuals;
        v.dark_mode = pal.dark;
        v.override_text_color = None;
        v.panel_fill = Color32::TRANSPARENT;
        v.window_fill = pal.surface;
        v.window_stroke = Stroke::new(1.0_f32, pal.border_strong);
        v.window_corner_radius = pal.r(14.0);
        v.menu_corner_radius = pal.r(10.0);
        v.window_shadow = pal.shadow(36, 140);
        v.popup_shadow = pal.shadow(24, 120);
        v.extreme_bg_color = mix(pal.bg, pal.control, 0.5);
        v.faint_bg_color = pal.veil(6);
        v.code_bg_color = pal.control;
        v.selection.bg_fill = pal.accent_soft(110);
        v.selection.stroke = Stroke::new(1.0_f32, pal.text);
        v.hyperlink_color = pal.accent;
        v.slider_trailing_fill = true;
        v.handle_shape = egui::style::HandleShape::Circle;
        v.striped = false;

        let r = pal.r(8.0);
        let w = &mut v.widgets;
        w.noninteractive.bg_fill = pal.card;
        w.noninteractive.weak_bg_fill = pal.card;
        w.noninteractive.bg_stroke = Stroke::new(1.0_f32, pal.border);
        w.noninteractive.fg_stroke = Stroke::new(1.0_f32, pal.text2);
        w.noninteractive.corner_radius = r;

        w.inactive.bg_fill = pal.control;
        w.inactive.weak_bg_fill = pal.control;
        w.inactive.bg_stroke = Stroke::new(1.0_f32, pal.border);
        w.inactive.fg_stroke = Stroke::new(1.0_f32, pal.text);
        w.inactive.corner_radius = r;

        w.hovered.bg_fill = pal.control_hover;
        w.hovered.weak_bg_fill = pal.control_hover;
        w.hovered.bg_stroke = Stroke::new(1.0_f32, pal.border_strong);
        w.hovered.fg_stroke = Stroke::new(1.0_f32, pal.text);
        w.hovered.corner_radius = r;
        w.hovered.expansion = 0.0;

        w.active.bg_fill = pal.accent;
        w.active.weak_bg_fill = pal.accent;
        w.active.bg_stroke = Stroke::new(1.0_f32, pal.accent);
        w.active.fg_stroke = Stroke::new(1.0_f32, pal.on_accent);
        w.active.corner_radius = r;
        w.active.expansion = 0.0;

        w.open.bg_fill = pal.control_hover;
        w.open.weak_bg_fill = pal.control_hover;
        w.open.bg_stroke = Stroke::new(1.0_f32, pal.border_strong);
        w.open.fg_stroke = Stroke::new(1.0_f32, pal.text);
        w.open.corner_radius = r;
    };
    ctx.style_mut_of(egui::Theme::Dark, style_for);
    ctx.style_mut_of(egui::Theme::Light, style_for);
}

/// Az utoljára betöltött betűtípus (ne töltsük be újra minden képkockán).
static LOADED_FONT: RwLock<Option<FontChoice>> = RwLock::new(None);

fn install_fonts(ctx: &egui::Context, choice: FontChoice) {
    if *LOADED_FONT.read().unwrap_or_else(|e| e.into_inner()) == Some(choice) {
        return;
    }
    *LOADED_FONT.write().unwrap_or_else(|e| e.into_inner()) = Some(choice);

    let mut fonts = FontDefinitions::default();
    let defaults = fonts.families.get(&FontFamily::Proportional).cloned().unwrap_or_default();
    let win = std::env::var_os("WINDIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| "C:\\Windows".into())
        .join("Fonts");
    let add = |fonts: &mut FontDefinitions, key: &str, bytes: Option<Vec<u8>>| -> Option<String> {
        let bytes = bytes?;
        fonts.font_data.insert(key.to_string(), Arc::new(FontData::from_owned(bytes)));
        Some(key.to_string())
    };
    let sys = |names: &[&str]| names.iter().find_map(|n| std::fs::read(win.join(n)).ok());

    macro_rules! emb {
        ($f:literal) => {
            Some(include_bytes!(concat!("../../assets/fonts/", $f)).to_vec())
        };
    }

    // Tartalék minden családhoz: Segoe UI (ékezetek, jelek), majd az egui sajátjai.
    let segoe = add(&mut fonts, "segoe", sys(&["segoeui.ttf"]));
    let segoe_b = add(&mut fonts, "segoe-sb", sys(&["seguisb.ttf", "segoeuib.ttf"]));
    let tail = |main: Vec<Option<String>>| -> Vec<String> {
        let mut v: Vec<String> = main.into_iter().flatten().collect();
        v.extend(segoe.clone());
        v.extend(defaults.iter().cloned());
        v
    };

    let (regular, medium_f, bold_f, heading_f, display_f) = match choice {
        FontChoice::Lunarya => {
            let r = vec![
                add(&mut fonts, "inter-r", emb!("inter-regular-latin.ttf")),
                add(&mut fonts, "inter-r-x", emb!("inter-regular-latin-ext.ttf")),
            ];
            let m = vec![
                add(&mut fonts, "inter-m", emb!("inter-medium-latin.ttf")),
                add(&mut fonts, "inter-m-x", emb!("inter-medium-latin-ext.ttf")),
            ];
            let b = vec![
                add(&mut fonts, "inter-sb", emb!("inter-semibold-latin.ttf")),
                add(&mut fonts, "inter-sb-x", emb!("inter-semibold-latin-ext.ttf")),
            ];
            let h = vec![
                add(&mut fonts, "sora-sb", emb!("sora-semibold-latin.ttf")),
                add(&mut fonts, "sora-sb-x", emb!("sora-semibold-latin-ext.ttf")),
            ];
            let d = vec![
                add(&mut fonts, "sora-b", emb!("sora-bold-latin.ttf")),
                add(&mut fonts, "sora-b-x", emb!("sora-bold-latin-ext.ttf")),
            ];
            (r, m, b, h, d)
        }
        FontChoice::SegoeUi => {
            let bl = add(&mut fonts, "segoe-bl", sys(&["seguibl.ttf", "segoeuib.ttf"]));
            (
                vec![segoe.clone()],
                vec![segoe_b.clone()],
                vec![segoe_b.clone()],
                vec![segoe_b.clone()],
                vec![bl],
            )
        }
        FontChoice::Bahnschrift => {
            let b = add(&mut fonts, "bahn", sys(&["bahnschrift.ttf"]));
            (vec![b.clone()], vec![b.clone()], vec![b.clone()], vec![b.clone()], vec![b])
        }
        FontChoice::Mono => {
            let m = add(&mut fonts, "mono", sys(&["consola.ttf", "cour.ttf"]));
            let mb = add(&mut fonts, "mono-b", sys(&["consolab.ttf", "consola.ttf"]));
            (vec![m.clone()], vec![m], vec![mb.clone()], vec![mb.clone()], vec![mb])
        }
    };
    fonts.families.insert(FontFamily::Proportional, tail(regular));
    fonts.families.insert(medium(), tail(medium_f));
    fonts.families.insert(bold(), tail(bold_f));
    fonts.families.insert(heading(), tail(heading_f));
    fonts.families.insert(display(), tail(display_f));
    ctx.set_fonts(fonts);
}

// ── Rajzoló segédek ──────────────────────────────────────────────────

pub fn radial_glow(painter: &egui::Painter, center: Pos2, radius: f32, color: Color32) {
    const N: u32 = 64;
    let mut mesh = Mesh::default();
    mesh.colored_vertex(center, color);
    for i in 0..=N {
        let a = i as f32 / N as f32 * std::f32::consts::TAU;
        mesh.colored_vertex(center + radius * Vec2::new(a.cos(), a.sin()), Color32::TRANSPARENT);
    }
    for i in 1..=N {
        mesh.add_triangle(0, i, i + 1);
    }
    painter.add(Shape::mesh(mesh));
}

/// Függőleges színátmenet egy téglalapban (fent → lent).
pub fn vgradient(painter: &egui::Painter, rect: egui::Rect, top: Color32, bottom: Color32) {
    let mut mesh = Mesh::default();
    mesh.colored_vertex(rect.left_top(), top);
    mesh.colored_vertex(rect.right_top(), top);
    mesh.colored_vertex(rect.right_bottom(), bottom);
    mesh.colored_vertex(rect.left_bottom(), bottom);
    mesh.add_triangle(0, 1, 2);
    mesh.add_triangle(0, 2, 3);
    painter.add(Shape::mesh(mesh));
}

/// Vízszintes színátmenet egy téglalapban (bal → jobb).
pub fn hgradient(painter: &egui::Painter, rect: egui::Rect, left: Color32, right: Color32) {
    let mut mesh = Mesh::default();
    mesh.colored_vertex(rect.left_top(), left);
    mesh.colored_vertex(rect.right_top(), right);
    mesh.colored_vertex(rect.right_bottom(), right);
    mesh.colored_vertex(rect.left_bottom(), left);
    mesh.add_triangle(0, 1, 2);
    mesh.add_triangle(0, 2, 3);
    painter.add(Shape::mesh(mesh));
}

/// Négyágú csillag, mint a logón.
pub fn sparkle(painter: &egui::Painter, c: Pos2, size: f32, color: Color32) {
    let w = size * 0.2;
    painter.add(Shape::convex_polygon(
        vec![c + Vec2::new(-size, 0.0), c + Vec2::new(0.0, -w), c + Vec2::new(size, 0.0), c + Vec2::new(0.0, w)],
        color,
        Stroke::NONE,
    ));
    painter.add(Shape::convex_polygon(
        vec![c + Vec2::new(0.0, -size), c + Vec2::new(w, 0.0), c + Vec2::new(0.0, size), c + Vec2::new(-w, 0.0)],
        color,
        Stroke::NONE,
    ));
}

/// Ív (pl. forgó gyűrű a betöltő animációhoz), elhalványuló farokkal.
pub fn arc(painter: &egui::Painter, c: Pos2, r: f32, start: f32, sweep: f32, width: f32, color: Color32) {
    let n = ((sweep.abs() * r) / 6.0).clamp(6.0, 96.0) as usize;
    for i in 0..n {
        let a0 = start + sweep * i as f32 / n as f32;
        let a1 = start + sweep * (i + 1) as f32 / n as f32;
        let fade = (i + 1) as f32 / n as f32;
        painter.line_segment(
            [c + r * Vec2::new(a0.cos(), a0.sin()), c + r * Vec2::new(a1.cos(), a1.sin())],
            Stroke::new(width, color.gamma_multiply(fade)),
        );
    }
}

/// Ease-out köbös görbe.
pub fn ease_out(t: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    1.0 - (1.0 - t).powi(3)
}

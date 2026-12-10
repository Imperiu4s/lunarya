//! A Lunarya arculat: éjszakai lila égbolt, levendula kiemelések.

use eframe::egui::{
    self, Color32, ColorImage, CornerRadius, FontData, FontDefinitions, FontFamily, FontId, Mesh,
    Pos2, Rect, Shape, Stroke, TextStyle, TextureHandle, TextureOptions, Vec2,
};
use std::sync::Arc;

pub const BG_TOP: Color32 = Color32::from_rgb(9, 7, 27);
pub const BG_BOTTOM: Color32 = Color32::from_rgb(28, 21, 66);
pub const ACCENT: Color32 = Color32::from_rgb(143, 135, 241);
pub const ACCENT_HI: Color32 = Color32::from_rgb(201, 196, 255);
pub const ACCENT_DEEP: Color32 = Color32::from_rgb(92, 82, 201);
pub const TEXT: Color32 = Color32::from_rgb(236, 234, 255);
pub const TEXT_DIM: Color32 = Color32::from_rgb(165, 160, 212);
pub const TEXT_FAINT: Color32 = Color32::from_rgb(112, 107, 162);
pub const OK: Color32 = Color32::from_rgb(110, 231, 183);
pub const WARN: Color32 = Color32::from_rgb(252, 211, 77);
pub const ERR: Color32 = Color32::from_rgb(248, 113, 113);

pub fn rgba(r: u8, g: u8, b: u8, a: u8) -> Color32 {
    Color32::from_rgba_unmultiplied(r, g, b, a)
}

/// Félig áttetsző, sötét üvegkártya.
pub fn card_fill() -> Color32 {
    rgba(20, 15, 50, 196)
}

pub fn card_stroke() -> Stroke {
    Stroke::new(1.0_f32, rgba(190, 184, 255, 28))
}

/// Félkövér (Segoe UI Semibold).
pub fn bold() -> FontFamily {
    FontFamily::Name("bold".into())
}

/// Vastag címbetű (Segoe UI Black/Bold).
pub fn display() -> FontFamily {
    FontFamily::Name("display".into())
}

pub fn install(ctx: &egui::Context) {
    install_fonts(ctx);
    ctx.set_theme(egui::Theme::Dark);
    ctx.style_mut(|style| {
        style.text_styles = [
            (TextStyle::Heading, FontId::new(24.0, bold())),
            (TextStyle::Body, FontId::proportional(15.0)),
            (TextStyle::Button, FontId::proportional(15.0)),
            (TextStyle::Small, FontId::proportional(12.5)),
            (TextStyle::Monospace, FontId::monospace(12.5)),
        ]
        .into();

        let sp = &mut style.spacing;
        sp.item_spacing = Vec2::new(10.0, 10.0);
        sp.button_padding = Vec2::new(14.0, 7.0);
        sp.interact_size.y = 30.0;
        sp.slider_width = 300.0;
        sp.combo_width = 220.0;

        style.animation_time = 0.16;

        let v = &mut style.visuals;
        v.dark_mode = true;
        v.panel_fill = Color32::TRANSPARENT;
        v.window_fill = Color32::from_rgb(21, 17, 50);
        v.window_stroke = Stroke::new(1.0_f32, rgba(190, 184, 255, 45));
        v.window_corner_radius = CornerRadius::same(16);
        v.menu_corner_radius = CornerRadius::same(10);
        v.extreme_bg_color = Color32::from_rgb(13, 10, 34);
        v.faint_bg_color = rgba(255, 255, 255, 6);
        v.code_bg_color = Color32::from_rgb(15, 12, 38);
        v.selection.bg_fill = ACCENT_DEEP;
        v.selection.stroke = Stroke::new(1.0_f32, TEXT);
        v.hyperlink_color = ACCENT_HI;
        v.slider_trailing_fill = true;
        v.handle_shape = egui::style::HandleShape::Circle;

        let r = CornerRadius::same(10);
        let w = &mut v.widgets;
        w.noninteractive.bg_fill = card_fill();
        w.noninteractive.weak_bg_fill = card_fill();
        w.noninteractive.bg_stroke = card_stroke();
        w.noninteractive.fg_stroke = Stroke::new(1.0_f32, TEXT_DIM);
        w.noninteractive.corner_radius = r;

        w.inactive.bg_fill = rgba(255, 255, 255, 16);
        w.inactive.weak_bg_fill = rgba(255, 255, 255, 13);
        w.inactive.bg_stroke = Stroke::new(1.0_f32, rgba(190, 184, 255, 24));
        w.inactive.fg_stroke = Stroke::new(1.0_f32, TEXT);
        w.inactive.corner_radius = r;

        w.hovered.bg_fill = rgba(190, 184, 255, 46);
        w.hovered.weak_bg_fill = rgba(190, 184, 255, 36);
        w.hovered.bg_stroke = Stroke::new(1.0_f32, rgba(190, 184, 255, 100));
        w.hovered.fg_stroke = Stroke::new(1.5_f32, Color32::WHITE);
        w.hovered.corner_radius = r;

        w.active.bg_fill = ACCENT_DEEP;
        w.active.weak_bg_fill = ACCENT_DEEP;
        w.active.bg_stroke = Stroke::new(1.0_f32, ACCENT_HI);
        w.active.fg_stroke = Stroke::new(1.5_f32, Color32::WHITE);
        w.active.corner_radius = r;

        w.open.bg_fill = rgba(190, 184, 255, 40);
        w.open.weak_bg_fill = rgba(190, 184, 255, 30);
        w.open.bg_stroke = Stroke::new(1.0_f32, rgba(190, 184, 255, 90));
        w.open.fg_stroke = Stroke::new(1.0_f32, Color32::WHITE);
        w.open.corner_radius = r;
    });
}

/// A Windows saját Segoe UI betűtípusát használjuk (nem ágyazzuk be),
/// a beépített egui fontok maradnak tartaléknak (emoji, szimbólumok).
fn install_fonts(ctx: &egui::Context) {
    let mut fonts = FontDefinitions::default();
    let dir = std::env::var_os("WINDIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| "C:\\Windows".into())
        .join("Fonts");
    let read = |names: &[&str]| names.iter().find_map(|n| std::fs::read(dir.join(n)).ok());

    let fallback = fonts
        .families
        .get(&FontFamily::Proportional)
        .cloned()
        .unwrap_or_default();
    if let Some(bytes) = read(&["segoeui.ttf"]) {
        fonts
            .font_data
            .insert("ui".into(), Arc::new(FontData::from_owned(bytes)));
        fonts
            .families
            .entry(FontFamily::Proportional)
            .or_default()
            .insert(0, "ui".into());
    }
    for (family, key, files) in [
        (bold(), "ui-bold", &["seguisb.ttf", "segoeuib.ttf"][..]),
        (display(), "ui-display", &["seguibl.ttf", "segoeuib.ttf", "seguisb.ttf"][..]),
    ] {
        let mut list = Vec::new();
        if let Some(bytes) = read(files) {
            fonts
                .font_data
                .insert(key.into(), Arc::new(FontData::from_owned(bytes)));
            list.push(key.to_string());
        }
        list.extend(fallback.iter().cloned());
        fonts.families.insert(family, list);
    }
    ctx.set_fonts(fonts);
}

/// Vízszintes lila→levendula átmenet a fő gombhoz.
pub fn gradient_texture(ctx: &egui::Context) -> TextureHandle {
    const W: usize = 256;
    let from = [118.0, 100.0, 250.0];
    let to = [196.0, 146.0, 255.0];
    let mut px = Vec::with_capacity(W * 4);
    for i in 0..W {
        let t = i as f32 / (W - 1) as f32;
        for c in 0..3 {
            px.push((from[c] + (to[c] - from[c]) * t) as u8);
        }
        px.push(255);
    }
    ctx.load_texture(
        "accent-gradient",
        ColorImage::from_rgba_unmultiplied([W, 1], &px),
        TextureOptions::LINEAR,
    )
}

/// A kezdőlap szalagjának négysarkú színátmenete (2×2 texel, lineáris szűréssel).
pub fn banner_texture(ctx: &egui::Context) -> TextureHandle {
    let px: [[u8; 4]; 4] = [
        [44, 32, 104, 238], // bal fent
        [78, 52, 150, 238], // jobb fent
        [17, 12, 46, 238],  // bal lent
        [40, 27, 96, 238],  // jobb lent
    ];
    let flat: Vec<u8> = px.iter().flatten().copied().collect();
    ctx.load_texture(
        "banner-gradient",
        ColorImage::from_rgba_unmultiplied([2, 2], &flat),
        TextureOptions::LINEAR,
    )
}

/// Csillagos égbolt pislákoló csillagokkal és időnként egy hullócsillaggal.
pub struct Backdrop {
    stars: Vec<Star>,
}

struct Star {
    x: f32,
    y: f32,
    r: f32,
    alpha: f32,
    sparkle: bool,
    speed: f32,
    phase: f32,
}

/// Egyszerű, determinisztikus álvéletlen (xorshift).
pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Self(seed | 1)
    }
    pub fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as f32 / (1u64 << 53) as f32
    }
}

impl Backdrop {
    pub fn new() -> Self {
        let mut rnd = Rng::new(0x004C_554E_4152_5941);
        let stars = (0..190)
            .map(|i| {
                let sparkle = i % 19 == 0;
                Star {
                    x: rnd.next(),
                    y: rnd.next(),
                    r: if sparkle {
                        5.0 + rnd.next() * 5.0
                    } else {
                        0.5 + rnd.next() * 1.1
                    },
                    alpha: 0.2 + rnd.next() * 0.7,
                    sparkle,
                    speed: 0.6 + rnd.next() * 1.8,
                    phase: rnd.next() * std::f32::consts::TAU,
                }
            })
            .collect();
        Self { stars }
    }

    /// `time` másodpercben; `animate = false` esetén állókép (pl. ha nincs fókusz).
    pub fn paint(&self, ctx: &egui::Context, time: f64, animate: bool) {
        let rect = ctx.screen_rect();
        let painter = ctx.layer_painter(egui::LayerId::background());
        let t = time as f32;

        let mut mesh = Mesh::default();
        mesh.colored_vertex(rect.left_top(), BG_TOP);
        mesh.colored_vertex(rect.right_top(), BG_TOP);
        mesh.colored_vertex(rect.right_bottom(), BG_BOTTOM);
        mesh.colored_vertex(rect.left_bottom(), BG_BOTTOM);
        mesh.add_triangle(0, 1, 2);
        mesh.add_triangle(0, 2, 3);
        painter.add(Shape::mesh(mesh));

        let drift = if animate { (t * 0.15).sin() * 18.0 } else { 0.0 };
        radial_glow(
            &painter,
            Pos2::new(rect.right() - 160.0 + drift, rect.top() + 120.0),
            460.0,
            rgba(140, 120, 255, 44),
        );
        radial_glow(
            &painter,
            Pos2::new(rect.left() + 300.0 - drift, rect.bottom() - 30.0),
            560.0,
            rgba(90, 70, 220, 40),
        );

        for s in &self.stars {
            let p = Pos2::new(
                rect.left() + s.x * rect.width(),
                rect.top() + s.y * rect.height(),
            );
            let tw = if animate {
                0.55 + 0.45 * (t * s.speed + s.phase).sin()
            } else {
                0.8
            };
            let a = (s.alpha * tw * 255.0) as u8;
            if s.sparkle {
                sparkle(&painter, p, s.r * (0.85 + 0.15 * tw), rgba(214, 208, 255, a / 2 + 30));
            } else {
                painter.circle_filled(p, s.r, rgba(225, 220, 255, a));
            }
        }

        if animate {
            shooting_star(&painter, rect, t);
        }
    }
}

/// 7 másodpercenként egy hullócsillag a képernyő felső felében.
fn shooting_star(painter: &egui::Painter, rect: Rect, t: f32) {
    const PERIOD: f32 = 7.0;
    const LIFE: f32 = 1.1;
    let cycle = (t / PERIOD).floor();
    let local = t - cycle * PERIOD;
    if local > LIFE {
        return;
    }
    let mut rnd = Rng::new(0x5EED ^ (cycle as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15));
    let start = Pos2::new(
        rect.left() + rect.width() * (0.25 + rnd.next() * 0.7),
        rect.top() + rect.height() * (0.04 + rnd.next() * 0.3),
    );
    let dir = Vec2::new(-0.86, 0.5);
    let k = local / LIFE;
    let head = start + dir * (k * 520.0);
    let fade = (1.0 - k).powf(0.7) * (k * 6.0).min(1.0);
    let len = 140.0;
    let n = 18;
    for i in 0..n {
        let a = i as f32 / n as f32;
        let b = (i + 1) as f32 / n as f32;
        let p0 = head - dir * (len * a);
        let p1 = head - dir * (len * b);
        let alpha = ((1.0 - a) * 220.0 * fade) as u8;
        painter.line_segment(
            [p0, p1],
            Stroke::new(2.2 * (1.0 - a) + 0.4, rgba(235, 228, 255, alpha)),
        );
    }
    painter.circle_filled(head, 2.2, rgba(255, 255, 255, (230.0 * fade) as u8));
}

pub fn radial_glow(painter: &egui::Painter, center: Pos2, radius: f32, color: Color32) {
    const N: u32 = 64;
    let mut mesh = Mesh::default();
    mesh.colored_vertex(center, color);
    for i in 0..=N {
        let a = i as f32 / N as f32 * std::f32::consts::TAU;
        mesh.colored_vertex(
            center + radius * Vec2::new(a.cos(), a.sin()),
            Color32::TRANSPARENT,
        );
    }
    for i in 1..=N {
        mesh.add_triangle(0, i, i + 1);
    }
    painter.add(Shape::mesh(mesh));
}

/// Négyágú csillag, mint a logón.
pub fn sparkle(painter: &egui::Painter, c: Pos2, size: f32, color: Color32) {
    let w = size * 0.2;
    painter.add(Shape::convex_polygon(
        vec![
            c + Vec2::new(-size, 0.0),
            c + Vec2::new(0.0, -w),
            c + Vec2::new(size, 0.0),
            c + Vec2::new(0.0, w),
        ],
        color,
        Stroke::NONE,
    ));
    painter.add(Shape::convex_polygon(
        vec![
            c + Vec2::new(0.0, -size),
            c + Vec2::new(w, 0.0),
            c + Vec2::new(0.0, size),
            c + Vec2::new(-w, 0.0),
        ],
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
            [
                c + r * Vec2::new(a0.cos(), a0.sin()),
                c + r * Vec2::new(a1.cos(), a1.sin()),
            ],
            Stroke::new(width, color.gamma_multiply(fade)),
        );
    }
}

/// Ease-out köbös görbe.
pub fn ease_out(t: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    1.0 - (1.0 - t).powi(3)
}

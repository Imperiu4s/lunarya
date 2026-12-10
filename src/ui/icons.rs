//! Lucide ikonok kirajzolása: az SVG-t a kért pixelméretben raszterizáljuk (resvg),
//! a textúrát gyorsítótárazzuk, a színt pedig árnyalással adjuk meg.

use super::lucide_data::ICONS;
use eframe::egui::{self, Color32, ColorImage, Pos2, Rect, TextureHandle, TextureOptions, Vec2};
use std::collections::HashMap;
use std::sync::Mutex;

static CACHE: Mutex<Option<HashMap<(&'static str, u32), TextureHandle>>> = Mutex::new(None);

fn svg_body(name: &str) -> Option<(&'static str, &'static str)> {
    ICONS
        .binary_search_by(|(n, _)| n.cmp(&name))
        .ok()
        .map(|i| ICONS[i])
}

fn rasterize(body: &str, px: u32) -> Option<ColorImage> {
    // Kisebb méretben vékonyabb vonal, hogy ne legyen „maszatos”.
    let width = if px <= 18 { 2.1 } else { 1.85 };
    let svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round">{body}</svg>"#
    );
    let tree = resvg::usvg::Tree::from_str(&svg, &resvg::usvg::Options::default()).ok()?;
    let mut pixmap = resvg::tiny_skia::Pixmap::new(px, px)?;
    let s = px as f32 / 24.0;
    resvg::render(&tree, resvg::tiny_skia::Transform::from_scale(s, s), &mut pixmap.as_mut());
    Some(ColorImage::from_rgba_premultiplied([px as usize, px as usize], pixmap.data()))
}

fn texture(ctx: &egui::Context, name: &str, px: u32) -> Option<TextureHandle> {
    let (key, body) = svg_body(name)?;
    let mut guard = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let map = guard.get_or_insert_with(HashMap::new);
    if let Some(t) = map.get(&(key, px)) {
        return Some(t.clone());
    }
    let img = rasterize(body, px)?;
    let tex = ctx.load_texture(format!("icon-{key}-{px}"), img, TextureOptions::LINEAR);
    map.insert((key, px), tex.clone());
    Some(tex)
}

/// Ikon rajzolása a megadott középpontba és logikai méretben.
pub fn paint(painter: &egui::Painter, name: &str, center: Pos2, size: f32, color: Color32) {
    let ctx = painter.ctx();
    let ppp = ctx.pixels_per_point();
    let px = (size * ppp).round().max(8.0) as u32;
    match texture(ctx, name, px) {
        Some(tex) => {
            // Pixelrácsra igazítva, hogy éles maradjon.
            let half = px as f32 / ppp / 2.0;
            let c = Pos2::new((center.x * ppp).round() / ppp, (center.y * ppp).round() / ppp);
            let rect = Rect::from_min_max(c - Vec2::splat(half), c + Vec2::splat(half));
            painter.image(tex.id(), rect, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), color);
        }
        None => {
            debug_assert!(false, "ismeretlen ikon: {name}");
            painter.circle_stroke(center, size * 0.35, egui::Stroke::new(1.5_f32, color));
        }
    }
}

/// Ikon egy Ui-ban, helyet foglalva.
pub fn show(ui: &mut egui::Ui, name: &str, size: f32, color: Color32) -> egui::Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::splat(size), egui::Sense::hover());
    paint(ui.painter(), name, rect.center(), size, color);
    resp
}

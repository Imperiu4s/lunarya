//! Indítási animáció: a logó beúszik, körülötte forgó fénygyűrű és keringő
//! csillagok, alatta töltőcsík. Utána áttűnéssel jön a főképernyő.

use super::theme::{self, ease_out, rgba};
use eframe::egui::{self, Align2, Color32, FontId, Pos2, Rect, Stroke, TextureHandle, Vec2};
use std::f32::consts::TAU;

/// Ennyi ideig látszik csak az animáció (mp).
pub const HOLD: f32 = 1.75;
/// Ennyi ideig tart az áttűnés a főképernyőre (mp).
pub const FADE: f32 = 0.45;

/// A főképernyő átlátszatlansága az indítás óta eltelt idő függvényében.
pub fn content_opacity(t: f32) -> f32 {
    ease_out(((t - HOLD) / FADE).clamp(0.0, 1.0))
}

pub fn finished(t: f32) -> bool {
    t >= HOLD + FADE
}

pub fn paint(ctx: &egui::Context, logo: &TextureHandle, t: f32, status: &str) {
    let fade_out = 1.0 - ease_out(((t - HOLD) / FADE).clamp(0.0, 1.0));
    if fade_out <= 0.0 {
        return;
    }
    let screen = ctx.screen_rect();
    let painter = ctx.layer_painter(egui::LayerId::new(
        egui::Order::Foreground,
        egui::Id::new("splash"),
    ));
    let center = screen.center() - Vec2::new(0.0, 30.0);
    let intro = ease_out(t / 0.7);
    let alpha = intro * fade_out;
    let a = |c: Color32| c.gamma_multiply(alpha);

    // Áttűnéskor a logó kicsit közelebb jön, mintha belépnénk.
    let zoom = 0.86 + 0.14 * intro + 0.12 * (1.0 - fade_out);

    // Fényudvar
    let pulse = 0.5 + 0.5 * (t * 2.2).sin();
    theme::radial_glow(
        &painter,
        center,
        (250.0 + 24.0 * pulse) * zoom,
        a(rgba(140, 118, 255, (70.0 + 30.0 * pulse) as u8)),
    );

    // Forgó gyűrűk
    let ring = 150.0 * zoom;
    painter.circle_stroke(center, ring, Stroke::new(1.0_f32, a(rgba(190, 184, 255, 30))));
    theme::arc(&painter, center, ring, t * 2.4, TAU * 0.32, 3.0, a(theme::ACCENT_HI));
    theme::arc(&painter, center, ring, t * 2.4 + TAU * 0.5, TAU * 0.32, 3.0, a(theme::ACCENT));
    theme::arc(
        &painter,
        center,
        ring + 12.0 * zoom,
        -t * 1.5,
        TAU * 0.18,
        1.6,
        a(rgba(201, 196, 255, 150)),
    );

    // Keringő csillagok
    for (i, (r, speed, size)) in [(176.0, 0.9, 9.0), (196.0, -0.6, 6.5), (164.0, 1.35, 5.0)]
        .into_iter()
        .enumerate()
    {
        let ang = t * speed + i as f32 * TAU / 3.0;
        let p = center + r * zoom * Vec2::new(ang.cos(), ang.sin());
        let tw = 0.7 + 0.3 * (t * 5.0 + i as f32).sin();
        theme::sparkle(&painter, p, size * tw, a(rgba(230, 226, 255, 230)));
    }

    // Logó
    let size = 236.0 * zoom;
    painter.image(
        logo.id(),
        Rect::from_center_size(center, Vec2::splat(size)),
        Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
        Color32::WHITE.gamma_multiply(alpha),
    );

    // Töltőcsík és felirat
    let bar_w = 240.0;
    let bar_y = center.y + 205.0;
    let bar = Rect::from_center_size(Pos2::new(center.x, bar_y), Vec2::new(bar_w, 4.0));
    painter.rect_filled(bar, 2.0, a(rgba(255, 255, 255, 26)));
    let k = ease_out((t / HOLD).clamp(0.0, 1.0));
    let mut fill = bar;
    fill.set_width(bar_w * k);
    painter.rect_filled(fill, 2.0, a(theme::ACCENT_HI));
    painter.circle_filled(fill.right_center(), 4.0, a(rgba(255, 255, 255, 200)));
    theme::radial_glow(&painter, fill.right_center(), 16.0, a(rgba(201, 196, 255, 120)));

    painter.text(
        Pos2::new(center.x, bar_y + 24.0),
        Align2::CENTER_CENTER,
        status,
        FontId::proportional(13.5),
        a(theme::TEXT_DIM),
    );
    painter.text(
        Pos2::new(center.x, screen.bottom() - 26.0),
        Align2::CENTER_CENTER,
        format!("LUNARYA LAUNCHER  ·  v{}", env!("CARGO_PKG_VERSION")),
        FontId::new(11.0, theme::bold()),
        a(theme::TEXT_FAINT),
    );
}

/// Az indítás közben kiírt állapotszöveg.
pub fn status_text(t: f32, server_checked: bool) -> &'static str {
    if t < 0.6 {
        "Felület betöltése…"
    } else if t < 1.25 || !server_checked && t < HOLD {
        "Szerver ellenőrzése…"
    } else {
        "Kész!"
    }
}

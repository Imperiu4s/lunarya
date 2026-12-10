//! Statisztika: mikor, mennyit és hogyan játszol (a launcher méri a játékmeneteket,
//! a szerveren töltött időt a Központ adja).

use super::theme::{self, p};
use super::widgets::{self, Btn};
use super::{icons, LauncherApp, Page, UiEvent};
use crate::center;
use crate::stats::{self, day_index, day_label, now_unix};
use eframe::egui::{self, Align, Align2, Layout, Margin, Pos2, Rect, RichText, ScrollArea, Sense, Ui, Vec2};

impl LauncherApp {
    pub(super) fn stats_page(&mut self, ui: &mut Ui) {
        let t = p();
        // A szerveres játékidő a Központból (egyszer betöltjük).
        if self.server_playtime.is_none() {
            if let Some(s) = self.session.clone().filter(|s| !s.token.is_empty()) {
                self.server_playtime = Some(Default::default());
                let (tx, ctx, base) = (self.tx.clone(), ui.ctx().clone(), self.branding.center.base());
                self.rt.spawn(async move {
                    if let Ok(sp) = center::server_playtime(&base, &s).await {
                        let _ = tx.send(UiEvent::ServerPlaytime(sp));
                        ctx.request_repaint();
                    }
                });
            }
        }
        egui::Frame::new().inner_margin(Margin::symmetric(40, 24)).show(ui, |ui| {
            if widgets::button(ui, Some("arrow-left"), "Vissza a kezdőlapra", Btn::Ghost).clicked() {
                self.go(Page::Home);
            }
            ui.add_space(4.0);
            widgets::page_title(ui, "Statisztika", "Mikor, mennyit és hogyan játszol.");
            ui.add_space(16.0);
            ScrollArea::vertical().auto_shrink([false; 2]).show(ui, |ui| {
                let s = self.playtime.summary();
                if s.sessions == 0 {
                    widgets::card(ui, |ui| {
                        widgets::empty_state(
                            ui,
                            "chart-column",
                            "Még nincs rögzített játékidő",
                            "Indítsd el a játékot: a launcher minden játékmenetet feljegyez.",
                        );
                    });
                } else {
                    let tiles = [
                        ("clock", "Összes játékidő", stats::duration(s.total)),
                        ("gamepad-2", "Játékmenetek", s.sessions.to_string()),
                        ("timer", "Átlag / menet", stats::duration(s.average)),
                        ("trophy", "Leghosszabb menet", stats::duration(s.longest)),
                        ("flame", "Jelenlegi sorozat", format!("{} nap", s.current_streak)),
                        ("star", "Legjobb sorozat", format!("{} nap", s.best_streak)),
                        ("calendar-days", "Játszott napok", s.days_played.to_string()),
                        (
                            "server",
                            "A szerveren (Központ)",
                            self.server_playtime
                                .as_ref()
                                .filter(|sp| sp.all_time > 0)
                                .map(|sp| stats::duration(sp.all_time))
                                .unwrap_or_else(|| "–".into()),
                        ),
                    ];
                    let gap = 12.0;
                    let w = ui.available_width();
                    let cols = if w > 900.0 { 4 } else { 2 };
                    let tile_w = (w - gap * (cols as f32 - 1.0)) / cols as f32;
                    for row in tiles.chunks(cols) {
                        ui.horizontal(|ui| {
                            ui.spacing_mut().item_spacing.x = gap;
                            for (icon, label, value) in row {
                                stat_tile(ui, icon, label, value, tile_w);
                            }
                        });
                        ui.add_space(gap - ui.spacing().item_spacing.y);
                    }
                    ui.add_space(8.0);
                    self.daily_chart(ui);
                }
                ui.add_space(20.0);
                let _ = t;
            });
        });
    }

    fn daily_chart(&mut self, ui: &mut Ui) {
        let t = p();
        widgets::card(ui, |ui| {
            ui.horizontal(|ui| {
                widgets::section_title(ui, "Napi játékidő");
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    widgets::segmented(ui, &mut self.stats_range, &[(14, "2 hét"), (30, "1 hónap"), (90, "3 hónap")]);
                });
            });
            ui.add_space(10.0);
            let days = self.playtime.by_day();
            let today = day_index(now_unix());
            let n = self.stats_range as i64;
            let values: Vec<(i64, i64)> = (0..n).map(|i| {
                let d = today - (n - 1 - i);
                (d, days.get(&d).copied().unwrap_or(0))
            }).collect();
            let max = values.iter().map(|v| v.1).max().unwrap_or(0).max(3600);
            // Kerek órákra a skála
            let max_h = ((max as f32 / 3600.0).ceil()).max(1.0);
            let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 220.0), Sense::hover());
            let painter = ui.painter();
            let plot = Rect::from_min_max(Pos2::new(rect.left() + 40.0, rect.top() + 6.0), Pos2::new(rect.right() - 4.0, rect.bottom() - 26.0));
            // Rácsvonalak
            let steps = max_h.min(4.0) as i32;
            for i in 0..=steps {
                let v = max_h * i as f32 / steps as f32;
                let y = plot.bottom() - plot.height() * (i as f32 / steps as f32);
                painter.line_segment([Pos2::new(plot.left(), y), Pos2::new(plot.right(), y)], egui::Stroke::new(1.0_f32, t.border));
                painter.text(Pos2::new(plot.left() - 8.0, y), Align2::RIGHT_CENTER, format!("{v:.0} ó"), theme::font(11.0), t.faint);
            }
            let slot = plot.width() / n as f32;
            let bar_w = (slot * 0.62).clamp(3.0, 28.0);
            let hover = ui.ctx().pointer_hover_pos();
            let label_every = if n <= 14 { 1 } else if n <= 30 { 3 } else { 10 };
            for (i, (d, secs)) in values.iter().enumerate() {
                let cx = plot.left() + slot * (i as f32 + 0.5);
                let h = plot.height() * (*secs as f32 / 3600.0 / max_h);
                let bar = Rect::from_min_max(Pos2::new(cx - bar_w / 2.0, plot.bottom() - h.max(if *secs > 0 { 3.0 } else { 0.0 })), Pos2::new(cx + bar_w / 2.0, plot.bottom()));
                let col_rect = Rect::from_min_max(Pos2::new(cx - slot / 2.0, plot.top()), Pos2::new(cx + slot / 2.0, plot.bottom()));
                let hovered = hover.is_some_and(|p| col_rect.contains(p));
                if hovered {
                    painter.rect_filled(col_rect, t.r(4.0), t.veil(8));
                }
                if *secs > 0 {
                    let color = if *d == today { t.accent } else { t.accent.gamma_multiply(if hovered { 0.95 } else { 0.7 }) };
                    painter.rect_filled(bar, t.r(bar_w.min(8.0) / 2.0), color);
                }
                if i as i64 % label_every == (n - 1) % label_every {
                    let (_, m, dd) = day_label(*d);
                    painter.text(Pos2::new(cx, plot.bottom() + 13.0), Align2::CENTER_CENTER, format!("{m:02}.{dd:02}"), theme::font(10.5), t.faint);
                }
                if hovered {
                    let (y, m, dd) = day_label(*d);
                    egui::show_tooltip_at_pointer(ui.ctx(), ui.layer_id(), egui::Id::new("bar-tip"), |ui| {
                        ui.label(RichText::new(format!("{y}. {m:02}. {dd:02}.")).font(theme::font_bold(13.0)));
                        ui.label(if *secs > 0 { stats::duration(*secs) } else { "Nem játszottál".into() });
                    });
                }
            }
            let total: i64 = values.iter().map(|v| v.1).sum();
            ui.horizontal(|ui| {
                icons::show(ui, "clock", 14.0, t.faint);
                ui.label(RichText::new(format!("Az időszakban összesen: {}", stats::duration(total))).size(12.5).color(t.text2));
            });
        });
    }
}

fn stat_tile(ui: &mut Ui, icon: &str, label: &str, value: &str, width: f32) {
    let t = p();
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, 92.0), Sense::hover());
    let painter = ui.painter();
    widgets::card_bg(painter, rect, 0.0, false);
    let ib = Rect::from_min_size(rect.min + Vec2::new(16.0, 16.0), Vec2::splat(30.0));
    painter.rect_filled(ib, t.r(8.0), t.accent_soft(32));
    icons::paint(painter, icon, ib.center(), 16.0, t.accent);
    painter.text(Pos2::new(ib.right() + 10.0, ib.center().y), Align2::LEFT_CENTER, label, theme::font_medium(13.0), t.text2);
    painter.text(Pos2::new(rect.left() + 16.0, rect.bottom() - 24.0), Align2::LEFT_CENTER, value, theme::font_display(20.0), t.text);
}

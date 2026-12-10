//! Böngészés: modok, textúracsomagok, shaderek, adatcsomagok és modcsomagok a Modrinthről,
//! kategóriákkal, rendezéssel, lapozással és egy kattintásos telepítéssel.

use super::theme::{self, mix, p};
use super::widgets::{self, Btn};
use super::{icons, LauncherApp, UiEvent};
use crate::game::modrinth::{self, ContentKind, Hit, Query, SearchResult, SortBy, PAGE_SIZE};
use eframe::egui::{
    self, Align, Align2, Color32, CursorIcon, Layout, Pos2, Rect, RichText, ScrollArea,
    Sense, Ui, UiBuilder, Vec2,
};
use std::collections::HashSet;
use std::time::{Duration, Instant};

pub struct State {
    pub kind: ContentKind,
    pub query: String,
    pub category: Option<String>,
    pub sort: SortBy,
    pub page: u32,
    /// Új keresés kell.
    pub dirty: bool,
    generation: u64,
    loading: bool,
    result: Option<Result<SearchResult, String>>,
    last_edit: Option<Instant>,
    last_sent: Option<Query>,
    pub installing: Option<String>,
    installed: HashSet<String>,
    /// Adatcsomagnál: melyik világba kerüljön.
    world: Option<String>,
}

impl Default for State {
    fn default() -> Self {
        Self {
            kind: ContentKind::Mod,
            query: String::new(),
            category: None,
            sort: SortBy::Relevance,
            page: 0,
            dirty: true,
            generation: 0,
            loading: false,
            result: None,
            last_edit: None,
            last_sent: None,
            installing: None,
            installed: HashSet::new(),
            world: None,
        }
    }
}

impl State {
    pub fn receive(&mut self, generation: u64, result: Result<SearchResult, String>) {
        if generation == self.generation {
            self.loading = false;
            self.result = Some(result);
        }
    }
}

fn kind_icon(k: ContentKind) -> &'static str {
    match k {
        ContentKind::Mod => "puzzle",
        ContentKind::ResourcePack => "image",
        ContentKind::Shader => "sun-moon",
        ContentKind::DataPack => "package",
        ContentKind::Modpack => "box",
    }
}

impl LauncherApp {
    pub(super) fn browse_page(&mut self, ui: &mut Ui) {
        let t = p();
        let ctx = ui.ctx().clone();
        let cur = self.instance_ui.current().clone();
        let mc = match &cur.custom {
            Some(c) => c.mc_version.clone(),
            None => self.install_info.as_ref().map(|s| s.mc_version.clone()).unwrap_or_default(),
        };
        self.maybe_search(&ctx, &mc);

        let full = ui.max_rect().shrink2(Vec2::new(40.0, 24.0));
        let mut root = ui.new_child(UiBuilder::new().max_rect(full).layout(Layout::top_down(Align::Min)));
        let ui = &mut root;
        ui.horizontal(|ui| {
            ui.vertical(|ui| {
                widgets::page_title(ui, &format!("Böngészés – {}", self.browse.kind.label()), "Tartalom a Modrinthről, egy kattintással a példányodba.");
            });
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                self.target_picker(ui, &cur, &mc);
            });
        });
        ui.add_space(12.0);
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 2.0;
            for k in ContentKind::ALL {
                if widgets::tab(ui, kind_icon(k), k.label(), self.browse.kind == k).clicked() && self.browse.kind != k {
                    self.browse.kind = k;
                    self.browse.category = None;
                    self.browse.page = 0;
                    self.browse.dirty = true;
                }
            }
        });
        ui.add_space(8.0);
        widgets::divider(ui);
        ui.add_space(12.0);

        let body = ui.available_rect_before_wrap();
        let side = Rect::from_min_size(body.min, Vec2::new(200.0, body.height()));
        let main = Rect::from_min_max(Pos2::new(side.right() + 20.0, body.top()), body.max);

        // Kategóriák
        let mut s = ui.new_child(UiBuilder::new().max_rect(side).layout(Layout::top_down(Align::Min)));
        ScrollArea::vertical().id_salt("cats").auto_shrink([false; 2]).show(&mut s, |ui| {
            ui.spacing_mut().item_spacing.y = 1.0;
            widgets::caption(ui, "Kategóriák");
            ui.add_space(4.0);
            if widgets::side_item(ui, "layout-grid", "Összes", self.browse.category.is_none()).clicked() && self.browse.category.is_some() {
                self.browse.category = None;
                self.browse.page = 0;
                self.browse.dirty = true;
            }
            for (slug, label) in self.browse.kind.categories() {
                let sel = self.browse.category.as_deref() == Some(*slug);
                if widgets::side_item(ui, "tag", label, sel).clicked() {
                    self.browse.category = if sel { None } else { Some(slug.to_string()) };
                    self.browse.page = 0;
                    self.browse.dirty = true;
                }
            }
        });

        // Találatok
        let mut m = ui.new_child(UiBuilder::new().max_rect(main).layout(Layout::top_down(Align::Min)));
        m.horizontal(|ui| {
            let r = widgets::search_field(ui, &mut self.browse.query, &format!("{} keresése…", self.browse.kind.label()), 300.0);
            if r.changed() {
                self.browse.last_edit = Some(Instant::now());
                self.browse.page = 0;
            }
            ui.add_space(6.0);
            egui::ComboBox::from_id_salt("sort")
                .width(150.0)
                .selected_text(format!("Rendezés: {}", self.browse.sort.label()))
                .show_ui(ui, |ui| {
                    for s in SortBy::ALL {
                        if ui.selectable_value(&mut self.browse.sort, s, s.label()).changed() {
                            self.browse.page = 0;
                            self.browse.dirty = true;
                        }
                    }
                });
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if let Some(Ok(r)) = &self.browse.result {
                    let pages = r.total_hits.div_ceil(PAGE_SIZE as u64).max(1);
                    ui.label(
                        RichText::new(format!(
                            "{} találat · {}/{}. oldal",
                            modrinth::short_count(r.total_hits),
                            self.browse.page + 1,
                            pages
                        ))
                        .size(12.5)
                        .color(t.text2),
                    );
                }
            });
        });
        m.add_space(10.0);
        if self.browse.kind == ContentKind::DataPack {
            self.world_picker(&mut m);
            m.add_space(8.0);
        }
        ScrollArea::vertical().id_salt(("results", self.browse.generation)).auto_shrink([false; 2]).show(&mut m, |ui| {
            match self.browse.result.clone() {
                None => {
                    for _ in 0..6 {
                        skeleton(ui);
                    }
                }
                Some(Err(e)) => {
                    widgets::empty_state(ui, "wifi-off", "A Modrinth nem érhető el", &e);
                    ui.vertical_centered(|ui| {
                        if widgets::button(ui, Some("refresh-cw"), "Újra", Btn::Secondary).clicked() {
                            self.browse.dirty = true;
                        }
                    });
                }
                Some(Ok(r)) => {
                    if r.hits.is_empty() {
                        widgets::empty_state(ui, "search", "Nincs találat", "Próbálj másik keresést vagy kategóriát.");
                    }
                    if self.browse.loading {
                        ui.add_enabled_ui(false, |_| {});
                    }
                    for hit in &r.hits {
                        self.result_card(ui, hit, &mc);
                    }
                    if r.total_hits > PAGE_SIZE as u64 {
                        ui.add_space(8.0);
                        self.pager(ui, r.total_hits);
                    }
                }
            }
            ui.add_space(20.0);
        });
    }

    /// A célpéldány választója (lenyíló lista az összes példánnyal).
    fn target_picker(&mut self, ui: &mut Ui, cur: &super::instance_ui::InstanceCard, mc: &str) {
        let t = p();
        let title = format!("{}  ·  {}", cur.name, if mc.is_empty() { "verzió az első indításkor".to_string() } else { format!("{} {}", cur.loader, mc) });
        let galley = ui.painter().layout_no_wrap(title.clone(), theme::font_medium(13.0), t.text);
        let w = galley.size().x + 16.0 + 18.0 + 10.0 + 30.0;
        let (rect, resp) = ui.allocate_exact_size(Vec2::new(w.max(200.0), 46.0), Sense::click());
        let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
        let painter = ui.painter();
        painter.rect(rect, t.r(10.0), mix(t.card, t.control, hov), egui::Stroke::new(1.0_f32, t.border), egui::StrokeKind::Inside);
        icons::paint(painter, "layers", Pos2::new(rect.left() + 22.0, rect.center().y), 16.0, t.accent);
        painter.text(Pos2::new(rect.left() + 40.0, rect.top() + 14.0), Align2::LEFT_CENTER, "TELEPÍTÉS IDE", theme::font_bold(9.5), t.faint);
        painter.galley(Pos2::new(rect.left() + 40.0, rect.top() + 22.0), galley, t.text);
        icons::paint(painter, "chevron-down", Pos2::new(rect.right() - 18.0, rect.center().y), 15.0, t.text2);
        let popup = ui.id().with("target-popup");
        if resp.on_hover_cursor(CursorIcon::PointingHand).clicked() {
            ui.memory_mut(|m| m.toggle_popup(popup));
        }
        let list = self.instance_ui.instances.clone();
        let mut pick = None;
        let anchor = ui.interact(rect, ui.id().with("target-anchor"), Sense::hover());
        egui::popup_below_widget(ui, popup, &anchor, egui::PopupCloseBehavior::CloseOnClick, |ui| {
            ui.set_min_width(rect.width().max(260.0));
            for inst in &list {
                let sel = inst.id == cur.id;
                let v = if inst.builtin {
                    self.install_info.as_ref().map(|s| s.mc_version.clone()).unwrap_or_else(|| "–".into())
                } else {
                    inst.version.clone()
                };
                let text = format!("{}   {} {}", inst.name, inst.loader, v);
                if ui.selectable_label(sel, RichText::new(text).size(13.5)).clicked() {
                    pick = Some(inst.id.clone());
                }
            }
        });
        if let Some(id) = pick {
            if id != cur.id {
                self.instance_ui.select(&id);
                self.browse.page = 0;
                self.browse.dirty = true;
            }
        }
    }

    fn maybe_search(&mut self, ctx: &egui::Context, mc: &str) {
        let typing = self.browse.last_edit.is_some_and(|t| t.elapsed() < Duration::from_millis(350));
        if typing {
            ctx.request_repaint_after(Duration::from_millis(120));
            return;
        }
        let q = Query {
            text: self.browse.query.clone(),
            kind: self.browse.kind,
            category: self.browse.category.clone(),
            mc: mc.to_string(),
            sort: self.browse.sort,
            page: self.browse.page,
        };
        if !self.browse.dirty && self.browse.last_sent.as_ref() == Some(&q) {
            return;
        }
        self.browse.dirty = false;
        self.browse.last_edit = None;
        self.browse.last_sent = Some(q.clone());
        self.browse.generation += 1;
        self.browse.loading = true;
        if self.browse.result.as_ref().is_some_and(|r| r.is_err()) {
            self.browse.result = None;
        }
        let generation = self.browse.generation;
        let (tx, ctx) = (self.tx.clone(), ctx.clone());
        self.rt.spawn(async move {
            let result = modrinth::search(&q).await.map_err(|e| format!("{e:#}"));
            let _ = tx.send(UiEvent::Search { generation, result });
            ctx.request_repaint();
        });
    }

    fn result_card(&mut self, ui: &mut Ui, hit: &Hit, mc: &str) {
        let t = p();
        let ctx = ui.ctx().clone();
        let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 92.0), Sense::click());
        let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
        widgets::card_bg(ui.painter(), rect, hov, false);
        let icon_rect = Rect::from_min_size(rect.min + Vec2::splat(14.0), Vec2::splat(64.0));
        let tex = if ui.is_rect_visible(rect) { hit.icon_url.as_deref().and_then(|u| self.remote_image(&ctx, u)) } else { None };
        match tex {
            Some(tex) => {
                egui::Image::new((tex.id(), icon_rect.size())).corner_radius(t.r(12.0)).paint_at(ui, icon_rect);
            }
            None => {
                ui.painter().rect_filled(icon_rect, t.r(12.0), t.control);
                icons::paint(ui.painter(), kind_icon(self.browse.kind), icon_rect.center(), 24.0, t.faint);
            }
        }
        let painter = ui.painter();
        let x = icon_rect.right() + 14.0;
        let right_w = 150.0;
        let title = painter.text(Pos2::new(x, rect.top() + 24.0), Align2::LEFT_CENTER, &hit.title, theme::font_bold(15.5), t.text);
        if !hit.author.is_empty() {
            painter.text(Pos2::new(title.right() + 8.0, rect.top() + 25.0), Align2::LEFT_CENTER, format!("– {}", hit.author), theme::font(12.5), t.faint);
        }
        widgets::wrapped_text(painter, Pos2::new(x, rect.top() + 36.0), &hit.description, theme::font(13.0), t.text2, rect.right() - x - right_w - 10.0, 1);
        // Statisztika és címkék
        let mut cx = x;
        let y = rect.bottom() - 18.0;
        for (icon, val) in [("download", modrinth::short_count(hit.downloads)), ("heart", modrinth::short_count(hit.follows))] {
            icons::paint(painter, icon, Pos2::new(cx + 7.0, y), 13.0, t.faint);
            let r = painter.text(Pos2::new(cx + 18.0, y), Align2::LEFT_CENTER, val, theme::font_medium(12.0), t.text2);
            cx = r.right() + 14.0;
        }
        let cats = self.browse.kind.categories();
        for c in hit.categories.iter().filter_map(|c| cats.iter().find(|(s, _)| s == c).map(|(_, l)| *l)).take(3) {
            let b = widgets::badge_at(painter, Pos2::new(cx, y), c, t.text2);
            cx = b.right() + 6.0;
        }
        // Telepítés
        let br = Rect::from_min_max(Pos2::new(rect.right() - right_w, rect.top()), Pos2::new(rect.right() - 14.0, rect.bottom()));
        let mut c = ui.new_child(UiBuilder::new().max_rect(br).layout(Layout::right_to_left(Align::Center)));
        let installing = self.browse.installing.as_deref() == Some(hit.project_id.as_str());
        let cur = self.instance_ui.current().clone();
        let done = self.browse.installed.contains(&format!("{}:{}", cur.id, hit.project_id));
        let kind = self.browse.kind;
        let needs_loader = cur.vanilla() && matches!(kind, ContentKind::Mod | ContentKind::Shader);
        if kind == ContentKind::Modpack {
            if widgets::button(&mut c, Some("plus"), "Új példány", Btn::Primary).on_hover_text("A modcsomagból új példány készül").clicked() {
                self.install_modpack(&ctx, hit);
            }
        } else if done {
            widgets::button(&mut c, Some("check"), "Telepítve", Btn::Secondary);
        } else {
            let can = self.browse.installing.is_none()
                && !mc.is_empty()
                && !needs_loader
                && (kind != ContentKind::DataPack || self.browse.world.is_some());
            let label = if installing { "Telepítés…" } else { "Telepítés" };
            let r = c.add_enabled_ui(can, |ui| widgets::button(ui, Some("download"), label, Btn::Primary)).inner;
            let r = if mc.is_empty() {
                r.on_disabled_hover_text("Előbb indítsd el egyszer a játékot (ekkor dől el a verzió).")
            } else if needs_loader {
                r.on_disabled_hover_text("Vanilla példányba nem tehető mod. A példány Modok fülén átállíthatod Fabricre.")
            } else {
                r
            };
            if r.clicked() {
                self.install_hit(&ctx, hit, mc);
            }
        }
        if resp.on_hover_cursor(CursorIcon::PointingHand).clicked() {
            let kind_path = match kind {
                ContentKind::Mod => "mod",
                ContentKind::ResourcePack => "resourcepack",
                ContentKind::Shader => "shader",
                ContentKind::DataPack => "datapack",
                ContentKind::Modpack => "modpack",
            };
            let _ = open::that_detached(format!("https://modrinth.com/{kind_path}/{}", hit.slug));
        }
        ui.add_space(4.0);
    }

    fn install_hit(&mut self, ctx: &egui::Context, hit: &Hit, mc: &str) {
        let kind = self.browse.kind;
        let mut dir = self.instance_ui.current().dir.clone();
        if kind == ContentKind::DataPack {
            let Some(w) = self.browse.world.clone() else { return };
            dir = dir.join("saves").join(w);
        }
        self.browse.installing = Some(hit.project_id.clone());
        let key = format!("{}:{}", self.instance_ui.current().id, hit.project_id);
        self.browse.installed.insert(key);
        let (tx, ctx, mc, id, title) = (self.tx.clone(), ctx.clone(), mc.to_string(), hit.project_id.clone(), hit.title.clone());
        self.rt.spawn(async move {
            let r = modrinth::install(&id, kind, &mc, &dir).await.map(|files| (title, files)).map_err(|e| format!("{e:#}"));
            let _ = tx.send(UiEvent::Installed(r));
            ctx.request_repaint();
        });
    }

    fn world_picker(&mut self, ui: &mut Ui) {
        let t = p();
        let saves = self.instance_ui.current().dir.join("saves");
        let mut worlds: Vec<String> = std::fs::read_dir(&saves)
            .map(|rd| {
                rd.flatten()
                    .filter(|e| e.path().join("level.dat").exists())
                    .map(|e| e.file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        worlds.sort();
        ui.horizontal(|ui| {
            icons::show(ui, "globe", 16.0, t.text2);
            ui.label(RichText::new("Az adatcsomag ebbe a világba kerül:").size(13.0).color(t.text2));
            if worlds.is_empty() {
                ui.label(RichText::new("még nincs egyjátékos világod").size(13.0).color(t.faint));
                return;
            }
            if self.browse.world.as_ref().is_none_or(|w| !worlds.contains(w)) {
                self.browse.world = worlds.first().cloned();
            }
            egui::ComboBox::from_id_salt("world")
                .width(220.0)
                .selected_text(self.browse.world.clone().unwrap_or_default())
                .show_ui(ui, |ui| {
                    for w in &worlds {
                        ui.selectable_value(&mut self.browse.world, Some(w.clone()), w);
                    }
                });
        });
    }

    fn pager(&mut self, ui: &mut Ui, total: u64) {
        let pages = total.div_ceil(PAGE_SIZE as u64).min(10_000 / PAGE_SIZE as u64) as u32;
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 4.0;
            let cur = self.browse.page;
            if ui.add_enabled_ui(cur > 0, |ui| widgets::icon_button(ui, "chevron-left", 34.0, false, 0)).inner.clicked() {
                self.browse.page -= 1;
            }
            let mut shown = Vec::new();
            for p in [0, cur.saturating_sub(2), cur.saturating_sub(1), cur, cur + 1, cur + 2, pages - 1] {
                if p < pages && !shown.contains(&p) {
                    shown.push(p);
                }
            }
            shown.sort_unstable();
            let mut prev: Option<u32> = None;
            for p in shown {
                if prev.is_some_and(|q| p > q + 1) {
                    ui.label(RichText::new("…").color(super::theme::p().faint));
                }
                let kind = if p == cur { Btn::Primary } else { Btn::Ghost };
                if widgets::button(ui, None, &(p + 1).to_string(), kind).clicked() {
                    self.browse.page = p;
                }
                prev = Some(p);
            }
            if ui.add_enabled_ui(cur + 1 < pages, |ui| widgets::icon_button(ui, "chevron-right", 34.0, false, 0)).inner.clicked() {
                self.browse.page += 1;
            }
        });
    }
}

/// Betöltés közben szürke helykitöltő kártya.
fn skeleton(ui: &mut Ui) {
    let t = p();
    let (rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 92.0), Sense::hover());
    let k = 0.5 + 0.5 * (ui.input(|i| i.time) as f32 * 3.0).sin();
    let fill = mix(t.card, t.control, k * 0.6);
    widgets::card_bg(ui.painter(), rect, 0.0, false);
    ui.painter().rect_filled(Rect::from_min_size(rect.min + Vec2::splat(14.0), Vec2::splat(64.0)), t.r(12.0), fill);
    ui.painter().rect_filled(Rect::from_min_size(rect.min + Vec2::new(92.0, 18.0), Vec2::new(180.0, 14.0)), t.r(4.0), fill);
    ui.painter().rect_filled(Rect::from_min_size(rect.min + Vec2::new(92.0, 42.0), Vec2::new(rect.width() * 0.45, 11.0)), t.r(4.0), fill);
    ui.add_space(4.0);
    ui.ctx().request_repaint();
    let _ = Color32::WHITE;
}

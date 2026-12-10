//! Példányok: a lista (rács, szűrő, keresés) és egy példány oldala fülekkel
//! (áttekintés, modok, textúrák, shaderek, világok, képernyőképek, napló, beállítások).

use super::theme::{self, mix, p, rgba};
use super::widgets::{self, Btn};
use super::{icons, open_folder, Confirmed, LauncherApp, Modal, Page, Phase};
use super::wizard::{self, PackJob, VersionList};
use crate::game::instances::{self, Instance, Loader};
use crate::game::launch;
use crate::paths;
use crate::stats;
use eframe::egui::{
    self, Align, Align2, Color32, CursorIcon, Layout, Margin, Pos2, Rect, Response, RichText,
    ScrollArea, Sense, Stroke, StrokeKind, Ui, UiBuilder, Vec2,
};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// A beépített Lunarya példány azonosítója.
pub const LUNARYA_ID: &str = "lunarya";

#[derive(Clone, Debug, PartialEq)]
pub struct InstanceCard {
    pub id: String,
    pub name: String,
    pub version: String,
    pub loader: String,
    pub dir: PathBuf,
    /// A beépített, a szerverhez hangolt példány.
    pub builtin: bool,
    /// Saját példány adatai (a beépítettnél `None`).
    pub custom: Option<Instance>,
}

impl InstanceCard {
    fn from_instance(i: &Instance) -> Self {
        InstanceCard {
            id: i.id.clone(),
            name: i.name.clone(),
            version: i.mc_version.clone(),
            loader: i.loader.label().to_string(),
            dir: i.dir(),
            builtin: false,
            custom: Some(i.clone()),
        }
    }

    /// Vanilla példány: nincs mod-betöltő.
    pub fn vanilla(&self) -> bool {
        self.custom.as_ref().is_some_and(|c| c.loader == Loader::Vanilla)
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Tab {
    Overview,
    Mods,
    ResourcePacks,
    Shaders,
    Worlds,
    Screenshots,
    Log,
    Settings,
}

impl Tab {
    const ALL: [(Tab, &'static str, &'static str); 8] = [
        (Tab::Overview, "layout-grid", "Áttekintés"),
        (Tab::Mods, "puzzle", "Modok"),
        (Tab::ResourcePacks, "image", "Textúrák"),
        (Tab::Shaders, "sun-moon", "Shaderek"),
        (Tab::Worlds, "globe", "Világok"),
        (Tab::Screenshots, "camera", "Képernyőképek"),
        (Tab::Log, "terminal", "Napló"),
        (Tab::Settings, "settings", "Beállítások"),
    ];

    pub fn from_name(s: &str) -> Tab {
        match s {
            "mods" => Tab::Mods,
            "resourcepacks" => Tab::ResourcePacks,
            "shaders" => Tab::Shaders,
            "worlds" => Tab::Worlds,
            "screenshots" => Tab::Screenshots,
            "log" => Tab::Log,
            "settings" => Tab::Settings,
            _ => Tab::Overview,
        }
    }

    fn folder(self) -> Option<&'static str> {
        match self {
            Tab::Mods => Some("mods"),
            Tab::ResourcePacks => Some("resourcepacks"),
            Tab::Shaders => Some("shaderpacks"),
            Tab::Worlds => Some("saves"),
            Tab::Screenshots => Some("screenshots"),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Filter {
    All,
    Lunarya,
    Custom,
}

/// Egy fájl a példány mappájában (mod, textúracsomag, shader, világ, kép).
#[derive(Clone, Debug)]
pub struct ContentFile {
    pub name: String,
    pub path: PathBuf,
    pub size: u64,
    pub enabled: bool,
    /// A launcher kezeli (nem kapcsolható ki és nem törölhető innen).
    pub managed: bool,
    pub modified: i64,
}

pub struct State {
    pub instances: Vec<InstanceCard>,
    pub selected: String,
    pub open: bool,
    pub tab: Tab,
    pub wizard: Option<wizard::Wizard>,
    pub versions: Option<Result<VersionList, String>>,
    pub versions_loading: bool,
    pub pack_job: Option<PackJob>,
    /// Átnevezés szövegmezője (példány-azonosító, szöveg).
    rename: Option<(String, String)>,
    pub filter: Filter,
    pub query: String,
    content: Option<(Tab, Vec<ContentFile>)>,
    content_query: String,
    log_text: String,
    log_read: Option<Instant>,
}

impl Default for State {
    fn default() -> Self {
        Self {
            instances: std::iter::once(lunarya_card(None))
                .chain(instances::list().iter().map(InstanceCard::from_instance))
                .collect(),
            selected: LUNARYA_ID.into(),
            open: false,
            tab: Tab::Overview,
            wizard: None,
            versions: None,
            versions_loading: false,
            pack_job: None,
            rename: None,
            filter: Filter::All,
            query: String::new(),
            content: None,
            content_query: String::new(),
            log_text: String::new(),
            log_read: None,
        }
    }
}

fn lunarya_card(mc: Option<&str>) -> InstanceCard {
    InstanceCard {
        id: LUNARYA_ID.into(),
        name: crate::branding::embedded().server.name.clone(),
        version: mc.unwrap_or("legújabb").to_string(),
        loader: "Fabric".into(),
        dir: paths::get().instance.clone(),
        builtin: true,
        custom: None,
    }
}

impl State {
    pub fn select(&mut self, id: &str) {
        if self.selected != id {
            self.selected = id.to_string();
            self.content = None;
        }
    }

    /// A saját példányok újraolvasása a lemezről.
    pub fn reload(&mut self, lunarya_mc: Option<&str>) {
        self.instances = std::iter::once(lunarya_card(lunarya_mc))
            .chain(instances::list().iter().map(InstanceCard::from_instance))
            .collect();
        if !self.instances.iter().any(|i| i.id == self.selected) {
            self.selected = LUNARYA_ID.into();
            self.open = false;
        }
        self.content = None;
    }

    /// A fájllisták újraolvasása (telepítés, törlés után).
    pub fn invalidate(&mut self) {
        self.content = None;
    }

    pub fn current(&self) -> &InstanceCard {
        self.instances.iter().find(|i| i.id == self.selected).unwrap_or(&self.instances[0])
    }
}

/// A launcher által kezelt modfájlok neve (optimalizálók és a kliensmod).
fn managed_mods() -> HashSet<String> {
    let mut set: HashSet<String> = std::fs::read(paths::get().launcher.join("managed-mods.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<Vec<String>>(&b).ok())
        .unwrap_or_default()
        .into_iter()
        .collect();
    set.insert(crate::game::client_mod::FILE_NAME.to_string());
    set
}

fn modified_secs(m: &std::fs::Metadata) -> i64 {
    m.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Egy mappa tartalma a fülhöz illő szűréssel, név szerint rendezve.
fn list_content(dir: &Path, tab: Tab, builtin: bool) -> Vec<ContentFile> {
    let managed = if builtin && tab == Tab::Mods { managed_mods() } else { HashSet::new() };
    let mut out = Vec::new();
    let Ok(rd) = std::fs::read_dir(dir) else { return out };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let Ok(meta) = e.metadata() else { continue };
        let lower = name.to_lowercase();
        let keep = match tab {
            Tab::Mods => lower.ends_with(".jar") || lower.ends_with(".jar.disabled"),
            Tab::ResourcePacks | Tab::Shaders => meta.is_dir() || lower.ends_with(".zip") || lower.ends_with(".zip.disabled"),
            Tab::Worlds => meta.is_dir() && e.path().join("level.dat").exists(),
            Tab::Screenshots => lower.ends_with(".png") || lower.ends_with(".jpg"),
            _ => false,
        };
        if !keep {
            continue;
        }
        out.push(ContentFile {
            enabled: !lower.ends_with(".disabled"),
            managed: managed.contains(&name),
            size: if meta.is_dir() { 0 } else { meta.len() },
            modified: modified_secs(&meta),
            path: e.path(),
            name,
        });
    }
    if tab == Tab::Screenshots || tab == Tab::Worlds {
        out.sort_by(|a, b| b.modified.cmp(&a.modified));
    } else {
        out.sort_by_key(|f| (!f.managed, f.name.to_lowercase()));
    }
    out
}

/// "x.jar" ↔ "x.jar.disabled"
fn toggle_file(f: &ContentFile) -> std::io::Result<()> {
    let new = if f.enabled {
        f.path.with_file_name(format!("{}.disabled", f.name))
    } else {
        f.path.with_file_name(f.name.trim_end_matches(".disabled"))
    };
    std::fs::rename(&f.path, new)
}

fn display_name(name: &str) -> &str {
    let n = name.trim_end_matches(".disabled");
    n.strip_suffix(".jar").or_else(|| n.strip_suffix(".zip")).unwrap_or(n)
}

impl LauncherApp {
    /// A Példányok fül: lista vagy a kiválasztott példány oldala.
    pub(super) fn versions_page(&mut self, ui: &mut Ui) {
        if let Some(st) = &self.install_info {
            if self.instance_ui.instances[0].version != st.mc_version {
                self.instance_ui.instances[0] = lunarya_card(Some(&st.mc_version));
            }
        }
        if self.instance_ui.open {
            self.instance_page(ui);
        } else {
            self.instance_list(ui);
        }
        if self.instance_ui.wizard.is_some() {
            self.wizard_ui(ui.ctx());
        }
    }

    fn instance_list(&mut self, ui: &mut Ui) {
        let t = p();
        egui::Frame::new().inner_margin(Margin::symmetric(40, 28)).show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| widgets::page_title(ui, "Példányok", "Indítsd a Lunarya klienst vagy a saját példányaidat."));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if widgets::button(ui, Some("plus"), "Új példány", Btn::Primary).clicked() {
                        self.new_instance(ui.ctx());
                    }
                });
            });
            ui.add_space(14.0);
            ui.horizontal(|ui| {
                widgets::segmented(
                    ui,
                    &mut self.instance_ui.filter,
                    &[(Filter::All, "Összes"), (Filter::Lunarya, "Lunarya"), (Filter::Custom, "Saját")],
                );
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    widgets::search_field(ui, &mut self.instance_ui.query, "Példány keresése…", 260.0);
                });
            });
            ui.add_space(16.0);
            if let Some(job) = &self.instance_ui.pack_job {
                wizard::pack_progress(ui, job);
                ui.add_space(12.0);
            }
            let q = self.instance_ui.query.trim().to_lowercase();
            let list: Vec<InstanceCard> = self
                .instance_ui
                .instances
                .iter()
                .filter(|i| match self.instance_ui.filter {
                    Filter::All => true,
                    Filter::Lunarya => i.builtin,
                    Filter::Custom => !i.builtin,
                })
                .filter(|i| q.is_empty() || i.name.to_lowercase().contains(&q) || i.version.contains(&q))
                .cloned()
                .collect();
            ScrollArea::vertical().auto_shrink([false; 2]).show(ui, |ui| {
                if list.is_empty() {
                    widgets::empty_state(
                        ui,
                        "layers",
                        "Nincs ilyen példány",
                        "Hozz létre egy újat a jobb felső „Új példány” gombbal.",
                    );
                    return;
                }
                let w = ui.available_width();
                let card = Vec2::new(250.0, 170.0);
                let cols = ((w + 16.0) / (card.x + 16.0)).floor().max(1.0) as usize;
                for row in list.chunks(cols) {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 16.0;
                        for inst in row {
                            let r = self.instance_card(ui, inst, card);
                            if r.clicked() {
                                self.instance_ui.select(&inst.id);
                                self.instance_ui.open = true;
                                self.instance_ui.tab = Tab::Overview;
                                self.page_since = self.now;
                            }
                        }
                    });
                    ui.add_space(8.0);
                }
                let _ = t;
            });
        });
    }

    /// Egy példány kártyája: borítókép, név, verzió és loader.
    pub(super) fn instance_card(&mut self, ui: &mut Ui, inst: &InstanceCard, size: Vec2) -> Response {
        let t = p();
        let (rect, resp) = ui.allocate_exact_size(size, Sense::click());
        let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
        let selected = self.instance_ui.selected == inst.id;
        let painter = ui.painter();
        widgets::card_bg(painter, rect, hov, selected);
        let cover = Rect::from_min_max(rect.min + Vec2::splat(6.0), Pos2::new(rect.right() - 6.0, rect.bottom() - 52.0));
        if inst.builtin {
            let a = cover.width() / cover.height();
            let uv = if a > 2.5 {
                Rect::from_center_size(Pos2::new(0.5, 0.45), Vec2::new(1.0, 2.5 / a))
            } else {
                Rect::from_center_size(Pos2::new(0.5, 0.5), Vec2::new(a / 2.5, 1.0))
            };
            egui::Image::new((self.hero.id(), cover.size()))
                .uv(uv)
                .corner_radius(t.r(10.0))
                .paint_at(ui, cover);
        } else {
            paint_cover(painter, cover, &inst.name);
        }
        if inst.builtin {
            widgets::badge_at(painter, cover.left_top() + Vec2::new(8.0, 16.0), "SZERVER", Color32::WHITE);
        }
        painter.text(
            Pos2::new(rect.left() + 16.0, rect.bottom() - 34.0),
            Align2::LEFT_CENTER,
            &inst.name,
            theme::font_bold(15.0),
            t.text,
        );
        painter.text(
            Pos2::new(rect.left() + 16.0, rect.bottom() - 15.0),
            Align2::LEFT_CENTER,
            format!("{}  ·  {}", inst.version, inst.loader),
            theme::font(12.5),
            t.text2,
        );
        resp.on_hover_cursor(CursorIcon::PointingHand)
    }

    fn instance_page(&mut self, ui: &mut Ui) {
        let t = p();
        let inst = self.instance_ui.current().clone();
        egui::Frame::new().inner_margin(Margin { left: 40, right: 40, top: 22, bottom: 0 }).show(ui, |ui| {
            if widgets::button(ui, Some("arrow-left"), "Példányok", Btn::Ghost).clicked() {
                self.instance_ui.open = false;
                self.page_since = self.now;
            }
            ui.add_space(6.0);
            // Fejléc: borító, név, indítás
            let (head, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 96.0), Sense::hover());
            let cover = Rect::from_min_size(head.min, Vec2::splat(96.0));
            if inst.builtin {
                egui::Image::new((self.hero.id(), cover.size()))
                    .uv(Rect::from_center_size(Pos2::new(0.62, 0.45), Vec2::new(0.4, 1.0)))
                    .corner_radius(t.r(16.0))
                    .paint_at(ui, cover);
                ui.painter().image(
                    self.icon.id(),
                    Rect::from_center_size(cover.center(), Vec2::splat(54.0)),
                    Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                    Color32::WHITE,
                );
            } else {
                paint_cover(ui.painter(), cover, &inst.name);
            }
            let x = cover.right() + 20.0;
            ui.painter().text(Pos2::new(x, head.top() + 30.0), Align2::LEFT_CENTER, &inst.name, theme::font_display(26.0), t.text);
            ui.painter().text(
                Pos2::new(x, head.top() + 62.0),
                Align2::LEFT_CENTER,
                format!("Minecraft {}  ·  {}{}", inst.version, inst.loader, if inst.builtin { "  ·  Lunarya kliens" } else { "" }),
                theme::font(14.0),
                t.text2,
            );
            let mut right = ui.new_child(
                UiBuilder::new()
                    .max_rect(Rect::from_min_max(Pos2::new(head.right() - 420.0, head.top()), head.max))
                    .layout(Layout::right_to_left(Align::Center)),
            );
            right.spacing_mut().item_spacing.x = 8.0;
            let idle = matches!(self.phase, Phase::Idle);
            let this_running = !idle && self.running_instance.as_deref() == inst.custom.as_ref().map(|c| c.id.as_str());
            let label = if idle { "Játék" } else if this_running { "Fut…" } else { "Másik fut" };
            if widgets::play_button(&mut right, label, idle, Vec2::new(150.0, 46.0)).clicked() {
                self.start_instance(right.ctx(), false, inst.custom.clone());
            }
            if widgets::icon_button(&mut right, "folder-open", 42.0, false, 0).on_hover_text("Mappa megnyitása").clicked() {
                open_folder(&inst.dir);
            }
            ui.add_space(14.0);

            // Fülek
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 2.0;
                for (tab, icon, label) in Tab::ALL {
                    if widgets::tab(ui, icon, label, self.instance_ui.tab == tab).clicked() && self.instance_ui.tab != tab {
                        self.instance_ui.tab = tab;
                        self.instance_ui.content_query.clear();
                    }
                }
            });
            ui.add_space(6.0);
            widgets::divider(ui);
            ui.add_space(14.0);

            ScrollArea::vertical().auto_shrink([false; 2]).id_salt(("inst", self.instance_ui.tab as u8)).show(ui, |ui| {
                match self.instance_ui.tab {
                    Tab::Overview => self.inst_overview(ui, &inst),
                    Tab::Mods => self.inst_mods(ui, &inst),
                    Tab::ResourcePacks | Tab::Shaders | Tab::Worlds => self.inst_files(ui, &inst),
                    Tab::Screenshots => self.inst_screenshots(ui, &inst),
                    Tab::Log => self.inst_log(ui),
                    Tab::Settings => self.inst_settings(ui, &inst),
                }
                ui.add_space(24.0);
            });
        });
    }

    fn content(&mut self, inst: &InstanceCard, tab: Tab) -> Vec<ContentFile> {
        if let Some((t, list)) = &self.instance_ui.content {
            if *t == tab {
                return list.clone();
            }
        }
        let dir = inst.dir.join(tab.folder().unwrap_or(""));
        let list = list_content(&dir, tab, inst.builtin);
        self.instance_ui.content = Some((tab, list.clone()));
        list
    }

    fn inst_overview(&mut self, ui: &mut Ui, inst: &InstanceCard) {
        let t = p();
        let (total, last) = match &inst.custom {
            Some(c) => (c.play_secs, (c.last_played > 0).then_some(c.last_played)),
            None => (self.playtime.summary().total, self.playtime.sessions.iter().map(|s| s.start + s.secs).max()),
        };
        let mods = if inst.vanilla() { 0 } else { self.content(inst, Tab::Mods).len() };
        let loader = match inst.custom.as_ref().and_then(|c| c.loader_version.clone()) {
            Some(v) => format!("{} {v}", inst.loader),
            None => inst.loader.clone(),
        };
        ui.columns(2, |cols| {
            widgets::card(&mut cols[0], |ui| {
                widgets::section_title(ui, "Adatok");
                ui.add_space(6.0);
                let mut rows: Vec<(&str, &str, String)> = vec![
                    ("box", "Verzió", format!("Minecraft {}", inst.version)),
                    ("layers", "Mod loader", loader),
                    ("puzzle", "Modok", if inst.vanilla() { "–".into() } else { format!("{mods} fájl") }),
                    ("clock", "Játékidő", stats::duration(total)),
                    (
                        "history",
                        "Utoljára játszva",
                        last.map(crate::notifications::ago).unwrap_or_else(|| "még nem".into()),
                    ),
                ];
                if let Some(pack) = inst.custom.as_ref().and_then(|c| c.modpack.as_ref()) {
                    rows.push(("package", "Modcsomag", format!("{} {}", pack.title, pack.version)));
                }
                if let Some(c) = inst.custom.as_ref().filter(|c| c.created > 0) {
                    rows.push(("calendar-days", "Létrehozva", crate::notifications::ago(c.created)));
                }
                rows.push(("folder", "Mappa", inst.dir.display().to_string()));
                for (icon, k, v) in rows {
                    ui.horizontal(|ui| {
                        ui.set_min_height(30.0);
                        icons::show(ui, icon, 16.0, t.faint);
                        ui.label(RichText::new(k).size(13.5).color(t.text2));
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            ui.add(egui::Label::new(RichText::new(v).font(theme::font_medium(13.5)).color(t.text)).truncate());
                        });
                    });
                }
            });
            widgets::card(&mut cols[1], |ui| {
                widgets::section_title(ui, "Gyors műveletek");
                ui.add_space(6.0);
                ui.spacing_mut().item_spacing.y = 8.0;
                let idle = matches!(self.phase, Phase::Idle);
                if ui
                    .add_enabled_ui(idle, |ui| widgets::button(ui, Some("wrench"), "Fájlok ellenőrzése és javítása", Btn::Secondary))
                    .inner
                    .clicked()
                {
                    self.start_instance(ui.ctx(), true, inst.custom.clone());
                }
                if widgets::button(ui, Some("compass"), "Tartalom böngészése", Btn::Secondary).clicked() {
                    self.browse.dirty = true;
                    self.go(Page::Browse);
                }
                if widgets::button(ui, Some("terminal"), "Játéknapló", Btn::Secondary).clicked() {
                    self.instance_ui.tab = Tab::Log;
                }
                if widgets::button(ui, Some("chart-column"), "Statisztika", Btn::Secondary).clicked() {
                    self.go(Page::Stats);
                }
            });
        });
        if inst.builtin {
            ui.add_space(14.0);
            self.client_card(ui);
        }
    }

    /// A beépített Lunarya kliens bemutatása (nem kapcsolható ki).
    fn client_card(&self, ui: &mut Ui) {
        let t = p();
        widgets::card(ui, |ui| {
            ui.horizontal(|ui| {
                let (r, _) = ui.allocate_exact_size(Vec2::splat(64.0), Sense::hover());
                ui.painter().rect_filled(r, t.r(14.0), t.accent_soft(30));
                ui.painter().image(
                    self.logo.id(),
                    r.shrink(6.0),
                    Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                    Color32::WHITE,
                );
                ui.add_space(6.0);
                ui.vertical(|ui| {
                    ui.horizontal(|ui| {
                        ui.label(RichText::new("Lunarya kliens").font(theme::font_bold(16.0)).color(t.text));
                        widgets::badge(ui, "BEÉPÍTETT", t.accent);
                    });
                    ui.add(
                        egui::Label::new(
                            RichText::new(
                                "Saját főmenü, Lunarya betöltőképernyő és modulok: FPS, CPS, billentyűk, koordináták, ping, \
                                 páncél, hatások, nagyítás, teljes fényerő és még több – szabadon elrendezhető HUD-dal. \
                                 A játékban a Jobb Shift nyitja a modulmenüt.",
                            )
                            .size(13.0)
                            .color(t.text2),
                        )
                        .wrap(),
                    );
                });
            });
        });
    }

    fn inst_mods(&mut self, ui: &mut Ui, inst: &InstanceCard) {
        let t = p();
        if inst.builtin {
            self.client_card(ui);
            ui.add_space(16.0);
            let mods = self.branding.mods.clone();
            let installed = self.install_info.clone();
            let available = |slug: &str| installed.as_ref().is_none_or(|st| st.mods.iter().any(|f| f.slug == slug));
            let active = mods
                .iter()
                .filter(|m| (m.required || !self.settings.disabled_mods.contains(&m.slug)) && available(&m.slug))
                .count();
            ui.horizontal(|ui| {
                widgets::section_title(ui, "Teljesítmény modok");
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.label(RichText::new(format!("{active} / {} aktív", mods.len())).size(13.0).color(t.text2));
                });
            });
            ui.label(
                RichText::new("A launcher mindig a játékverzióhoz illő legfrissebb kiadást tölti le a Modrinthről.")
                    .size(13.0)
                    .color(t.text2),
            );
            ui.add_space(6.0);
            let gap = 12.0;
            let w = ui.available_width();
            let card_w = ((w - gap) / 2.0).floor();
            for pair in mods.chunks(2) {
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = gap;
                    for m in pair {
                        let enabled = m.required || !self.settings.disabled_mods.contains(&m.slug);
                        let (badge, color, hint) = if m.required {
                            ("KÖTELEZŐ", t.accent, "A kliens működéséhez szükséges".to_string())
                        } else if !enabled {
                            ("KI", t.faint, "A következő indításkor nem töltődik be".to_string())
                        } else if !available(&m.slug) {
                            (
                                "NEM ELÉRHETŐ",
                                t.warn,
                                format!(
                                    "Még nincs kiadása a Minecraft {} verzióhoz – amint lesz, a launcher letölti",
                                    installed.as_ref().map(|s| s.mc_version.as_str()).unwrap_or("")
                                ),
                            )
                        } else {
                            ("AKTÍV", t.ok, "Telepítve és bekapcsolva".to_string())
                        };
                        let (rect, resp) = ui.allocate_exact_size(Vec2::new(card_w, 78.0), Sense::hover());
                        let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
                        let painter = ui.painter();
                        widgets::card_bg(painter, rect, hov, false);
                        let name = painter.text(
                            Pos2::new(rect.left() + 16.0, rect.top() + 22.0),
                            Align2::LEFT_CENTER,
                            &m.name,
                            theme::font_bold(14.5),
                            if enabled { t.text } else { t.text2 },
                        );
                        let b = widgets::badge_at(painter, Pos2::new(name.right() + 8.0, name.center().y), badge, color);
                        widgets::wrapped_text(
                            painter,
                            Pos2::new(rect.left() + 16.0, rect.top() + 38.0),
                            &m.info,
                            theme::font(12.5),
                            t.text2,
                            rect.width() - 16.0 - 70.0,
                            2,
                        );
                        ui.interact(b, ui.id().with(("badge", &m.slug)), Sense::hover()).on_hover_text(hint);
                        let tr = Rect::from_center_size(Pos2::new(rect.right() - 36.0, rect.center().y), Vec2::new(40.0, 22.0));
                        let mut on = enabled;
                        let mut cell = ui.new_child(UiBuilder::new().max_rect(tr));
                        if widgets::toggle(&mut cell, &mut on, !m.required).changed() {
                            self.settings.disabled_mods.retain(|s| s != &m.slug);
                            if !on {
                                self.settings.disabled_mods.push(m.slug.clone());
                            }
                        }
                    }
                });
                ui.add_space(4.0);
            }
            ui.add_space(14.0);
        }
        if inst.vanilla() {
            widgets::card(ui, |ui| {
                ui.horizontal(|ui| {
                    icons::show(ui, "info", 20.0, t.accent);
                    ui.vertical(|ui| {
                        ui.label(RichText::new("Vanilla példány").font(theme::font_bold(15.0)).color(t.text));
                        ui.label(
                            RichText::new("Modokhoz mod-betöltő kell. Átállíthatod Fabricre: a világaid és beállításaid megmaradnak.")
                                .size(13.0)
                                .color(t.text2),
                        );
                    });
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if widgets::button(ui, Some("layers"), "Átállás Fabricre", Btn::Primary).clicked() {
                            if let Some(mut c) = inst.custom.clone() {
                                c.loader = Loader::Fabric;
                                c.loader_version = None;
                                let _ = std::fs::create_dir_all(c.dir().join("mods"));
                                match c.save() {
                                    Ok(()) => self.notify(crate::notifications::Kind::Success, "Átállítva Fabricre", "A következő indításkor letöltődik a Fabric Loader."),
                                    Err(e) => self.notify(crate::notifications::Kind::Error, "Nem sikerült", format!("{e:#}")),
                                }
                                self.instance_ui.reload(self.install_info.as_ref().map(|s| s.mc_version.as_str()));
                            }
                        }
                    });
                });
            });
            return;
        }
        self.file_list(ui, inst, Tab::Mods, if inst.builtin { "Saját modok" } else { "Modok" });
    }

    fn inst_files(&mut self, ui: &mut Ui, inst: &InstanceCard) {
        let tab = self.instance_ui.tab;
        let title = match tab {
            Tab::ResourcePacks => "Textúracsomagok",
            Tab::Shaders => "Shaderek",
            _ => "Világok",
        };
        self.file_list(ui, inst, tab, title);
    }

    /// Fájllista kereséssel, be/ki kapcsolással és törléssel.
    fn file_list(&mut self, ui: &mut Ui, inst: &InstanceCard, tab: Tab, title: &str) {
        let t = p();
        let files = self.content(inst, tab);
        let builtin_mods = inst.builtin && tab == Tab::Mods;
        let shown: Vec<&ContentFile> = files.iter().filter(|f| !(builtin_mods && f.managed)).collect();
        ui.horizontal(|ui| {
            widgets::section_title(ui, title);
            ui.label(RichText::new(shown.len().to_string()).size(13.0).color(t.faint));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.spacing_mut().item_spacing.x = 8.0;
                if widgets::icon_button(ui, "refresh-cw", 34.0, false, 0).on_hover_text("Frissítés").clicked() {
                    self.instance_ui.invalidate();
                }
                if widgets::icon_button(ui, "folder-open", 34.0, false, 0).on_hover_text("Mappa megnyitása").clicked() {
                    open_folder(&inst.dir.join(tab.folder().unwrap_or("")));
                }
                if tab != Tab::Worlds && widgets::button(ui, Some("plus"), "Hozzáadás", Btn::Primary).clicked() {
                    self.browse.kind = match tab {
                        Tab::ResourcePacks => crate::game::modrinth::ContentKind::ResourcePack,
                        Tab::Shaders => crate::game::modrinth::ContentKind::Shader,
                        _ => crate::game::modrinth::ContentKind::Mod,
                    };
                    self.browse.dirty = true;
                    self.go(Page::Browse);
                }
                widgets::search_field(ui, &mut self.instance_ui.content_query, "Keresés…", 220.0);
            });
        });
        ui.add_space(8.0);
        let q = self.instance_ui.content_query.trim().to_lowercase();
        let shown: Vec<ContentFile> = shown.into_iter().filter(|f| q.is_empty() || f.name.to_lowercase().contains(&q)).cloned().collect();
        if shown.is_empty() {
            let (icon, msg) = match tab {
                Tab::Mods => ("puzzle", "Még nincs saját modod. A Böngészés fülön a Modrinthről telepíthetsz."),
                Tab::ResourcePacks => ("image", "Még nincs textúracsomagod."),
                Tab::Shaders => ("sun-moon", "Még nincs shadered. A shaderekhez az Iris modot is telepítsd."),
                _ => ("globe", "Még nincs egyjátékos világod."),
            };
            widgets::card(ui, |ui| widgets::empty_state(ui, icon, "Üres", msg));
            return;
        }
        let mut action: Option<(ContentFile, bool)> = None; // (fájl, törlés?)
        widgets::card_frame().inner_margin(Margin::same(6)).show(ui, |ui| {
            ui.set_width(ui.available_width());
            for (i, f) in shown.iter().enumerate() {
                if i > 0 {
                    widgets::divider(ui);
                }
                let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 52.0), Sense::hover());
                let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
                if hov > 0.0 {
                    ui.painter().rect_filled(rect, t.r(10.0), t.veil((8.0 * hov) as u8));
                }
                let icon = match tab {
                    Tab::Mods => "puzzle",
                    Tab::ResourcePacks => "image",
                    Tab::Shaders => "sun-moon",
                    _ => "globe",
                };
                let ib = Rect::from_center_size(Pos2::new(rect.left() + 28.0, rect.center().y), Vec2::splat(34.0));
                ui.painter().rect_filled(ib, t.r(9.0), t.control);
                icons::paint(ui.painter(), icon, ib.center(), 16.0, if f.enabled { t.accent } else { t.faint });
                let name_col = if f.enabled { t.text } else { t.faint };
                ui.painter().text(
                    Pos2::new(rect.left() + 56.0, rect.center().y - 8.0),
                    Align2::LEFT_CENTER,
                    display_name(&f.name),
                    theme::font_medium(14.0),
                    name_col,
                );
                let sub = if tab == Tab::Worlds {
                    format!("Utoljára: {}", crate::notifications::ago(f.modified))
                } else if f.size > 0 {
                    crate::util::human_bytes(f.size)
                } else {
                    "Mappa".to_string()
                };
                ui.painter().text(Pos2::new(rect.left() + 56.0, rect.center().y + 10.0), Align2::LEFT_CENTER, sub, theme::font(12.0), t.faint);
                let ctrl = Rect::from_min_max(Pos2::new(rect.right() - 150.0, rect.top()), Pos2::new(rect.right() - 10.0, rect.bottom()));
                let mut c = ui.new_child(UiBuilder::new().max_rect(ctrl).layout(Layout::right_to_left(Align::Center)));
                c.spacing_mut().item_spacing.x = 6.0;
                if widgets::icon_button(&mut c, "trash-2", 32.0, false, 0).on_hover_text("Törlés").clicked() {
                    action = Some((f.clone(), true));
                }
                if tab == Tab::Worlds {
                    if widgets::icon_button(&mut c, "folder-open", 32.0, false, 0).on_hover_text("Megnyitás").clicked() {
                        open_folder(&f.path);
                    }
                } else if !f.path.is_dir() || tab != Tab::Mods {
                    let mut on = f.enabled;
                    if widgets::toggle(&mut c, &mut on, !f.path.is_dir()).changed() {
                        action = Some((f.clone(), false));
                    }
                }
            }
        });
        match action {
            Some((f, true)) => {
                if f.path.is_dir() {
                    open_folder(&f.path);
                    self.toast("A mappát a Fájlkezelőben törölheted");
                } else {
                    self.modal = Some(Modal::Confirm {
                        title: "Biztosan törlöd?".into(),
                        body: format!("„{}” véglegesen törlődik a példány mappájából.", f.name),
                        action: Confirmed::DeleteFile(f.path.clone()),
                    });
                }
            }
            Some((f, false)) => {
                if let Err(e) = toggle_file(&f) {
                    self.notify(crate::notifications::Kind::Error, "Nem sikerült átnevezni", e.to_string());
                }
                self.instance_ui.invalidate();
            }
            None => {}
        }
    }

    fn inst_screenshots(&mut self, ui: &mut Ui, inst: &InstanceCard) {
        let t = p();
        let files = self.content(inst, Tab::Screenshots);
        ui.horizontal(|ui| {
            widgets::section_title(ui, "Képernyőképek");
            ui.label(RichText::new(files.len().to_string()).size(13.0).color(t.faint));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if widgets::icon_button(ui, "folder-open", 34.0, false, 0).on_hover_text("Mappa megnyitása").clicked() {
                    open_folder(&inst.dir.join("screenshots"));
                }
                if widgets::icon_button(ui, "refresh-cw", 34.0, false, 0).on_hover_text("Frissítés").clicked() {
                    self.instance_ui.invalidate();
                }
            });
        });
        ui.add_space(8.0);
        if files.is_empty() {
            widgets::card(ui, |ui| {
                widgets::empty_state(ui, "camera", "Még nincs képernyőképed", "A játékban az F2 billentyűvel készíthetsz.")
            });
            return;
        }
        let w = ui.available_width();
        let tile = Vec2::new(232.0, 130.0);
        let cols = ((w + 12.0) / (tile.x + 12.0)).floor().max(1.0) as usize;
        for row in files.iter().take(120).collect::<Vec<_>>().chunks(cols) {
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 12.0;
                for f in row {
                    let (rect, resp) = ui.allocate_exact_size(tile, Sense::click());
                    let hov = ui.ctx().animate_bool_responsive(resp.id, resp.hovered());
                    let tex = if ui.is_rect_visible(rect) { self.local_image(ui.ctx(), &f.path) } else { None };
                    match tex {
                        Some(tex) => {
                            let ts = tex.size_vec2();
                            let a = ts.x / ts.y.max(1.0);
                            let ra = rect.width() / rect.height();
                            let uv = if a > ra {
                                Rect::from_center_size(Pos2::new(0.5, 0.5), Vec2::new(ra / a, 1.0))
                            } else {
                                Rect::from_center_size(Pos2::new(0.5, 0.5), Vec2::new(1.0, a / ra))
                            };
                            egui::Image::new((tex.id(), rect.size())).uv(uv).corner_radius(t.r(12.0)).paint_at(ui, rect);
                        }
                        None => {
                            ui.painter().rect_filled(rect, t.r(12.0), t.control);
                            icons::paint(ui.painter(), "image", rect.center(), 22.0, t.faint);
                        }
                    }
                    if hov > 0.0 {
                        ui.painter().rect_stroke(rect, t.r(12.0), Stroke::new(2.0_f32, t.accent.gamma_multiply(hov)), StrokeKind::Inside);
                    }
                    if resp.on_hover_text(&f.name).on_hover_cursor(CursorIcon::PointingHand).clicked() {
                        let _ = open::that_detached(&f.path);
                    }
                }
            });
            ui.add_space(4.0);
        }
    }

    /// Helyi kép (képernyőkép) kicsinyítve, háttérben betöltve.
    fn local_image(&mut self, ctx: &egui::Context, path: &Path) -> Option<egui::TextureHandle> {
        let key = format!("file:{}", path.display());
        match self.images.get(&key) {
            Some(super::Img::Ready(t)) => return Some(t.clone()),
            Some(_) => return None,
            None => {}
        }
        self.images.insert(key.clone(), super::Img::Loading);
        let (tx, ctx, path) = (self.tx.clone(), ctx.clone(), path.to_path_buf());
        self.rt.spawn_blocking(move || {
            let img = std::fs::read(&path).ok().and_then(|b| super::decode_thumb(&b, 360));
            let _ = tx.send(super::UiEvent::Image { key, img });
            ctx.request_repaint();
        });
        None
    }

    fn inst_log(&mut self, ui: &mut Ui) {
        let t = p();
        let fresh = self.instance_ui.log_read.is_some_and(|r| r.elapsed() < Duration::from_millis(900));
        if !fresh {
            self.instance_ui.log_read = Some(Instant::now());
            self.instance_ui.log_text = read_tail(&launch::output_log(), 96 * 1024);
        }
        ui.ctx().request_repaint_after(Duration::from_secs(1));
        ui.horizontal(|ui| {
            widgets::section_title(ui, "Játéknapló");
            let live = matches!(self.phase, Phase::Running | Phase::Working { .. });
            if live {
                widgets::badge(ui, "ÉLŐ", t.ok);
            }
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.spacing_mut().item_spacing.x = 8.0;
                if widgets::button(ui, Some("folder-open"), "Naplók mappa", Btn::Secondary).clicked() {
                    open_folder(&paths::get().logs);
                }
                if widgets::button(ui, Some("copy"), "Másolás", Btn::Secondary).clicked() {
                    ui.ctx().copy_text(self.instance_ui.log_text.clone());
                    self.toast("A napló a vágólapra került");
                }
            });
        });
        ui.add_space(8.0);
        egui::Frame::new()
            .fill(mix(t.bg, Color32::BLACK, if t.dark { 0.25 } else { 0.03 }))
            .stroke(Stroke::new(1.0_f32, t.border))
            .corner_radius(t.r(12.0))
            .inner_margin(Margin::same(14))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());
                ScrollArea::vertical().max_height(ui.available_height().max(360.0) - 30.0).stick_to_bottom(true).show(ui, |ui| {
                    if self.instance_ui.log_text.is_empty() {
                        ui.label(RichText::new("A napló üres. Indítsd el a játékot, és itt élőben látod a kimenetét.").color(t.faint));
                    } else {
                        for line in self.instance_ui.log_text.lines() {
                            let color = if line.contains("/ERROR") || line.contains("Exception") || line.contains("[ERROR") {
                                t.err
                            } else if line.contains("/WARN") || line.contains("[WARN") {
                                t.warn
                            } else {
                                t.text2
                            };
                            ui.add(egui::Label::new(RichText::new(line).monospace().size(11.5).color(color)).wrap());
                        }
                    }
                });
            });
    }

    fn inst_settings(&mut self, ui: &mut Ui, inst: &InstanceCard) {
        let t = p();
        if let Some(c) = inst.custom.clone() {
            self.custom_settings(ui, c);
            return;
        }
        widgets::card(ui, |ui| {
            widgets::section_title(ui, "Példány");
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                ui.label(RichText::new("Név").color(t.text2));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.label(RichText::new(&inst.name).font(theme::font_medium(14.0)).color(t.text));
                });
            });
            ui.horizontal(|ui| {
                ui.label(RichText::new("Játékmappa").color(t.text2));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if widgets::button(ui, Some("folder-open"), "Megnyitás", Btn::Secondary).clicked() {
                        open_folder(&inst.dir);
                    }
                    ui.add(egui::Label::new(RichText::new(inst.dir.display().to_string()).size(12.5).color(t.faint)).truncate());
                });
            });
        });
        ui.add_space(12.0);
        if inst.builtin {
            widgets::card(ui, |ui| {
                widgets::section_title(ui, "Indítás");
                ui.add_space(4.0);
                ui.horizontal(|ui| {
                    ui.vertical(|ui| {
                        ui.label(RichText::new("Automatikus csatlakozás").font(theme::font_medium(14.0)).color(t.text));
                        ui.label(
                            RichText::new(format!("Indítás után rögtön belép ide: {}", self.branding.server.display_address()))
                                .size(12.5)
                                .color(t.text2),
                        );
                    });
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        widgets::toggle(ui, &mut self.settings.auto_join, true);
                    });
                });
                ui.add_space(8.0);
                ui.horizontal(|ui| {
                    if widgets::button(ui, Some("memory-stick"), "Memória és Java beállítása", Btn::Secondary).clicked() {
                        self.settings_ui.section = super::settings_ui::Section::Minecraft;
                        self.go(Page::Settings);
                    }
                    let idle = matches!(self.phase, Phase::Idle);
                    if ui
                        .add_enabled_ui(idle, |ui| widgets::button(ui, Some("wrench"), "Fájlok ellenőrzése és javítása", Btn::Secondary))
                        .inner
                        .clicked()
                    {
                        self.start(ui.ctx(), true);
                    }
                });
            });
        }
        let _ = rgba;
    }
}

impl LauncherApp {
    /// Saját példány beállításai: név, memória, betöltő, másolat, törlés.
    fn custom_settings(&mut self, ui: &mut Ui, c: Instance) {
        let t = p();
        let reload = |app: &mut LauncherApp| app.instance_ui.reload(app.install_info.as_ref().map(|s| s.mc_version.as_str()));
        let row = |ui: &mut Ui, title: &str, sub: &str, add: &mut dyn FnMut(&mut Ui)| {
            ui.horizontal(|ui| {
                ui.set_min_height(44.0);
                ui.vertical(|ui| {
                    ui.spacing_mut().item_spacing.y = 2.0;
                    ui.label(RichText::new(title).font(theme::font_medium(14.0)).color(t.text));
                    if !sub.is_empty() {
                        ui.label(RichText::new(sub).size(12.5).color(t.text2));
                    }
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| add(ui));
            });
        };
        if self.instance_ui.rename.as_ref().is_none_or(|(id, _)| id != &c.id) {
            self.instance_ui.rename = Some((c.id.clone(), c.name.clone()));
        }
        widgets::card(ui, |ui| {
            widgets::section_title(ui, "Példány");
            ui.add_space(4.0);
            let mut save_name = None;
            row(ui, "Név", "A listában és a kezdőlapon ez látszik.", &mut |ui| {
                let Some((_, text)) = self.instance_ui.rename.as_mut() else { return };
                let changed = text.trim() != c.name && !text.trim().is_empty();
                if ui.add_enabled_ui(changed, |ui| widgets::button(ui, Some("check"), "Mentés", Btn::Primary)).inner.clicked() {
                    save_name = Some(text.trim().to_string());
                }
                widgets::text_field(ui, text, "Név", 240.0);
            });
            if let Some(name) = save_name {
                let mut c2 = c.clone();
                c2.name = name;
                if c2.save().is_ok() {
                    self.toast("Átnevezve");
                }
                reload(self);
            }
            widgets::divider(ui);
            row(ui, "Játékmappa", &c.dir().display().to_string(), &mut |ui| {
                if widgets::button(ui, Some("folder-open"), "Megnyitás", Btn::Secondary).clicked() {
                    open_folder(&c.dir());
                }
            });
        });
        ui.add_space(12.0);
        widgets::card(ui, |ui| {
            widgets::section_title(ui, "Indítás");
            ui.add_space(4.0);
            let mut custom_mem = c.memory_mb.is_some();
            let mut mem = c.memory_mb.unwrap_or(self.settings.effective_memory_mb());
            let mut changed = false;
            row(
                ui,
                "Saját memória",
                &format!("Kikapcsolva a launcher beállítását használja ({} MB).", self.settings.effective_memory_mb()),
                &mut |ui| {
                    if widgets::toggle(ui, &mut custom_mem, true).changed() {
                        changed = true;
                    }
                },
            );
            if custom_mem {
                ui.horizontal(|ui| {
                    let max = (crate::settings::total_memory_mb().saturating_sub(1024) as u32).max(2048);
                    let r = ui.add(
                        egui::Slider::new(&mut mem, 1024..=max)
                            .step_by(512.0)
                            .suffix(" MB"),
                    );
                    if r.drag_stopped() || (r.changed() && !r.dragged()) {
                        changed = true;
                    }
                });
            }
            if changed {
                let mut c2 = c.clone();
                c2.memory_mb = custom_mem.then_some(mem);
                let _ = c2.save();
                reload(self);
            }
            if c.loader == Loader::Fabric {
                widgets::divider(ui);
                let sub = match &c.loader_version {
                    Some(v) => format!("Rögzítve: {v}"),
                    None => "Az első indításkor a legfrissebb stabil kiadás töltődik le.".into(),
                };
                let mut refresh = false;
                row(ui, "Fabric Loader", &sub, &mut |ui| {
                    if c.loader_version.is_some() && widgets::button(ui, Some("refresh-cw"), "Frissítés a legújabbra", Btn::Secondary).clicked() {
                        refresh = true;
                    }
                });
                if refresh {
                    let mut c2 = c.clone();
                    c2.loader_version = None;
                    let _ = c2.save();
                    self.toast("A következő indításkor a legújabb Fabric Loader töltődik le");
                    reload(self);
                }
            }
        });
        ui.add_space(12.0);
        widgets::card(ui, |ui| {
            widgets::section_title(ui, "Műveletek");
            ui.add_space(4.0);
            let idle = matches!(self.phase, Phase::Idle);
            row(ui, "Fájlok ellenőrzése", "A játékfájlok újraellenőrzése és a hiányzók letöltése.", &mut |ui| {
                if ui.add_enabled_ui(idle, |ui| widgets::button(ui, Some("wrench"), "Javítás", Btn::Secondary)).inner.clicked() {
                    self.start_instance(ui.ctx(), true, Some(c.clone()));
                }
            });
            widgets::divider(ui);
            row(ui, "Másolat készítése", "Az egész példány – világok, modok, beállítások – új példányként.", &mut |ui| {
                if widgets::button(ui, Some("copy"), "Másolat", Btn::Secondary).clicked() {
                    match instances::duplicate(&c.id) {
                        Ok(n) => {
                            self.notify(crate::notifications::Kind::Success, "Másolat kész", n.name.clone());
                            self.open_instance(&n.id);
                        }
                        Err(e) => self.notify(crate::notifications::Kind::Error, "A másolás nem sikerült", format!("{e:#}")),
                    }
                }
            });
            widgets::divider(ui);
            row(ui, "Példány törlése", "A mappa minden tartalmával (világok is) véglegesen törlődik.", &mut |ui| {
                let running = !idle && self.running_instance.as_deref() == Some(c.id.as_str());
                if ui.add_enabled_ui(!running, |ui| widgets::button(ui, Some("trash-2"), "Törlés", Btn::Danger)).inner.clicked() {
                    self.modal = Some(Modal::Confirm {
                        title: format!("Törlöd: {}?", c.name),
                        body: "A példány mappája minden tartalmával – a világokkal együtt – véglegesen törlődik. Ez nem vonható vissza.".into(),
                        action: Confirmed::DeleteInstance(c.id.clone()),
                    });
                }
            });
        });
    }
}

/// A napló utolsó `max` bájtja (UTF-8 határon kezdve).
fn read_tail(path: &Path, max: u64) -> String {
    use std::io::{Read, Seek, SeekFrom};
    let Ok(mut f) = std::fs::File::open(path) else { return String::new() };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let start = len.saturating_sub(max);
    let _ = f.seek(SeekFrom::Start(start));
    let mut buf = Vec::new();
    let _ = f.read_to_end(&mut buf);
    let text = String::from_utf8_lossy(&buf).into_owned();
    if start > 0 {
        text.split_once('\n').map(|(_, rest)| rest.to_string()).unwrap_or(text)
    } else {
        text
    }
}

/// Saját példány borítója: a névből számolt színátmenet és a kezdőbetű.
pub fn paint_cover(painter: &egui::Painter, rect: Rect, name: &str) {
    let t = p();
    let hash = name.bytes().fold(7u32, |h, b| h.wrapping_mul(31).wrapping_add(b as u32));
    let hues = [
        (Color32::from_rgb(88, 70, 220), Color32::from_rgb(40, 24, 96)),
        (Color32::from_rgb(30, 120, 200), Color32::from_rgb(16, 40, 90)),
        (Color32::from_rgb(20, 150, 120), Color32::from_rgb(10, 56, 60)),
        (Color32::from_rgb(200, 90, 60), Color32::from_rgb(80, 28, 40)),
        (Color32::from_rgb(180, 60, 160), Color32::from_rgb(60, 20, 70)),
    ];
    let (a, b) = hues[(hash % hues.len() as u32) as usize];
    let r = t.r(10.0);
    painter.rect_filled(rect, r, b);
    // Fény a bal felső sarokból (a lekerekítésen belülre vágva)
    let inner = painter.with_clip_rect(rect.shrink(t.rf(10.0) * 0.3 + 1.0).intersect(painter.clip_rect()));
    super::theme::radial_glow(&inner, rect.left_top() + Vec2::new(rect.width() * 0.25, rect.height() * 0.2), rect.width() * 0.8, a.gamma_multiply(0.9));
    let initial: String = name.chars().next().map(|c| c.to_uppercase().collect()).unwrap_or_default();
    painter.text(rect.center(), Align2::CENTER_CENTER, initial, theme::font_display(rect.height() * 0.42), rgba(255, 255, 255, 220));
}

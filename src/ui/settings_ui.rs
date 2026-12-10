//! Beállítások: bal oldali menü, keresés minden beállításban, és a szakaszok
//! (Általános, Java, Tárhely, Megjelenés, Minecraft, Fiók, Fejlesztőknek, Változások, Névjegy).

use super::theme::{self, mix, p};
use super::widgets::{self, Btn};
use super::{icons, open_folder, Confirmed, LauncherApp, Modal, UiEvent};
use crate::center;
use crate::paths;
use crate::settings::{self, AfterLaunch, Corners, CustomTheme, FontChoice, GcMode, ThemeMode, UiStyle};
use crate::util::human_bytes;
use eframe::egui::{
    self, Align, Color32, Layout, Margin, Pos2, Rect, RichText, ScrollArea, Sense, Stroke, Ui,
    UiBuilder, Vec2,
};
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub enum Section {
    #[default]
    General,
    Java,
    Storage,
    Appearance,
    Minecraft,
    Account,
    Developer,
    Changelog,
    About,
}

impl Section {
    const GROUPS: [(&'static str, &'static [(Section, &'static str, &'static str)]); 3] = [
        (
            "Launcher",
            &[
                (Section::General, "sliders-horizontal", "Általános"),
                (Section::Java, "coffee", "Java"),
                (Section::Storage, "hard-drive", "Tárhely"),
                (Section::Appearance, "palette", "Megjelenés"),
            ],
        ),
        (
            "Játék",
            &[
                (Section::Minecraft, "gamepad-2", "Minecraft"),
                (Section::Account, "circle-user-round", "Fiók"),
            ],
        ),
        (
            "Névjegy",
            &[
                (Section::Developer, "code", "Fejlesztőknek"),
                (Section::Changelog, "history", "Változások"),
                (Section::About, "info", "Névjegy"),
            ],
        ),
    ];

    fn all() -> impl Iterator<Item = (Section, &'static str, &'static str)> {
        Self::GROUPS.iter().flat_map(|(_, items)| items.iter().copied())
    }

    fn title(self) -> &'static str {
        Self::all().find(|(s, _, _)| *s == self).map(|(_, _, l)| l).unwrap_or("")
    }

    pub fn from_name(s: &str) -> Section {
        match s {
            "java" => Section::Java,
            "storage" => Section::Storage,
            "appearance" => Section::Appearance,
            "minecraft" => Section::Minecraft,
            "account" => Section::Account,
            "developer" => Section::Developer,
            "changelog" => Section::Changelog,
            "about" => Section::About,
            _ => Section::General,
        }
    }
}

/// A Tárhely szakasz egy sora.
#[derive(Clone, Debug)]
pub struct StorageItem {
    pub label: &'static str,
    pub icon: &'static str,
    pub path: PathBuf,
    pub bytes: u64,
}

/// Egy telepített (a launcher által kezelt) Java futtatókörnyezet.
#[derive(Clone, Debug)]
pub struct JavaRuntime {
    pub component: String,
    pub version: String,
    pub dir: PathBuf,
}

#[derive(Default)]
pub struct State {
    pub section: Section,
    pub query: String,
    pub storage: Option<Vec<StorageItem>>,
    pub storage_busy: bool,
    pub java: Option<Vec<JavaRuntime>>,
}

/// A beállítássorok rajzolója; keresés közben csak az illeszkedő sorok látszanak,
/// mindegyik felett a szakasz nevével.
struct Rows {
    query: String,
    section: Option<&'static str>,
    shown: usize,
}

impl Rows {
    fn searching(&self) -> bool {
        !self.query.is_empty()
    }

    fn row(&mut self, ui: &mut Ui, icon: &str, title: &str, sub: &str, control: impl FnOnce(&mut Ui)) {
        if self.searching() {
            let hay = format!("{title} {sub}").to_lowercase();
            if !self.query.split_whitespace().all(|w| hay.contains(w)) {
                return;
            }
            if let Some(s) = self.section.take() {
                if self.shown > 0 {
                    ui.add_space(8.0);
                }
                widgets::caption(ui, s);
            }
        }
        self.shown += 1;
        setting_row(ui, icon, title, sub, control);
    }
}

/// Beállítás-sor egy kártyában: ikon, cím, leírás, jobbra a vezérlő.
fn setting_row(ui: &mut Ui, icon: &str, title: &str, sub: &str, control: impl FnOnce(&mut Ui)) {
    let t = p();
    egui::Frame::new()
        .fill(t.card)
        .stroke(Stroke::new(1.0_f32, t.border))
        .corner_radius(t.r(12.0))
        .inner_margin(Margin::symmetric(14, 10))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal(|ui| {
                ui.set_min_height(44.0);
                let (r, _) = ui.allocate_exact_size(Vec2::splat(36.0), Sense::hover());
                ui.painter().rect_filled(r, t.r(9.0), t.control);
                icons::paint(ui.painter(), icon, r.center(), 17.0, t.text2);
                ui.add_space(4.0);
                let w = (ui.available_width() * 0.5).clamp(200.0, 420.0);
                ui.vertical(|ui| {
                    ui.set_width(w);
                    ui.spacing_mut().item_spacing.y = 1.0;
                    ui.label(RichText::new(title).font(theme::font_medium(14.0)).color(t.text));
                    if !sub.is_empty() {
                        ui.add(egui::Label::new(RichText::new(sub).size(12.5).color(t.text2)).wrap());
                    }
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.spacing_mut().item_spacing.x = 8.0;
                    control(ui)
                });
            });
        });
    ui.add_space(6.0);
}

const CHANGELOG: &[(&str, &[&str])] = &[(
    "Nagy launcher-frissítés",
    &[
        "Teljesen új kinézet: felső sáv fülekkel, hős-képes kezdőlap, Inter és Sora betűk, Lucide ikonok.",
        "Témák: sötét, világos vagy a rendszerét követő; kiemelőszín, sarkok, betűtípus, saját téma-szerkesztő.",
        "Fiókmenü gyorsbeállításokkal, értesítések a harang alatt, közösségi panel a Központ barátlistájával.",
        "Statisztika: összes játékidő, játékmenetek, sorozatok és napi diagram.",
        "Példány-oldal: modok, textúrák, shaderek, világok, képernyőképek, élő napló.",
        "Böngészés: modok, textúracsomagok, shaderek, adatcsomagok és modcsomagok a Modrinthről.",
        "Gardrób: a skined és köpenyed előnézete, kezelés a Központban.",
        "Beállítások almenükkel és kereséssel; Java- és tárhelykezelő.",
    ],
)];

impl LauncherApp {
    pub(super) fn settings_page(&mut self, ui: &mut Ui) {
        let t = p();
        let full = ui.max_rect().shrink2(Vec2::new(28.0, 22.0));
        let side = Rect::from_min_size(full.min, Vec2::new(236.0, full.height()));
        let main = Rect::from_min_max(Pos2::new(side.right() + 24.0, full.top()), full.max);

        // Bal oldali menü
        let mut s = ui.new_child(UiBuilder::new().max_rect(side).layout(Layout::top_down(Align::Min)));
        egui::Frame::new()
            .fill(t.surface)
            .stroke(Stroke::new(1.0_f32, t.border))
            .corner_radius(t.r(14.0))
            .inner_margin(Margin::same(10))
            .show(&mut s, |ui| {
                ui.set_width(side.width() - 20.0);
                ui.set_min_height(side.height() - 20.0);
                ui.spacing_mut().item_spacing.y = 2.0;
                for (group, items) in Section::GROUPS {
                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        ui.add_space(8.0);
                        widgets::caption(ui, group);
                    });
                    ui.add_space(2.0);
                    for (sec, icon, label) in items.iter().copied() {
                        let selected = self.settings_ui.query.is_empty() && self.settings_ui.section == sec;
                        if widgets::side_item(ui, icon, label, selected).clicked() {
                            self.settings_ui.section = sec;
                            self.settings_ui.query.clear();
                        }
                    }
                }
                ui.with_layout(Layout::bottom_up(Align::Min), |ui| {
                    ui.spacing_mut().item_spacing.y = 1.0;
                    let info = system_info();
                    for line in info.iter().rev() {
                        ui.horizontal(|ui| {
                            ui.add_space(8.0);
                            ui.add(egui::Label::new(RichText::new(line).size(11.5).color(t.faint)).truncate());
                        });
                    }
                });
            });

        // Tartalom
        let mut m = ui.new_child(UiBuilder::new().max_rect(main).layout(Layout::top_down(Align::Min)));
        m.horizontal(|ui| {
            let title = if self.settings_ui.query.is_empty() { self.settings_ui.section.title() } else { "Keresés" };
            ui.label(RichText::new(title).font(theme::font_display(24.0)).color(t.text));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                widgets::search_field(ui, &mut self.settings_ui.query, "Beállítások keresése…", 280.0);
            });
        });
        m.add_space(14.0);
        ScrollArea::vertical().auto_shrink([false; 2]).id_salt("settings-scroll").show(&mut m, |ui| {
            ui.set_max_width(900.0);
            let query = self.settings_ui.query.trim().to_lowercase();
            if query.is_empty() {
                let mut rows = Rows { query, section: None, shown: 0 };
                self.section(ui, self.settings_ui.section, &mut rows);
            } else {
                let mut shown = 0;
                for (sec, _, label) in Section::all() {
                    let mut rows = Rows { query: query.clone(), section: Some(label), shown };
                    self.section(ui, sec, &mut rows);
                    shown = rows.shown;
                }
                if shown == 0 {
                    widgets::empty_state(ui, "search", "Nincs találat", "Próbálj másik kifejezést.");
                }
            }
            ui.add_space(24.0);
        });
    }

    fn section(&mut self, ui: &mut Ui, sec: Section, rows: &mut Rows) {
        match sec {
            Section::General => self.sec_general(ui, rows),
            Section::Java => self.sec_java(ui, rows),
            Section::Storage => self.sec_storage(ui, rows),
            Section::Appearance => self.sec_appearance(ui, rows),
            Section::Minecraft => self.sec_minecraft(ui, rows),
            Section::Account => self.sec_account(ui, rows),
            Section::Developer => self.sec_developer(ui, rows),
            Section::Changelog => {
                if !rows.searching() {
                    changelog(ui);
                }
            }
            Section::About => self.sec_about(ui, rows),
        }
    }

    fn sec_general(&mut self, ui: &mut Ui, rows: &mut Rows) {
        rows.row(ui, "maximize-2", "Indítás teljes méretben", "A launcher ablaka teljes méretben nyílik meg.", |ui| {
            widgets::toggle(ui, &mut self.settings.start_maximized, true);
        });
        rows.row(ui, "gamepad-2", "Játék közben", "Mit csináljon a launcher, amíg a játék fut.", |ui| {
            egui::ComboBox::from_id_salt("after")
                .width(240.0)
                .selected_text(after_label(self.settings.after_launch))
                .show_ui(ui, |ui| {
                    for a in [AfterLaunch::Minimize, AfterLaunch::Close, AfterLaunch::KeepOpen] {
                        ui.selectable_value(&mut self.settings.after_launch, a, after_label(a));
                    }
                });
        });
        rows.row(ui, "terminal", "Napló megnyitása indításkor", "Indításkor a launcher a játék élő naplójára vált.", |ui| {
            widgets::toggle(ui, &mut self.settings.open_log_on_launch, true);
        });
        rows.row(ui, "bell", "Értesítés-buborékok", "Rövid üzenetek a launcher tetején (az értesítések listája mindig megmarad).", |ui| {
            widgets::toggle(ui, &mut self.settings.notifications, true);
        });
        let version = env!("CARGO_PKG_VERSION");
        rows.row(
            ui,
            "refresh-cw",
            "Launcher-frissítések",
            &format!("Jelenlegi verzió: v{version}. Induláskor magától ellenőrzi és telepíti."),
            |ui| {
                if widgets::button(ui, Some("refresh-cw"), "Ellenőrzés most", Btn::Secondary).clicked() {
                    let (tx, ctx, base) = (self.tx.clone(), ui.ctx().clone(), self.branding.center.base());
                    self.rt.spawn(async move {
                        let ev = match center::latest_release(&base).await {
                            Ok(Some(r)) => UiEvent::UpdateFound(r),
                            Ok(None) => UiEvent::Toast("A launcher naprakész".into()),
                            Err(e) => UiEvent::Toast(format!("Nem sikerült ellenőrizni: {e}")),
                        };
                        let _ = tx.send(ev);
                        ctx.request_repaint();
                    });
                }
            },
        );
        rows.row(ui, "languages", "Nyelv", "A launcher és a Lunarya kliens nyelve.", |ui| {
            ui.label(RichText::new("Magyar").font(theme::font_medium(14.0)).color(p().text));
        });
    }

    fn sec_java(&mut self, ui: &mut Ui, rows: &mut Rows) {
        let t = p();
        if !rows.searching() {
            if self.settings_ui.java.is_none() {
                self.settings_ui.java = Some(scan_java());
            }
            let list = self.settings_ui.java.clone().unwrap_or_default();
            widgets::card(ui, |ui| {
                ui.horizontal(|ui| {
                    widgets::section_title(ui, "Telepített Java");
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if widgets::icon_button(ui, "refresh-cw", 32.0, false, 0).on_hover_text("Frissítés").clicked() {
                            self.settings_ui.java = None;
                        }
                        if widgets::icon_button(ui, "folder-open", 32.0, false, 0).on_hover_text("Mappa megnyitása").clicked() {
                            open_folder(&paths::get().runtime);
                        }
                    });
                });
                ui.label(
                    RichText::new("A launcher a Mojang hivatalos Java-ját tölti le, mindig a játékverzióhoz illőt.")
                        .size(12.5)
                        .color(t.text2),
                );
                ui.add_space(6.0);
                if list.is_empty() {
                    widgets::empty_state(ui, "coffee", "Még nincs letöltött Java", "Az első indításkor magától települ.");
                }
                for j in list {
                    ui.horizontal(|ui| {
                        ui.set_min_height(40.0);
                        let (r, _) = ui.allocate_exact_size(Vec2::splat(32.0), Sense::hover());
                        ui.painter().rect_filled(r, t.r(8.0), t.accent_soft(30));
                        icons::paint(ui.painter(), "coffee", r.center(), 16.0, t.accent);
                        ui.vertical(|ui| {
                            ui.spacing_mut().item_spacing.y = 0.0;
                            ui.label(RichText::new(format!("Java {}", j.version)).font(theme::font_medium(14.0)).color(t.text));
                            ui.label(RichText::new(&j.component).size(12.0).color(t.faint));
                        });
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::icon_button(ui, "trash-2", 32.0, false, 0).on_hover_text("Törlés (a következő indításkor újra letöltődik)").clicked() {
                                self.modal = Some(Modal::Confirm {
                                    title: format!("Törlöd a Java {}-t?", j.version),
                                    body: "A következő indításkor a launcher újra letölti.".into(),
                                    action: Confirmed::ResetJava(j.dir.clone()),
                                });
                            }
                            if widgets::icon_button(ui, "folder-open", 32.0, false, 0).clicked() {
                                open_folder(&j.dir);
                            }
                        });
                    });
                }
            });
            ui.add_space(10.0);
        }
        let java = self.settings.java_path.trim().to_string();
        let missing = !java.is_empty() && !Path::new(&java).exists();
        rows.row(
            ui,
            "coffee",
            "Saját Java",
            if missing { "A megadott fájl nem található – üresen hagyva a beépített Java indul." } else { "Üresen a beépített, a verzióhoz illő Java indul. Csak ha tudod, mit csinálsz." },
            |ui| {
                widgets::text_field(ui, &mut self.settings.java_path, "pl. C:\\Java\\bin\\javaw.exe", 300.0);
            },
        );
        rows.row(ui, "terminal", "Extra JVM-kapcsolók", "A hangolt alapbeállítások után kerülnek a parancssorba.", |ui| {
            widgets::text_field(ui, &mut self.settings.extra_jvm_args, "pl. -Dfoo=bar", 300.0);
        });
    }

    pub(super) fn refresh_storage(&mut self, ctx: &egui::Context) {
        if self.settings_ui.storage_busy {
            return;
        }
        self.settings_ui.storage_busy = true;
        let (tx, ctx) = (self.tx.clone(), ctx.clone());
        self.rt.spawn_blocking(move || {
            let _ = tx.send(UiEvent::Storage(scan_storage()));
            ctx.request_repaint();
        });
    }

    fn sec_storage(&mut self, ui: &mut Ui, rows: &mut Rows) {
        let t = p();
        if !rows.searching() {
            if self.settings_ui.storage.is_none() {
                self.refresh_storage(ui.ctx());
            }
            widgets::card(ui, |ui| {
                let items = self.settings_ui.storage.clone();
                let total: u64 = items.as_ref().map_or(0, |v| v.iter().map(|i| i.bytes).sum());
                ui.horizontal(|ui| {
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 0.0;
                        widgets::caption(ui, "Összesen");
                        ui.label(
                            RichText::new(if items.is_some() { human_bytes(total) } else { "Számolás…".into() })
                                .font(theme::font_display(26.0))
                                .color(t.text),
                        );
                    });
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        let busy = self.settings_ui.storage_busy;
                        if ui
                            .add_enabled_ui(!busy, |ui| widgets::button(ui, Some("refresh-cw"), "Frissítés", Btn::Secondary))
                            .inner
                            .clicked()
                        {
                            self.settings_ui.storage = None;
                            self.refresh_storage(ui.ctx());
                        }
                        if widgets::button(ui, Some("folder-open"), "Megnyitás", Btn::Secondary).clicked() {
                            open_folder(&paths::get().root);
                        }
                    });
                });
                ui.add_space(8.0);
                let Some(items) = items else {
                    ui.spinner();
                    return;
                };
                let colors = [
                    t.accent,
                    Color32::from_rgb(56, 189, 248),
                    Color32::from_rgb(52, 211, 153),
                    Color32::from_rgb(251, 191, 36),
                    Color32::from_rgb(244, 114, 182),
                    Color32::from_rgb(167, 139, 250),
                    Color32::from_rgb(251, 146, 60),
                    Color32::from_rgb(148, 163, 184),
                ];
                // Sáv: mi mennyi helyet foglal
                let (bar, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 12.0), Sense::hover());
                ui.painter().rect_filled(bar, t.r(6.0), t.veil(16));
                let mut x = bar.left();
                let mut sorted = items.clone();
                sorted.sort_by(|a, b| b.bytes.cmp(&a.bytes));
                for (i, it) in sorted.iter().enumerate() {
                    if total == 0 || it.bytes == 0 {
                        continue;
                    }
                    let w = bar.width() * it.bytes as f32 / total as f32;
                    let r = Rect::from_min_max(Pos2::new(x, bar.top()), Pos2::new((x + w).min(bar.right()), bar.bottom()));
                    ui.painter().rect_filled(r, 0.0, colors[i % colors.len()]);
                    x += w;
                }
                ui.add_space(10.0);
                for (i, it) in sorted.iter().enumerate() {
                    ui.horizontal(|ui| {
                        ui.set_min_height(34.0);
                        let (d, _) = ui.allocate_exact_size(Vec2::splat(12.0), Sense::hover());
                        ui.painter().rect_filled(d.shrink(1.0), t.r(3.0), colors[i % colors.len()]);
                        icons::show(ui, it.icon, 16.0, t.text2);
                        ui.label(RichText::new(it.label).size(13.5).color(t.text));
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::icon_button(ui, "folder-open", 30.0, false, 0).clicked() {
                                open_folder(&it.path);
                            }
                            ui.label(RichText::new(human_bytes(it.bytes)).font(theme::font_medium(13.5)).color(t.text2));
                        });
                    });
                }
            });
            ui.add_space(10.0);
        }
        rows.row(
            ui,
            "trash-2",
            "Gyorsítótár kiürítése",
            "Régi naplók, összeomlási jelentések és kicsomagolt natív fájlok (indításkor újra létrejönnek). A világaidhoz és modjaidhoz nem nyúl.",
            |ui| {
                if widgets::button(ui, Some("trash-2"), "Kiürítés", Btn::Danger).clicked() {
                    self.modal = Some(Modal::Confirm {
                        title: "Kiüríted a gyorsítótárat?".into(),
                        body: "A régi naplók, összeomlási jelentések és a natív fájlok törlődnek.".into(),
                        action: Confirmed::CleanCache,
                    });
                }
            },
        );
    }

    fn sec_appearance(&mut self, ui: &mut Ui, rows: &mut Rows) {
        let a = &mut self.settings.appearance;
        rows.row(ui, "sun-moon", "Téma", "Sötét, világos, vagy a Windows beállítását követi.", |ui| {
            widgets::segmented(ui, &mut a.mode, &[(ThemeMode::System, "Rendszer"), (ThemeMode::Dark, "Sötét"), (ThemeMode::Light, "Világos")]);
        });
        rows.row(ui, "box", "Stílus", "Modern: lekerekített, puha felület. Blokkos: szögletes, Minecraft-szerű.", |ui| {
            widgets::segmented(ui, &mut a.style, &[(UiStyle::Modern, "Modern"), (UiStyle::Blocky, "Blokkos")]);
        });
        rows.row(ui, "palette", "Kiemelőszín", "A gombok, kijelölések és kapcsolók színe.", |ui| {
            ui.spacing_mut().item_spacing.x = 4.0;
            let mut custom = a.accent.unwrap_or(widgets::ACCENTS[0].0);
            if egui::color_picker::color_edit_button_srgb(ui, &mut custom).on_hover_text("Egyéni szín").changed() {
                a.accent = Some(custom);
            }
            for (c, name) in widgets::ACCENTS.iter().rev() {
                let selected = a.accent.unwrap_or(widgets::ACCENTS[0].0) == *c;
                if widgets::swatch(ui, Color32::from_rgb(c[0], c[1], c[2]), selected).on_hover_text(*name).clicked() {
                    a.accent = if *c == widgets::ACCENTS[0].0 { None } else { Some(*c) };
                }
            }
        });
        rows.row(ui, "square", "Sarkok", "A kártyák és gombok lekerekítése.", |ui| {
            widgets::segmented(
                ui,
                &mut a.corners,
                &[(Corners::Square, "Szögletes"), (Corners::Subtle, "Enyhe"), (Corners::Default, "Alap"), (Corners::Round, "Kerek")],
            );
        });
        rows.row(ui, "type", "Betűtípus", "A launcher betűi.", |ui| {
            egui::ComboBox::from_id_salt("font")
                .width(220.0)
                .selected_text(font_label(a.font))
                .show_ui(ui, |ui| {
                    for f in [FontChoice::Lunarya, FontChoice::SegoeUi, FontChoice::Bahnschrift, FontChoice::Mono] {
                        ui.selectable_value(&mut a.font, f, font_label(f));
                    }
                });
        });
        rows.row(ui, "sparkles", "Animációk", "Áttűnések, csúszó panelek és finom mozgások.", |ui| {
            widgets::toggle(ui, &mut a.animations, true);
        });
        rows.row(ui, "image", "Parallax háttér", "A kezdőlap képe finoman követi az egeret.", |ui| {
            widgets::toggle(ui, &mut a.parallax, true);
        });
        rows.row(ui, "paintbrush", "Saját téma", "Minden szín egyénileg állítható, élő előnézettel.", |ui| {
            widgets::toggle(ui, &mut a.custom_enabled, true);
        });
        if a.custom_enabled && !rows.searching() {
            self.custom_theme_editor(ui);
        }
    }

    fn custom_theme_editor(&mut self, ui: &mut Ui) {
        let t = p();
        let c = &mut self.settings.appearance.custom;
        widgets::card(ui, |ui| {
            ui.horizontal(|ui| {
                widgets::section_title(ui, "Saját téma");
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if widgets::button(ui, Some("rotate-ccw"), "Alaphelyzet", Btn::Ghost).clicked() {
                        *c = CustomTheme::default();
                    }
                    if widgets::button(ui, Some("sun"), "Világos alap", Btn::Ghost).clicked() {
                        *c = CustomTheme {
                            name: c.name.clone(),
                            background: [241, 240, 250],
                            surface: [255, 255, 255],
                            cards: [255, 255, 255],
                            controls: [233, 231, 246],
                            text: [26, 23, 56],
                            secondary_text: [86, 82, 128],
                            accent: c.accent,
                            border: [20, 16, 60],
                            border_opacity: 9,
                        };
                    }
                });
            });
            ui.add_space(6.0);
            ui.columns(2, |cols| {
                let ui = &mut cols[0];
                ui.spacing_mut().item_spacing.y = 6.0;
                ui.horizontal(|ui| {
                    ui.label(RichText::new("Név").color(t.text2));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        widgets::text_field(ui, &mut c.name, "Saját téma", 180.0);
                    });
                });
                let fields: [(&str, &mut [u8; 3]); 8] = [
                    ("Háttér", &mut c.background),
                    ("Felület", &mut c.surface),
                    ("Kártyák", &mut c.cards),
                    ("Vezérlők", &mut c.controls),
                    ("Szöveg", &mut c.text),
                    ("Másodlagos szöveg", &mut c.secondary_text),
                    ("Kiemelőszín", &mut c.accent),
                    ("Szegély", &mut c.border),
                ];
                for (label, color) in fields {
                    ui.horizontal(|ui| {
                        ui.label(RichText::new(label).color(t.text2));
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            ui.label(
                                RichText::new(format!("#{:02X}{:02X}{:02X}", color[0], color[1], color[2]))
                                    .monospace()
                                    .size(12.0)
                                    .color(t.faint),
                            );
                            egui::color_picker::color_edit_button_srgb(ui, color);
                        });
                    });
                }
                ui.horizontal(|ui| {
                    ui.label(RichText::new("Szegély erőssége").color(t.text2));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        ui.add(egui::Slider::new(&mut c.border_opacity, 0..=100).suffix("%"));
                    });
                });
                // Előnézet a jobb oszlopban
                let ui = &mut cols[1];
                preview(ui);
            });
        });
    }

    fn sec_minecraft(&mut self, ui: &mut Ui, rows: &mut Rows) {
        let total_mb = settings::total_memory_mb() as u32;
        let max_mb = total_mb.saturating_sub(2048).clamp(2048, 32768);
        let recommended = settings::recommended_memory_mb();
        rows.row(
            ui,
            "memory-stick",
            "Memória (RAM)",
            &format!(
                "Ajánlott: {:.0} GB · a gépben: {:.1} GB. Túl sok RAM nem gyorsít.",
                recommended as f32 / 1024.0,
                total_mb as f32 / 1024.0
            ),
            |ui| {
                let mut auto = self.settings.memory_mb == 0;
                let mut mem = self.settings.effective_memory_mb().min(max_mb);
                let slider = egui::Slider::new(&mut mem, 1024..=max_mb)
                    .step_by(512.0)
                    .custom_formatter(|v, _| format!("{:.1} GB", v / 1024.0));
                if ui.add_enabled(!auto, slider).changed() && !auto {
                    self.settings.memory_mb = mem;
                }
                ui.label(RichText::new("Auto").size(13.0).color(p().text2));
                if widgets::toggle(ui, &mut auto, true).changed() {
                    self.settings.memory_mb = if auto { 0 } else { recommended };
                }
            },
        );
        rows.row(ui, "gauge", "Szemétgyűjtő (GC)", "Az akadásmentesség hangolása.", |ui| {
            egui::ComboBox::from_id_salt("gc")
                .width(280.0)
                .selected_text(gc_option_label(self.settings.gc))
                .show_ui(ui, |ui| {
                    for g in [GcMode::Auto, GcMode::G1, GcMode::Zgc] {
                        ui.selectable_value(&mut self.settings.gc, g, gc_option_label(g));
                    }
                });
        });
        rows.row(ui, "zap", "Magasabb prioritás", "A Windows ütemező előnyben részesíti a játékot.", |ui| {
            widgets::toggle(ui, &mut self.settings.high_priority, true);
        });
        rows.row(ui, "monitor", "Dedikált videókártya", "Hibrid grafikás laptopokon a nagy teljesítményű GPU-t használja.", |ui| {
            widgets::toggle(ui, &mut self.settings.prefer_dgpu, true);
        });
        let addr = self.branding.server.display_address();
        rows.row(ui, "server", "Automatikus csatlakozás", &format!("Indítás után rögtön belép ide: {addr}"), |ui| {
            widgets::toggle(ui, &mut self.settings.auto_join, true);
        });
        rows.row(ui, "maximize-2", "Teljes képernyő", "A játék teljes képernyőn indul.", |ui| {
            widgets::toggle(ui, &mut self.settings.fullscreen, true);
        });
        rows.row(ui, "app-window", "Ablakméret", "0 = a játék alapértéke.", |ui| {
            ui.add(egui::DragValue::new(&mut self.settings.window_height).range(0..=4320).suffix(" px"));
            ui.label(RichText::new("×").color(p().text2));
            ui.add(egui::DragValue::new(&mut self.settings.window_width).range(0..=7680).suffix(" px"));
        });
    }

    fn sec_account(&mut self, ui: &mut Ui, rows: &mut Rows) {
        let t = p();
        if !rows.searching() {
            match self.session.clone() {
                Some(s) => {
                    let skin = self.skin(ui.ctx(), &s.username);
                    widgets::card(ui, |ui| {
                        ui.horizontal(|ui| {
                            let (r, _) = ui.allocate_exact_size(Vec2::splat(64.0), Sense::hover());
                            widgets::avatar(ui.painter(), r, &s.username, skin.as_ref());
                            ui.add_space(6.0);
                            ui.vertical(|ui| {
                                ui.horizontal(|ui| {
                                    ui.label(RichText::new(&s.username).font(theme::font_display(22.0)).color(t.text));
                                    if let Some(rank) = &s.rank {
                                        widgets::badge(ui, &rank.to_uppercase(), t.accent);
                                    }
                                });
                                ui.label(RichText::new(&s.email).size(13.0).color(t.text2));
                            });
                        });
                        ui.add_space(10.0);
                        ui.horizontal_wrapped(|ui| {
                            if widgets::button(ui, Some("circle-user-round"), "Fiókom", Btn::Primary).clicked() {
                                self.open_center("/fiok");
                            }
                            if widgets::button(ui, Some("shirt"), "Skin és köpeny", Btn::Secondary).clicked() {
                                self.open_center("/fiok/skin");
                            }
                            if widgets::button(ui, Some("store"), "Bolt", Btn::Secondary).clicked() {
                                self.open_center("/bolt");
                            }
                            if widgets::button(ui, Some("log-out"), "Kijelentkezés", Btn::Danger).clicked() {
                                self.logout();
                            }
                        });
                    });
                }
                None => {
                    widgets::card(ui, |ui| {
                        widgets::empty_state(ui, "circle-user-round", "Nem vagy belépve", "Lépj be a Lunarya Központ-fiókoddal.");
                        ui.vertical_centered(|ui| {
                            if widgets::button(ui, Some("log-in"), "Belépés", Btn::Primary).clicked() {
                                self.modal = Some(Modal::login());
                            }
                        });
                    });
                }
            }
            ui.add_space(10.0);
        }
        rows.row(ui, "key-round", "Jelszó és kétlépcsős azonosítás", "A Központ fiókbeállításaiban módosíthatod.", |ui| {
            if widgets::button(ui, Some("external-link"), "Megnyitás", Btn::Secondary).clicked() {
                self.open_center("/fiok/beallitasok");
            }
        });
    }

    fn sec_developer(&mut self, ui: &mut Ui, rows: &mut Rows) {
        let root = paths::get().root.display().to_string();
        rows.row(ui, "folder", "Launcher mappa", &root, |ui| {
            if widgets::button(ui, Some("folder-open"), "Megnyitás", Btn::Secondary).clicked() {
                open_folder(&paths::get().root);
            }
        });
        rows.row(ui, "file-text", "Naplók", "A launcher és a játék naplófájljai.", |ui| {
            if widgets::button(ui, Some("folder-open"), "Megnyitás", Btn::Secondary).clicked() {
                open_folder(&paths::get().logs);
            }
        });
        rows.row(
            ui,
            "rotate-ccw",
            "Verziók újrakeresése",
            "A következő indításkor újra megkeresi a legfrissebb Minecraft-, Fabric- és modverziókat.",
            |ui| {
                if widgets::button(ui, Some("rotate-ccw"), "Mehet", Btn::Secondary).clicked() {
                    let _ = std::fs::remove_file(paths::get().launcher.join("install-state.json"));
                    self.install_info = None;
                    self.toast("A következő indításkor frissít");
                }
            },
        );
        let base = self.branding.center.base();
        rows.row(ui, "globe", "Lunarya Központ", &base, |ui| {
            if widgets::button(ui, Some("external-link"), "Megnyitás", Btn::Secondary).clicked() {
                self.open_center("/");
            }
        });
        rows.row(ui, "bug", "Hibakereső adatok", "Verzió, rendszer és mappák a vágólapra (hibajelentéshez).", |ui| {
            if widgets::button(ui, Some("copy"), "Másolás", Btn::Secondary).clicked() {
                let mut info = system_info();
                info.push(format!("Adatmappa: {}", paths::get().root.display()));
                if let Some(st) = &self.install_info {
                    info.push(format!("Minecraft {} · Fabric {}", st.mc_version, st.fabric_loader));
                }
                ui.ctx().copy_text(info.join("\n"));
                self.toast("Vágólapra másolva");
            }
        });
    }

    fn sec_about(&mut self, ui: &mut Ui, rows: &mut Rows) {
        let t = p();
        if !rows.searching() {
            widgets::card(ui, |ui| {
                ui.horizontal(|ui| {
                    let (r, _) = ui.allocate_exact_size(Vec2::splat(72.0), Sense::hover());
                    ui.painter().image(
                        self.logo.id(),
                        r,
                        Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                        Color32::WHITE,
                    );
                    ui.add_space(8.0);
                    ui.vertical(|ui| {
                        ui.label(RichText::new("Lunarya Launcher").font(theme::font_display(22.0)).color(t.text));
                        ui.label(RichText::new(format!("v{}", env!("CARGO_PKG_VERSION"))).size(13.5).color(t.text2));
                        ui.horizontal(|ui| {
                            ui.label(RichText::new("Készítők:").size(13.5).color(t.text2));
                            ui.label(RichText::new(crate::branding::AUTHORS).font(theme::font_bold(13.5)).color(t.accent));
                        });
                    });
                });
                ui.add_space(10.0);
                ui.horizontal_wrapped(|ui| {
                    if widgets::button(ui, Some("globe"), "lunarya.hu", Btn::Secondary).clicked() {
                        let _ = open::that_detached("https://lunarya.hu");
                    }
                    if widgets::button(ui, Some("external-link"), "Lunarya Központ", Btn::Secondary).clicked() {
                        self.open_center("/");
                    }
                });
            });
            ui.add_space(10.0);
            widgets::card(ui, |ui| {
                widgets::section_title(ui, "Felhasznált nyílt forrású elemek");
                ui.add_space(4.0);
                for (name, license) in [
                    ("Inter és Sora betűtípus", "SIL Open Font License 1.1"),
                    ("Lucide ikonok", "ISC licenc"),
                    ("egui, eframe", "MIT / Apache-2.0"),
                    ("resvg", "Apache-2.0 / MIT"),
                ] {
                    ui.horizontal(|ui| {
                        ui.label(RichText::new(name).size(13.5).color(t.text));
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            ui.label(RichText::new(license).size(12.5).color(t.faint));
                        });
                    });
                }
            });
        }
        rows.row(ui, "info", "Verzió", "A launcher jelenlegi verziója.", |ui| {
            ui.label(RichText::new(format!("v{}", env!("CARGO_PKG_VERSION"))).font(theme::font_medium(14.0)).color(t.text));
        });
    }
}

/// Élő előnézet a saját téma szerkesztőjéhez.
fn preview(ui: &mut Ui) {
    let t = p();
    egui::Frame::new()
        .fill(t.bg)
        .stroke(Stroke::new(1.0_f32, t.border_strong))
        .corner_radius(t.r(12.0))
        .inner_margin(Margin::same(14))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            widgets::caption(ui, "Előnézet");
            ui.add_space(4.0);
            widgets::card(ui, |ui| {
                ui.label(RichText::new("Kártya címe").font(theme::font_bold(15.0)).color(t.text));
                ui.label(RichText::new("Másodlagos szöveg a kártyán.").size(13.0).color(t.text2));
                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    let _ = widgets::button(ui, Some("play"), "Játék", Btn::Primary);
                    let _ = widgets::button(ui, None, "Mégse", Btn::Secondary);
                    let mut on = true;
                    widgets::toggle(ui, &mut on, true);
                });
            });
            let _ = mix;
        });
}

fn changelog(ui: &mut Ui) {
    let t = p();
    for (title, items) in CHANGELOG {
        widgets::card(ui, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new(*title).font(theme::font_heading(16.0)).color(t.text));
                widgets::badge(ui, &format!("v{}", env!("CARGO_PKG_VERSION")), t.accent);
            });
            ui.add_space(6.0);
            for item in *items {
                ui.horizontal(|ui| {
                    ui.add_space(2.0);
                    icons::show(ui, "check", 14.0, t.accent);
                    ui.add(egui::Label::new(RichText::new(*item).size(13.5).color(t.text2)).wrap());
                });
            }
        });
        ui.add_space(10.0);
    }
}

/// Rendszeradatok a menü aljára (verzió, Windows, processzor, memória).
fn system_info() -> Vec<String> {
    use std::sync::OnceLock;
    static INFO: OnceLock<Vec<String>> = OnceLock::new();
    INFO.get_or_init(|| {
        let mut sys = sysinfo::System::new();
        sys.refresh_cpu_all();
        let cpu = sys.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_default();
        vec![
            format!("Lunarya Launcher v{}", env!("CARGO_PKG_VERSION")),
            sysinfo::System::long_os_version().unwrap_or_else(|| "Windows".into()),
            cpu,
            format!("{:.1} GB RAM", settings::total_memory_mb() as f32 / 1024.0),
        ]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect()
    })
    .clone()
}

fn dir_size(path: &Path) -> u64 {
    let Ok(rd) = std::fs::read_dir(path) else {
        return std::fs::metadata(path).map(|m| if m.is_file() { m.len() } else { 0 }).unwrap_or(0);
    };
    let mut total = 0;
    for e in rd.flatten() {
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            total += dir_size(&e.path());
        } else if let Ok(m) = e.metadata() {
            total += m.len();
        }
    }
    total
}

/// A launcher mappáinak mérete (háttérszálon fut).
fn scan_storage() -> Vec<StorageItem> {
    let p = paths::get();
    let inst = &p.instance;
    let items: [(&'static str, &'static str, PathBuf); 12] = [
        ("Játékverziók", "box", p.versions.clone()),
        ("Könyvtárak", "package", p.libraries.clone()),
        ("Assetek (hangok, textúrák)", "image", p.assets.clone()),
        ("Java", "coffee", p.runtime.clone()),
        ("Natív fájlok", "cpu", p.natives.clone()),
        ("Világok", "globe", inst.join("saves")),
        ("Modok", "puzzle", inst.join("mods")),
        ("Textúracsomagok", "image", inst.join("resourcepacks")),
        ("Shaderek", "sun-moon", inst.join("shaderpacks")),
        ("Képernyőképek", "camera", inst.join("screenshots")),
        ("Naplók", "file-text", p.logs.clone()),
        ("Saját példányok", "layers", p.root.join("instances")),
    ];
    items
        .into_iter()
        .map(|(label, icon, path)| StorageItem { label, icon, bytes: dir_size(&path), path })
        .collect()
}

/// Gyorsítótár kiürítése; a felszabadult bájtok száma.
pub fn clean_cache() -> u64 {
    let p = paths::get();
    let mut freed = 0;
    let mut remove_files = |dir: &Path, keep_recent: bool| {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let path = e.path();
            let Ok(meta) = e.metadata() else { continue };
            if meta.is_dir() {
                continue;
            }
            // A még használt (most írt) naplókat meghagyjuk.
            if keep_recent && meta.modified().ok().and_then(|m| m.elapsed().ok()).is_some_and(|d| d.as_secs() < 3600) {
                continue;
            }
            if std::fs::remove_file(&path).is_ok() {
                freed += meta.len();
            }
        }
    };
    remove_files(&p.logs, true);
    remove_files(&p.instance.join("logs"), true);
    remove_files(&p.instance.join("crash-reports"), false);
    if let Ok(rd) = std::fs::read_dir(&p.natives) {
        for e in rd.flatten() {
            let size = dir_size(&e.path());
            if std::fs::remove_dir_all(e.path()).is_ok() {
                freed += size;
            }
        }
    }
    freed
}

/// A launcher által letöltött Java-k (shared/runtime/<komponens>).
fn scan_java() -> Vec<JavaRuntime> {
    let mut out = Vec::new();
    let Ok(rd) = std::fs::read_dir(&paths::get().runtime) else { return out };
    for e in rd.flatten() {
        if !e.path().is_dir() {
            continue;
        }
        let dir = e.path();
        let release = std::fs::read_to_string(dir.join("release")).unwrap_or_default();
        let version = release
            .lines()
            .find_map(|l| l.strip_prefix("JAVA_VERSION="))
            .map(|v| v.trim_matches('"').to_string())
            .unwrap_or_else(|| "ismeretlen".into());
        out.push(JavaRuntime { component: e.file_name().to_string_lossy().into_owned(), version, dir });
    }
    out.sort_by(|a, b| b.version.cmp(&a.version));
    out
}

fn font_label(f: FontChoice) -> &'static str {
    match f {
        FontChoice::Lunarya => "Lunarya (Inter + Sora)",
        FontChoice::SegoeUi => "Segoe UI",
        FontChoice::Bahnschrift => "Bahnschrift",
        FontChoice::Mono => "Consolas (fix szélességű)",
    }
}

fn gc_option_label(g: GcMode) -> &'static str {
    match g {
        GcMode::Auto => "Automatikus (ajánlott)",
        GcMode::G1 => "G1GC – stabil, gyengébb gépekre",
        GcMode::Zgc => "Generational ZGC – erős gépekre",
    }
}

fn after_label(a: AfterLaunch) -> &'static str {
    match a {
        AfterLaunch::Minimize => "Tálcára kicsinyít",
        AfterLaunch::Close => "Bezárul (legkevesebb RAM)",
        AfterLaunch::KeepOpen => "Nyitva marad",
    }
}

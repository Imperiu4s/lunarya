use crate::i18n::t;
use crate::state::LoginProgress;
use freya::prelude::*;
use freya::query::{MutationCapability, MutationStateData, UseMutation};
use freya::text_edit::Clipboard;
use lunarya_auth::AuthErrorGuidance;
use lunarya_core::LauncherError;

use crate::components::{Button, Icon, IconType, OverlayPopup, ScrollArea, TextInput};
use crate::hooks::{AddKozpontAccountKeys, use_add_kozpont_account};
use crate::platform;
use crate::theme::{colors, rounded, text_size};
use crate::ui::border_all_color;

/// A launcher belépése: Lunarya Központ-fiók (játékosnév vagy e-mail és jelszó)
/// A név a hívók miatt maradt; a Microsoft-os belépés ki van kapcsolva
#[derive(Clone)]
pub struct MicrosoftLogin {
    add: UseMutation<crate::hooks::AddKozpontAccountMutation>,
    open: State<bool>,
    login: State<String>,
    password: State<String>,
    pub pending: bool,
    pub error: Option<String>,
}

impl MicrosoftLogin {
    pub fn start(&self) {
        let mut open = self.open;
        open.set(true);
    }

    fn submit(&self) {
        if self.pending {
            return;
        }
        self.add.mutate(AddKozpontAccountKeys {
            login: self.login.peek().trim().to_string(),
            password: self.password.peek().clone(),
        });
    }

    fn close(&self) {
        if self.pending {
            return;
        }
        let (mut open, mut password) = (self.open, self.password);
        password.set(String::new());
        open.set(false);
    }

    pub fn popup(&self) -> Option<impl IntoElement> {
        let handle = self.clone();
        self.open.read().then(move || kozpont_dialog(handle))
    }
}

pub fn use_microsoft_login() -> MicrosoftLogin {
    let add = use_add_kozpont_account();
    let mut open = use_state(|| false);
    let login = use_state(String::new);
    let mut password = use_state(String::new);

    use_side_effect(move || {
        if matches!(
            &*add.read().state(),
            MutationStateData::Settled { res: Ok(_), .. }
        ) && *open.peek()
        {
            password.set(String::new());
            open.set(false);
        }
    });

    let pending = add.read().state().is_loading();
    let error = mutation_err_info(&add).map(|info| info.message);

    MicrosoftLogin {
        add,
        open,
        login,
        password,
        pending,
        error,
    }
}

fn kozpont_dialog(handle: MicrosoftLogin) -> impl IntoElement {
    let close_scrim = handle.clone();
    let close_cancel = handle.clone();
    let submit_button = handle.clone();
    let submit_enter = handle.clone();
    let pending = handle.pending;
    let error = handle.error.clone();

    OverlayPopup::new()
        .on_close(move |()| close_scrim.close())
        .child(
            rect()
                .width(Size::window_percent(100.))
                .height(Size::window_percent(100.))
                .center()
                .child(
                    rect()
                        .vertical()
                        .width(Size::px(400.))
                        .max_width(Size::window_percent(90.))
                        .spacing(16.)
                        .padding(Gaps::new_all(24.))
                        .corner_radius(rounded(16.))
                        .background(colors::page_elevated())
                        .border(border_all_color(1., colors::component_border()))
                        .child(
                            rect()
                                .vertical()
                                .spacing(6.)
                                .child(
                                    label()
                                        .text(t("lunarya.components.kozpont_login.title"))
                                        .font_size(text_size(18.))
                                        .font_weight(FontWeight::SEMI_BOLD)
                                        .color(colors::fg_primary()),
                                )
                                .child(
                                    label()
                                        .text(t("lunarya.components.kozpont_login.subtitle"))
                                        .font_size(text_size(13.))
                                        .color(colors::fg_secondary()),
                                ),
                        )
                        .child(field(
                            t("lunarya.components.kozpont_login.login"),
                            TextInput::new(handle.login)
                                .auto_focus(true)
                                .enabled(!pending)
                                .placeholder(t("lunarya.components.kozpont_login.login_placeholder")),
                        ))
                        .child(field(
                            t("lunarya.components.kozpont_login.password"),
                            TextInput::new(handle.password)
                                .mode(InputMode::new_password())
                                .enabled(!pending)
                                .on_submit(move |_| submit_enter.submit()),
                        ))
                        .maybe_child(error.map(|msg| {
                            rect()
                                .horizontal()
                                .width(Size::fill())
                                .spacing(8.)
                                .cross_align(Alignment::Center)
                                .child(
                                    Icon::new(IconType::AlertTriangle)
                                        .size(14.)
                                        .color(colors::danger()),
                                )
                                .child(
                                    label()
                                        .width(Size::flex(1.))
                                        .text(msg)
                                        .font_size(text_size(12.))
                                        .color(colors::danger()),
                                )
                        }))
                        .child(
                            rect()
                                .horizontal()
                                .width(Size::fill())
                                .content(Content::Flex)
                                .cross_align(Alignment::Center)
                                .spacing(8.)
                                .child(
                                    Button::new()
                                        .ghost()
                                        .on_press(|_| platform::open_url(KOZPONT_REGISTER_URL))
                                        .text(t("lunarya.components.kozpont_login.register")),
                                )
                                .child(rect().width(Size::flex(1.)))
                                .child(
                                    Button::new()
                                        .ghost()
                                        .on_press(move |_| close_cancel.close())
                                        .text(t("lunarya.common.cancel")),
                                )
                                .child(
                                    Button::new()
                                        .primary()
                                        .on_press(move |_| submit_button.submit())
                                        .text(if pending {
                                            t("lunarya.components.kozpont_login.signing_in")
                                        } else {
                                            t("lunarya.components.kozpont_login.submit")
                                        }),
                                ),
                        ),
                ),
        )
        .into_element()
}

fn field(title: &str, input: TextInput) -> impl IntoElement {
    rect()
        .vertical()
        .width(Size::fill())
        .spacing(6.)
        .child(
            label()
                .text(title.to_string())
                .font_size(text_size(12.))
                .font_weight(FontWeight::MEDIUM)
                .color(colors::fg_secondary()),
        )
        .child(input)
}

const KOZPONT_REGISTER_URL: &str = "https://kozpont.lunarya.hu/regisztracio";

struct AuthErrorInfo {
    message: String,
}

fn mutation_err_info<M>(mutation: &UseMutation<M>) -> Option<AuthErrorInfo>
where
    M: MutationCapability<Err = LauncherError>,
{
    let read = mutation.read();
    match &*read.state() {
        MutationStateData::Settled { res: Err(err), .. }
        | MutationStateData::Loading {
            res: Some(Err(err)),
        } => {
            // Cancellation arrives as an error surfacing it would persist into the next sign-in
            if err.is_login_cancelled() {
                return None;
            }
            Some(AuthErrorInfo {
                message: err.to_string(),
            })
        }
        _ => None,
    }
}

#[expect(clippy::too_many_arguments)]
pub(crate) fn login_dialog(
    auth_url: String,
    user_code: String,
    verification_uri: String,
    locked: bool,
    status: Option<LoginProgress>,
    error: Option<String>,
    guidance: Option<AuthErrorGuidance>,
    on_close: impl FnMut() + Clone + 'static,
) -> impl IntoElement {
    let mut close_scrim = on_close.clone();
    let mut close_cancel = on_close;
    OverlayPopup::new()
        .on_close(move |()| close_scrim())
        .child(
            rect()
                .width(Size::window_percent(100.))
                .height(Size::window_percent(100.))
                .center()
                .child(
                    rect()
                        .vertical()
                        .width(Size::px(420.))
                        .max_width(Size::window_percent(90.))
                        .max_height(Size::window_percent(90.))
                        .cross_align(Alignment::Center)
                        .spacing(18.)
                        .padding(Gaps::new_all(28.))
                        .corner_radius(rounded(16.))
                        .background(colors::page_elevated())
                        .border(border_all_color(1., colors::component_border()))
                        .child(
                            label()
                                .text(t("lunarya.components.microsoft_login.title"))
                                .font_size(text_size(18.))
                                .font_weight(FontWeight::SEMI_BOLD)
                                .color(colors::fg_primary()),
                        )
                        .child(
                            ScrollArea::new()
                                .width(Size::fill())
                                .height(Size::auto())
                                .max_height(Size::window_percent(70.))
                                .child(
                                    rect()
                                        .vertical()
                                        .width(Size::fill())
                                        .cross_align(Alignment::Center)
                                        .spacing(18.)
                                        .child(browser_dialog_body(auth_url))
                                        .child(dialog_divider())
                                        .child(device_code_dialog_body(user_code, verification_uri))
                                        .child(status_row(status, error))
                                        .maybe_child(guidance.map(guidance_block)),
                                ),
                        )
                        .maybe_child((!locked).then(|| {
                            Button::new()
                                .ghost()
                                .on_press(move |_| close_cancel())
                                .text(t("lunarya.common.cancel"))
                                .into_element()
                        })),
                ),
        )
        .into_element()
}

fn dialog_divider() -> impl IntoElement {
    rect()
        .horizontal()
        .width(Size::fill())
        .cross_align(Alignment::Center)
        .content(Content::Flex)
        .spacing(10.)
        .child(
            rect()
                .width(Size::flex(1.0))
                .height(Size::px(1.))
                .background(colors::component_border()),
        )
        .child(
            label()
                .text(t("lunarya.components.microsoft_login.or"))
                .font_size(text_size(11.))
                .color(colors::fg_secondary()),
        )
        .child(
            rect()
                .width(Size::flex(1.0))
                .height(Size::px(1.))
                .background(colors::component_border()),
        )
        .into_element()
}

fn status_row(status: Option<LoginProgress>, error: Option<String>) -> impl IntoElement {
    if let Some(error) = error {
        return rect()
            .horizontal()
            .cross_align(Alignment::Center)
            .spacing(6.)
            .child(
                Icon::new(IconType::AlertTriangle)
                    .size(13.)
                    .color(colors::danger()),
            )
            .child(
                label()
                    .text(error)
                    .font_size(text_size(12.))
                    .color(colors::danger()),
            )
            .into_element();
    }

    let text = match &status {
        Some(status) if status.total > 0 && status.current > 0 => {
            format!("{} ({}/{})", status.label, status.current, status.total)
        }
        _ => t("lunarya.components.microsoft_login.waiting").to_string(),
    };

    rect()
        .horizontal()
        .cross_align(Alignment::Center)
        .spacing(6.)
        .child(
            Icon::new(IconType::Loading02)
                .size(13.)
                .color(colors::brand()),
        )
        .child(
            label()
                .text(text)
                .font_size(text_size(12.))
                .color(colors::fg_secondary()),
        )
        .into_element()
}

fn guidance_block(guidance: AuthErrorGuidance) -> impl IntoElement {
    let mut steps = rect().vertical().width(Size::fill()).spacing(6.).child(
        label()
            .text(t("lunarya.components.microsoft_login.what_you_can_do"))
            .font_size(text_size(12.))
            .font_weight(FontWeight::SEMI_BOLD)
            .color(colors::fg_primary()),
    );

    for (index, step) in guidance.steps_to_fix.into_iter().enumerate() {
        steps = steps.child(
            rect()
                .horizontal()
                .width(Size::fill())
                .spacing(6.)
                .child(
                    label()
                        .text(format!("{}.", index + 1))
                        .font_size(text_size(12.))
                        .color(colors::fg_secondary()),
                )
                .child(
                    label()
                        .text(step)
                        .font_size(text_size(12.))
                        .color(colors::fg_secondary()),
                ),
        );
    }

    rect()
        .vertical()
        .width(Size::fill())
        .spacing(10.)
        .padding(Gaps::new_all(14.))
        .corner_radius(rounded(12.))
        .background(colors::component_bg())
        .border(border_all_color(1., colors::component_border()))
        .child(
            label()
                .text(guidance.what_happened)
                .font_size(text_size(12.))
                .color(colors::fg_primary()),
        )
        .child(steps)
        .into_element()
}

fn browser_dialog_body(auth_url: String) -> impl IntoElement {
    rect()
        .vertical()
        .width(Size::fill())
        .cross_align(Alignment::Center)
        .spacing(12.)
        .child(
            label()
                .text(t("lunarya.components.microsoft_login.opened_browser"))
                .font_size(text_size(13.))
                .color(colors::fg_secondary()),
        )
        .child(
            Button::new()
                .primary()
                .on_press(move |_| platform::open_url(&auth_url))
                .child(Icon::new(IconType::LinkExternal01).size(16.))
                .text(t("lunarya.components.microsoft_login.open_again")),
        )
        .into_element()
}

fn device_code_dialog_body(code: String, verification_uri: String) -> impl IntoElement {
    let copy_code = code.clone();
    rect()
        .vertical()
        .width(Size::fill())
        .cross_align(Alignment::Center)
        .spacing(12.)
        .child(
            label()
                .text(t("lunarya.components.microsoft_login.enter_code"))
                .font_size(text_size(13.))
                .color(colors::fg_secondary()),
        )
        .child(
            rect()
                .width(Size::fill())
                .center()
                .padding(Gaps::new_symmetric(20., 16.))
                .corner_radius(rounded(14.))
                .background(colors::component_bg())
                .border(border_all_color(1., colors::brand()))
                .child(
                    label()
                        .text(code)
                        .font_size(text_size(48.))
                        .font_weight(FontWeight::BOLD)
                        .color(colors::fg_primary()),
                ),
        )
        .child(
            rect()
                .horizontal()
                .width(Size::fill())
                .main_align(Alignment::Center)
                .spacing(8.)
                .child(
                    Button::new()
                        .secondary()
                        .on_press(move |_| {
                            if let Err(err) = Clipboard::set(copy_code.clone()) {
                                tracing::warn!("clipboard copy failed: {err:?}");
                            }
                        })
                        .child(Icon::new(IconType::Copy01).size(16.))
                        .text(t("lunarya.components.microsoft_login.copy_code")),
                )
                .child(
                    Button::new()
                        .primary()
                        .on_press(move |_| platform::open_url(&verification_uri))
                        .child(Icon::new(IconType::LinkExternal01).size(16.))
                        .text(t("lunarya.components.microsoft_login.open_browser")),
                ),
        )
        .into_element()
}

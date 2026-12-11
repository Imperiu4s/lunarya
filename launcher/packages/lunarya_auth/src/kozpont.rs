//! A Lunarya Központ-fiók (kozpont.lunarya.hu): belépés játékosnévvel vagy
//! e-mail-címmel és jelszóval, majd a mentett munkamenet ellenőrzése
//! A Központ launcher-tokenje az `access_token` mezőbe kerül; a játék csak a
//! Lunarya kliensen keresztül, környezeti változóban kapja meg

use std::time::Duration;

use chrono::Utc;
use reqwest::Client;
use serde::Deserialize;
use uuid::Uuid;

use super::data::{AccountKind, MinecraftAccount};
use super::error::AuthError;
use crate::error::AuthResult;
use lunarya_common::constants::KOZPONT_URL;

#[derive(Debug, Deserialize)]
struct ApiUser {
    username: String,
    uuid: String,
}

#[derive(Deserialize)]
struct ApiError {
    #[serde(default)]
    error: String,
}

/// Mi lett a mentett munkamenet ellenőrzésének eredménye
#[derive(Debug)]
pub enum KozpontCheck {
    /// Érvényes, a Központ szerinti friss játékosnévvel
    Valid { username: String },
    /// Lejárt vagy kijelentkeztették: újra be kell lépni
    Expired,
    /// Most nem érhető el a Központ; a mentett munkamenet marad
    Unreachable,
}

/// A Központ címe; fejlesztői buildben a `LUNARYA_CENTER` egy helyi Központra irányíthatja
#[must_use]
pub fn base_url() -> String {
    let local = cfg!(debug_assertions)
        .then(|| std::env::var("LUNARYA_CENTER").ok())
        .flatten()
        .filter(|url| !url.trim().is_empty());
    local
        .as_deref()
        .unwrap_or(KOZPONT_URL)
        .trim_end_matches('/')
        .to_string()
}

fn api(path: &str) -> String {
    format!("{}/api{path}", base_url())
}

fn device_name() -> String {
    let host = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "PC".into());
    format!("Lunarya Launcher {} · {host}", env!("CARGO_PKG_VERSION"))
}

fn parse_uuid(raw: &str) -> AuthResult<Uuid> {
    Uuid::parse_str(raw.trim()).map_err(|_| AuthError::Kozpont {
        message: "A Központ érvénytelen játékosazonosítót küldött.".into(),
    })
}

fn account(user: ApiUser, token: String) -> AuthResult<MinecraftAccount> {
    Ok(MinecraftAccount {
        id: parse_uuid(&user.uuid)?,
        username: user.username,
        access_token: token,
        refresh_token: String::new(),
        // A tokent a Központ vonja vissza, nem lejár: induláskor ellenőrizzük
        expires: Utc::now() + chrono::Duration::days(3650),
        kind: AccountKind::Kozpont,
        signed_out: false,
    })
}

/// Belépés a Központba; a Központ magyar hibaüzenete változatlanul jut el a felületig
#[tracing::instrument(level = "debug", skip(http, password))]
pub async fn login(http: &Client, login: &str, password: &str) -> AuthResult<MinecraftAccount> {
    #[derive(Deserialize)]
    struct Resp {
        token: String,
        user: ApiUser,
    }

    let login = login.trim();
    if login.is_empty() || password.is_empty() {
        return Err(AuthError::Kozpont {
            message: "Add meg a játékosneved vagy e-mail-címed és a jelszavad.".into(),
        });
    }

    let res = http
        .post(api("/auth/launcher-login"))
        .timeout(Duration::from_secs(15))
        .json(&serde_json::json!({
            "login": login,
            "password": password,
            "device": device_name(),
        }))
        .send()
        .await
        .map_err(|_| AuthError::KozpontUnreachable)?;

    let status = res.status();
    if !status.is_success() {
        let message = res
            .json::<ApiError>()
            .await
            .map(|e| e.error)
            .unwrap_or_default();
        return Err(AuthError::Kozpont {
            message: if message.is_empty() {
                format!("A Központ hibát adott (HTTP {}).", status.as_u16())
            } else {
                message
            },
        });
    }

    let resp: Resp = res.json().await.map_err(|_| AuthError::Kozpont {
        message: "Érvénytelen válasz érkezett a Központtól.".into(),
    })?;
    account(resp.user, resp.token)
}

/// A mentett munkamenet ellenőrzése (névváltás, kijelentkeztetés)
#[tracing::instrument(level = "debug", skip_all)]
pub async fn check(http: &Client, account: &MinecraftAccount) -> KozpontCheck {
    #[derive(Deserialize)]
    struct Resp {
        user: Option<ApiUser>,
    }

    if account.access_token.is_empty() {
        return KozpontCheck::Expired;
    }
    let Ok(res) = http
        .get(api("/auth/me"))
        .bearer_auth(&account.access_token)
        .timeout(Duration::from_secs(10))
        .send()
        .await
    else {
        return KozpontCheck::Unreachable;
    };
    if res.status() == reqwest::StatusCode::UNAUTHORIZED {
        return KozpontCheck::Expired;
    }
    if !res.status().is_success() {
        return KozpontCheck::Unreachable;
    }
    match res.json::<Resp>().await {
        Ok(Resp { user: Some(user) }) => KozpontCheck::Valid {
            username: user.username,
        },
        Ok(Resp { user: None }) => KozpontCheck::Expired,
        Err(_) => KozpontCheck::Unreachable,
    }
}

/// Kijelentkezés: a Központ visszavonja a tokent (hiba esetén sincs teendő)
pub async fn logout(http: &Client, account: &MinecraftAccount) {
    if account.access_token.is_empty() {
        return;
    }
    let _ = http
        .post(api("/auth/logout"))
        .bearer_auth(&account.access_token)
        .timeout(Duration::from_secs(5))
        .send()
        .await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_a_kozpont_account_from_the_api_user() {
        let acc = account(
            ApiUser {
                username: "Noemi".into(),
                uuid: "0f8c5b7e-1f39-4b8f-9a39-2f0f3c1b6a11".into(),
            },
            "tok".into(),
        )
        .unwrap();
        assert_eq!(acc.kind, AccountKind::Kozpont);
        assert_eq!(acc.username, "Noemi");
        assert_eq!(acc.access_token, "tok");
        assert!(!acc.is_expired());
        assert!(!acc.needs_sign_in());
    }

    #[test]
    fn accepts_uuids_without_dashes() {
        assert!(parse_uuid("0f8c5b7e1f394b8f9a392f0f3c1b6a11").is_ok());
        assert!(parse_uuid("nem-uuid").is_err());
    }
}

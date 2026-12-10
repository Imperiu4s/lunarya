//! A Lunarya Központ (kozpont.lunarya.hu): belépés a Központban regisztrált fiókkal,
//! a munkamenet titkosított tárolása és a launcher automatikus frissítése.

use crate::{paths, util};
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// A bejelentkezett játékos (a launcher ezzel indítja a játékot).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Session {
    pub username: String,
    /// Kötőjel nélküli UUID (névváltás után is ugyanaz marad).
    pub uuid: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub rank: Option<String>,
    /// A Központ launcher-tokenje (a lemezen titkosítva).
    #[serde(skip)]
    pub token: String,
}

#[derive(Serialize, Deserialize)]
struct Stored {
    session: Session,
    /// A DPAPI-val titkosított token (hex).
    token: String,
}

#[derive(Deserialize)]
struct ApiUser {
    username: String,
    uuid: String,
    #[serde(default)]
    email: String,
    #[serde(default)]
    rank: Option<String>,
}

#[derive(Deserialize)]
struct ApiError {
    #[serde(default)]
    error: String,
}

fn session_path() -> PathBuf {
    paths::get().launcher.join("session.dat")
}

fn api(base: &str, path: &str) -> String {
    format!("{}/api{}", base.trim_end_matches('/'), path)
}

fn http() -> &'static reqwest::Client {
    crate::net::client()
}

/// A hibás válaszból a Központ magyar hibaüzenete.
async fn error_of(res: reqwest::Response) -> anyhow::Error {
    let status = res.status();
    let msg = res
        .json::<ApiError>()
        .await
        .map(|e| e.error)
        .unwrap_or_default();
    if msg.is_empty() {
        anyhow::anyhow!("A Központ hibát adott (HTTP {})", status.as_u16())
    } else {
        anyhow::anyhow!(msg)
    }
}

fn device_name() -> String {
    let host = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".into());
    format!("Lunarya Launcher {} · {host}", env!("CARGO_PKG_VERSION"))
}

/// Belépés játékosnévvel vagy e-mail-címmel és jelszóval.
pub async fn login(base: &str, login: &str, password: &str) -> Result<Session> {
    #[derive(Deserialize)]
    struct Resp {
        token: String,
        user: ApiUser,
    }
    let res = http()
        .post(api(base, "/auth/launcher-login"))
        .timeout(Duration::from_secs(15))
        .json(&serde_json::json!({ "login": login.trim(), "password": password, "device": device_name() }))
        .send()
        .await
        .context("A Lunarya Központ nem érhető el. Ellenőrizd az internetkapcsolatot.")?;
    if !res.status().is_success() {
        return Err(error_of(res).await);
    }
    let r: Resp = res.json().await.context("Érvénytelen válasz a Központtól")?;
    Ok(Session {
        username: r.user.username,
        uuid: r.user.uuid.replace('-', ""),
        email: r.user.email,
        rank: r.user.rank,
        token: r.token,
    })
}

pub enum Check {
    /// A munkamenet érvényes (frissített adatokkal).
    Valid(Session),
    /// Lejárt vagy visszavonták: újra be kell lépni.
    Expired,
    /// Most nem érhető el a Központ (a mentett munkamenet marad).
    Unreachable,
}

/// A mentett munkamenet ellenőrzése (pl. névváltás vagy kijelentkeztetés után).
pub async fn check(base: &str, s: &Session) -> Check {
    #[derive(Deserialize)]
    struct Resp {
        user: Option<ApiUser>,
    }
    let res = http()
        .get(api(base, "/auth/me"))
        .bearer_auth(&s.token)
        .timeout(Duration::from_secs(10))
        .send()
        .await;
    let Ok(res) = res else { return Check::Unreachable };
    if !res.status().is_success() {
        return Check::Unreachable;
    }
    match res.json::<Resp>().await {
        Ok(Resp { user: Some(u) }) => Check::Valid(Session {
            username: u.username,
            uuid: u.uuid.replace('-', ""),
            email: u.email,
            rank: u.rank,
            token: s.token.clone(),
        }),
        Ok(Resp { user: None }) => Check::Expired,
        Err(_) => Check::Unreachable,
    }
}

pub async fn logout(base: &str, s: &Session) {
    let _ = http()
        .post(api(base, "/auth/logout"))
        .bearer_auth(&s.token)
        .timeout(Duration::from_secs(5))
        .send()
        .await;
}

// ── Közösség, profil ─────────────────────────────────────────────────

/// Egy játékos röviden (barátlista, jelölések).
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Friend {
    pub id: i64,
    pub username: String,
    #[serde(default)]
    pub skin: Option<String>,
    #[serde(default)]
    pub rank: Option<String>,
    #[serde(default)]
    pub online: bool,
    #[serde(default)]
    pub server: Option<String>,
    #[serde(default, rename = "lastSeenAt")]
    pub last_seen_at: Option<i64>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct Friends {
    #[serde(default)]
    pub friends: Vec<Friend>,
    #[serde(default)]
    pub incoming: Vec<Friend>,
    #[serde(default)]
    pub outgoing: Vec<Friend>,
}

async fn authed_json<T: serde::de::DeserializeOwned>(
    req: reqwest::RequestBuilder,
    token: &str,
) -> Result<T> {
    let res = req
        .bearer_auth(token)
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .context("A Lunarya Központ nem érhető el")?;
    if !res.status().is_success() {
        return Err(error_of(res).await);
    }
    res.json().await.context("Érvénytelen válasz a Központtól")
}

pub async fn friends(base: &str, s: &Session) -> Result<Friends> {
    authed_json(http().get(api(base, "/friends")), &s.token).await
}

/// Barátjelölés küldése (ha ő már jelölt, azonnal barátok lesztek).
pub async fn add_friend(base: &str, s: &Session, username: &str) -> Result<String> {
    #[derive(Deserialize)]
    struct Resp {
        status: String,
    }
    let r: Resp = authed_json(
        http().post(api(base, "/friends")).json(&serde_json::json!({ "username": username.trim() })),
        &s.token,
    )
    .await?;
    Ok(r.status)
}

pub async fn accept_friend(base: &str, s: &Session, id: i64) -> Result<()> {
    let _: serde_json::Value = authed_json(http().post(api(base, &format!("/friends/{id}/accept"))), &s.token).await?;
    Ok(())
}

/// Barát törlése, jelölés elutasítása vagy visszavonása.
pub async fn remove_friend(base: &str, s: &Session, id: i64) -> Result<()> {
    let _: serde_json::Value = authed_json(http().delete(api(base, &format!("/friends/{id}"))), &s.token).await?;
    Ok(())
}

/// A szerveren töltött összes játékidő (a Központ méri).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct ServerPlaytime {
    #[serde(default, rename = "allTime")]
    pub all_time: i64,
}

pub async fn server_playtime(base: &str, s: &Session) -> Result<ServerPlaytime> {
    authed_json(http().get(api(base, "/me/playtime?range=month")), &s.token).await
}

/// Egy játékos nyilvános profilja: a skin címe és modellje.
#[derive(Debug, Clone, Default)]
pub struct Profile {
    pub skin_url: Option<String>,
    pub slim: bool,
}

pub async fn profile(base: &str, username: &str) -> Result<Profile> {
    #[derive(Deserialize)]
    struct Tex {
        url: String,
        #[serde(default)]
        model: Option<String>,
    }
    #[derive(Deserialize)]
    struct P {
        #[serde(default)]
        skin: Option<Tex>,
    }
    #[derive(Deserialize)]
    struct Resp {
        #[serde(default)]
        profiles: Vec<P>,
    }
    let url = format!("{}?names={}", api(base, "/profiles"), username.trim().to_lowercase());
    let r: Resp = http()
        .get(url)
        .timeout(Duration::from_secs(10))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let Some(p) = r.profiles.into_iter().next() else {
        return Ok(Profile::default());
    };
    Ok(Profile {
        slim: p.skin.as_ref().and_then(|s| s.model.as_deref()) == Some("slim"),
        skin_url: p.skin.map(|s| s.url),
    })
}

/// A játékos kozmetikumai (köpenyek) és a felvett köpeny.
#[derive(Debug, Clone, Default)]
pub struct Cosmetics {
    pub equipped: Option<String>,
    pub items: Vec<Cosmetic>,
}

#[derive(Debug, Clone)]
pub struct Cosmetic {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub texture: Option<String>,
}

fn id_string(v: &serde_json::Value) -> Option<String> {
    match v {
        serde_json::Value::String(s) => Some(s.clone()),
        serde_json::Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

pub async fn cosmetics(base: &str, s: &Session) -> Result<Cosmetics> {
    let v: serde_json::Value = authed_json(http().get(api(base, "/me/cosmetics")), &s.token).await?;
    let items = v["cosmetics"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|c| {
                    Some(Cosmetic {
                        id: id_string(&c["id"])?,
                        kind: c["type"].as_str().unwrap_or("cape").to_string(),
                        name: c["name"].as_str().unwrap_or("").to_string(),
                        texture: c["texture"].as_str().map(str::to_string),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(Cosmetics { equipped: id_string(&v["equipped"]), items })
}

/// Köpeny felvétele (`None` = leveszi).
pub async fn equip_cape(base: &str, s: &Session, id: Option<&str>) -> Result<()> {
    let _: serde_json::Value =
        authed_json(http().post(api(base, "/me/cape")).json(&serde_json::json!({ "id": id })), &s.token).await?;
    Ok(())
}

pub async fn set_skin_model(base: &str, s: &Session, slim: bool) -> Result<()> {
    let model = if slim { "slim" } else { "classic" };
    let _: serde_json::Value =
        authed_json(http().post(api(base, "/me/skin/model")).json(&serde_json::json!({ "model": model })), &s.token).await?;
    Ok(())
}

/// Új skin feltöltése (64×64-es PNG).
pub async fn upload_skin(base: &str, s: &Session, png: &[u8], slim: bool) -> Result<()> {
    use base64::Engine;
    let data = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png));
    let model = if slim { "slim" } else { "classic" };
    let _: serde_json::Value = authed_json(
        http().post(api(base, "/me/skin")).json(&serde_json::json!({ "image": data, "model": model })),
        &s.token,
    )
    .await?;
    Ok(())
}

/// Egy kép letöltése (skin, köpeny); legfeljebb 1 MB.
pub async fn image_bytes(url: &str) -> Result<Vec<u8>> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        bail!("érvénytelen cím");
    }
    let bytes = http()
        .get(url)
        .timeout(Duration::from_secs(10))
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;
    if bytes.len() > 1 << 20 {
        bail!("túl nagy kép");
    }
    Ok(bytes.to_vec())
}

// ── Tárolás ──────────────────────────────────────────────────────────

pub fn load_session() -> Option<Session> {
    let bytes = std::fs::read(session_path()).ok()?;
    let stored: Stored = serde_json::from_slice(&bytes).ok()?;
    let token = unprotect(&hex::decode(stored.token).ok()?)?;
    let mut s = stored.session;
    s.token = String::from_utf8(token).ok()?;
    Some(s)
}

pub fn save_session(s: &Session) -> Result<()> {
    let token = protect(s.token.as_bytes()).context("A munkamenet titkosítása nem sikerült")?;
    let stored = Stored {
        session: s.clone(),
        token: hex::encode(token),
    };
    util::write_atomic(&session_path(), &serde_json::to_vec_pretty(&stored)?)
}

pub fn clear_session() {
    let _ = std::fs::remove_file(session_path());
}

/// A token titkosítása a Windows felhasználói fiókjához kötve (DPAPI): más gépen vagy
/// más felhasználóként a fájl használhatatlan.
#[cfg(windows)]
fn protect(data: &[u8]) -> Option<Vec<u8>> {
    dpapi(data, true)
}

#[cfg(windows)]
fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    dpapi(data, false)
}

#[cfg(windows)]
fn dpapi(data: &[u8], encrypt: bool) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let mut out = CRYPT_INTEGER_BLOB::default();
    // SAFETY: a bemenet a hívás idejére érvényes; a kimenetet a rendszer foglalja, LocalFree szabadítja fel.
    unsafe {
        let r = if encrypt {
            CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        } else {
            CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        };
        if r.is_err() || out.pbData.is_null() {
            return None;
        }
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(HLOCAL(out.pbData as _));
        Some(v)
    }
}

#[cfg(not(windows))]
fn protect(data: &[u8]) -> Option<Vec<u8>> {
    Some(data.to_vec())
}

#[cfg(not(windows))]
fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    Some(data.to_vec())
}

// ── Automatikus frissítés ────────────────────────────────────────────

#[derive(Debug, Clone, Deserialize)]
pub struct Release {
    pub version: String,
    pub url: String,
    #[serde(default)]
    pub sha256: String,
    #[serde(default)]
    pub notes: String,
}

/// Van-e újabb launcher a Központban (vagy a GitHub-kiadások között).
pub async fn latest_release(base: &str) -> Result<Option<Release>> {
    #[derive(Deserialize)]
    struct Resp {
        latest: Option<Release>,
    }
    let res = http()
        .get(api(base, "/launcher/latest"))
        .timeout(Duration::from_secs(10))
        .send()
        .await?;
    if !res.status().is_success() {
        bail!("HTTP {}", res.status().as_u16());
    }
    let r: Resp = res.json().await?;
    // ellenőrzőösszeg nélküli kiadást nem telepítünk
    Ok(r.latest.filter(|r| r.sha256.trim().len() == 64 && is_newer(&r.version, env!("CARGO_PKG_VERSION"))))
}

/// Szemantikus verzió-összehasonlítás ("v1.2.10" > "1.2.9").
pub fn is_newer(candidate: &str, current: &str) -> bool {
    fn parts(v: &str) -> Vec<u64> {
        v.trim()
            .trim_start_matches(['v', 'V'])
            .split(['.', '-', '+'])
            .map_while(|p| p.parse().ok())
            .collect()
    }
    let (a, b) = (parts(candidate), parts(current));
    if a.is_empty() {
        return false;
    }
    for i in 0..a.len().max(b.len()) {
        let (x, y) = (a.get(i).copied().unwrap_or(0), b.get(i).copied().unwrap_or(0));
        if x != y {
            return x > y;
        }
    }
    false
}

/// Letölti és ellenőrzi az új launchert, majd kicseréli vele a futót.
/// Siker esetén a hívónak újra kell indítania a launchert ([`restart`]).
pub async fn install_update(r: &Release, progress: impl Fn(u64, Option<u64>)) -> Result<()> {
    use futures_util::StreamExt;
    if !r.url.starts_with("https://") {
        bail!("A frissítés címe nem biztonságos (https kell)");
    }
    let exe = std::env::current_exe()?;
    let dir = exe.parent().context("Ismeretlen telepítési mappa")?;
    let new = dir.join("LunaryaLauncher.update");
    let res = http()
        .get(&r.url)
        .timeout(Duration::from_secs(600))
        .send()
        .await
        .context("A frissítés nem tölthető le")?
        .error_for_status()?;
    let total = res.content_length();
    let mut stream = res.bytes_stream();
    let mut hasher = Sha256::new();
    let mut buf = Vec::with_capacity(total.unwrap_or(16 << 20) as usize);
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.context("A frissítés letöltése megszakadt")?;
        hasher.update(&chunk);
        buf.extend_from_slice(&chunk);
        progress(buf.len() as u64, total);
    }
    let got = hex::encode(hasher.finalize());
    if !got.eq_ignore_ascii_case(r.sha256.trim()) {
        bail!("A letöltött frissítés sérült (SHA-256 eltérés), nem telepítem.");
    }
    std::fs::write(&new, &buf).context("A frissítés nem menthető")?;
    replace_exe(&exe, &new)
}

/// A futó exe nem írható felül, de átnevezhető: a régit félretesszük, az újat a helyére tesszük.
fn replace_exe(exe: &Path, new: &Path) -> Result<()> {
    let old = exe.with_extension("old");
    let _ = std::fs::remove_file(&old);
    std::fs::rename(exe, &old).context("A régi launcher nem nevezhető át")?;
    if let Err(e) = std::fs::rename(new, exe) {
        let _ = std::fs::rename(&old, exe);
        return Err(e).context("Az új launcher nem tehető a helyére");
    }
    Ok(())
}

/// Az előző frissítésből megmaradt régi exe törlése (induláskor).
pub fn cleanup_old_exe() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(exe.with_extension("old"));
        let _ = std::fs::remove_file(exe.with_file_name("LunaryaLauncher.update"));
    }
}

/// Az (új) launcher elindítása, ugyanazokkal a paraméterekkel.
pub fn restart() -> Result<()> {
    let exe = std::env::current_exe()?;
    std::process::Command::new(exe)
        .args(std::env::args_os().skip(1))
        .spawn()
        .context("Az új launcher nem indult el")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::is_newer;

    #[test]
    fn versions() {
        assert!(is_newer("1.0.1", "1.0.0"));
        assert!(is_newer("v1.2.10", "1.2.9"));
        assert!(is_newer("2.0", "1.9.9"));
        assert!(!is_newer("1.0.0", "1.0.0"));
        assert!(!is_newer("0.9.0", "1.0.0"));
        assert!(!is_newer("abc", "1.0.0"));
        assert!(!is_newer("1.0.0-beta", "1.0.0"));
    }
}

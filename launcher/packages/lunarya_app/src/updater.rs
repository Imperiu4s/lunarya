use lunarya_cli::update::can_self_update;
use lunarya_events::{Choice, EventBus, Prompt};
use uuid::Uuid;

use crate::constants::RELEASES_URL;
use crate::i18n::{t, tf};

pub const UPDATE_CHOICE_INSTALL: &str = "update.install";

enum UpdateAnswer {
    Install,
}

fn update_prompt(version: &str) -> Prompt<UpdateAnswer> {
    Prompt::new(
        t("lunarya.updater.available.title"),
        tf("lunarya.updater.prompt.body", &[&version]),
    )
    .option(
        Choice::primary(UPDATE_CHOICE_INSTALL, t("lunarya.updater.prompt.install")),
        UpdateAnswer::Install,
    )
    .dismiss(t("lunarya.updater.prompt.not_now"))
}

const PROGRESS_STEP: u64 = 256 * 1024;

pub fn spawn_update_check(auto_install: bool, events: EventBus) {
    tokio::spawn(async move {
        if let Err(err) = run_check(auto_install, events).await {
            tracing::warn!("update check failed: {err:#}");
        }
    });
}

/// Debug-only drives the full auto-update UX
pub fn spawn_simulated_update() {
    tokio::spawn(async move {
        if let Err(err) = run_simulated_update().await {
            tracing::warn!("simulated update failed: {err:#}");
        }
    });
}

async fn run_simulated_update() -> anyhow::Result<()> {
    const FAKE_VERSION: &str = "9999.9999.9999";
    const FAKE_TOTAL: u64 = 48 * 1024 * 1024;

    let events = crate::launcher::state()?.services.events.clone();

    if events.ask(update_prompt(FAKE_VERSION)).await?.is_none() {
        tracing::info!("user declined simulated update");
        return Ok(());
    }

    let progress_id = Uuid::new_v4();
    let label = tf("lunarya.updater.downloading", &[&FAKE_VERSION]);

    let mut downloaded = 0u64;
    events.progress(progress_id, &label, downloaded, FAKE_TOTAL);
    while downloaded < FAKE_TOTAL {
        downloaded = (downloaded + PROGRESS_STEP * 8).min(FAKE_TOTAL);
        events.progress(progress_id, &label, downloaded, FAKE_TOTAL);
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }

    events.finish_progress(
        progress_id,
        t("lunarya.updater.finished.title"),
        tf("lunarya.updater.finished.body", &[&FAKE_VERSION]),
    );

    Ok(())
}

/// Lunarya: a kiadást a Központ hirdeti meg (`/api/launcher/latest`), ugyanúgy, mint a
/// régi launchernél; a letöltött exe SHA-256-ját ellenőrizzük, mielőtt a helyére tesszük
#[derive(Debug, Clone, serde::Deserialize)]
struct Release {
    version: String,
    url: String,
    #[serde(default)]
    sha256: String,
}

fn http() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(concat!("Lunarya-Launcher/", env!("CARGO_PKG_VERSION")))
        .build()
        .unwrap_or_default()
}

async fn latest_release() -> anyhow::Result<Option<Release>> {
    #[derive(serde::Deserialize)]
    struct Resp {
        latest: Option<Release>,
    }
    let url = format!("{}/api/launcher/latest", lunarya_auth::kozpont_url());
    let resp: Resp = http()
        .get(url)
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    // ellenőrzőösszeg és https nélküli kiadást nem telepítünk
    Ok(resp.latest.filter(|r| {
        r.sha256.trim().len() == 64
            && r.url.starts_with("https://")
            && is_newer(&r.version, env!("CARGO_PKG_VERSION"))
    }))
}

/// Szemantikus verzió-összehasonlítás ("v2.0.10" > "2.0.9")
fn is_newer(candidate: &str, current: &str) -> bool {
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
        let (x, y) = (
            a.get(i).copied().unwrap_or(0),
            b.get(i).copied().unwrap_or(0),
        );
        if x != y {
            return x > y;
        }
    }
    false
}

async fn run_check(auto_install: bool, events: EventBus) -> anyhow::Result<()> {
    remove_previous_exe();
    let Some(release) = latest_release().await? else {
        tracing::info!("no update available");
        return Ok(());
    };

    tracing::info!("update available: {}", release.version);

    if !can_self_update() {
        tracing::info!("install is not self-updatable; notifying only");
        notify_manual_update(&events, &release.version);
        return Ok(());
    }

    if !auto_install && events.ask(update_prompt(&release.version)).await?.is_none() {
        tracing::info!("user declined update {}", release.version);
        return Ok(());
    }

    download_and_install(release, events).await
}

fn notify_manual_update(events: &EventBus, version: &str) {
    events
        .notify(t("lunarya.updater.available.title"))
        .body(tf(
            "lunarya.updater.manual.body",
            &[&version, &RELEASES_URL],
        ))
        .link(RELEASES_URL)
        .send();
}

/// Debug-only shows the notify-only toast that non-self-updatable installs get
pub fn simulate_manual_update_toast() {
    match crate::launcher::state() {
        Ok(state) => notify_manual_update(&state.services.events, "9999.9999.9999"),
        Err(err) => tracing::warn!("simulated update toast failed: {err:#}"),
    }
}

async fn download_and_install(release: Release, events: EventBus) -> anyhow::Result<()> {
    use futures_util::StreamExt;
    use sha2::Digest;

    let progress_id = Uuid::new_v4();
    let version = release.version.clone();
    let label = tf("lunarya.updater.downloading", &[&version]);
    events.progress(progress_id, &label, 0, 0);

    let result: anyhow::Result<()> = async {
        let res = http()
            .get(&release.url)
            .timeout(std::time::Duration::from_secs(900))
            .send()
            .await?
            .error_for_status()?;
        let total = res.content_length().unwrap_or(0);
        let mut stream = res.bytes_stream();
        let mut hasher = sha2::Sha256::new();
        let mut buf = Vec::with_capacity(usize::try_from(total).unwrap_or(0));
        let mut last_sent = 0u64;
        while let Some(chunk) = stream.next().await {
            let chunk = chunk?;
            hasher.update(&chunk);
            buf.extend_from_slice(&chunk);
            let now = buf.len() as u64;
            if now - last_sent >= PROGRESS_STEP || (total > 0 && now >= total) {
                last_sent = now;
                events.progress(progress_id, &label, now, total);
            }
        }
        let got: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        anyhow::ensure!(
            got.eq_ignore_ascii_case(release.sha256.trim()),
            "the downloaded update is corrupt (SHA-256 mismatch)"
        );
        tokio::task::spawn_blocking(move || replace_running_exe(&buf)).await??;
        Ok(())
    }
    .await;

    if let Err(err) = result {
        events.fail_progress(
            progress_id,
            t("lunarya.updater.failed.title"),
            tf("lunarya.updater.manual.body", &[&version, &RELEASES_URL]),
        );
        return Err(err);
    }

    // Converts the same download card into its finished state rather than adding a second
    events.finish_progress(
        progress_id,
        t("lunarya.updater.finished.title"),
        tf("lunarya.updater.finished.body", &[&version]),
    );
    tracing::info!("update installed; restart to apply");
    Ok(())
}

/// A futó exe nem írható felül, de átnevezhető: a régit félretesszük, az újat a helyére
/// tesszük; a következő indítás az újjal fut
fn replace_running_exe(bytes: &[u8]) -> anyhow::Result<()> {
    let exe = std::env::current_exe()?;
    let new = exe.with_extension("update");
    let old = exe.with_extension("old");
    std::fs::write(&new, bytes)?;
    let _ = std::fs::remove_file(&old);
    std::fs::rename(&exe, &old)?;
    if let Err(err) = std::fs::rename(&new, &exe) {
        let _ = std::fs::rename(&old, &exe);
        return Err(err.into());
    }
    Ok(())
}

/// Az előző frissítésből megmaradt régi exe törlése
fn remove_previous_exe() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(exe.with_extension("old"));
        let _ = std::fs::remove_file(exe.with_extension("update"));
    }
}

#[cfg(test)]
mod tests {
    use super::is_newer;

    #[test]
    fn compares_versions() {
        assert!(is_newer("2.0.1", "2.0.0"));
        assert!(is_newer("v2.0.10", "2.0.9"));
        assert!(is_newer("2.0.0", "1.1.0"));
        assert!(!is_newer("2.0.0", "2.0.0"));
        assert!(!is_newer("1.1.0", "2.0.0"));
        assert!(!is_newer("abc", "2.0.0"));
    }
}

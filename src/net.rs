//! HTTP kliens és párhuzamos, ellenőrzőösszeggel védett letöltőmotor.

use crate::progress::Progress;
use crate::util;
use anyhow::{anyhow, bail, Context, Result};
use futures_util::StreamExt;
use serde::de::DeserializeOwned;
use sha1::{Digest, Sha1};
use std::collections::HashSet;
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;
use tokio::io::AsyncWriteExt;

pub const USER_AGENT: &str = concat!("Lunarya-Launcher/", env!("CARGO_PKG_VERSION"));
/// Egyszerre futó letöltések száma.
const CONCURRENCY: usize = 32;
const CHUNK_TIMEOUT: Duration = Duration::from_secs(30);

pub fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(10))
            .pool_max_idle_per_host(CONCURRENCY)
            .tcp_nodelay(true)
            .build()
            .expect("HTTP kliens létrehozása sikertelen")
    })
}

/// Nem sikeres HTTP válasz.
#[derive(Debug)]
pub struct HttpStatus(pub u16, pub String);

impl fmt::Display for HttpStatus {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "HTTP {} – {}", self.0, self.1)
    }
}

impl std::error::Error for HttpStatus {}

pub fn is_not_found(e: &anyhow::Error) -> bool {
    e.downcast_ref::<HttpStatus>().is_some_and(|s| s.0 == 404)
}

fn retryable(e: &anyhow::Error) -> bool {
    match e.downcast_ref::<HttpStatus>() {
        Some(s) => s.0 == 429 || s.0 >= 500,
        None => true,
    }
}

async fn fetch_once(url: &str) -> Result<Vec<u8>> {
    let resp = client()
        .get(url)
        .timeout(Duration::from_secs(45))
        .send()
        .await?;
    let status = resp.status();
    if !status.is_success() {
        return Err(HttpStatus(status.as_u16(), url.to_string()).into());
    }
    Ok(resp.bytes().await?.to_vec())
}

/// Kis fájlok (JSON) letöltése újrapróbálkozással.
pub async fn fetch(url: &str) -> Result<Vec<u8>> {
    let mut last = None;
    for attempt in 0..3u64 {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(500 * attempt)).await;
        }
        match fetch_once(url).await {
            Ok(b) => return Ok(b),
            Err(e) if retryable(&e) => {
                log::warn!("{url}: {e:#} (újrapróbálás)");
                last = Some(e);
            }
            Err(e) => return Err(e),
        }
    }
    Err(last.unwrap_or_else(|| anyhow!("ismeretlen hiba")))
}

pub async fn get_text(url: &str) -> Result<String> {
    Ok(String::from_utf8_lossy(&fetch(url).await?).into_owned())
}

pub async fn get_json<T: DeserializeOwned>(url: &str) -> Result<T> {
    let bytes = fetch(url).await?;
    serde_json::from_slice(&bytes).with_context(|| format!("Érvénytelen válasz: {url}"))
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Cache {
    /// Ha van érvényes helyi másolat, nem kérdezi le újra (változatlan fájlok).
    PreferLocal,
    /// Mindig frissít, a helyi másolat csak hálózati hiba esetén kell.
    PreferNetwork,
}

/// JSON letöltése lemezes gyorsítótárral és opcionális SHA1 ellenőrzéssel.
pub async fn cached_json<T: DeserializeOwned>(
    url: &str,
    path: &Path,
    sha1: Option<&str>,
    mode: Cache,
    force: bool,
) -> Result<T> {
    let local = || -> Option<T> {
        let bytes = std::fs::read(path).ok()?;
        if let Some(h) = sha1 {
            if !util::sha1_hex(&bytes).eq_ignore_ascii_case(h) {
                return None;
            }
        }
        serde_json::from_slice(&bytes).ok()
    };
    if mode == Cache::PreferLocal && !force {
        if let Some(v) = local() {
            return Ok(v);
        }
    }
    match fetch(url).await {
        Ok(bytes) => {
            if let Some(h) = sha1 {
                if !util::sha1_hex(&bytes).eq_ignore_ascii_case(h) {
                    bail!("Hibás ellenőrzőösszeg: {url}");
                }
            }
            let value = serde_json::from_slice(&bytes)
                .with_context(|| format!("Érvénytelen JSON: {url}"))?;
            util::write_atomic(path, &bytes)?;
            Ok(value)
        }
        Err(e) => match local() {
            Some(v) => {
                log::warn!("Hálózati hiba, a helyi másolatot használom ({url}): {e:#}");
                Ok(v)
            }
            None => Err(e),
        },
    }
}

#[derive(Clone, Debug)]
pub struct Download {
    pub url: String,
    pub path: PathBuf,
    pub sha1: Option<String>,
    pub size: Option<u64>,
}

/// Rendben van-e a fájl a lemezen. Gyors mód: méret; ellenőrző mód: SHA1 is.
fn is_valid(d: &Download, verify: bool) -> bool {
    match std::fs::metadata(&d.path) {
        Ok(meta) if meta.is_file() => {
            if let Some(size) = d.size {
                if meta.len() != size {
                    return false;
                }
            }
            if verify {
                if let Some(expected) = &d.sha1 {
                    return util::sha1_file(&d.path)
                        .map(|h| h.eq_ignore_ascii_case(expected))
                        .unwrap_or(false);
                }
            }
            true
        }
        _ => false,
    }
}

/// A meglévő fájlok ellenőrzése az összes CPU-szálon.
async fn filter_needed(items: Vec<Download>, verify: bool) -> Result<Vec<Download>> {
    let threads = crate::settings::cpu_threads().clamp(2, 16);
    let chunk = (items.len() / threads + 1).max(64);
    let mut handles = Vec::new();
    let mut iter = items.into_iter();
    loop {
        let part: Vec<Download> = iter.by_ref().take(chunk).collect();
        if part.is_empty() {
            break;
        }
        handles.push(tokio::task::spawn_blocking(move || {
            part.into_iter()
                .filter(|d| !is_valid(d, verify))
                .collect::<Vec<_>>()
        }));
    }
    let mut out = Vec::new();
    for h in handles {
        out.extend(h.await?);
    }
    Ok(out)
}

/// Letölti az összes hiányzó / sérült fájlt párhuzamosan.
pub async fn download_all(items: Vec<Download>, verify: bool, p: &Progress) -> Result<()> {
    let mut seen = HashSet::new();
    let items: Vec<Download> = items
        .into_iter()
        .filter(|d| seen.insert(d.path.clone()))
        .collect();
    let total = items.len();
    let needed = filter_needed(items, verify).await?;
    log::info!("{} / {} fájl letöltése szükséges", needed.len(), total);
    if needed.is_empty() {
        return Ok(());
    }

    let bytes: u64 = needed.iter().filter_map(|d| d.size).sum();
    p.stage(format!("Letöltés – {} fájl", needed.len()));
    p.begin_transfer(needed.len() as u64, bytes);

    let mut stream = futures_util::stream::iter(needed.into_iter().map(|d| async move {
        let r = download_with_retry(&d, p).await;
        (d, r)
    }))
    .buffer_unordered(CONCURRENCY);

    let mut failed: Vec<(Download, anyhow::Error)> = Vec::new();
    while let Some((d, r)) = stream.next().await {
        if let Err(e) = r {
            log::error!("Sikertelen letöltés: {} – {e:#}", d.url);
            failed.push((d, e));
        }
    }
    if let Some((d, e)) = failed.into_iter().next() {
        let name = d
            .path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        return Err(e.context(format!("Nem sikerült letölteni: {name}")));
    }
    Ok(())
}

async fn download_with_retry(d: &Download, p: &Progress) -> Result<()> {
    let mut last = None;
    for attempt in 0..4u64 {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(400 * attempt)).await;
        }
        match try_download(d, p).await {
            Ok(()) => {
                p.file_done();
                return Ok(());
            }
            Err(e) => {
                if !retryable(&e) {
                    return Err(e);
                }
                log::warn!("{} – {e:#} (újrapróbálás)", d.url);
                last = Some(e);
            }
        }
    }
    Err(last.unwrap_or_else(|| anyhow!("ismeretlen hiba")))
}

async fn try_download(d: &Download, p: &Progress) -> Result<()> {
    if let Some(parent) = d.path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let mut tmp = d.path.as_os_str().to_owned();
    tmp.push(".part");
    let tmp = PathBuf::from(tmp);

    let resp = client().get(&d.url).send().await?;
    let status = resp.status();
    if !status.is_success() {
        return Err(HttpStatus(status.as_u16(), d.url.clone()).into());
    }

    let file = tokio::fs::File::create(&tmp).await?;
    let mut out = tokio::io::BufWriter::with_capacity(256 * 1024, file);
    let mut hasher = Sha1::new();
    let mut written = 0u64;
    let mut body = resp.bytes_stream();

    let result: Result<()> = async {
        loop {
            let next = tokio::time::timeout(CHUNK_TIMEOUT, body.next())
                .await
                .map_err(|_| anyhow!("időtúllépés letöltés közben"))?;
            let Some(chunk) = next else { break };
            let chunk = chunk?;
            hasher.update(&chunk);
            out.write_all(&chunk).await?;
            written += chunk.len() as u64;
            p.add_bytes(chunk.len() as u64);
        }
        out.flush().await?;
        Ok(())
    }
    .await;
    drop(out);

    let verdict = result.and_then(|()| {
        if let Some(size) = d.size {
            if written != size {
                bail!("hibás méret ({written} ≠ {size})");
            }
        }
        if let Some(expected) = &d.sha1 {
            let got = hex::encode(hasher.finalize());
            if !got.eq_ignore_ascii_case(expected) {
                bail!("hibás SHA1 ellenőrzőösszeg");
            }
        }
        Ok(())
    });

    if let Err(e) = verdict {
        p.sub_bytes(written);
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(e);
    }
    tokio::fs::rename(&tmp, &d.path).await?;
    Ok(())
}

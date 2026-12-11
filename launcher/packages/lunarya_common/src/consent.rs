use std::sync::atomic::{AtomicBool, Ordering};

/// Hosts that are out of bounds for someone who didn't accept the terms.
/// Lunarya: only the optional crash reporter; the Központ (accounts, the
/// server) and the public game data stay reachable so the game still starts.
const GATED_DOMAINS: &[&str] = &["sentry.io"];

/// Hosts that are allowed even if someone didn't accept the terms
const ALLOWED_HOSTS: &[&str] = &[
    "kozpont.lunarya.hu",
    "raw.githubusercontent.com",
    "launcher-meta.modrinth.com",
];

static DECLINED: AtomicBool = AtomicBool::new(false);

pub fn init(declined: bool) {
    DECLINED.store(declined, Ordering::SeqCst);
}

pub fn decline() {
    DECLINED.store(true, Ordering::SeqCst);
}

#[must_use]
pub fn declined() -> bool {
    DECLINED.load(Ordering::Relaxed)
}

#[must_use]
pub fn blocks_url(url: &str) -> bool {
    declined() && is_gated_url(url)
}

#[must_use]
pub fn is_gated_url(url: &str) -> bool {
    url::Url::parse(url)
        .ok()
        .and_then(|parsed| parsed.host_str().map(is_gated_host))
        .unwrap_or(true)
}

#[must_use]
pub fn is_gated_host(host: &str) -> bool {
    let host = host.trim_end_matches('.').to_ascii_lowercase();

    if ALLOWED_HOSTS.contains(&host.as_str()) {
        return false;
    }

    GATED_DOMAINS
        .iter()
        .any(|domain| host == *domain || host.ends_with(&format!(".{domain}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gates_the_crash_reporter() {
        for host in [
            "sentry.io",
            "o4511714343124992.ingest.us.sentry.io",
            "INGEST.SENTRY.IO.",
        ] {
            assert!(is_gated_host(host), "expected {host} to be gated");
        }
    }

    #[test]
    fn leaves_everything_else_alone() {
        for host in [
            "api.modrinth.com",
            "api.curseforge.com",
            "sessionserver.mojang.com",
            "api.minecraftservices.com",
            "www.gstatic.com",
            "github.com",
            "lunarya.hu",
            "notsentry.io",
            "evil-sentry.io.attacker.com",
        ] {
            assert!(!is_gated_host(host), "unexpected gate on {host}");
        }
    }

    #[test]
    fn lets_the_exempt_hosts_through() {
        for url in [
            "https://raw.githubusercontent.com/Imperiu4s/lunarya/main/data/lunarya/tos.json",
            "https://kozpont.lunarya.hu/api/status",
            "https://launcher-meta.modrinth.com/fabric/v0/manifest.json",
        ] {
            assert!(!is_gated_url(url), "unexpected gate on {url}");
        }
    }

    #[test]
    fn gates_urls_by_their_host() {
        assert!(is_gated_url("https://o1.ingest.sentry.io/api/1/envelope/"));
        assert!(!is_gated_url("https://api.modrinth.com/v2/search"));
    }

    #[test]
    fn unparseable_urls_fail_closed() {
        assert!(is_gated_url("not a url"));
        assert!(is_gated_url(""));
        assert!(is_gated_url("file:///etc/hosts"));
    }
}

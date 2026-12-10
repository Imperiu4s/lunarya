//! A launcher értesítései: a legutóbbi 60 bejegyzés megmarad a harang alatti listában.

use crate::stats::now_unix;
use crate::{paths, util};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Kind {
    Info,
    Success,
    Warning,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Notice {
    pub kind: Kind,
    pub title: String,
    #[serde(default)]
    pub body: String,
    pub at: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Notices {
    pub items: Vec<Notice>,
    /// Az utoljára megnézett bejegyzés ideje (az olvasatlanok számához).
    #[serde(default)]
    pub seen_at: i64,
}

const MAX: usize = 60;

impl Notices {
    fn path() -> std::path::PathBuf {
        paths::get().launcher.join("notifications.json")
    }

    pub fn load() -> Self {
        std::fs::read(Self::path())
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }

    fn save(&self) {
        if let Ok(b) = serde_json::to_vec(self) {
            let _ = util::write_atomic(&Self::path(), &b);
        }
    }

    pub fn push(&mut self, kind: Kind, title: impl Into<String>, body: impl Into<String>) {
        self.items.insert(
            0,
            Notice {
                kind,
                title: title.into(),
                body: body.into(),
                at: now_unix(),
            },
        );
        self.items.truncate(MAX);
        self.save();
    }

    pub fn unread(&self) -> usize {
        self.items.iter().filter(|n| n.at > self.seen_at).count()
    }

    pub fn mark_seen(&mut self) {
        if self.unread() > 0 {
            self.seen_at = now_unix();
            self.save();
        }
    }

    pub fn clear(&mut self) {
        self.items.clear();
        self.save();
    }
}

/// "most", "5 perce", "3 órája", "2 napja".
pub fn ago(at: i64) -> String {
    let d = (now_unix() - at).max(0);
    if d < 60 {
        "most".into()
    } else if d < 3600 {
        format!("{} perce", d / 60)
    } else if d < 86_400 {
        format!("{} órája", d / 3600)
    } else {
        format!("{} napja", d / 86_400)
    }
}

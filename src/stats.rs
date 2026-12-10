//! Játékidő-statisztika: a launcher minden játékmenetet feljegyez (kezdet, hossz),
//! ebből számoljuk az összesített időt, a sorozatokat és a napi diagramot.

use crate::{paths, util};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Session {
    /// Unix-idő (mp), amikor a játék elindult.
    pub start: i64,
    /// A játékmenet hossza (mp).
    pub secs: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Playtime {
    pub sessions: Vec<Session>,
}

pub fn now_unix() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// A helyi idő eltolása UTC-hez képest (mp), a napok helyes kezdetéhez.
pub fn local_offset() -> i64 {
    #[cfg(windows)]
    {
        #[repr(C)]
        struct SystemTime16([u16; 8]);
        #[repr(C)]
        struct TimeZoneInformation {
            bias: i32,
            standard_name: [u16; 32],
            standard_date: SystemTime16,
            standard_bias: i32,
            daylight_name: [u16; 32],
            daylight_date: SystemTime16,
            daylight_bias: i32,
        }
        #[link(name = "kernel32")]
        extern "system" {
            fn GetTimeZoneInformation(tz: *mut TimeZoneInformation) -> u32;
        }
        // SAFETY: a struktúrát a rendszer tölti ki; csak a bias mezőket olvassuk.
        unsafe {
            let mut tz: TimeZoneInformation = std::mem::zeroed();
            let r = GetTimeZoneInformation(&mut tz);
            let bias = match r {
                2 => tz.bias + tz.daylight_bias, // nyári időszámítás
                1 => tz.bias + tz.standard_bias,
                0 => tz.bias,
                _ => -60,
            };
            -(bias as i64) * 60
        }
    }
    #[cfg(not(windows))]
    {
        3600
    }
}

/// A nap sorszáma (helyi idő szerint, 1970-01-01 = 0).
pub fn day_index(unix: i64) -> i64 {
    (unix + local_offset()).div_euclid(86_400)
}

/// "2026-12-10" a nap sorszámából.
pub fn day_label(day: i64) -> (i64, u32, u32) {
    // Howard Hinnant: civil_from_days
    let z = day + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

impl Playtime {
    fn path() -> std::path::PathBuf {
        paths::get().launcher.join("playtime.json")
    }

    pub fn load() -> Self {
        std::fs::read(Self::path())
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }

    /// Egy befejezett játékmenet hozzáadása és mentése (30 mp alatt nem számít).
    pub fn record(start: i64, end: i64) {
        let secs = end - start;
        if secs < 30 {
            return;
        }
        let mut p = Self::load();
        p.sessions.push(Session { start, secs });
        if let Ok(bytes) = serde_json::to_vec(&p) {
            if let Err(e) = util::write_atomic(&Self::path(), &bytes) {
                log::warn!("A játékidő nem menthető: {e:#}");
            }
        }
    }

    /// Napokra összesített játékidő (nap sorszáma → mp).
    pub fn by_day(&self) -> BTreeMap<i64, i64> {
        let mut map = BTreeMap::new();
        for s in &self.sessions {
            // Éjfélen átnyúló játékmenet: napokra osztjuk.
            let mut t = s.start;
            let end = s.start + s.secs;
            while t < end {
                let day = day_index(t);
                let next = (day + 1) * 86_400 - local_offset();
                let chunk = end.min(next) - t;
                *map.entry(day).or_insert(0) += chunk;
                t += chunk.max(1);
            }
        }
        map
    }

    pub fn summary(&self) -> Summary {
        let days = self.by_day();
        let total: i64 = self.sessions.iter().map(|s| s.secs).sum();
        let n = self.sessions.len() as i64;
        let longest = self.sessions.iter().map(|s| s.secs).max().unwrap_or(0);
        let today = day_index(now_unix());
        let mut best = 0;
        let mut run = 0;
        let mut prev: Option<i64> = None;
        for &d in days.keys() {
            run = if prev == Some(d - 1) { run + 1 } else { 1 };
            best = best.max(run);
            prev = Some(d);
        }
        // A jelenlegi sorozat: ma vagy tegnap is játszottál.
        let mut current = 0;
        let mut d = if days.contains_key(&today) { today } else { today - 1 };
        while days.contains_key(&d) {
            current += 1;
            d -= 1;
        }
        Summary {
            total,
            sessions: n,
            average: if n > 0 { total / n } else { 0 },
            longest,
            current_streak: current,
            best_streak: best,
            days_played: days.len() as i64,
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct Summary {
    pub total: i64,
    pub sessions: i64,
    pub average: i64,
    pub longest: i64,
    pub current_streak: i64,
    pub best_streak: i64,
    pub days_played: i64,
}

/// "3 ó 12 p", "45 p", "0 p".
pub fn duration(secs: i64) -> String {
    let m = secs / 60;
    let (h, m) = (m / 60, m % 60);
    if h > 0 {
        format!("{h} ó {m} p")
    } else {
        format!("{m} p")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn civil_dates() {
        assert_eq!(day_label(0), (1970, 1, 1));
        assert_eq!(day_label(20_432), (2025, 12, 10));
    }

    #[test]
    fn streaks() {
        let off = local_offset();
        let day = |d: i64| d * 86_400 - off + 3600;
        let p = Playtime {
            sessions: vec![
                Session { start: day(100), secs: 600 },
                Session { start: day(101), secs: 1200 },
                Session { start: day(102), secs: 60 },
                Session { start: day(110), secs: 60 },
            ],
        };
        let s = p.summary();
        assert_eq!(s.best_streak, 3);
        assert_eq!(s.days_played, 4);
        assert_eq!(s.longest, 1200);
        assert_eq!(s.total, 1920);
    }
}

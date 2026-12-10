//! A játékmappa beállítása: magyar nyelv, FPS-barát grafika, szerver a listában.

use crate::branding::Branding;
use crate::{paths, util};
use anyhow::Result;
use fastnbt::Value;
use std::collections::HashMap;
use std::path::Path;

/// Csak az első indításkor írjuk ki; a játék a többit alapértékkel tölti fel.
const DEFAULT_OPTIONS: &str = "lang:hu_hu\n\
onboardAccessibility:false\n\
skipMultiplayerWarning:true\n\
joinedFirstServer:true\n\
tutorialStep:none\n";

/// Teljesítménybarát grafikai alapértékek. Verziónként egyszer kerülnek be,
/// utána a játékos szabadon átállíthatja őket a játékban.
const PRESET_VERSION: u32 = 1;
const FPS_PRESET: &[(&str, &str)] = &[
    ("enableVsync", "false"),
    ("maxFps", "260"), // 260 = korlátlan
    ("biomeBlendRadius", "1"),
    ("entityShadows", "false"),
    ("renderClouds", "\"fast\""),
    ("particles", "1"), // csökkentett
    ("weatherRadius", "6"),
];

pub fn setup(b: &Branding) -> Result<()> {
    let dir = &paths::get().instance;
    std::fs::create_dir_all(dir.join("mods"))?;
    let options = dir.join("options.txt");
    if !options.exists() {
        std::fs::write(&options, DEFAULT_OPTIONS)?;
    }
    let marker = paths::get().launcher.join("options-preset");
    let applied: u32 = std::fs::read_to_string(&marker)
        .ok()
        .and_then(|s| s.trim().parse().ok())
        .unwrap_or(0);
    if applied < PRESET_VERSION {
        match std::fs::read_to_string(&options) {
            Ok(text) => {
                util::write_atomic(&options, apply_preset(&text, FPS_PRESET).as_bytes())?;
                std::fs::write(&marker, PRESET_VERSION.to_string())?;
                log::info!("FPS-barát grafikai beállítások alkalmazva");
            }
            Err(e) => log::warn!("Az options.txt nem olvasható: {e}"),
        }
    }
    if b.server.is_configured() {
        if let Err(e) = ensure_server_entry(
            &dir.join("servers.dat"),
            &b.server.name,
            &b.server.display_address(),
        ) {
            log::warn!("A szerverlista nem frissíthető: {e:#}");
        }
    }
    Ok(())
}

/// `kulcs:érték` sorok felülírása (a hiányzók a végére kerülnek), minden más marad.
fn apply_preset(text: &str, preset: &[(&str, &str)]) -> String {
    let mut done = vec![false; preset.len()];
    let mut out = String::with_capacity(text.len() + 128);
    for line in text.lines() {
        let key = line.split_once(':').map(|(k, _)| k);
        match preset.iter().position(|(k, _)| Some(*k) == key) {
            Some(i) => {
                done[i] = true;
                out.push_str(&format!("{}:{}", preset[i].0, preset[i].1));
            }
            None => out.push_str(line),
        }
        out.push('\n');
    }
    for (i, (k, v)) in preset.iter().enumerate() {
        if !done[i] {
            out.push_str(&format!("{k}:{v}\n"));
        }
    }
    out
}

/// A szerver hozzáadása a Többjátékos listához (a játékos saját szervereit megtartja).
fn ensure_server_entry(path: &Path, name: &str, address: &str) -> Result<()> {
    let mut root: HashMap<String, Value> = match std::fs::read(path) {
        Ok(bytes) => match fastnbt::from_bytes::<Value>(&bytes) {
            Ok(Value::Compound(map)) => map,
            _ => {
                let _ = std::fs::rename(path, path.with_extension("dat.bak"));
                HashMap::new()
            }
        },
        Err(_) => HashMap::new(),
    };

    let servers = root
        .entry("servers".to_string())
        .or_insert_with(|| Value::List(Vec::new()));
    let Value::List(list) = servers else {
        return Ok(());
    };
    let present = list.iter().any(|v| match v {
        Value::Compound(c) => {
            matches!(c.get("ip"), Some(Value::String(ip)) if ip.eq_ignore_ascii_case(address))
        }
        _ => false,
    });
    if present {
        return Ok(());
    }
    let mut entry = HashMap::new();
    entry.insert("name".to_string(), Value::String(name.to_string()));
    entry.insert("ip".to_string(), Value::String(address.to_string()));
    list.insert(0, Value::Compound(entry));

    let bytes = fastnbt::to_bytes(&Value::Compound(root))?;
    util::write_atomic(path, &bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preset_overrides_and_appends() {
        let out = apply_preset(
            "version:5023\nenableVsync:true\nfov:0.0\n",
            &[("enableVsync", "false"), ("maxFps", "260")],
        );
        assert_eq!(out, "version:5023\nenableVsync:false\nfov:0.0\nmaxFps:260\n");
    }
}

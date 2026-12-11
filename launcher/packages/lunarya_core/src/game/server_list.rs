//! A Lunarya szerver mindig ott van a Többjátékos lista legelején
//!
//! Indítás előtt a launcher a játékmappa `servers.dat` fájljába beírja (vagy
//! az élére teszi) a Lunarya szervert. A játékos saját szerverei, ikonjai és
//! beállításai érintetlenek maradnak.

use std::collections::HashMap;
use std::path::Path;

use fastnbt::Value;
use lunarya_common::constants::{LUNARYA_SERVER_ADDRESS, LUNARYA_SERVER_HOST, LUNARYA_SERVER_NAME};

const FILE_NAME: &str = "servers.dat";

/// A játékmappa `servers.dat` fájljának javítása; hibát csak naplóz
pub async fn ensure_lunarya_server(game_dir: &Path) {
    let path = game_dir.join(FILE_NAME);
    let result = tokio::task::spawn_blocking(move || ensure_entry(&path)).await;
    match result {
        Ok(Ok(true)) => tracing::info!("pinned the Lunarya server to the multiplayer list"),
        Ok(Ok(false)) => {}
        Ok(Err(err)) => tracing::warn!(error = %err, "failed to update servers.dat"),
        Err(err) => tracing::warn!(error = %err, "servers.dat task failed"),
    }
}

/// `true`, ha a fájl megváltozott
fn ensure_entry(path: &Path) -> std::io::Result<bool> {
    let existing = match std::fs::read(path) {
        Ok(bytes) => Some(bytes),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => None,
        Err(err) => return Err(err),
    };
    let root = match existing.as_deref().map(fastnbt::from_bytes::<Value>) {
        None => HashMap::new(),
        Some(Ok(Value::Compound(map))) => map,
        Some(_) => {
            // Sérült fájl: félretesszük, hogy a játékos ne veszítse el végleg
            let _ = std::fs::rename(path, path.with_extension("dat.lunarya-bak"));
            HashMap::new()
        }
    };
    let Some(updated) = pin(root) else {
        return Ok(false);
    };
    let bytes = fastnbt::to_bytes(&Value::Compound(updated)).map_err(std::io::Error::other)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("dat.tmp");
    std::fs::write(&tmp, &bytes)?;
    std::fs::rename(&tmp, path)?;
    Ok(true)
}

fn is_lunarya(entry: &Value) -> bool {
    let Value::Compound(map) = entry else {
        return false;
    };
    let Some(Value::String(ip)) = map.get("ip") else {
        return false;
    };
    let host = ip.trim().rsplit_once(':').map_or(ip.trim(), |(host, _)| host);
    host.eq_ignore_ascii_case(LUNARYA_SERVER_HOST)
}

/// Az új gyökér, vagy `None`, ha már minden rendben volt
fn pin(mut root: HashMap<String, Value>) -> Option<HashMap<String, Value>> {
    let list = match root.remove("servers") {
        Some(Value::List(list)) => list,
        _ => Vec::new(),
    };
    let first_ok = list.first().is_some_and(|first| {
        is_lunarya(first)
            && matches!(first, Value::Compound(map)
                if matches!(map.get("ip"), Some(Value::String(ip)) if ip == LUNARYA_SERVER_ADDRESS)
                && matches!(map.get("name"), Some(Value::String(name)) if name == LUNARYA_SERVER_NAME))
    }) && list.iter().skip(1).all(|entry| !is_lunarya(entry));

    if first_ok {
        root.insert("servers".to_owned(), Value::List(list));
        return None;
    }

    // A régi Lunarya-bejegyzés (pl. régi porttal) ikonját és beállításait megtartjuk
    let mut entry = list
        .iter()
        .find(|entry| is_lunarya(entry))
        .and_then(|entry| match entry {
            Value::Compound(map) => Some(map.clone()),
            _ => None,
        })
        .unwrap_or_default();
    entry.insert("name".to_owned(), Value::String(LUNARYA_SERVER_NAME.to_owned()));
    entry.insert("ip".to_owned(), Value::String(LUNARYA_SERVER_ADDRESS.to_owned()));

    let mut servers = Vec::with_capacity(list.len() + 1);
    servers.push(Value::Compound(entry));
    servers.extend(list.into_iter().filter(|entry| !is_lunarya(entry)));
    root.insert("servers".to_owned(), Value::List(servers));
    Some(root)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server(name: &str, ip: &str) -> Value {
        Value::Compound(HashMap::from([
            ("name".to_owned(), Value::String(name.to_owned())),
            ("ip".to_owned(), Value::String(ip.to_owned())),
        ]))
    }

    fn ips(root: &HashMap<String, Value>) -> Vec<String> {
        let Some(Value::List(list)) = root.get("servers") else {
            return Vec::new();
        };
        list.iter()
            .filter_map(|entry| match entry {
                Value::Compound(map) => match map.get("ip") {
                    Some(Value::String(ip)) => Some(ip.clone()),
                    _ => None,
                },
                _ => None,
            })
            .collect()
    }

    #[test]
    fn adds_the_server_to_an_empty_list() {
        let root = pin(HashMap::new()).expect("changed");
        assert_eq!(ips(&root), vec![LUNARYA_SERVER_ADDRESS.to_owned()]);
    }

    #[test]
    fn moves_it_to_the_top_and_keeps_the_rest() {
        let root = HashMap::from([(
            "servers".to_owned(),
            Value::List(vec![
                server("Barát", "play.example.org"),
                server("Régi Lunarya", &format!("{LUNARYA_SERVER_HOST}:25565")),
            ]),
        )]);
        let root = pin(root).expect("changed");
        assert_eq!(
            ips(&root),
            vec![LUNARYA_SERVER_ADDRESS.to_owned(), "play.example.org".to_owned()]
        );
    }

    #[test]
    fn leaves_a_correct_list_alone() {
        let root = HashMap::from([(
            "servers".to_owned(),
            Value::List(vec![
                server(LUNARYA_SERVER_NAME, LUNARYA_SERVER_ADDRESS),
                server("Barát", "play.example.org"),
            ]),
        )]);
        assert!(pin(root).is_none());
    }

    #[test]
    fn round_trips_through_the_file() {
        let dir = std::env::temp_dir().join(format!("lunarya-servers-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(FILE_NAME);
        let _ = std::fs::remove_file(&path);
        assert!(ensure_entry(&path).unwrap());
        assert!(!ensure_entry(&path).unwrap());
        let root: Value = fastnbt::from_bytes(&std::fs::read(&path).unwrap()).unwrap();
        let Value::Compound(root) = root else { panic!("not a compound") };
        assert_eq!(ips(&root), vec![LUNARYA_SERVER_ADDRESS.to_owned()]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

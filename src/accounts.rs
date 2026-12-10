//! Játékosnév-ellenőrzés és fejlesztői offline fiók (LUNARYA_DEV_OFFLINE=1).

use md5::{Digest, Md5};

/// Ugyanaz az UUID, amit egy offline-mode szerver számol a névből
/// (Java: UUID.nameUUIDFromBytes("OfflinePlayer:" + név)).
pub fn offline_uuid(name: &str) -> String {
    let mut hasher = Md5::new();
    hasher.update(format!("OfflinePlayer:{name}").as_bytes());
    let mut b: [u8; 16] = hasher.finalize().into();
    b[6] = (b[6] & 0x0f) | 0x30; // 3-as verzió
    b[8] = (b[8] & 0x3f) | 0x80; // IETF variáns
    hex::encode(b)
}

/// Csak fejlesztéshez: Központ nélküli, offline fiók. A Lunarya szerver ezzel nem enged be.
pub fn dev_offline(name: &str) -> Option<crate::center::Session> {
    if std::env::var("LUNARYA_DEV_OFFLINE").as_deref() != Ok("1") || validate_username(name).is_err() {
        return None;
    }
    Some(crate::center::Session {
        username: name.trim().to_string(),
        uuid: offline_uuid(name.trim()),
        email: String::new(),
        rank: None,
        token: String::new(),
    })
}

pub fn validate_username(name: &str) -> Result<(), &'static str> {
    let n = name.trim();
    if n.len() < 3 {
        return Err("A név legalább 3 karakter legyen.");
    }
    if n.len() > 16 {
        return Err("A név legfeljebb 16 karakter lehet.");
    }
    if !n.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err("Csak angol betűk, számok és _ használható.");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn offline_uuid_matches_java() {
        // Java: UUID.nameUUIDFromBytes("OfflinePlayer:Notch".getBytes(UTF_8))
        assert_eq!(
            super::offline_uuid("Notch"),
            "b50ad385829d3141a2167e7d7539ba7f"
        );
    }
}

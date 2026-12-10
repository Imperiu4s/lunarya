//! A telepítő csomagja: a futtatható fájl végéhez fűzött, tömörített launcher.
//!
//! Felépítés: `[telepítőprogram][zlib(LunaryaLauncher.exe)][adatok][lábléc]`, ahol a
//! 24 bájtos lábléc: csomaghossz (u64 LE), adathossz (u64 LE), `LUNSETUP`.
//! Az eltávolító ugyanez a program csomag nélkül (csak az első rész).

use flate2::read::ZlibDecoder;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;

const MAGIC: &[u8; 8] = b"LUNSETUP";
const FOOTER: u64 = 24;

#[derive(Clone, Debug, Default)]
pub struct Meta {
    /// A launcher (és a kliens) verziója.
    pub version: String,
    /// A csomag készítésének ideje (pl. „2026.12.08. 22:10”).
    pub built: String,
    /// A kicsomagolt launcher mérete bájtban.
    pub size: u64,
}

#[derive(Clone, Debug)]
pub struct Payload {
    /// A csomag nélküli program hossza (ez lesz az eltávolító).
    pub stub_len: u64,
    pub data_len: u64,
    pub meta: Meta,
}

/// Beolvassa a csomag adatait; `None`, ha a fájlhoz nincs csomag fűzve (eltávolító).
pub fn read(exe: &Path) -> io::Result<Option<Payload>> {
    let mut f = File::open(exe)?;
    let len = f.metadata()?.len();
    if len < FOOTER {
        return Ok(None);
    }
    f.seek(SeekFrom::Start(len - FOOTER))?;
    let mut foot = [0u8; FOOTER as usize];
    f.read_exact(&mut foot)?;
    if &foot[16..24] != MAGIC {
        return Ok(None);
    }
    let data_len = u64::from_le_bytes(foot[0..8].try_into().unwrap_or_default());
    let meta_len = u64::from_le_bytes(foot[8..16].try_into().unwrap_or_default());
    let Some(total) = data_len.checked_add(meta_len).and_then(|t| t.checked_add(FOOTER)) else {
        return Ok(None);
    };
    if total > len || meta_len > 64 * 1024 {
        return Ok(None);
    }
    let stub_len = len - total;
    f.seek(SeekFrom::Start(stub_len + data_len))?;
    let mut buf = vec![0u8; meta_len as usize];
    f.read_exact(&mut buf)?;
    let meta = parse_meta(&String::from_utf8_lossy(&buf));
    Ok(Some(Payload { stub_len, data_len, meta }))
}

fn parse_meta(text: &str) -> Meta {
    let mut m = Meta::default();
    for line in text.lines() {
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        match k.trim() {
            "version" => m.version = v.trim().to_string(),
            "built" => m.built = v.trim().to_string(),
            "size" => m.size = v.trim().parse().unwrap_or(0),
            _ => {}
        }
    }
    m
}

/// Kicsomagolja a launchert `dest`-be; ellenőrzi a méretet (a zlib a tartalmat is).
pub fn extract(exe: &Path, p: &Payload, dest: &Path) -> io::Result<u64> {
    let mut f = File::open(exe)?;
    f.seek(SeekFrom::Start(p.stub_len))?;
    let mut dec = ZlibDecoder::new(f.take(p.data_len));
    let mut out = File::create(dest)?;
    let n = io::copy(&mut dec, &mut out)?;
    out.flush()?;
    out.sync_all()?;
    if p.meta.size != 0 && n != p.meta.size {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            format!("a kicsomagolt fájl mérete hibás ({n} ≠ {})", p.meta.size),
        ));
    }
    Ok(n)
}

/// Az eltávolító: a program csomag nélkül.
pub fn write_stub(exe: &Path, stub_len: u64, dest: &Path) -> io::Result<()> {
    let f = File::open(exe)?;
    let mut out = File::create(dest)?;
    io::copy(&mut f.take(stub_len), &mut out)?;
    out.flush()?;
    Ok(())
}

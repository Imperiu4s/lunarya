//! Minecraft Server List Ping: online játékosszám, MOTD, késleltetés.

use anyhow::{anyhow, bail, Result};
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

#[derive(Debug, Clone)]
pub struct ServerStatus {
    pub online: i64,
    pub max: i64,
    pub motd: String,
    pub version: String,
    pub latency_ms: u128,
}

fn write_varint(buf: &mut Vec<u8>, value: i32) {
    let mut v = value as u32;
    loop {
        if v & !0x7F == 0 {
            buf.push(v as u8);
            return;
        }
        buf.push(((v & 0x7F) | 0x80) as u8);
        v >>= 7;
    }
}

async fn read_varint(s: &mut TcpStream) -> Result<i32> {
    let mut num: i32 = 0;
    for i in 0..5 {
        let b = s.read_u8().await?;
        num |= ((b & 0x7F) as i32) << (7 * i);
        if b & 0x80 == 0 {
            return Ok(num);
        }
    }
    bail!("érvénytelen VarInt")
}

async fn send_packet(s: &mut TcpStream, data: &[u8]) -> Result<()> {
    let mut frame = Vec::with_capacity(data.len() + 5);
    write_varint(&mut frame, data.len() as i32);
    frame.extend_from_slice(data);
    s.write_all(&frame).await?;
    Ok(())
}

pub async fn ping(host: &str, port: u16) -> Result<ServerStatus> {
    tokio::time::timeout(Duration::from_secs(5), ping_inner(host, port))
        .await
        .map_err(|_| anyhow!("időtúllépés"))?
}

async fn ping_inner(host: &str, port: u16) -> Result<ServerStatus> {
    let mut s = TcpStream::connect((host, port)).await?;
    s.set_nodelay(true)?;

    // Handshake (next state = 1: status), majd status request
    let mut hs = Vec::new();
    write_varint(&mut hs, 0x00);
    write_varint(&mut hs, -1);
    write_varint(&mut hs, host.len() as i32);
    hs.extend_from_slice(host.as_bytes());
    hs.extend_from_slice(&port.to_be_bytes());
    write_varint(&mut hs, 1);
    send_packet(&mut s, &hs).await?;
    send_packet(&mut s, &[0x00]).await?;

    let _len = read_varint(&mut s).await?;
    if read_varint(&mut s).await? != 0x00 {
        bail!("váratlan válasz");
    }
    let str_len = read_varint(&mut s).await?;
    if !(0..=1 << 21).contains(&str_len) {
        bail!("túl nagy válasz");
    }
    let mut buf = vec![0u8; str_len as usize];
    s.read_exact(&mut buf).await?;
    let json: serde_json::Value = serde_json::from_slice(&buf)?;

    // Ping-pong a késleltetéshez
    let start = Instant::now();
    let mut ping = vec![0x01];
    ping.extend_from_slice(&0x4C554E41i64.to_be_bytes());
    send_packet(&mut s, &ping).await?;
    let latency_ms = match tokio::time::timeout(Duration::from_secs(2), async {
        read_varint(&mut s).await?;
        read_varint(&mut s).await?;
        s.read_i64().await?;
        Ok::<_, anyhow::Error>(())
    })
    .await
    {
        Ok(Ok(())) => start.elapsed().as_millis(),
        _ => 0,
    };

    let mut motd = String::new();
    flatten_chat(&json["description"], &mut motd);
    Ok(ServerStatus {
        online: json["players"]["online"].as_i64().unwrap_or(0),
        max: json["players"]["max"].as_i64().unwrap_or(0),
        motd: strip_formatting(&motd).trim().to_string(),
        version: strip_formatting(json["version"]["name"].as_str().unwrap_or("")),
        latency_ms,
    })
}

fn flatten_chat(v: &serde_json::Value, out: &mut String) {
    match v {
        serde_json::Value::String(s) => out.push_str(s),
        serde_json::Value::Array(a) => a.iter().for_each(|e| flatten_chat(e, out)),
        serde_json::Value::Object(o) => {
            if let Some(t) = o.get("text") {
                flatten_chat(t, out);
            }
            if let Some(extra) = o.get("extra") {
                flatten_chat(extra, out);
            }
        }
        _ => {}
    }
}

/// A §-kódok (színek, formázás) eltávolítása.
fn strip_formatting(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        if c == '§' {
            chars.next();
        } else {
            out.push(c);
        }
    }
    out
}

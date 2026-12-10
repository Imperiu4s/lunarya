// Kétlépcsős azonosítás (TOTP, RFC 6238): 30 másodperces, 6 jegyű kódok egy hitelesítő alkalmazásból,
// és egyszer használatos helyreállítási kódok arra az esetre, ha a telefon elveszik.
import crypto from 'node:crypto';
import { sha256 } from './util.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32Encode(crypto.randomBytes(20));

export function totpCode(secret, step = Math.floor(Date.now() / 30_000)) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

/** A kód az előző, a jelenlegi vagy a következő 30 mp-es ablakban érvényes (óraeltérés). */
export function verifyTotp(secret, code) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secret) return false;
  const step = Math.floor(Date.now() / 30_000);
  return [-1, 0, 1].some((d) => crypto.timingSafeEqual(Buffer.from(totpCode(secret, step + d)), Buffer.from(c)));
}

export function otpauthUrl(secret, username) {
  const label = encodeURIComponent(`Lunarya:${username}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=Lunarya&algorithm=SHA1&digits=6&period=30`;
}

/** 8 helyreállítási kód (XXXXX-XXXXX); a fiókhoz csak a hash-ük kerül. */
export function newRecoveryCodes() {
  const codes = Array.from({ length: 8 }, () => {
    const raw = base32Encode(crypto.randomBytes(7)).slice(0, 10);
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  return { codes, hashes: codes.map((c) => sha256(c)) };
}

export const normalizeRecovery = (v) => {
  const raw = String(v || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  return raw.length === 10 ? `${raw.slice(0, 5)}-${raw.slice(5)}` : null;
};

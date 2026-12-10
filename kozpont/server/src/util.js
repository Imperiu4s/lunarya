import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { q, now } from './db.js';

const scrypt = promisify(crypto.scrypt);

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const fail = (status, message, extra) => {
  throw new HttpError(status, message, extra);
};

// ── Ellenőrzések ─────────────────────────────────────────────────────

export const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function checkUsername(v) {
  const s = String(v ?? '').trim();
  if (!USERNAME_RE.test(s)) {
    fail(400, 'A játékosnév 3–16 karakter lehet, csak angol betűkkel, számokkal és aláhúzással.', { field: 'username' });
  }
  return s;
}

export function checkEmail(v) {
  const s = String(v ?? '').trim();
  if (s.length > 254 || !EMAIL_RE.test(s)) fail(400, 'Adj meg egy érvényes e-mail-címet.', { field: 'email' });
  return s;
}

export function checkPassword(v) {
  const s = String(v ?? '');
  if (s.length < 8) fail(400, 'A jelszó legalább 8 karakter legyen.', { field: 'password' });
  if (s.length > 128) fail(400, 'A jelszó legfeljebb 128 karakter lehet.', { field: 'password' });
  if (!/[A-Za-zÁ-űá-ű]/.test(s) || !/\d/.test(s)) {
    fail(400, 'A jelszóban legyen betű és szám is.', { field: 'password' });
  }
  return s;
}

export function text(v, { min = 1, max = 2000, field, name = 'A mező' } = {}) {
  const s = String(v ?? '').trim();
  if (s.length < min) fail(400, `${name} túl rövid.`, { field });
  if (s.length > max) fail(400, `${name} legfeljebb ${max} karakter lehet.`, { field });
  return s;
}

export function int(v, { min = -Infinity, max = Infinity, name = 'Az érték' } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${name} érvénytelen.`);
  return n;
}

// ── Jelszó, tokenek ──────────────────────────────────────────────────

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, 'base64');
  const key = await scrypt(String(password).normalize('NFKC'), Buffer.from(salt, 'base64'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return crypto.timingSafeEqual(key, expected);
}

/** Időzítést nem eláruló „üres” jelszóellenőrzés, ha nincs ilyen felhasználó. */
let dummyHash;
export async function dummyVerify(password) {
  dummyHash ??= await hashPassword('lunarya-dummy-1');
  await verifyPassword(password, dummyHash);
  return false;
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

/** A Minecraft offline UUID-ja („OfflinePlayer:<név>” MD5-je, 3-as verzió). */
export function offlineUuid(name) {
  const b = crypto.createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest();
  b[6] = (b[6] & 0x0f) | 0x30;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ── Kérésgyakoriság-korlát ───────────────────────────────────────────

const buckets = new Map();

/** Egyszerű csúszóablakos korlát: `max` próbálkozás `windowMs` alatt kulcsonként. */
export function limit(key, max, windowMs) {
  const t = Date.now();
  let b = buckets.get(key);
  if (!b || t - b.start > windowMs) {
    b = { start: t, count: 0 };
    buckets.set(key, b);
  }
  b.count++;
  if (b.count > max) {
    const wait = Math.ceil((b.start + windowMs - t) / 60000);
    fail(429, `Túl sok próbálkozás. Próbáld újra ${wait} perc múlva.`);
  }
}

export function rateLimit(name, max, windowMs) {
  return (req, _res, next) => {
    limit(`${name}|${req.ip}`, max, windowMs);
    next();
  };
}

setInterval(() => {
  const t = Date.now();
  for (const [k, b] of buckets) if (t - b.start > 3600_000) buckets.delete(k);
}, 600_000).unref();

// ── Napló ────────────────────────────────────────────────────────────

export function audit(req, action, target, data, actorId = req?.user?.id) {
  q.run(
    'INSERT INTO audit_log (actor_id, action, target, data, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    actorId ?? null,
    action,
    target == null ? null : String(target),
    data == null ? null : JSON.stringify(data),
    req?.ip ?? null,
    now(),
  );
}

export function parseJson(s, fallback = {}) {
  try {
    return JSON.parse(s) ?? fallback;
  } catch {
    return fallback;
  }
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Munkamenetek: a weboldal HttpOnly sütit, a launcher Bearer tokent használ.
import crypto from 'node:crypto';
import { config } from './config.js';
import { q, now } from './db.js';
import { fail, randomToken, sha256 } from './util.js';
import { hasPerm, userPerms } from './perms.js';

export const COOKIE = 'lunarya_session';
const DAY = 86_400_000;
const ROLES = ['user', 'support', 'admin'];

export function createSession(user, kind, req, device) {
  const token = randomToken(32);
  const t = now();
  const days = kind === 'launcher' ? config.sessionDays.launcher : config.sessionDays.web;
  q.run(
    'INSERT INTO sessions (id, user_id, kind, device, ip, created_at, last_used_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    sha256(token),
    user.id,
    kind,
    device ? String(device).slice(0, 120) : null,
    req.ip ?? null,
    t,
    t,
    t + days * DAY,
  );
  return token;
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: config.sessionDays.web * DAY,
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Minden kérésnél: ha van érvényes munkamenet, req.user és req.session beállítva. */
const LAUNCHER_PATHS = ['/api/auth/me', '/api/auth/logout', '/api/game/', '/api/plus/'];

export function loadUser(req, _res, next) {
  let token = null;
  let via = null;
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) {
    token = auth.slice(7).trim();
    via = 'bearer';
  } else {
    token = readCookie(req, COOKIE);
    via = token ? 'cookie' : null;
  }
  req.authVia = via;
  if (token && token.length < 200) {
    const id = sha256(token);
    const s = q.get('SELECT * FROM sessions WHERE id = ?', id);
    const t = now();
    // A launcher tokenje csak a játékhoz kell: a weboldal többi részéhez (vásárlás, jelszó…) nem jó.
    const allowed = s && (s.kind !== 'launcher' || LAUNCHER_PATHS.some((p) => req.originalUrl.startsWith(p)));
    if (s && s.expires_at > t && allowed) {
      const u = liftExpiredBan(q.get('SELECT * FROM users WHERE id = ?', s.user_id));
      if (u) {
        req.session = s;
        req.user = u;
        if (t - s.last_used_at > 300_000) {
          q.run('UPDATE sessions SET last_used_at = ?, ip = ? WHERE id = ?', t, req.ip ?? null, id);
        }
      }
    }
  }
  next();
}

/**
 * Sütivel hitelesített, állapotot módosító kérés csak a saját oldalunkról jöhet
 * (CSRF elleni védelem). A launcher Bearer tokent küld, arra ez nem vonatkozik.
 */
export function sameOrigin(req, _res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' || req.authVia !== 'cookie') {
    return next();
  }
  const origin = req.headers.origin;
  const site = req.headers['sec-fetch-site'];
  const allowed = new URL(config.publicUrl).origin;
  if (origin ? origin === allowed : site === 'same-origin' || site === undefined) return next();
  fail(403, 'Érvénytelen kérés (más oldalról érkezett).');
}

export function requireUser(req, _res, next) {
  if (!req.user) fail(401, 'Ehhez be kell jelentkezned.');
  const allowed = ['/api/tickets', '/api/auth', '/api/sanction'].some((p) => req.originalUrl.startsWith(p));
  if (req.user.banned && !allowed) {
    // kitiltva is írhat ticketet (fellebbezés) és csökkentheti az ideiglenes kitiltását, mást nem tehet
    if (req.method !== 'GET') fail(403, 'A fiókod ki van tiltva. Ticketben fellebbezhetsz.');
  }
  next();
}

export function requireRole(role) {
  const min = ROLES.indexOf(role);
  return (req, _res, next) => {
    if (!req.user) fail(401, 'Ehhez be kell jelentkezned.');
    if (ROLES.indexOf(req.user.role) < min) fail(403, 'Ehhez nincs jogosultságod.');
    next();
  };
}

/** Ticketeket kezelő csapattag (a Jogok oldalon a „Ticketek kezelése” jog). */
export function isStaff(user) {
  return hasPerm(user, 'tickets');
}

/** A lejárt ideiglenes kitiltást feloldja; a (frissített) felhasználót adja vissza. */
export function liftExpiredBan(u) {
  if (u?.banned && u.ban_expires_at && u.ban_expires_at <= now()) {
    q.run('UPDATE users SET banned = 0, ban_reason = NULL, ban_expires_at = NULL WHERE id = ?', u.id);
    return { ...u, banned: 0, ban_reason: null, ban_expires_at: null };
  }
  return u;
}

/** Az egyéni kedvezmény (%), ha még érvényes. */
export function personalDiscount(u) {
  if (!u?.discount) return 0;
  if (u.discount_expires_at && u.discount_expires_at <= now()) return 0;
  return u.discount;
}

/** A felhasználó adatai a kliensnek (jelszó és belső mezők nélkül). */
export function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    uuid: u.uuid,
    email: u.email,
    emailVerified: Boolean(u.email_verified),
    role: u.role,
    credits: u.credits,
    rank: u.rank_expires_at && u.rank_expires_at < now() ? null : u.rank,
    rankExpiresAt: u.rank_expires_at,
    skin: u.skin_hash ? { url: `${config.publicUrl}/textures/skins/${u.skin_hash}.png`, model: u.skin_model } : null,
    capeId: u.cape_id,
    banned: Boolean(u.banned),
    banReason: u.ban_reason,
    banExpiresAt: u.ban_expires_at ?? null,
    createdAt: u.created_at,
    perms: userPerms(u),
    discount: personalDiscount(u),
    discountExpiresAt: personalDiscount(u) ? u.discount_expires_at ?? null : null,
    twoFactor: Boolean(u.totp_enabled),
    newsletter: Boolean(u.newsletter),
    casinoSpins: u.casino_spins ?? 0,
    creatorCode: u.creator_code || null,
  };
}

export function endUserSessions(userId, exceptId) {
  if (exceptId) q.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', userId, exceptId);
  else q.run('DELETE FROM sessions WHERE user_id = ?', userId);
}

export function serverKey(req, _res, next) {
  const key = Buffer.from(String(req.headers['x-server-key'] || ''));
  const ok = key.length > 0 && config.serverKeys.some((k) => {
    const b = Buffer.from(k);
    return b.length === key.length && crypto.timingSafeEqual(b, key);
  });
  if (!ok) {
    fail(401, 'Érvénytelen szerverkulcs.');
  }
  req.serverName = String(req.headers['x-server-name'] || 'ismeretlen').slice(0, 40);
  next();
}

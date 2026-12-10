// Regisztráció, bejelentkezés (weboldal és launcher), e-mail-megerősítés, jelszó-visszaállítás.
import { Router } from 'express';
import { config } from '../config.js';
import { q, tx, now } from '../db.js';
import {
  clearSessionCookie,
  createSession,
  endUserSessions,
  liftExpiredBan,
  publicUser,
  requireUser,
  setSessionCookie,
} from '../auth.js';
import { sendReset, sendVerify } from '../mail.js';
import { nameVerdict } from '../names.js';
import { normalizeRecovery, verifyTotp } from '../totp.js';
import { rewardCreatorCode } from './community.js';
import {
  audit,
  parseJson,
  checkEmail,
  checkPassword,
  checkUsername,
  dummyVerify,
  fail,
  hashPassword,
  limit,
  offlineUuid,
  randomToken,
  rateLimit,
  sha256,
  verifyPassword,
} from '../util.js';

const router = Router();
const HOUR = 3_600_000;

export function issueEmailToken(user, kind, ttlMs, newEmail = null) {
  const token = randomToken(24);
  q.run('UPDATE email_tokens SET used_at = ? WHERE user_id = ? AND kind = ? AND used_at IS NULL', now(), user.id, kind);
  q.run(
    'INSERT INTO email_tokens (id, user_id, kind, new_email, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    sha256(token),
    user.id,
    kind,
    newEmail,
    now(),
    now() + ttlMs,
  );
  return token;
}

router.post('/register', rateLimit('register', 8, HOUR), async (req, res) => {
  const username = checkUsername(req.body?.username);
  const email = checkEmail(req.body?.email);
  const password = checkPassword(req.body?.password);
  if (req.body?.terms !== true) fail(400, 'A regisztrációhoz el kell fogadnod a szabályzatot.', { field: 'terms' });
  const verdict = nameVerdict(username);
  if (!verdict.ok) fail(400, verdict.reason, { field: 'username' });
  const creatorCode = String(req.body?.creatorCode || '').trim().toUpperCase();
  let creator = null;
  if (creatorCode) {
    const t = now();
    creator = q.get("SELECT * FROM coupons WHERE code_upper = ? AND kind = 'creator'", creatorCode);
    if (!creator || !creator.active || (creator.starts_at && creator.starts_at > t) || (creator.ends_at && creator.ends_at <= t)) {
      fail(400, 'Nincs ilyen érvényes creator kód.', { field: 'creatorCode' });
    }
    if (creator.max_uses && creator.uses >= creator.max_uses) fail(400, 'Ezt a creator kódot már nem lehet használni.', { field: 'creatorCode' });
  }
  if (q.get('SELECT 1 FROM users WHERE username_lower = ?', username.toLowerCase())) {
    fail(409, 'Ez a játékosnév már foglalt.', { field: 'username' });
  }
  if (q.get('SELECT 1 FROM users WHERE email_lower = ?', email.toLowerCase())) {
    fail(409, 'Ezzel az e-mail-címmel már regisztráltak.', { field: 'email' });
  }
  const hash = await hashPassword(password);
  const user = tx(() => {
    // a hash számítása alatt más is regisztrálhatott ugyanígy
    if (q.get('SELECT 1 FROM users WHERE username_lower = ? OR email_lower = ?', username.toLowerCase(), email.toLowerCase())) {
      fail(409, 'Ez a játékosnév vagy e-mail-cím már foglalt.');
    }
    const r = q.run(
      `INSERT INTO users (username, username_lower, uuid, email, email_lower, password_hash, email_verified, created_at, newsletter, creator_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      username,
      username.toLowerCase(),
      offlineUuid(username),
      email,
      email.toLowerCase(),
      hash,
      config.requireEmailVerification ? 0 : 1,
      now(),
      req.body?.newsletter === true ? 1 : 0,
      creator ? creator.code : null,
    );
    if (creator) {
      q.run('UPDATE coupons SET uses = uses + 1 WHERE id = ?', creator.id);
      q.run('INSERT OR IGNORE INTO coupon_uses (coupon_id, user_id, created_at) VALUES (?, ?, ?)', creator.id, r.lastInsertRowid, now());
    }
    return q.get('SELECT * FROM users WHERE id = ?', r.lastInsertRowid);
  });
  audit(req, 'register', user.username, creator ? { creatorCode: creator.code } : null, user.id);
  // megerősítés nélkül a creator kód jutalma azonnal jár
  if (creator && !config.requireEmailVerification) rewardCreatorCode(user.id);
  if (config.requireEmailVerification) {
    await sendVerify(user, issueEmailToken(user, 'verify', 48 * HOUR));
  }
  const token = createSession(user, 'web', req, req.headers['user-agent']);
  setSessionCookie(res, token);
  res.status(201).json({ user: publicUser(user), needsVerification: config.requireEmailVerification });
});

async function login(req) {
  const login = String(req.body?.login ?? req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (!login || !password) fail(400, 'Add meg a játékosneved (vagy e-mail-címed) és a jelszavad.');
  limit(`login-ip|${req.ip}`, 20, 15 * 60_000);
  limit(`login-acc|${login.toLowerCase()}`, 8, 15 * 60_000);
  const user = login.includes('@')
    ? q.get('SELECT * FROM users WHERE email_lower = ?', login.toLowerCase())
    : q.get('SELECT * FROM users WHERE username_lower = ?', login.toLowerCase());
  const ok = user ? await verifyPassword(password, user.password_hash) : await dummyVerify(password);
  if (!user || !ok) fail(401, 'Hibás játékosnév/e-mail vagy jelszó.');
  return liftExpiredBan(user);
}

/**
 * Kétlépcsős azonosítás: ha be van kapcsolva, a jelszó után a hitelesítő alkalmazás kódja
 * (vagy egy helyreállítási kód) is kell. Igazat ad, ha a belépés mehet tovább.
 */
function secondFactor(req, user) {
  if (!user.totp_enabled) return true;
  const code = String(req.body?.code || '').trim();
  if (!code) return false;
  limit(`2fa|${user.id}`, 10, 15 * 60_000);
  if (verifyTotp(user.totp_secret, code)) return true;
  const rec = normalizeRecovery(code);
  if (rec) {
    const hashes = parseJson(user.recovery_codes, []);
    const h = sha256(rec);
    if (hashes.includes(h)) {
      q.run('UPDATE users SET recovery_codes = ? WHERE id = ?', JSON.stringify(hashes.filter((x) => x !== h)), user.id);
      audit(req, '2fa.recovery-used', user.id, { left: hashes.length - 1 }, user.id);
      return true;
    }
  }
  fail(401, 'Hibás kód. Írd be a hitelesítő alkalmazásban látható 6 jegyű kódot, vagy egy helyreállítási kódot.', { field: 'code', code: '2fa' });
}

// Weboldal: HttpOnly sütiben marad a munkamenet.
router.post('/login', async (req, res) => {
  const user = await login(req);
  if (!secondFactor(req, user)) return res.json({ twoFactor: true });
  q.run('UPDATE users SET last_login_at = ? WHERE id = ?', now(), user.id);
  const token = createSession(user, 'web', req, req.headers['user-agent']);
  setSessionCookie(res, token);
  audit(req, 'login.web', user.username, null, user.id);
  res.json({ user: publicUser(user) });
});

// Launcher: a token a válaszban jön, a launcher titkosítva tárolja.
router.post('/launcher-login', async (req, res) => {
  const user = await login(req);
  q.run('UPDATE users SET last_login_at = ? WHERE id = ?', now(), user.id);
  if (config.requireEmailVerification && !user.email_verified) {
    fail(403, 'Előbb erősítsd meg az e-mail-címed (a regisztrációkor küldött levélben).', { code: 'unverified' });
  }
  if (user.banned) fail(403, `A fiókod ki van tiltva${user.ban_reason ? `: ${user.ban_reason}` : '.'}`, { code: 'banned' });
  const device = String(req.body?.device || 'Lunarya Launcher').slice(0, 80);
  const token = createSession(user, 'launcher', req, device);
  audit(req, 'login.launcher', user.username, { device }, user.id);
  res.json({ token, user: publicUser(user) });
});

router.post('/logout', (req, res) => {
  if (req.session) q.run('DELETE FROM sessions WHERE id = ?', req.session.id);
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: publicUser(req.user), session: { kind: req.session.kind } });
});

router.post('/verify-email', (req, res) => {
  const token = String(req.body?.token || '');
  const row = q.get('SELECT * FROM email_tokens WHERE id = ?', sha256(token));
  if (!row || row.used_at || row.expires_at < now() || !['verify', 'email'].includes(row.kind)) {
    fail(400, 'A megerősítő link érvénytelen vagy lejárt. Kérj újat a fiókodban.');
  }
  tx(() => {
    q.run('UPDATE email_tokens SET used_at = ? WHERE id = ?', now(), row.id);
    if (row.kind === 'email') {
      if (q.get('SELECT 1 FROM users WHERE email_lower = ? AND id != ?', row.new_email.toLowerCase(), row.user_id)) {
        fail(409, 'Ezt az e-mail-címet közben más használatba vette.');
      }
      q.run(
        'UPDATE users SET email = ?, email_lower = ?, email_verified = 1 WHERE id = ?',
        row.new_email,
        row.new_email.toLowerCase(),
        row.user_id,
      );
    } else {
      q.run('UPDATE users SET email_verified = 1 WHERE id = ?', row.user_id);
    }
  });
  rewardCreatorCode(row.user_id);
  res.json({ ok: true, kind: row.kind });
});

router.post('/resend-verification', requireUser, rateLimit('resend', 3, HOUR), async (req, res) => {
  if (req.user.email_verified) return res.json({ ok: true, already: true });
  await sendVerify(req.user, issueEmailToken(req.user, 'verify', 48 * HOUR));
  res.json({ ok: true });
});

router.post('/forgot-password', rateLimit('forgot', 5, HOUR), async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const user = email ? q.get('SELECT * FROM users WHERE email_lower = ?', email) : null;
  if (user) await sendReset(user, issueEmailToken(user, 'reset', HOUR));
  // akkor is sikert jelzünk, ha nincs ilyen cím (ne lehessen címeket kipuhatolni)
  res.json({ ok: true });
});

router.post('/reset-password', rateLimit('reset', 10, HOUR), async (req, res) => {
  const row = q.get('SELECT * FROM email_tokens WHERE id = ?', sha256(String(req.body?.token || '')));
  if (!row || row.kind !== 'reset' || row.used_at || row.expires_at < now()) {
    fail(400, 'A visszaállító link érvénytelen vagy lejárt. Kérj újat.');
  }
  const password = checkPassword(req.body?.password);
  const hash = await hashPassword(password);
  tx(() => {
    q.run('UPDATE email_tokens SET used_at = ? WHERE id = ?', now(), row.id);
    // aki a levelet megkapta, az birtokolja a címet: egyben meg is erősítjük
    q.run('UPDATE users SET password_hash = ?, email_verified = 1 WHERE id = ?', hash, row.user_id);
    endUserSessions(row.user_id);
  });
  audit(req, 'password.reset', row.user_id, null, row.user_id);
  res.json({ ok: true });
});

export default router;

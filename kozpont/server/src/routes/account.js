// A bejelentkezett játékos saját adatai: jelszó, e-mail, munkamenetek, skin, köpeny, előzmények.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { config } from '../config.js';
import { q, now } from '../db.js';
import { endUserSessions, publicUser, requireUser } from '../auth.js';
import { sendEmailChange } from '../mail.js';
import { issueEmailToken } from './auth.js';
import { newRecoveryCodes, newSecret, otpauthUrl, verifyTotp } from '../totp.js';
import {
  audit,
  checkEmail,
  checkPassword,
  fail,
  hashPassword,
  int,
  limit,
  parseJson,
  rateLimit,
  sha256,
  text,
  verifyPassword,
} from '../util.js';

const router = Router();
router.use(requireUser);

router.get('/', (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post('/password', rateLimit('pw', 10, 3_600_000), async (req, res) => {
  if (!(await verifyPassword(String(req.body?.current || ''), req.user.password_hash))) {
    fail(400, 'A jelenlegi jelszó nem stimmel.', { field: 'current' });
  }
  const password = checkPassword(req.body?.password);
  q.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(password), req.user.id);
  // a többi eszközön (más böngésző, launcher) újra be kell jelentkezni
  endUserSessions(req.user.id, req.session.id);
  audit(req, 'password.change', req.user.id);
  res.json({ ok: true });
});

router.post('/email', rateLimit('email', 5, 3_600_000), async (req, res) => {
  if (!(await verifyPassword(String(req.body?.password || ''), req.user.password_hash))) {
    fail(400, 'A jelszó nem stimmel.', { field: 'password' });
  }
  const email = checkEmail(req.body?.email);
  if (q.get('SELECT 1 FROM users WHERE email_lower = ?', email.toLowerCase())) {
    fail(409, 'Ezzel az e-mail-címmel már regisztráltak.', { field: 'email' });
  }
  await sendEmailChange(req.user, email, issueEmailToken(req.user, 'email', 48 * 3_600_000, email));
  audit(req, 'email.change.request', req.user.id, { email });
  res.json({ ok: true });
});

// ── Munkamenetek (bejelentkezett eszközök) ───────────────────────────

router.get('/sessions', (req, res) => {
  const rows = q.all(
    'SELECT id, kind, device, ip, created_at, last_used_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_used_at DESC',
    req.user.id,
    now(),
  );
  res.json({
    sessions: rows.map((s) => ({
      id: s.id.slice(0, 16),
      kind: s.kind,
      device: s.device,
      ip: s.ip,
      createdAt: s.created_at,
      lastUsedAt: s.last_used_at,
      current: s.id === req.session.id,
    })),
  });
});

router.delete('/sessions/:id', (req, res) => {
  const prefix = String(req.params.id).replace(/[^0-9a-f]/g, '');
  if (prefix.length !== 16) fail(400, 'Érvénytelen munkamenet.');
  q.run("DELETE FROM sessions WHERE user_id = ? AND substr(id, 1, 16) = ?", req.user.id, prefix);
  res.json({ ok: true });
});

router.post('/sessions/logout-all', (req, res) => {
  endUserSessions(req.user.id, req.session.id);
  res.json({ ok: true });
});

// ── Skin és köpeny ───────────────────────────────────────────────────

export function textureDir(kind) {
  const dir = path.join(config.dataDir, 'textures', kind);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** PNG ellenőrzése: valódi PNG-e, és a megadott méretű-e. */
export function checkPng(buf, sizes) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(sig) || buf.toString('latin1', 12, 16) !== 'IHDR') {
    fail(400, 'Csak PNG-képet tölthetsz fel.');
  }
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (!sizes.some(([sw, sh]) => sw === w && sh === h)) {
    fail(400, `A kép mérete ${w}×${h}; ${sizes.map(([a, b]) => `${a}×${b}`).join(' vagy ')} kell.`);
  }
  return { w, h };
}

export function decodeImage(v, maxBytes = 48 * 1024) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
  if (!m) fail(400, 'Hiányzik a kép (PNG).');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > maxBytes) fail(400, `A kép túl nagy (legfeljebb ${Math.round(maxBytes / 1024)} KB).`);
  return buf;
}

router.post('/skin', rateLimit('skin', 30, 3_600_000), (req, res) => {
  const buf = decodeImage(req.body?.image);
  checkPng(buf, [[64, 64]]);
  const model = req.body?.model === 'slim' ? 'slim' : 'classic';
  const hash = sha256(buf);
  assertTextureAllowed(hash);
  fs.writeFileSync(path.join(textureDir('skins'), `${hash}.png`), buf);
  q.run('UPDATE users SET skin_hash = ?, skin_model = ? WHERE id = ?', hash, model, req.user.id);
  audit(req, 'skin.upload', req.user.id, { hash });
  res.json({ user: publicUser(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
});

/** A csapat által letiltott képet senki sem töltheti fel újra. */
export function assertTextureAllowed(hash) {
  if (q.get('SELECT 1 FROM banned_textures WHERE hash = ?', hash)) fail(403, 'Ezt a képet a csapat letiltotta, nem tölthető fel.');
}

router.post('/skin/model', (req, res) => {
  const model = req.body?.model === 'slim' ? 'slim' : 'classic';
  q.run('UPDATE users SET skin_model = ? WHERE id = ?', model, req.user.id);
  res.json({ user: publicUser(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
});

router.delete('/skin', (req, res) => {
  q.run('UPDATE users SET skin_hash = NULL WHERE id = ?', req.user.id);
  res.json({ user: publicUser(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
});

router.get('/cosmetics', (req, res) => {
  const rows = q.all(
    `SELECT c.id, c.type, c.name, c.texture_hash, uc.created_at FROM user_cosmetics uc
     JOIN cosmetics c ON c.id = uc.cosmetic_id WHERE uc.user_id = ? ORDER BY uc.created_at DESC`,
    req.user.id,
  );
  res.json({
    equipped: req.user.cape_id,
    cosmetics: rows.map((c) => ({
      id: c.id,
      type: c.type,
      name: c.name,
      texture: c.texture_hash ? `${config.publicUrl}/textures/capes/${c.texture_hash}.png` : null,
      acquiredAt: c.created_at,
    })),
  });
});

router.post('/cape', (req, res) => {
  const id = req.body?.id ?? null;
  if (id !== null) {
    const owned = q.get('SELECT 1 FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', req.user.id, String(id));
    if (!owned) fail(403, 'Ez a köpeny nem a tiéd.');
  }
  q.run('UPDATE users SET cape_id = ? WHERE id = ?', id === null ? null : String(id), req.user.id);
  res.json({ ok: true, equipped: id });
});

// ── Előzmények ───────────────────────────────────────────────────────

router.get('/transactions', (req, res) => {
  const search = String(req.query.q || '').trim().toLocaleLowerCase('hu-HU');
  const from = Number(req.query.from) || 0;
  const to = Number(req.query.to) || 8.64e15;
  // az SQLite lower() csak az angol betűket ismeri, ezért az ékezetes keresés itt történik
  const rows = q
    .all(
      'SELECT id, amount, balance_after, reason, created_at FROM credit_transactions WHERE user_id = ? AND created_at >= ? AND created_at < ? ORDER BY id DESC LIMIT 2000',
      req.user.id,
      from,
      to,
    )
    .filter((r) => !search || r.reason.toLocaleLowerCase('hu-HU').includes(search))
    .slice(0, 300);
  res.json({ transactions: rows.map((r) => ({ id: r.id, amount: r.amount, balance: r.balance_after, reason: r.reason, createdAt: r.created_at })) });
});

router.get('/orders', (req, res) => {
  const rows = q.all(
    `SELECT o.id, o.product_name, o.price, o.status, o.note, o.created_at,
       (SELECT COUNT(*) FROM deliveries d WHERE d.order_id = o.id AND d.status = 'pending') AS pending
     FROM orders o WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 100`,
    req.user.id,
  );
  res.json({
    orders: rows.map((o) => ({
      id: o.id,
      product: o.product_name,
      price: o.price,
      status: o.status,
      note: o.note,
      pendingDeliveries: o.pending,
      createdAt: o.created_at,
    })),
  });
});

// ── Alap skinek és köpenyek, skin-beküldések ─────────────────────

const libView = (r) => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  model: r.model,
  url: `${config.publicUrl}/textures/${r.kind === 'cape' ? 'capes' : 'skins'}/${r.texture_hash}.png`,
  author: r.author_name,
  hidden: Boolean(r.hidden),
  createdAt: r.created_at,
});
export { libView };

router.get('/skin/library', (_req, res) => {
  res.json({ items: q.all('SELECT * FROM skin_library WHERE hidden = 0 ORDER BY kind, created_at DESC').map(libView) });
});

/** Egy alap skin vagy köpeny beállítása (a köpeny a kozmetikumok közé kerül). */
router.post('/skin/library/:id', (req, res) => {
  const r = q.get('SELECT * FROM skin_library WHERE id = ? AND hidden = 0', int(req.params.id, { min: 1 }));
  if (!r) fail(404, 'Ez az elem már nem érhető el.');
  if (r.kind === 'cape') {
    const cid = `lib_${r.id}`;
    q.run(
      `INSERT INTO cosmetics (id, type, name, texture_hash, created_at) VALUES (?, 'cape', ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, texture_hash = excluded.texture_hash`,
      cid,
      r.name,
      r.texture_hash,
      now(),
    );
    q.run('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, ?, ?, ?)', req.user.id, cid, 'library', now());
    q.run('UPDATE users SET cape_id = ? WHERE id = ?', cid, req.user.id);
  } else {
    q.run('UPDATE users SET skin_hash = ?, skin_model = ? WHERE id = ?', r.texture_hash, r.model, req.user.id);
  }
  audit(req, 'skin.library', req.user.id, { id: r.id });
  res.json({ user: publicUser(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
});

const SUB_STATUS = { pending: 'Elbírálásra vár', accepted: 'Elfogadva', rejected: 'Elutasítva', expired: 'Lejárt' };

export function expireSubmissions() {
  q.run("UPDATE skin_submissions SET status = 'expired', reviewed_at = ? WHERE status = 'pending' AND created_at < ?", now(), now() - 3 * 86_400_000);
}

router.get('/skin/submissions', (req, res) => {
  expireSubmissions();
  const rows = q.all('SELECT * FROM skin_submissions WHERE user_id = ? ORDER BY id DESC LIMIT 30', req.user.id);
  res.json({
    submissions: rows.map((r) => ({
      id: r.id,
      name: r.name,
      model: r.model,
      url: `${config.publicUrl}/textures/skins/${r.texture_hash}.png`,
      status: r.status,
      statusLabel: SUB_STATUS[r.status],
      reason: r.reason,
      createdAt: r.created_at,
    })),
  });
});

router.post('/skin/submissions', (req, res) => {
  limit(`skinsub|${req.user.id}`, 10, 3_600_000);
  expireSubmissions();
  if (q.get("SELECT COUNT(*) AS n FROM skin_submissions WHERE user_id = ? AND status = 'pending'", req.user.id).n >= 3) {
    fail(400, 'Egyszerre legfeljebb 3 beküldésed várhat elbírálásra.');
  }
  const name = text(req.body?.name, { min: 2, max: 40, name: 'A név', field: 'name' });
  const buf = decodeImage(req.body?.image);
  checkPng(buf, [[64, 64]]);
  const hash = sha256(buf);
  assertTextureAllowed(hash);
  fs.writeFileSync(path.join(textureDir('skins'), `${hash}.png`), buf);
  q.run(
    'INSERT INTO skin_submissions (user_id, name, texture_hash, model, created_at) VALUES (?, ?, ?, ?, ?)',
    req.user.id,
    name,
    hash,
    req.body?.model === 'slim' ? 'slim' : 'classic',
    now(),
  );
  res.status(201).json({ ok: true });
});

router.delete('/skin/submissions', (req, res) => {
  q.run("DELETE FROM skin_submissions WHERE user_id = ? AND status != 'pending'", req.user.id);
  res.json({ ok: true });
});

// ── Kétlépcsős azonosítás (2FA) ──────────────────────────────────

async function checkPw(req) {
  limit(`pwcheck|${req.user.id}`, 10, 15 * 60_000);
  if (!(await verifyPassword(String(req.body?.password || ''), req.user.password_hash))) {
    fail(400, 'A jelszó nem stimmel.', { field: 'password' });
  }
}

router.get('/2fa', (req, res) => {
  res.json({ enabled: Boolean(req.user.totp_enabled), recoveryLeft: parseJson(req.user.recovery_codes, []).length });
});

/** 1. lépés: új titok (még nem kapcsol be, csak ha a kódot is megerősíti). */
router.post('/2fa/setup', async (req, res) => {
  if (req.user.totp_enabled) fail(400, 'A kétlépcsős azonosítás már be van kapcsolva.');
  await checkPw(req);
  const secret = newSecret();
  q.run('UPDATE users SET totp_secret = ? WHERE id = ?', secret, req.user.id);
  res.json({ secret, url: otpauthUrl(secret, req.user.username) });
});

router.post('/2fa/enable', (req, res) => {
  limit(`2faenable|${req.user.id}`, 10, 15 * 60_000);
  if (req.user.totp_enabled) fail(400, 'A kétlépcsős azonosítás már be van kapcsolva.');
  if (!verifyTotp(req.user.totp_secret, req.body?.code)) fail(400, 'Hibás kód. Nézd meg újra az alkalmazásban.', { field: 'code' });
  const { codes, hashes } = newRecoveryCodes();
  q.run('UPDATE users SET totp_enabled = 1, recovery_codes = ? WHERE id = ?', JSON.stringify(hashes), req.user.id);
  endUserSessions(req.user.id, req.session.id);
  audit(req, '2fa.enable', req.user.id);
  res.json({ ok: true, recoveryCodes: codes });
});

router.post('/2fa/recovery', async (req, res) => {
  if (!req.user.totp_enabled) fail(400, 'A kétlépcsős azonosítás nincs bekapcsolva.');
  await checkPw(req);
  const { codes, hashes } = newRecoveryCodes();
  q.run('UPDATE users SET recovery_codes = ? WHERE id = ?', JSON.stringify(hashes), req.user.id);
  audit(req, '2fa.recovery', req.user.id);
  res.json({ recoveryCodes: codes });
});

router.post('/2fa/disable', async (req, res) => {
  if (!req.user.totp_enabled) fail(400, 'A kétlépcsős azonosítás nincs bekapcsolva.');
  await checkPw(req);
  q.run('UPDATE users SET totp_enabled = 0, totp_secret = NULL, recovery_codes = NULL WHERE id = ?', req.user.id);
  audit(req, '2fa.disable', req.user.id);
  res.json({ ok: true });
});

// ── Hírlevél ─────────────────────────────────────────────────────

router.post('/newsletter', (req, res) => {
  q.run('UPDATE users SET newsletter = ? WHERE id = ?', req.body?.on ? 1 : 0, req.user.id);
  res.json({ user: publicUser(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
});

export default router;

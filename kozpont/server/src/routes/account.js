// A bejelentkezett játékos saját adatai: jelszó, e-mail, munkamenetek, skin, köpeny, előzmények.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { config } from '../config.js';
import { q, now } from '../db.js';
import { endUserSessions, publicUser, requireUser } from '../auth.js';
import { sendEmailChange } from '../mail.js';
import { issueEmailToken } from './auth.js';
import {
  audit,
  checkEmail,
  checkPassword,
  fail,
  hashPassword,
  rateLimit,
  sha256,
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
  fs.writeFileSync(path.join(textureDir('skins'), `${hash}.png`), buf);
  q.run('UPDATE users SET skin_hash = ?, skin_model = ? WHERE id = ?', hash, model, req.user.id);
  audit(req, 'skin.upload', req.user.id, { hash });
  res.json({ user: publicUser(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
});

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
  const rows = q.all(
    'SELECT id, amount, balance_after, reason, created_at FROM credit_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 100',
    req.user.id,
  );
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

export default router;

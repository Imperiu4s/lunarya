// Adminfelület API-ja: felhasználók, kredit, termékek, kozmetikumok, hírek, kiosztások,
// fizetések, launcher-kiadások, napló. A support csak felhasználókat lát és tilthat.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { q, tx, now } from '../db.js';
import { endUserSessions, publicUser, requireRole } from '../auth.js';
import { addCredits, CATEGORIES, grantFree, productView, queueCommands } from '../store.js';
import { checkPng, decodeImage, textureDir } from './account.js';
import { newsView } from './content.js';
import { audit, fail, int, parseJson, sha256, text } from '../util.js';

const router = Router();
const admin = requireRole('admin');
router.use(requireRole('support'));

router.get('/stats', (_req, res) => {
  const day = now() - 86_400_000;
  const one = (sql, ...p) => Object.values(q.get(sql, ...p))[0] ?? 0;
  res.json({
    users: one('SELECT COUNT(*) FROM users'),
    usersToday: one('SELECT COUNT(*) FROM users WHERE created_at > ?', day),
    joinedToday: one('SELECT COUNT(*) FROM users WHERE last_join_at > ?', day),
    openTickets: one("SELECT COUNT(*) FROM tickets WHERE status IN ('open','waiting')"),
    pendingDeliveries: one("SELECT COUNT(*) FROM deliveries WHERE status IN ('pending','claimed')"),
    failedDeliveries: one("SELECT COUNT(*) FROM deliveries WHERE status = 'failed'"),
    creditsInCirculation: one('SELECT COALESCE(SUM(credits), 0) FROM users'),
    creditsSold30d: one("SELECT COALESCE(SUM(credits), 0) FROM tebex_payments WHERE status = 'credited' AND created_at > ?", now() - 30 * 86_400_000),
    orders30d: one('SELECT COUNT(*) FROM orders WHERE created_at > ?', now() - 30 * 86_400_000),
  });
});

// ── Felhasználók ─────────────────────────────────────────────────────

router.get('/users', (req, res) => {
  const search = String(req.query.q || '').trim().toLowerCase();
  const page = Math.max(0, Number(req.query.page) || 0);
  const like = `%${search.replace(/[%_]/g, '')}%`;
  const rows = search
    ? q.all('SELECT * FROM users WHERE username_lower LIKE ? OR email_lower LIKE ? ORDER BY id DESC LIMIT 50 OFFSET ?', like, like, page * 50)
    : q.all('SELECT * FROM users ORDER BY id DESC LIMIT 50 OFFSET ?', page * 50);
  res.json({ users: rows.map((u) => ({ ...publicUser(u), lastLoginAt: u.last_login_at, lastJoinAt: u.last_join_at })) });
});

function user(id) {
  const u = q.get('SELECT * FROM users WHERE id = ?', id);
  if (!u) fail(404, 'Nincs ilyen felhasználó.');
  return u;
}

router.get('/users/:id', (req, res) => {
  const u = user(int(req.params.id, { min: 1 }));
  res.json({
    user: { ...publicUser(u), lastLoginAt: u.last_login_at, lastJoinAt: u.last_join_at },
    transactions: q.all('SELECT * FROM credit_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50', u.id),
    orders: q.all('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50', u.id),
    deliveries: q.all('SELECT * FROM deliveries WHERE user_id = ? ORDER BY id DESC LIMIT 50', u.id),
    cosmetics: q.all('SELECT cosmetic_id, source, created_at FROM user_cosmetics WHERE user_id = ?', u.id),
    sessions: q.get('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND expires_at > ?', u.id, now()).n,
  });
});

router.post('/users/:id/credits', admin, (req, res) => {
  const u = user(int(req.params.id, { min: 1 }));
  const amount = int(req.body?.amount, { min: -10_000_000, max: 10_000_000, name: 'Az összeg' });
  if (!amount) fail(400, 'Az összeg nem lehet 0.');
  const reason = text(req.body?.reason || (amount > 0 ? 'Jóváírás' : 'Levonás'), { max: 120, name: 'Az indok' });
  const balance = addCredits(u.id, amount, reason, { actorId: req.user.id, allowNegative: Boolean(req.body?.allowNegative) });
  audit(req, 'admin.credits', u.id, { amount, reason });
  res.json({ ok: true, credits: balance });
});

router.post('/users/:id/role', admin, (req, res) => {
  const u = user(int(req.params.id, { min: 1 }));
  const role = String(req.body?.role || '');
  if (!['user', 'support', 'admin'].includes(role)) fail(400, 'Érvénytelen szerep.');
  if (u.id === req.user.id) fail(400, 'A saját szerepedet nem módosíthatod.');
  q.run('UPDATE users SET role = ? WHERE id = ?', role, u.id);
  audit(req, 'admin.role', u.id, { role });
  res.json({ ok: true });
});

router.post('/users/:id/ban', (req, res) => {
  const u = user(int(req.params.id, { min: 1 }));
  if (u.role === 'admin' && req.user.role !== 'admin') fail(403, 'Admint nem tilthatsz ki.');
  const banned = Boolean(req.body?.banned);
  const reason = banned ? text(req.body?.reason || 'Szabályszegés', { max: 200, name: 'Az indok' }) : null;
  q.run('UPDATE users SET banned = ?, ban_reason = ? WHERE id = ?', banned ? 1 : 0, reason, u.id);
  if (banned) q.run("DELETE FROM sessions WHERE user_id = ? AND kind = 'launcher'", u.id);
  audit(req, banned ? 'admin.ban' : 'admin.unban', u.id, { reason });
  res.json({ ok: true });
});

router.post('/users/:id/verify', admin, (req, res) => {
  const u = user(int(req.params.id, { min: 1 }));
  q.run('UPDATE users SET email_verified = 1 WHERE id = ?', u.id);
  audit(req, 'admin.verify', u.id);
  res.json({ ok: true });
});

router.post('/users/:id/logout-all', admin, (req, res) => {
  const u = user(int(req.params.id, { min: 1 }));
  endUserSessions(u.id);
  audit(req, 'admin.logout', u.id);
  res.json({ ok: true });
});

router.post('/users/:id/grant', admin, (req, res) => {
  const u = user(int(req.params.id, { min: 1 }));
  const orderId = grantFree(u, int(req.body?.productId, { min: 1, name: 'A termék' }), req.user.id);
  audit(req, 'admin.grant', u.id, { productId: req.body?.productId, orderId });
  res.json({ ok: true, orderId });
});

router.post('/users/:id/command', admin, (req, res) => {
  const u = user(int(req.params.id, { min: 1 }));
  const command = text(req.body?.command, { max: 300, name: 'A parancs' });
  queueCommands(u, [command], { server: String(req.body?.server || '*'), requireOnline: Boolean(req.body?.requireOnline) });
  audit(req, 'admin.command', u.id, { command });
  res.json({ ok: true });
});

// ── Termékek és kozmetikumok ─────────────────────────────────────────

function productInput(b) {
  const category = String(b?.category || '');
  if (!CATEGORIES[category]) fail(400, 'Érvénytelen kategória.');
  const data = typeof b?.data === 'string' ? parseJson(b.data, null) : b?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'A termék adatai (JSON) hibásak.');
  if (data.commands && (!Array.isArray(data.commands) || data.commands.some((c) => typeof c !== 'string'))) {
    fail(400, 'A „commands” parancsok listája legyen.');
  }
  if (data.cosmetic && !q.get('SELECT 1 FROM cosmetics WHERE id = ?', String(data.cosmetic))) {
    fail(400, `Nincs „${data.cosmetic}” azonosítójú kozmetikum.`);
  }
  if (data.service && !['rename'].includes(data.service)) fail(400, 'Ismeretlen szolgáltatás (lehetséges: rename).');
  return {
    category,
    name: text(b?.name, { max: 80, name: 'A név' }),
    description: text(b?.description ?? '', { min: 0, max: 2000, name: 'A leírás' }),
    price: int(b?.price, { min: 0, max: 100_000_000, name: 'Az ár' }),
    image: b?.image ? text(b.image, { max: 500, name: 'A kép címe' }) : null,
    data: JSON.stringify(data),
    active: b?.active === false ? 0 : 1,
    featured: b?.featured ? 1 : 0,
    sort: Number.isInteger(b?.sort) ? b.sort : 0,
  };
}

router.get('/products', admin, (_req, res) => {
  res.json({ categories: CATEGORIES, products: q.all('SELECT * FROM products ORDER BY category, sort, id').map((p) => productView(p, { admin: true })) });
});

router.post('/products', admin, (req, res) => {
  const p = productInput(req.body);
  const r = q.run(
    'INSERT INTO products (category, name, description, price, image, data, active, featured, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    p.category,
    p.name,
    p.description,
    p.price,
    p.image,
    p.data,
    p.active,
    p.featured,
    p.sort,
    now(),
  );
  audit(req, 'admin.product.create', r.lastInsertRowid, { name: p.name });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/products/:id', admin, (req, res) => {
  const id = int(req.params.id, { min: 1 });
  const p = productInput(req.body);
  const r = q.run(
    'UPDATE products SET category = ?, name = ?, description = ?, price = ?, image = ?, data = ?, active = ?, featured = ?, sort = ? WHERE id = ?',
    p.category,
    p.name,
    p.description,
    p.price,
    p.image,
    p.data,
    p.active,
    p.featured,
    p.sort,
    id,
  );
  if (!r.changes) fail(404, 'Nincs ilyen termék.');
  audit(req, 'admin.product.update', id, { name: p.name });
  res.json({ ok: true });
});

router.delete('/products/:id', admin, (req, res) => {
  const id = int(req.params.id, { min: 1 });
  // a már eladott termék csak elrejthető (a rendelések hivatkoznak rá)
  if (q.get('SELECT 1 FROM orders WHERE product_id = ?', id)) q.run('UPDATE products SET active = 0 WHERE id = ?', id);
  else q.run('DELETE FROM products WHERE id = ?', id);
  audit(req, 'admin.product.delete', id);
  res.json({ ok: true });
});

router.get('/cosmetics', admin, (_req, res) => {
  res.json({ cosmetics: q.all('SELECT * FROM cosmetics ORDER BY created_at DESC') });
});

router.post('/cosmetics', admin, (req, res) => {
  const id = String(req.body?.id || '').trim();
  if (!/^[a-z0-9_]{2,32}$/.test(id)) fail(400, 'Az azonosító 2–32 kisbetű, szám vagy aláhúzás lehet.');
  const name = text(req.body?.name, { max: 60, name: 'A név' });
  let hash = null;
  if (req.body?.image) {
    const buf = decodeImage(req.body.image, 128 * 1024);
    checkPng(buf, [[64, 32], [128, 64], [256, 128], [512, 256]]);
    hash = sha256(buf);
    fs.writeFileSync(path.join(textureDir('capes'), `${hash}.png`), buf);
  }
  q.run(
    `INSERT INTO cosmetics (id, type, name, texture_hash, created_at) VALUES (?, 'cape', ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, texture_hash = COALESCE(excluded.texture_hash, cosmetics.texture_hash)`,
    id,
    name,
    hash,
    now(),
  );
  audit(req, 'admin.cosmetic', id);
  res.json({ ok: true });
});

router.delete('/cosmetics/:id', admin, (req, res) => {
  q.run('DELETE FROM cosmetics WHERE id = ?', String(req.params.id));
  q.run('UPDATE users SET cape_id = NULL WHERE cape_id = ?', String(req.params.id));
  audit(req, 'admin.cosmetic.delete', req.params.id);
  res.json({ ok: true });
});

// ── Hírek ────────────────────────────────────────────────────────────

router.get('/news', admin, (_req, res) => {
  res.json({ news: q.all('SELECT n.*, u.username AS author FROM news n LEFT JOIN users u ON u.id = n.author_id ORDER BY published_at DESC').map(newsView) });
});

function newsInput(b) {
  return {
    title: text(b?.title, { max: 120, name: 'A cím' }),
    body: text(b?.body, { max: 20_000, name: 'A szöveg' }),
    tag: b?.tag ? text(b.tag, { max: 24, name: 'A címke' }) : null,
    pinned: b?.pinned ? 1 : 0,
  };
}

router.post('/news', admin, (req, res) => {
  const n = newsInput(req.body);
  const r = q.run(
    'INSERT INTO news (title, body, tag, pinned, author_id, published_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    n.title,
    n.body,
    n.tag,
    n.pinned,
    req.user.id,
    now(),
    now(),
  );
  audit(req, 'admin.news.create', r.lastInsertRowid);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/news/:id', admin, (req, res) => {
  const n = newsInput(req.body);
  q.run('UPDATE news SET title = ?, body = ?, tag = ?, pinned = ?, updated_at = ? WHERE id = ?', n.title, n.body, n.tag, n.pinned, now(), int(req.params.id));
  res.json({ ok: true });
});

router.delete('/news/:id', admin, (req, res) => {
  q.run('DELETE FROM news WHERE id = ?', int(req.params.id));
  res.json({ ok: true });
});

// ── Kiosztások, fizetések, kiadások, napló ──────────────────────────

router.get('/deliveries', admin, (req, res) => {
  const status = String(req.query.status || '');
  const rows = status
    ? q.all('SELECT * FROM deliveries WHERE status = ? ORDER BY id DESC LIMIT 200', status)
    : q.all('SELECT * FROM deliveries ORDER BY id DESC LIMIT 200');
  res.json({ deliveries: rows });
});

router.post('/deliveries/:id/retry', admin, (req, res) => {
  q.run("UPDATE deliveries SET status = 'pending', attempts = 0 WHERE id = ?", int(req.params.id));
  res.json({ ok: true });
});

router.get('/payments', admin, (_req, res) => {
  res.json({ payments: q.all('SELECT * FROM tebex_payments ORDER BY created_at DESC LIMIT 200') });
});

router.get('/releases', admin, (_req, res) => {
  res.json({ releases: q.all('SELECT * FROM launcher_releases ORDER BY created_at DESC') });
});

router.post('/releases', admin, (req, res) => {
  const version = String(req.body?.version || '').trim().replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) fail(400, 'A verzió formája: 1.2.3');
  const url = text(req.body?.url, { max: 500, name: 'A letöltési cím' });
  if (!/^https:\/\//.test(url)) fail(400, 'A letöltési cím https:// kezdetű legyen.');
  const sum = String(req.body?.sha256 || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sum)) fail(400, 'Az SHA-256 64 hexadecimális karakter.');
  tx(() => {
    q.run('DELETE FROM launcher_releases WHERE version = ?', version);
    q.run(
      'INSERT INTO launcher_releases (version, url, sha256, notes, mandatory, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      version,
      url,
      sum,
      String(req.body?.notes || '').slice(0, 5000),
      req.body?.mandatory ? 1 : 0,
      now(),
    );
  });
  audit(req, 'admin.release', version);
  res.json({ ok: true });
});

router.delete('/releases/:version', admin, (req, res) => {
  q.run('DELETE FROM launcher_releases WHERE version = ?', String(req.params.version));
  res.json({ ok: true });
});

router.get('/audit', admin, (_req, res) => {
  res.json({
    entries: q.all(
      'SELECT a.*, u.username AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 300',
    ),
  });
});

export default router;

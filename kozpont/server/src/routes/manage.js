// A bővített adminfelület API-ja: jogok, felhasználói műveletek, naplók, csapat statisztika, bevétel,
// látogatottság, jelvények, alap skinek, tiltott nevek, rangok előnyei, tagfelvételek, casino, akciók,
// kuponok, szezonális témák, vásárlások leállítása, gazdaság, teendők, piacmoderálás.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { config } from '../config.js';
import { q, tx, now } from '../db.js';
import { endUserSessions, publicUser } from '../auth.js';
import { cleanPerms, hasPerm, PERMISSIONS, requireManager, requirePerm, userPerms } from '../perms.js';
import { DEFAULTS, getSetting, SEASONAL_THEMES, setSetting, settingMeta } from '../settings.js';
import { CATEGORIES } from '../store.js';
import { cleanRewards, describeReward, REWARD_TYPES } from '../rewards.js';
import { emailIssue, nameVerdict } from '../names.js';
import { dayKey, lastDays } from '../playtime.js';
import { checkPng, decodeImage, expireSubmissions, libView, textureDir } from './account.js';
import { APP_STATUS, monthRange, prizeList, roundView, staffMonth, TIER_LABELS } from './community.js';
import { audit, checkEmail, fail, int, parseJson, sha256, text } from '../util.js';
import { creatorStats, creatorSupports } from '../creators.js';

const router = Router();
router.use(requireManager);
const perm = requirePerm;
const manage = perm('users.manage');
const DAY = 86_400_000;

const adminOnly = (req, _res, next) => {
  if (req.user.role !== 'admin') fail(403, 'Ezt csak admin teheti meg.');
  next();
};

function user(id) {
  const u = q.get('SELECT * FROM users WHERE id = ?', id);
  if (!u) fail(404, 'Nincs ilyen felhasználó.');
  return u;
}
const uid = (req) => user(int(req.params.id, { min: 1 }));
const optTime = (v) => (v ? Number(v) || null : null);
const bool = (v) => (v ? 1 : 0);

// ── Felhasználói műveletek (a játékos adatlapjáról) ──────────────

router.get('/users-stats', perm('users'), (_req, res) => {
  const days = lastDays(30);
  const since = now() - 31 * DAY;
  const rows = q.all('SELECT created_at FROM users WHERE created_at >= ?', since);
  const map = new Map(days.map((d) => [d, 0]));
  for (const r of rows) {
    const d = dayKey(r.created_at);
    if (map.has(d)) map.set(d, map.get(d) + 1);
  }
  const one = (sql, ...p) => Object.values(q.get(sql, ...p))[0] ?? 0;
  res.json({
    days: [...map].map(([day, count]) => ({ day, count })),
    total: one('SELECT COUNT(*) FROM users'),
    verified: one('SELECT COUNT(*) FROM users WHERE email_verified = 1'),
    banned: one('SELECT COUNT(*) FROM users WHERE banned = 1'),
    staff: one("SELECT COUNT(*) FROM users WHERE role != 'user'"),
    online: one('SELECT COUNT(*) FROM users WHERE last_seen_at > ?', now() - 90_000),
    playedEver: one('SELECT COUNT(DISTINCT user_id) FROM playtime'),
  });
});

router.post('/users/:id/email', manage, (req, res) => {
  const u = uid(req);
  const email = checkEmail(req.body?.email);
  if (q.get('SELECT 1 FROM users WHERE email_lower = ? AND id != ?', email.toLowerCase(), u.id)) fail(409, 'Ezzel az e-mail-címmel már van fiók.');
  q.run('UPDATE users SET email = ?, email_lower = ?, email_verified = 1 WHERE id = ?', email, email.toLowerCase(), u.id);
  audit(req, 'admin.email', u.id, { from: u.email, to: email });
  res.json({ ok: true });
});

router.post('/users/:id/discount', manage, (req, res) => {
  const u = uid(req);
  const percent = int(req.body?.percent ?? 0, { min: 0, max: 90, name: 'A kedvezmény' });
  const days = req.body?.days ? int(req.body.days, { min: 1, max: 3650, name: 'Az időtartam' }) : null;
  q.run('UPDATE users SET discount = ?, discount_expires_at = ? WHERE id = ?', percent, percent && days ? now() + days * DAY : null, u.id);
  audit(req, 'admin.discount', u.id, { percent, days, reason: req.body?.reason || null });
  res.json({ ok: true });
});

router.post('/users/:id/spins', manage, (req, res) => {
  const u = uid(req);
  const amount = int(req.body?.amount, { min: -1000, max: 1000, name: 'A mennyiség' });
  if (!amount) fail(400, 'A mennyiség nem lehet 0.');
  q.run('UPDATE users SET casino_spins = MAX(0, casino_spins + ?) WHERE id = ?', amount, u.id);
  audit(req, 'admin.spins', u.id, { amount });
  res.json({ ok: true, spins: q.get('SELECT casino_spins FROM users WHERE id = ?', u.id).casino_spins });
});

router.post('/users/:id/2fa-reset', manage, (req, res) => {
  const u = uid(req);
  q.run('UPDATE users SET totp_enabled = 0, totp_secret = NULL, recovery_codes = NULL WHERE id = ?', u.id);
  endUserSessions(u.id);
  audit(req, 'admin.2fa.reset', u.id);
  res.json({ ok: true });
});

router.post('/users/:id/badges', perm('users.manage', 'badges'), (req, res) => {
  const u = uid(req);
  const badgeId = int(req.body?.badgeId, { min: 1, name: 'A jelvény' });
  if (!q.get('SELECT 1 FROM badges WHERE id = ?', badgeId)) fail(404, 'Nincs ilyen jelvény.');
  if (req.body?.on === false) q.run('DELETE FROM user_badges WHERE user_id = ? AND badge_id = ?', u.id, badgeId);
  else q.run('INSERT OR IGNORE INTO user_badges (user_id, badge_id, created_at) VALUES (?, ?, ?)', u.id, badgeId, now());
  audit(req, req.body?.on === false ? 'admin.badge.take' : 'admin.badge.give', u.id, { badgeId });
  res.json({ ok: true });
});

router.post('/users/:id/cosmetics', manage, (req, res) => {
  const u = uid(req);
  const all = req.body?.all;
  if (all === 'give' || all === 'take') {
    tx(() => {
      if (all === 'take') {
        q.run('DELETE FROM user_cosmetics WHERE user_id = ?', u.id);
        q.run('UPDATE users SET cape_id = NULL WHERE id = ?', u.id);
      } else {
        for (const c of q.all('SELECT id FROM cosmetics')) {
          q.run('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, ?, ?, ?)', u.id, c.id, 'admin', now());
        }
      }
    });
    audit(req, `admin.cosmetics.${all}-all`, u.id);
    return res.json({ ok: true });
  }
  const id = String(req.body?.cosmeticId || '');
  if (!q.get('SELECT 1 FROM cosmetics WHERE id = ?', id)) fail(404, 'Nincs ilyen kozmetikum.');
  if (req.body?.on === false) {
    q.run('DELETE FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', u.id, id);
    q.run('UPDATE users SET cape_id = NULL WHERE id = ? AND cape_id = ?', u.id, id);
  } else {
    q.run('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, ?, ?, ?)', u.id, id, 'admin', now());
  }
  audit(req, req.body?.on === false ? 'admin.cosmetic.take' : 'admin.cosmetic.give', u.id, { cosmetic: id });
  res.json({ ok: true });
});

/** A skin törlése; „tiltással” ezt a képet utána senki sem töltheti fel. */
router.post('/users/:id/skin-remove', manage, (req, res) => {
  const u = uid(req);
  if (!u.skin_hash) fail(400, 'Ennek a játékosnak nincs saját skinje.');
  tx(() => {
    if (req.body?.ban) q.run('INSERT OR IGNORE INTO banned_textures (hash, actor_id, created_at) VALUES (?, ?, ?)', u.skin_hash, req.user.id, now());
    q.run('UPDATE users SET skin_hash = NULL WHERE id = ?', u.id);
    if (req.body?.ban) q.run('UPDATE users SET skin_hash = NULL WHERE skin_hash = ?', u.skin_hash);
  });
  audit(req, req.body?.ban ? 'admin.skin.ban' : 'admin.skin.remove', u.id, { hash: u.skin_hash });
  res.json({ ok: true });
});

router.put('/users/:id/perms', adminOnly, (req, res) => {
  const u = uid(req);
  const list = cleanPerms(req.body?.perms);
  q.run('UPDATE users SET permissions = ? WHERE id = ?', list.length ? JSON.stringify(list) : null, u.id);
  audit(req, 'admin.perms', u.id, { perms: list });
  res.json({ ok: true, perms: userPerms(q.get('SELECT * FROM users WHERE id = ?', u.id)) });
});

router.delete('/users/:id', adminOnly, (req, res) => {
  const u = uid(req);
  if (u.id === req.user.id) fail(400, 'A saját fiókodat innen nem törölheted.');
  if (u.role === 'admin') fail(400, 'Admin fiókot előbb vissza kell állítani sima játékossá.');
  if (String(req.body?.confirm || '') !== u.username) fail(400, 'A megerősítéshez írd be pontosan a játékos nevét.', { field: 'confirm' });
  q.run('DELETE FROM users WHERE id = ?', u.id);
  audit(req, 'admin.user.delete', u.username, { id: u.id, email: u.email });
  res.json({ ok: true });
});

// ── Jogok ────────────────────────────────────────────────────────

router.get('/perms', adminOnly, (_req, res) => {
  const rows = q.all("SELECT * FROM users WHERE role != 'user' OR permissions IS NOT NULL ORDER BY role = 'admin' DESC, username_lower");
  res.json({
    labels: PERMISSIONS,
    rolePerms: getSetting('rolePerms'),
    users: rows.map((u) => ({ id: u.id, username: u.username, role: u.role, own: parseJson(u.permissions, []), effective: userPerms(u) })),
  });
});

router.put('/perms/role', adminOnly, (req, res) => {
  const value = setSetting('rolePerms', { support: cleanPerms(req.body?.support) }, req.user.id);
  audit(req, 'admin.perms.role', 'support', value);
  res.json({ ok: true, rolePerms: value });
});

router.get('/perms/user', adminOnly, (req, res) => {
  const name = String(req.query.name || '').trim().toLowerCase();
  const u = q.get('SELECT * FROM users WHERE username_lower = ?', name);
  if (!u) fail(404, 'Nincs ilyen játékos.');
  res.json({ user: { id: u.id, username: u.username, role: u.role, own: parseJson(u.permissions, []), effective: userPerms(u) } });
});

// ── Naplók ───────────────────────────────────────────────────────

router.get('/logs/credits', perm('logs'), (req, res) => {
  const name = String(req.query.user || '').trim().toLowerCase();
  const rows = q.all(
    `SELECT t.*, u.username, a.username AS actor FROM credit_transactions t
     JOIN users u ON u.id = t.user_id LEFT JOIN users a ON a.id = t.actor_id
     WHERE (? = '' OR u.username_lower = ?) ORDER BY t.id DESC LIMIT 200`,
    name,
    name,
  );
  res.json({ entries: rows });
});

// ── Csapat statisztika ───────────────────────────────────────────

router.get('/staff-stats', perm('staffstats'), (req, res) => {
  const r = monthRange(req.query.month);
  const staff = q.all("SELECT * FROM users WHERE role != 'user' OR permissions IS NOT NULL").filter((u) => userPerms(u).length > 0);
  const months = [];
  const d = new Date();
  for (let i = 0; i < 12; i++) {
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
  }
  res.json({
    month: r.key,
    months,
    points: getSetting('staffPoints'),
    pointsMeta: settingMeta('staffPoints'),
    rows: staff
      .map((u) => ({ id: u.id, username: u.username, role: u.role, skin: u.skin_hash ? `${config.publicUrl}/textures/skins/${u.skin_hash}.png` : null, ...staffMonth(u.id, r.key) }))
      .sort((a, b) => b.points - a.points || b.playtime - a.playtime),
  });
});

router.put('/staff-stats/points', perm('staffstats'), (req, res) => {
  const n = (v, name) => int(v ?? 0, { min: 0, max: 1000, name });
  const value = setSetting(
    'staffPoints',
    { perClosedTicket: n(req.body?.perClosedTicket, 'A ticket-pont'), perReply: n(req.body?.perReply, 'A válasz-pont'), perBan: n(req.body?.perBan, 'A kitiltás-pont') },
    req.user.id,
  );
  audit(req, 'admin.staffpoints', null, value);
  res.json({ ok: true, points: value });
});

// ── Havi bevétel (Tebex) ─────────────────────────────────────────

function paymentsIn(start, end) {
  return q.all("SELECT * FROM tebex_payments WHERE status = 'credited' AND created_at >= ? AND created_at < ? ORDER BY created_at", start, end);
}

function sumBy(rows) {
  const totals = {};
  for (const p of rows) {
    const cur = p.currency || '?';
    totals[cur] = Math.round(((totals[cur] || 0) + (Number(p.price) || 0)) * 100) / 100;
  }
  return totals;
}

router.get('/revenue', perm('revenue'), (_req, res) => {
  const months = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 0; i < 12; i++) {
    const r = monthRange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    const rows = paymentsIn(r.start, r.end);
    months.push({ month: r.key, count: rows.length, credits: rows.reduce((s, p) => s + p.credits, 0), totals: sumBy(rows) });
    d.setMonth(d.getMonth() - 1);
  }
  res.json({ months, tebex: Boolean(config.tebex.publicToken) });
});

router.get('/revenue/:month', perm('revenue'), (req, res) => {
  const r = monthRange(req.params.month);
  const rows = paymentsIn(r.start, r.end);
  const daily = new Map();
  const buyers = new Map();
  const packs = new Map();
  for (const p of rows) {
    const day = dayKey(p.created_at);
    daily.set(day, (daily.get(day) || 0) + (Number(p.price) || 0));
    const b = buyers.get(p.username) || { username: p.username, count: 0, credits: 0, totals: {} };
    b.count++;
    b.credits += p.credits;
    b.totals[p.currency] = Math.round(((b.totals[p.currency] || 0) + (Number(p.price) || 0)) * 100) / 100;
    buyers.set(p.username, b);
    const k = `${p.credits} kredit`;
    const pk = packs.get(k) || { name: k, count: 0, totals: {} };
    pk.count++;
    pk.totals[p.currency] = Math.round(((pk.totals[p.currency] || 0) + (Number(p.price) || 0)) * 100) / 100;
    packs.set(k, pk);
  }
  const daysInMonth = new Date(new Date(r.start).getFullYear(), new Date(r.start).getMonth() + 1, 0).getDate();
  res.json({
    month: r.key,
    totals: sumBy(rows),
    count: rows.length,
    credits: rows.reduce((s, p) => s + p.credits, 0),
    daily: Array.from({ length: daysInMonth }, (_, i) => {
      const day = `${r.key}-${String(i + 1).padStart(2, '0')}`;
      return { day, amount: Math.round((daily.get(day) || 0) * 100) / 100 };
    }),
    topBuyers: [...buyers.values()].sort((a, b) => b.credits - a.credits).slice(0, 10),
    topPackages: [...packs.values()].sort((a, b) => b.count - a.count).slice(0, 10),
    payments: rows.reverse().map((p) => ({ id: p.transaction_id, username: p.username, credits: p.credits, price: p.price, currency: p.currency, createdAt: p.created_at })),
  });
});

// ── Látogatottság ────────────────────────────────────────────────

router.get('/analytics', perm('analytics'), (req, res) => {
  const n = [7, 30, 90, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const days = lastDays(n);
  const from = days[0];
  const views = new Map(q.all('SELECT day, SUM(views) AS v FROM page_views WHERE day >= ? GROUP BY day', from).map((r) => [r.day, r.v]));
  const visitors = new Map(q.all('SELECT day, visitors FROM daily_visitors WHERE day >= ?', from).map((r) => [r.day, r.visitors]));
  const group = (col, limit) =>
    q.all(`SELECT ${col} AS key, SUM(views) AS views FROM page_views WHERE day >= ? GROUP BY ${col} ORDER BY views DESC LIMIT ?`, from, limit);
  res.json({
    days: days.map((day) => ({ day, views: views.get(day) || 0, visitors: visitors.get(day) || 0 })),
    totalViews: [...views.values()].reduce((s, v) => s + v, 0),
    totalVisitors: [...visitors.values()].reduce((s, v) => s + v, 0),
    pages: group('path', 15),
    devices: group('device', 5),
    referrers: q.all(
      "SELECT referrer AS key, SUM(views) AS views FROM page_views WHERE day >= ? AND referrer != '' GROUP BY referrer ORDER BY views DESC LIMIT 10",
      from,
    ),
  });
});

// ── Jelvények ────────────────────────────────────────────────────

export const BADGE_ICONS = ['award', 'star', 'crown', 'heart', 'shield', 'flame', 'gem', 'zap', 'trophy', 'sparkles', 'moon', 'sun', 'leaf', 'music', 'camera', 'code', 'hammer', 'swords', 'rocket', 'medal'];

function badgeInput(b) {
  const color = String(b?.color || '#8b7bff');
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) fail(400, 'A szín formája: #RRGGBB.', { field: 'color' });
  const icon = BADGE_ICONS.includes(b?.icon) ? b.icon : 'award';
  return {
    name: text(b?.name, { max: 30, name: 'A név', field: 'name' }),
    color,
    icon,
    description: text(b?.description ?? '', { min: 0, max: 160, name: 'A leírás' }),
  };
}

router.get('/badges', perm('badges', 'users.manage', 'coupons', 'casino'), (_req, res) => {
  res.json({
    icons: BADGE_ICONS,
    badges: q.all('SELECT b.*, (SELECT COUNT(*) FROM user_badges ub WHERE ub.badge_id = b.id) AS holders FROM badges b ORDER BY b.created_at'),
  });
});

router.post('/badges', perm('badges'), (req, res) => {
  const b = badgeInput(req.body);
  const r = q.run('INSERT INTO badges (name, color, icon, description, created_at) VALUES (?, ?, ?, ?, ?)', b.name, b.color, b.icon, b.description, now());
  audit(req, 'admin.badge.create', r.lastInsertRowid, { name: b.name });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/badges/:id', perm('badges'), (req, res) => {
  const b = badgeInput(req.body);
  q.run('UPDATE badges SET name = ?, color = ?, icon = ?, description = ? WHERE id = ?', b.name, b.color, b.icon, b.description, int(req.params.id));
  res.json({ ok: true });
});

router.delete('/badges/:id', perm('badges'), (req, res) => {
  q.run('DELETE FROM badges WHERE id = ?', int(req.params.id));
  audit(req, 'admin.badge.delete', req.params.id);
  res.json({ ok: true });
});

// ── Alap skinek és köpenyek, beküldések ──────────────────────────

const CAPE_SIZES = [
  [64, 32],
  [128, 64],
  [256, 128],
  [512, 256],
];

router.get('/skins', perm('skins'), (_req, res) => {
  expireSubmissions();
  const sub = (r) => ({
    id: r.id,
    name: r.name,
    model: r.model,
    url: `${config.publicUrl}/textures/skins/${r.texture_hash}.png`,
    status: r.status,
    reason: r.reason,
    username: r.username,
    reviewer: r.reviewer,
    createdAt: r.created_at,
    reviewedAt: r.reviewed_at,
  });
  res.json({
    library: q.all('SELECT * FROM skin_library ORDER BY kind, created_at DESC').map(libView),
    pending: q.all("SELECT s.*, u.username FROM skin_submissions s JOIN users u ON u.id = s.user_id WHERE s.status = 'pending' ORDER BY s.id").map(sub),
    reviewed: q
      .all(
        `SELECT s.*, u.username, r.username AS reviewer FROM skin_submissions s JOIN users u ON u.id = s.user_id
         LEFT JOIN users r ON r.id = s.reviewer_id WHERE s.status != 'pending' ORDER BY s.reviewed_at DESC LIMIT 30`,
      )
      .map(sub),
  });
});

router.post('/skins', perm('skins'), (req, res) => {
  const kind = req.body?.kind === 'cape' ? 'cape' : 'skin';
  const name = text(req.body?.name, { max: 40, name: 'A név', field: 'name' });
  const buf = decodeImage(req.body?.image, 128 * 1024);
  checkPng(buf, kind === 'cape' ? CAPE_SIZES : [[64, 64]]);
  const hash = sha256(buf);
  fs.writeFileSync(path.join(textureDir(kind === 'cape' ? 'capes' : 'skins'), `${hash}.png`), buf);
  const r = q.run(
    'INSERT INTO skin_library (kind, name, texture_hash, model, author_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    kind,
    name,
    hash,
    req.body?.model === 'slim' ? 'slim' : 'classic',
    null,
    now(),
  );
  audit(req, 'admin.skinlib.add', r.lastInsertRowid, { kind, name });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/skins/:id', perm('skins'), (req, res) => {
  const name = text(req.body?.name, { max: 40, name: 'A név' });
  q.run('UPDATE skin_library SET name = ?, model = ?, hidden = ? WHERE id = ?', name, req.body?.model === 'slim' ? 'slim' : 'classic', bool(req.body?.hidden), int(req.params.id));
  res.json({ ok: true });
});

router.delete('/skins/:id', perm('skins'), (req, res) => {
  q.run('DELETE FROM skin_library WHERE id = ?', int(req.params.id));
  audit(req, 'admin.skinlib.delete', req.params.id);
  res.json({ ok: true });
});

router.post('/skins/submissions/:id/accept', perm('skins'), (req, res) => {
  const s = q.get("SELECT s.*, u.username FROM skin_submissions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.status = 'pending'", int(req.params.id));
  if (!s) fail(404, 'Ez a beküldés már nem vár elbírálásra.');
  const name = req.body?.name ? text(req.body.name, { max: 40, name: 'A név' }) : s.name;
  const model = req.body?.model === 'slim' || req.body?.model === 'classic' ? req.body.model : s.model;
  tx(() => {
    q.run("UPDATE skin_submissions SET status = 'accepted', reviewer_id = ?, reviewed_at = ? WHERE id = ?", req.user.id, now(), s.id);
    q.run(
      "INSERT INTO skin_library (kind, name, texture_hash, model, author_id, author_name, created_at) VALUES ('skin', ?, ?, ?, ?, ?, ?)",
      name,
      s.texture_hash,
      model,
      s.user_id,
      s.username,
      now(),
    );
  });
  audit(req, 'admin.skinsub.accept', s.user_id, { name });
  res.json({ ok: true });
});

router.post('/skins/submissions/:id/reject', perm('skins'), (req, res) => {
  const reason = text(req.body?.reason || 'Nem felel meg a feltételeknek.', { max: 200, name: 'Az indok' });
  const r = q.run("UPDATE skin_submissions SET status = 'rejected', reason = ?, reviewer_id = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'", reason, req.user.id, now(), int(req.params.id));
  if (!r.changes) fail(404, 'Ez a beküldés már nem vár elbírálásra.');
  res.json({ ok: true });
});

router.delete('/skins/submissions/history', perm('skins'), (_req, res) => {
  q.run("DELETE FROM skin_submissions WHERE status != 'pending'");
  res.json({ ok: true });
});

// ── Tiltott nevek ────────────────────────────────────────────────

router.get('/names', perm('names'), (_req, res) => {
  res.json({ rules: q.all('SELECT r.*, u.username AS author FROM name_rules r LEFT JOIN users u ON u.id = r.created_by ORDER BY r.created_at DESC') });
});

router.post('/names', perm('names'), (req, res) => {
  const pattern = text(req.body?.pattern, { min: 2, max: 32, name: 'A név vagy névrészlet', field: 'pattern' }).toLowerCase();
  if (!/^[a-z0-9_]+$/.test(pattern)) fail(400, 'Csak angol betű, szám és aláhúzás lehet benne.', { field: 'pattern' });
  const match = req.body?.match === 'exact' ? 'exact' : 'contains';
  const kind = req.body?.kind === 'allow' ? 'allow' : 'block';
  const note = req.body?.note ? text(req.body.note, { max: 120, name: 'A megjegyzés' }) : null;
  const r = q.run('INSERT INTO name_rules (pattern, match_type, kind, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)', pattern, match, kind, note, req.user.id, now());
  audit(req, 'admin.namerule', r.lastInsertRowid, { pattern, match, kind });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.delete('/names/:id', perm('names'), (req, res) => {
  q.run('DELETE FROM name_rules WHERE id = ?', int(req.params.id));
  res.json({ ok: true });
});

router.get('/names/check', perm('names'), (req, res) => {
  const name = String(req.query.name || '').trim();
  const taken = q.get('SELECT username FROM users WHERE username_lower = ?', name.toLowerCase());
  res.json({ name, ...nameVerdict(name), taken: taken?.username || null, valid: /^[A-Za-z0-9_]{3,16}$/.test(name) });
});

router.get('/names/scan', perm('names'), (req, res) => {
  const showEmail = hasPerm(req.user, 'users.manage');
  const mask = (e) => {
    const [l, d] = String(e).split('@');
    return `${l.slice(0, 2)}${'•'.repeat(Math.max(1, l.length - 2))}@${d}`;
  };
  const names = [];
  const emails = [];
  for (const u of q.all('SELECT id, username, email, email_verified, created_at, banned FROM users')) {
    const v = nameVerdict(u.username);
    if (!v.ok) names.push({ id: u.id, username: u.username, reason: v.reason, banned: Boolean(u.banned) });
    const issue = emailIssue(u.email, u.email_verified, u.created_at);
    if (issue) emails.push({ id: u.id, username: u.username, email: showEmail ? u.email : mask(u.email), issue, banned: Boolean(u.banned) });
  }
  res.json({ names, emails });
});

// ── Rangok előnyei ───────────────────────────────────────────────

router.get('/rank-perks', perm('ranks'), (_req, res) => {
  const ranks = [
    ...new Set(
      q
        .all("SELECT data FROM products WHERE category = 'rank'")
        .map((p) => parseJson(p.data).rank)
        .filter(Boolean),
    ),
  ];
  res.json({ settings: getSetting('rankPerks'), ranks, meta: settingMeta('rankPerks') });
});

router.put('/rank-perks', perm('ranks'), (req, res) => {
  const servers = (Array.isArray(req.body?.servers) ? req.body.servers : [])
    .map((s) => String(s).trim().slice(0, 30))
    .filter(Boolean)
    .slice(0, 12);
  if (!servers.length) servers.push('Általános');
  const ranks = {};
  for (const [name, r] of Object.entries(req.body?.ranks || {}).slice(0, 30)) {
    const color = /^#[0-9a-fA-F]{6}$/.test(r?.color) ? r.color : '#8b7bff';
    const perks = {};
    for (const s of servers) {
      perks[s] = (Array.isArray(r?.perks?.[s]) ? r.perks[s] : [])
        .map((p) => String(p).trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 30);
    }
    ranks[String(name).slice(0, 30)] = { color, perks };
  }
  const value = setSetting('rankPerks', { servers, ranks }, req.user.id);
  audit(req, 'admin.rankperks', null, { ranks: Object.keys(ranks) });
  res.json({ ok: true, settings: value });
});

// ── Tagfelvételek ────────────────────────────────────────────────

function roundInput(b) {
  const questions = (Array.isArray(b?.questions) ? b.questions : [])
    .map((x) => ({ text: String(x?.text || '').trim().slice(0, 300), required: x?.required !== false, long: Boolean(x?.long) }))
    .filter((x) => x.text)
    .slice(0, 30);
  if (!questions.length) fail(400, 'Adj meg legalább egy kérdést.', { field: 'questions' });
  return {
    title: text(b?.title, { max: 80, name: 'A cím', field: 'title' }),
    description: text(b?.description ?? '', { min: 0, max: 3000, name: 'A leírás' }),
    questions: JSON.stringify(questions),
    open: bool(b?.open !== false),
    endsAt: optTime(b?.endsAt),
  };
}

router.get('/applications', perm('applications'), (_req, res) => {
  res.json({
    statuses: APP_STATUS,
    rounds: q
      .all(
        `SELECT r.*, (SELECT COUNT(*) FROM applications a WHERE a.round_id = r.id) AS total,
         (SELECT COUNT(*) FROM applications a WHERE a.round_id = r.id AND a.status = 'pending') AS pending FROM app_rounds r ORDER BY r.created_at DESC`,
      )
      .map((r) => ({ ...roundView(r), total: r.total, pending: r.pending })),
  });
});

router.post('/applications/rounds', perm('applications'), (req, res) => {
  const r = roundInput(req.body);
  const out = q.run('INSERT INTO app_rounds (title, description, questions, open, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?)', r.title, r.description, r.questions, r.open, r.endsAt, now());
  audit(req, 'admin.round.create', out.lastInsertRowid, { title: r.title });
  res.status(201).json({ id: Number(out.lastInsertRowid) });
});

router.put('/applications/rounds/:id', perm('applications'), (req, res) => {
  const r = roundInput(req.body);
  q.run('UPDATE app_rounds SET title = ?, description = ?, questions = ?, open = ?, ends_at = ? WHERE id = ?', r.title, r.description, r.questions, r.open, r.endsAt, int(req.params.id));
  res.json({ ok: true });
});

router.delete('/applications/rounds/:id', perm('applications'), (req, res) => {
  q.run('DELETE FROM app_rounds WHERE id = ?', int(req.params.id));
  audit(req, 'admin.round.delete', req.params.id);
  res.json({ ok: true });
});

router.get('/applications/rounds/:id', perm('applications'), (req, res) => {
  const r = q.get('SELECT * FROM app_rounds WHERE id = ?', int(req.params.id));
  if (!r) fail(404, 'Nincs ilyen tagfelvétel.');
  res.json({
    round: roundView(r),
    slots: q
      .all('SELECT s.*, (SELECT COUNT(*) FROM applications a WHERE a.slot_id = s.id) AS taken FROM app_slots s WHERE s.round_id = ? ORDER BY s.starts_at', r.id)
      .map((s) => ({ id: s.id, startsAt: s.starts_at, capacity: s.capacity, taken: s.taken })),
    applications: q
      .all('SELECT a.*, u.username, u.skin_hash FROM applications a JOIN users u ON u.id = a.user_id WHERE a.round_id = ? ORDER BY a.created_at DESC', r.id)
      .map((a) => ({
        id: a.id,
        userId: a.user_id,
        username: a.username,
        skin: a.skin_hash ? `${config.publicUrl}/textures/skins/${a.skin_hash}.png` : null,
        answers: parseJson(a.answers, []),
        status: a.status,
        note: a.note,
        slotId: a.slot_id,
        createdAt: a.created_at,
      })),
  });
});

router.post('/applications/app/:id/status', perm('applications'), (req, res) => {
  const status = String(req.body?.status || '');
  if (!APP_STATUS[status]) fail(400, 'Érvénytelen állapot.');
  const note = req.body?.note ? text(req.body.note, { max: 1000, name: 'A megjegyzés' }) : null;
  const r = q.run('UPDATE applications SET status = ?, note = ?, updated_at = ? WHERE id = ?', status, note, now(), int(req.params.id));
  if (!r.changes) fail(404, 'Nincs ilyen jelentkezés.');
  audit(req, 'admin.application', req.params.id, { status });
  res.json({ ok: true });
});

router.post('/applications/rounds/:id/slots', perm('applications'), (req, res) => {
  const r = q.get('SELECT id FROM app_rounds WHERE id = ?', int(req.params.id));
  if (!r) fail(404, 'Nincs ilyen tagfelvétel.');
  const startsAt = Number(req.body?.startsAt);
  if (!Number.isFinite(startsAt) || startsAt < now()) fail(400, 'Az időpont a jövőben legyen.');
  const capacity = int(req.body?.capacity ?? 1, { min: 1, max: 50, name: 'A férőhely' });
  q.run('INSERT INTO app_slots (round_id, starts_at, capacity, created_at) VALUES (?, ?, ?, ?)', r.id, startsAt, capacity, now());
  res.status(201).json({ ok: true });
});

router.delete('/applications/slots/:id', perm('applications'), (req, res) => {
  q.run('DELETE FROM app_slots WHERE id = ?', int(req.params.id));
  res.json({ ok: true });
});

// ── Casino jutalmak ──────────────────────────────────────────────

const PRIZE_KINDS = { none: 'Nincs nyeremény', credits: 'Kredit', spins: 'Ingyenes pörgetés', cosmetic: 'Véletlen kozmetikum', product: 'Termék (rang, csomag)', badge: 'Jelvény', command: 'Szerverparancs' };

router.get('/casino', perm('casino'), (_req, res) => {
  const cfg = getSetting('casino');
  const one = (sql, ...p) => Object.values(q.get(sql, ...p))[0] ?? 0;
  res.json({
    config: cfg,
    defaults: DEFAULTS.casino,
    meta: settingMeta('casino'),
    preview: prizeList(cfg),
    tiers: TIER_LABELS,
    kinds: PRIZE_KINDS,
    stats: {
      spins30: one('SELECT COUNT(*) FROM casino_spins WHERE created_at > ?', now() - 30 * DAY),
      paid30: one('SELECT COUNT(*) FROM casino_spins WHERE paid = 1 AND created_at > ?', now() - 30 * DAY),
      waiting: one('SELECT COALESCE(SUM(casino_spins), 0) FROM users'),
    },
  });
});

router.put('/casino', perm('casino'), (req, res) => {
  const b = req.body || {};
  const prizes = (Array.isArray(b.prizes) ? b.prizes : []).slice(0, 40).map((p, i) => {
    const n = `${i + 1}. sor`;
    const kind = PRIZE_KINDS[p?.kind] ? p.kind : 'none';
    const out = {
      id: /^[a-z0-9_]{1,24}$/.test(p?.id) ? p.id : `p_${i}_${Date.now().toString(36)}`,
      name: kind === 'none' ? String(p?.name || 'Most nem nyertél').slice(0, 60) : text(p?.name, { max: 60, name: `${n}: a név` }),
      tier: TIER_LABELS[p?.tier] ? p.tier : kind === 'none' ? 'none' : 'common',
      kind,
      weight: int(p?.weight ?? 0, { min: 0, max: 1_000_000, name: `${n}: a súly` }),
    };
    if (kind === 'credits' || kind === 'spins') out.amount = int(p?.amount, { min: 1, max: 1_000_000, name: `${n}: az érték` });
    if (kind === 'product') out.productId = cleanRewards([{ type: 'product', productId: p?.productId }])[0].productId;
    if (kind === 'badge') out.badgeId = cleanRewards([{ type: 'badge', badgeId: p?.badgeId }])[0].badgeId;
    if (kind === 'cosmetic') {
      out.cosmeticIds = (Array.isArray(p?.cosmeticIds) ? p.cosmeticIds : []).map(String).filter((id) => q.get('SELECT 1 FROM cosmetics WHERE id = ?', id));
      if (!out.cosmeticIds.length) fail(400, `${n}: válassz legalább egy kozmetikumot.`);
    }
    if (kind === 'command') {
      out.commands = (Array.isArray(p?.commands) ? p.commands : String(p?.commands || '').split('\n')).map((c) => String(c).trim()).filter(Boolean).slice(0, 10);
      if (!out.commands.length) fail(400, `${n}: adj meg legalább egy parancsot.`);
      out.server = String(p?.server || '*').trim().slice(0, 40) || '*';
    }
    return out;
  });
  if (prizes.filter((p) => p.kind === 'none').length > 1) fail(400, 'Legfeljebb egy „Nincs nyeremény” sor lehet.');
  if (!prizes.some((p) => p.weight > 0)) fail(400, 'Legalább egy sornak legyen 0-nál nagyobb súlya.');
  const value = setSetting(
    'casino',
    {
      enabled: Boolean(b.enabled),
      requiredDays: int(b.requiredDays ?? 5, { min: 1, max: 60, name: 'A szükséges napok száma' }),
      minMinutes: int(b.minMinutes ?? 5, { min: 1, max: 600, name: 'A napi perc' }),
      spinPrice: int(b.spinPrice ?? 0, { min: 0, max: 1_000_000, name: 'A pörgetés ára' }),
      pityLimit: int(b.pityLimit ?? 0, { min: 0, max: 200, name: 'A garancia' }),
      prizes,
    },
    req.user.id,
  );
  audit(req, 'admin.casino', null, { prizes: prizes.length });
  res.json({ ok: true, config: value, preview: prizeList(value) });
});

// ── Akciók ───────────────────────────────────────────────────────

function discountInput(b) {
  const scope = ['all', 'category', 'product'].includes(b?.scope) ? b.scope : 'all';
  let target = null;
  if (scope === 'category') {
    if (!CATEGORIES[b?.target]) fail(400, 'Válassz kategóriát.', { field: 'target' });
    target = b.target;
  }
  if (scope === 'product') {
    if (!q.get('SELECT 1 FROM products WHERE id = ?', Number(b?.target))) fail(400, 'Válassz terméket.', { field: 'target' });
    target = String(Number(b.target));
  }
  return {
    name: text(b?.name, { max: 60, name: 'A név', field: 'name' }),
    percent: int(b?.percent, { min: 1, max: 90, name: 'A kedvezmény' }),
    scope,
    target,
    audience: b?.audience ? String(b.audience).trim().slice(0, 30) : null,
    endsAt: optTime(b?.endsAt),
    active: bool(b?.active !== false),
  };
}

router.get('/discounts', perm('discounts'), (_req, res) => {
  res.json({
    discounts: q.all('SELECT * FROM discounts ORDER BY active DESC, created_at DESC').map((d) => ({ ...d, active: Boolean(d.active), expired: Boolean(d.ends_at && d.ends_at <= now()) })),
    categories: CATEGORIES,
    products: q.all('SELECT id, name, category FROM products ORDER BY category, name'),
    ranks: [...new Set(q.all("SELECT data FROM products WHERE category = 'rank'").map((p) => parseJson(p.data).rank).filter(Boolean))],
  });
});

router.post('/discounts', perm('discounts'), (req, res) => {
  const d = discountInput(req.body);
  const r = q.run(
    'INSERT INTO discounts (name, percent, scope, target, audience, ends_at, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    d.name,
    d.percent,
    d.scope,
    d.target,
    d.audience,
    d.endsAt,
    d.active,
    now(),
  );
  audit(req, 'admin.discount.create', r.lastInsertRowid, { name: d.name, percent: d.percent });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/discounts/:id', perm('discounts'), (req, res) => {
  const d = discountInput(req.body);
  q.run(
    'UPDATE discounts SET name = ?, percent = ?, scope = ?, target = ?, audience = ?, ends_at = ?, active = ? WHERE id = ?',
    d.name,
    d.percent,
    d.scope,
    d.target,
    d.audience,
    d.endsAt,
    d.active,
    int(req.params.id),
  );
  audit(req, 'admin.discount.update', req.params.id, { name: d.name, percent: d.percent, active: d.active });
  res.json({ ok: true });
});

router.delete('/discounts/:id', perm('discounts'), (req, res) => {
  q.run('DELETE FROM discounts WHERE id = ?', int(req.params.id));
  audit(req, 'admin.discount.delete', req.params.id);
  res.json({ ok: true });
});

// ── Kuponok és creator kódok ─────────────────────────────────────

function couponInput(b, kind) {
  const code = String(b?.code || '').trim();
  if (!/^[A-Za-z0-9_-]{3,32}$/.test(code)) fail(400, 'A kód 3–32 betű, szám, kötőjel vagy aláhúzás lehet.', { field: 'code' });
  return {
    code,
    creator: kind === 'creator' ? text(b?.creator, { max: 60, name: 'A creator neve', field: 'creator' }) : null,
    rewards: kind === 'creator' ? '[]' : JSON.stringify(cleanRewards(b?.rewards || [])),
    maxUses: kind === 'coupon' && b?.maxUses ? int(b.maxUses, { min: 1, max: 10_000_000, name: 'A felhasználhatóság' }) : null,
    percent: kind === 'creator' && b?.percent ? int(b.percent, { min: 0, max: 100, name: 'A jutalék' }) : 0,
    requiredRank: kind === 'coupon' && b?.requiredRank ? String(b.requiredRank).trim().slice(0, 30) : null,
    startsAt: optTime(b?.startsAt),
    endsAt: optTime(b?.endsAt),
    active: bool(b?.active !== false),
  };
}

const couponView = (c) => {
  const rewards = parseJson(c.rewards, []);
  return {
    ...c,
    active: Boolean(c.active),
    rewards,
    rewardText: rewards.map(describeReward),
    expired: Boolean(c.ends_at && c.ends_at <= now()),
    ...(c.kind === 'creator' ? { stats: creatorStats(c) } : {}),
  };
};

router.get('/coupons', perm('coupons'), (req, res) => {
  const kind = req.query.kind === 'creator' ? 'creator' : 'coupon';
  res.json({
    rewardTypes: REWARD_TYPES,
    coupons: q.all('SELECT * FROM coupons WHERE kind = ? ORDER BY active DESC, created_at DESC', kind).map(couponView),
    products: q.all('SELECT id, name, category, data FROM products ORDER BY category, name').filter((p) => !parseJson(p.data).service).map(({ id, name, category }) => ({ id, name, category })),
    cosmetics: q.all('SELECT id, name FROM cosmetics ORDER BY name'),
    badges: q.all('SELECT id, name, color, icon FROM badges ORDER BY name'),
    ranks: [...new Set(q.all("SELECT data FROM products WHERE category = 'rank'").map((p) => parseJson(p.data).rank).filter(Boolean))],
  });
});

function saveCoupon(req, res, id) {
  const kind = req.query.kind === 'creator' || req.body?.kind === 'creator' ? 'creator' : 'coupon';
  const c = couponInput(req.body, kind);
  const dupe = q.get('SELECT id FROM coupons WHERE code_upper = ?', c.code.toUpperCase());
  if (dupe && dupe.id !== id) fail(409, 'Ilyen kód már létezik.', { field: 'code' });
  if (id) {
    q.run(
      'UPDATE coupons SET code = ?, code_upper = ?, creator = ?, rewards = ?, max_uses = ?, percent = ?, required_rank = ?, starts_at = ?, ends_at = ?, active = ? WHERE id = ?',
      c.code,
      c.code.toUpperCase(),
      c.creator,
      c.rewards,
      c.maxUses,
      c.percent,
      c.requiredRank,
      c.startsAt,
      c.endsAt,
      c.active,
      id,
    );
  } else {
    id = Number(
      q.run(
        'INSERT INTO coupons (kind, code, code_upper, creator, rewards, max_uses, percent, required_rank, starts_at, ends_at, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        kind,
        c.code,
        c.code.toUpperCase(),
        c.creator,
        c.rewards,
        c.maxUses,
        c.percent,
        c.requiredRank,
        c.startsAt,
        c.endsAt,
        c.active,
        now(),
      ).lastInsertRowid,
    );
  }
  audit(req, `admin.${kind}.save`, id, { code: c.code });
  res.json({ ok: true, id });
}

router.post('/coupons', perm('coupons'), (req, res) => saveCoupon(req, res, null));
router.put('/coupons/:id', perm('coupons'), (req, res) => saveCoupon(req, res, int(req.params.id, { min: 1 })));

router.delete('/coupons/:id', perm('coupons'), (req, res) => {
  q.run('DELETE FROM coupons WHERE id = ?', int(req.params.id));
  audit(req, 'admin.coupon.delete', req.params.id);
  res.json({ ok: true });
});

router.get('/coupons/:id/supports', perm('coupons'), (req, res) => {
  res.json({ supports: creatorSupports(int(req.params.id, { min: 1 })) });
});

router.get('/coupons/:id/uses', perm('coupons'), (req, res) => {
  res.json({
    uses: q.all(
      'SELECT u.username, cu.created_at FROM coupon_uses cu JOIN users u ON u.id = cu.user_id WHERE cu.coupon_id = ? ORDER BY cu.created_at DESC LIMIT 200',
      int(req.params.id),
    ),
  });
});

// ── Szezonális témák ─────────────────────────────────────────────

router.get('/themes', perm('themes'), (_req, res) => {
  res.json({ themes: SEASONAL_THEMES, settings: getSetting('themes'), meta: settingMeta('themes') });
});

router.put('/themes', perm('themes'), (req, res) => {
  const pick = (list) => [...new Set((Array.isArray(list) ? list : []).filter((k) => SEASONAL_THEMES[k]))];
  const enabled = pick(req.body?.enabled);
  const test = pick(req.body?.test).filter((k) => !enabled.includes(k));
  const prev = getSetting('themes');
  const since = { ...(prev.since || {}) };
  for (const k of enabled) since[k] ??= now();
  for (const k of Object.keys(since)) if (!enabled.includes(k)) delete since[k];
  const value = setSetting('themes', { enabled, test, since }, req.user.id);
  audit(req, 'admin.themes', null, { enabled, test });
  res.json({ ok: true, settings: value });
});

// ── Vásárlások leállítása és gazdaság ────────────────────────────

router.get('/shop-lock', perm('shoplock'), (_req, res) => {
  res.json({ ...getSetting('shopLock'), meta: settingMeta('shopLock') });
});

router.put('/shop-lock', perm('shoplock'), (req, res) => {
  const value = setSetting(
    'shopLock',
    { locked: Boolean(req.body?.locked), message: text(req.body?.message || getSetting('shopLock').message, { max: 300, name: 'Az üzenet' }) },
    req.user.id,
  );
  audit(req, value.locked ? 'admin.shoplock.on' : 'admin.shoplock.off', null, { message: value.message });
  res.json({ ok: true, ...value });
});

router.get('/economy', perm('economy'), (_req, res) => {
  res.json({ transfer: getSetting('transfer'), market: getSetting('market'), sanction: getSetting('sanction') });
});

router.put('/economy', perm('economy'), (req, res) => {
  const b = req.body || {};
  const pct = (v, name) => int(v ?? 0, { min: 0, max: 50, name });
  const transfer = setSetting(
    'transfer',
    { enabled: Boolean(b.transfer?.enabled), min: int(b.transfer?.min ?? 1, { min: 1, max: 100000, name: 'A minimum' }) },
    req.user.id,
  );
  const market = setSetting(
    'market',
    { enabled: Boolean(b.market?.enabled), feePercent: pct(b.market?.feePercent, 'A piaci adó'), offerDays: int(b.market?.offerDays ?? 7, { min: 1, max: 60, name: 'Az ajánlat ideje' }) },
    req.user.id,
  );
  const sanction = setSetting('sanction', { enabled: Boolean(b.sanction?.enabled), price: int(b.sanction?.price ?? 0, { min: 1, max: 1_000_000, name: 'Az ár' }) }, req.user.id);
  audit(req, 'admin.economy', null, { transfer, market, sanction });
  res.json({ ok: true, transfer, market, sanction });
});

// ── Teendők (hibák, ötletek, feladatok) ──────────────────────────

const TASK_KINDS = { bug: 'Hiba', idea: 'Ötlet', task: 'Feladat' };
const TASK_STATUS = { open: 'Nyitott', progress: 'Folyamatban', done: 'Kész' };

function taskInput(b, cfg) {
  const server = b?.server && cfg.servers.includes(b.server) ? b.server : null;
  const category = b?.category && cfg.categories.includes(b.category) ? b.category : null;
  return {
    kind: TASK_KINDS[b?.kind] ? b.kind : 'task',
    server,
    category,
    urgency: int(b?.urgency ?? 1, { min: 0, max: 3, name: 'A sürgősség' }),
    title: text(b?.title, { min: 3, max: 120, name: 'A cím', field: 'title' }),
    body: text(b?.body ?? '', { min: 0, max: 5000, name: 'A leírás' }),
  };
}

router.get('/tasks', perm('tasks'), (req, res) => {
  const archive = req.query.archive === '1';
  // a lezárt bejegyzés 12 óra múlva lekerül a tábláról, az Archívumban megmarad
  const rows = archive
    ? q.all(
        `SELECT t.*, a.username AS author, s.username AS assignee FROM staff_tasks t LEFT JOIN users a ON a.id = t.author_id
         LEFT JOIN users s ON s.id = t.assignee_id WHERE t.status = 'done' ORDER BY t.closed_at DESC LIMIT 300`,
      )
    : q.all(
        `SELECT t.*, a.username AS author, s.username AS assignee FROM staff_tasks t LEFT JOIN users a ON a.id = t.author_id
         LEFT JOIN users s ON s.id = t.assignee_id WHERE t.status != 'done' OR t.closed_at > ? ORDER BY t.created_at DESC`,
        now() - 12 * 3_600_000,
      );
  res.json({
    kinds: TASK_KINDS,
    statuses: TASK_STATUS,
    config: getSetting('tasks'),
    staff: q.all("SELECT id, username FROM users WHERE role != 'user' ORDER BY username_lower"),
    tasks: rows,
    counts: Object.fromEntries(q.all("SELECT status, COUNT(*) AS n FROM staff_tasks GROUP BY status").map((r) => [r.status, r.n])),
  });
});

router.post('/tasks', perm('tasks'), (req, res) => {
  const t = taskInput(req.body, getSetting('tasks'));
  const r = q.run(
    'INSERT INTO staff_tasks (kind, server, category, urgency, title, body, author_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    t.kind,
    t.server,
    t.category,
    t.urgency,
    t.title,
    t.body,
    req.user.id,
    now(),
    now(),
  );
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/tasks/:id', perm('tasks'), (req, res) => {
  const task = q.get('SELECT * FROM staff_tasks WHERE id = ?', int(req.params.id));
  if (!task) fail(404, 'Nincs ilyen bejegyzés.');
  if (req.body?.status !== undefined || req.body?.assigneeId !== undefined) {
    const status = TASK_STATUS[req.body?.status] ? req.body.status : task.status;
    const assignee = req.body?.assigneeId === undefined ? task.assignee_id : req.body.assigneeId ? int(req.body.assigneeId, { min: 1 }) : null;
    q.run(
      'UPDATE staff_tasks SET status = ?, assignee_id = ?, updated_at = ?, closed_at = ? WHERE id = ?',
      status,
      assignee,
      now(),
      status === 'done' ? task.closed_at || now() : null,
      task.id,
    );
  }
  if (req.body?.title !== undefined) {
    const t = taskInput(req.body, getSetting('tasks'));
    q.run('UPDATE staff_tasks SET kind = ?, server = ?, category = ?, urgency = ?, title = ?, body = ?, updated_at = ? WHERE id = ?', t.kind, t.server, t.category, t.urgency, t.title, t.body, now(), task.id);
  }
  res.json({ ok: true });
});

router.delete('/tasks/:id', perm('tasks'), (req, res) => {
  const task = q.get('SELECT * FROM staff_tasks WHERE id = ?', int(req.params.id));
  if (!task) fail(404, 'Nincs ilyen bejegyzés.');
  if (task.author_id !== req.user.id && req.user.role !== 'admin') fail(403, 'Csak a saját bejegyzésedet törölheted.');
  q.run('DELETE FROM staff_tasks WHERE id = ?', task.id);
  res.json({ ok: true });
});

router.put('/tasks-config', adminOnly, (req, res) => {
  const list = (v) => [...new Set((Array.isArray(v) ? v : []).map((s) => String(s).trim().slice(0, 30)).filter(Boolean))].slice(0, 20);
  const value = setSetting('tasks', { servers: list(req.body?.servers), categories: list(req.body?.categories) }, req.user.id);
  res.json({ ok: true, config: value });
});

// ── Piacmoderálás ────────────────────────────────────────────────

router.get('/market', perm('cosmetics'), (_req, res) => {
  res.json({
    listings: q.all(
      `SELECT l.*, c.name AS cosmetic, s.username AS seller, t.username AS target FROM market_listings l
       JOIN cosmetics c ON c.id = l.cosmetic_id JOIN users s ON s.id = l.seller_id LEFT JOIN users t ON t.id = l.target_id
       WHERE l.status = 'active' ORDER BY l.created_at DESC LIMIT 300`,
    ),
  });
});

/** Hirdetés levétele: a kozmetikum MINDIG visszakerül az eladóhoz (moderálás, nem elkobzás). */
router.post('/market/:id/remove', perm('cosmetics'), (req, res) => {
  tx(() => {
    const l = q.get("SELECT * FROM market_listings WHERE id = ? AND status = 'active'", int(req.params.id));
    if (!l) fail(404, 'Ez a hirdetés már nem aktív.');
    q.run("UPDATE market_listings SET status = 'removed', closed_at = ? WHERE id = ?", now(), l.id);
    q.run('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, ?, ?, ?)', l.seller_id, l.cosmetic_id, 'market', now());
  });
  audit(req, 'admin.market.remove', req.params.id);
  res.json({ ok: true });
});

// ── Fizetés (Tebex) beállításai: csak megjelenítés, a kulcsok a .env-ben vannak ──

router.get('/payments/config', perm('payments'), (_req, res) => {
  res.json({
    publicToken: Boolean(config.tebex.publicToken),
    webhookSecret: Boolean(config.tebex.webhookSecret),
    packages: [...config.tebex.packages].map(([id, credits]) => ({ id, credits })),
    webhookUrl: `${config.publicUrl}/api/tebex/webhook`,
    shopLock: getSetting('shopLock').locked,
  });
});

// a felhasználó nevének és adatainak gyors lekérése a többi oldalról (pl. jelvénykiosztás)
router.get('/user-by-name', perm('users'), (req, res) => {
  const u = q.get('SELECT * FROM users WHERE username_lower = ?', String(req.query.name || '').trim().toLowerCase());
  if (!u) fail(404, 'Nincs ilyen játékos.');
  res.json({ user: publicUser(u) });
});

export default router;

// Játékos-funkciók: játékoskereső és profil, barátok, átutalás, kódbeváltás, piac és csere, casino,
// tagfelvétel, média naptár, kitiltáscsökkentés, játékidő, látogatottság-mérés.
import crypto from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { q, tx, now } from '../db.js';
import { personalDiscount, requireUser } from '../auth.js';
import { hasPerm, isManager } from '../perms.js';
import { getSetting, SEASONAL_THEMES } from '../settings.js';
import { addCredits, assertShopOpen, currentRank, queueCommands } from '../store.js';
import { applyRewards } from '../rewards.js';
import { dayKey, isOnline, playtimeDays, totalPlaytime } from '../playtime.js';
import { audit, fail, int, limit, parseJson, text, USERNAME_RE } from '../util.js';

const router = Router();
const DAY = 86_400_000;

// ── Segédek ──────────────────────────────────────────────────────

export function badgesOf(userId) {
  return q.all(
    'SELECT b.id, b.name, b.color, b.icon, b.description FROM user_badges ub JOIN badges b ON b.id = ub.badge_id WHERE ub.user_id = ? ORDER BY ub.created_at',
    userId,
  );
}

/** Rövid, nyilvános játékosnézet (listákhoz). */
export function miniUser(u) {
  return {
    id: u.id,
    username: u.username,
    skin: u.skin_hash ? `${config.publicUrl}/textures/skins/${u.skin_hash}.png` : null,
    rank: currentRank(u),
    role: u.role,
    online: isOnline(u),
    server: isOnline(u) ? u.last_server : null,
    lastSeenAt: u.last_seen_at ?? u.last_join_at ?? null,
  };
}

function byName(name) {
  const n = String(name || '').trim();
  if (!USERNAME_RE.test(n)) fail(400, 'Érvénytelen játékosnév.', { field: 'username' });
  const u = q.get('SELECT * FROM users WHERE username_lower = ?', n.toLowerCase());
  if (!u) fail(404, `Nincs ilyen játékos: ${n}`, { field: 'username' });
  return u;
}

const fresh = (id) => q.get('SELECT * FROM users WHERE id = ?', id);

// ── Látogatottság (süti nélkül, névtelenül) ─────────────────────

let saltDay = '';
let salt = '';
router.post('/track', (req, res) => {
  limit(`track|${req.ip}`, 120, 60_000);
  const path = String(req.body?.path || '/')
    .split('?')[0]
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    .replace(/^\/jatekosok\/[^/]+/, '/jatekosok/:nev')
    .slice(0, 80);
  if (!path.startsWith('/')) return res.json({ ok: true });
  const ua = String(req.headers['user-agent'] || '');
  if (/bot|crawl|spider|preview|headless/i.test(ua)) return res.json({ ok: true });
  const device = /ipad|tablet/i.test(ua) ? 'tablet' : /mobi|android|iphone/i.test(ua) ? 'mobile' : 'desktop';
  let ref = '';
  try {
    const host = new URL(String(req.body?.ref || '')).hostname.replace(/^www\./, '');
    if (host && host !== new URL(config.publicUrl).hostname) ref = host.slice(0, 60);
  } catch {
    /* nincs hivatkozó */
  }
  const day = dayKey();
  // a napi egyedi látogató: IP + böngésző hash-e egy naponta cserélődő, sehol nem tárolt sóval
  if (saltDay !== day) {
    saltDay = day;
    salt = crypto.randomBytes(16).toString('hex');
    q.run('DELETE FROM visit_hashes WHERE day != ?', day);
  }
  const hash = crypto.createHash('sha256').update(`${salt}|${req.ip}|${ua}`).digest('hex').slice(0, 32);
  tx(() => {
    q.run(
      `INSERT INTO page_views (day, path, device, referrer, views) VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(day, path, device, referrer) DO UPDATE SET views = views + 1`,
      day,
      path,
      device,
      ref,
    );
    const r = q.run('INSERT OR IGNORE INTO visit_hashes (day, hash) VALUES (?, ?)', day, hash);
    if (r.changes) {
      q.run('INSERT INTO daily_visitors (day, visitors) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET visitors = visitors + 1', day);
    }
  });
  res.json({ ok: true });
});

// ── Játékosok és profilok ────────────────────────────────────────

router.get('/players', requireUser, (req, res) => {
  const search = String(req.query.q || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
  const rows = search
    ? q.all(
        "SELECT * FROM users WHERE username_lower LIKE ? ESCAPE '\\' ORDER BY (username_lower = ?) DESC, last_seen_at DESC LIMIT 30",
        `%${search.replace(/_/g, '\\_')}%`,
        search,
      )
    : q.all('SELECT * FROM users WHERE last_seen_at > ? ORDER BY last_seen_at DESC LIMIT 30', now() - 90_000);
  res.json({ players: rows.map(miniUser) });
});

router.get('/players/:name', requireUser, (req, res) => {
  const u = byName(req.params.name);
  const rel = q.get(
    'SELECT * FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)',
    req.user.id,
    u.id,
    u.id,
    req.user.id,
  );
  const friend = !rel ? 'none' : rel.status === 'accepted' ? 'friends' : rel.from_id === req.user.id ? 'outgoing' : 'incoming';
  const cape = u.cape_id ? q.get('SELECT texture_hash FROM cosmetics WHERE id = ?', u.cape_id) : null;
  res.json({
    player: {
      ...miniUser(u),
      uuid: u.uuid,
      model: u.skin_model,
      cape: cape?.texture_hash ? `${config.publicUrl}/textures/capes/${cape.texture_hash}.png` : null,
      createdAt: u.created_at,
      playtime: totalPlaytime(u.id),
      badges: badgesOf(u.id),
      cosmetics: q.all(
        'SELECT c.id, c.name, c.texture_hash FROM user_cosmetics uc JOIN cosmetics c ON c.id = uc.cosmetic_id WHERE uc.user_id = ?',
        u.id,
      ).map((c) => ({ id: c.id, name: c.name, texture: c.texture_hash ? `${config.publicUrl}/textures/capes/${c.texture_hash}.png` : null })),
      friends: q.get("SELECT COUNT(*) AS n FROM friends WHERE status = 'accepted' AND (from_id = ? OR to_id = ?)", u.id, u.id).n,
      banned: Boolean(u.banned),
    },
    friend,
    self: u.id === req.user.id,
  });
});

// ── Barátok ──────────────────────────────────────────────────────

router.get('/friends', requireUser, (req, res) => {
  const rows = q.all('SELECT * FROM friends WHERE from_id = ? OR to_id = ?', req.user.id, req.user.id);
  const out = { friends: [], incoming: [], outgoing: [] };
  for (const r of rows) {
    const otherId = r.from_id === req.user.id ? r.to_id : r.from_id;
    const other = fresh(otherId);
    if (!other) continue;
    const item = { ...miniUser(other), since: r.created_at };
    if (r.status === 'accepted') out.friends.push(item);
    else if (r.from_id === req.user.id) out.outgoing.push(item);
    else out.incoming.push(item);
  }
  out.friends.sort((a, b) => Number(b.online) - Number(a.online) || (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
  res.json(out);
});

router.post('/friends', requireUser, (req, res) => {
  limit(`friend|${req.user.id}`, 30, 600_000);
  const other = byName(req.body?.username);
  if (other.id === req.user.id) fail(400, 'Magadat nem jelölheted barátnak.', { field: 'username' });
  const result = tx(() => {
    const mine = q.get('SELECT * FROM friends WHERE from_id = ? AND to_id = ?', req.user.id, other.id);
    const theirs = q.get('SELECT * FROM friends WHERE from_id = ? AND to_id = ?', other.id, req.user.id);
    if (mine?.status === 'accepted' || theirs?.status === 'accepted') fail(409, `${other.username} már a barátod.`);
    if (mine) fail(409, 'Már küldtél neki jelölést.');
    if (theirs) {
      q.run("UPDATE friends SET status = 'accepted', created_at = ? WHERE from_id = ? AND to_id = ?", now(), other.id, req.user.id);
      return 'accepted';
    }
    if (q.get("SELECT COUNT(*) AS n FROM friends WHERE from_id = ? AND status = 'pending'", req.user.id).n >= 50) {
      fail(400, 'Túl sok elfogadatlan jelölésed van.');
    }
    q.run("INSERT INTO friends (from_id, to_id, status, created_at) VALUES (?, ?, 'pending', ?)", req.user.id, other.id, now());
    return 'pending';
  });
  res.json({ ok: true, status: result, username: other.username });
});

router.post('/friends/:id/accept', requireUser, (req, res) => {
  const id = int(req.params.id, { min: 1 });
  const r = q.run("UPDATE friends SET status = 'accepted', created_at = ? WHERE from_id = ? AND to_id = ? AND status = 'pending'", now(), id, req.user.id);
  if (!r.changes) fail(404, 'Nincs ilyen jelölés.');
  res.json({ ok: true });
});

/** Jelölés visszavonása, elutasítása vagy barát törlése. */
router.delete('/friends/:id', requireUser, (req, res) => {
  const id = int(req.params.id, { min: 1 });
  q.run('DELETE FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', id, req.user.id, req.user.id, id);
  res.json({ ok: true });
});

// ── Játékidő, saját statisztika ──────────────────────────────────

router.get('/me/playtime', requireUser, (req, res) => {
  const n = req.query.range === 'month' ? 30 : 7;
  const days = playtimeDays(req.user.id, n);
  res.json({ days, total: days.reduce((s, d) => s + d.seconds, 0), allTime: totalPlaytime(req.user.id), today: dayKey() });
});

export function monthRange(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date();
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  const key = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`;
  return { key, start: start.getTime(), end: end.getTime(), first: `${key}-01`, last: dayKey(end.getTime() - DAY) };
}

/** Egy csapattag havi teljesítménye (a Csapat statisztika és a saját főoldal is ezt használja). */
export function staffMonth(userId, month) {
  const r = monthRange(month);
  const one = (sql, ...p) => Object.values(q.get(sql, ...p))[0] ?? 0;
  const pts = getSetting('staffPoints');
  const stats = {
    playtime: one('SELECT COALESCE(SUM(seconds), 0) FROM playtime WHERE user_id = ? AND day >= ? AND day <= ?', userId, r.first, r.last),
    closedTickets: one(
      `SELECT COUNT(*) FROM audit_log WHERE actor_id = ? AND action = 'ticket.status' AND data LIKE '%"closed"%' AND created_at >= ? AND created_at < ?`,
      userId,
      r.start,
      r.end,
    ),
    replies: one('SELECT COUNT(*) FROM ticket_messages WHERE user_id = ? AND staff = 1 AND created_at >= ? AND created_at < ?', userId, r.start, r.end),
    bans: one("SELECT COUNT(*) FROM audit_log WHERE actor_id = ? AND action = 'admin.ban' AND created_at >= ? AND created_at < ?", userId, r.start, r.end),
    tasksDone: one("SELECT COUNT(*) FROM staff_tasks WHERE assignee_id = ? AND status = 'done' AND closed_at >= ? AND closed_at < ?", userId, r.start, r.end),
  };
  const per = (n, each) => (each > 0 ? Math.floor(n / each) : 0);
  stats.points = per(stats.closedTickets, pts.perClosedTicket) + per(stats.replies, pts.perReply) + per(stats.bans, pts.perBan);
  return { month: r.key, ...stats };
}

router.get('/staff/my-stats', requireUser, (req, res) => {
  if (!isManager(req.user)) return res.json({ staff: false });
  const cur = staffMonth(req.user.id);
  const prevDate = new Date();
  prevDate.setDate(1);
  prevDate.setMonth(prevDate.getMonth() - 1);
  const prev = staffMonth(req.user.id, `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`);
  res.json({ staff: true, ...cur, prevPoints: prev.points });
});

// ── Átutalás ─────────────────────────────────────────────────────

router.get('/wallet/transfer', requireUser, (_req, res) => {
  res.json(getSetting('transfer'));
});

router.post('/wallet/transfer', requireUser, (req, res) => {
  limit(`transfer|${req.user.id}`, 20, 600_000);
  const cfg = getSetting('transfer');
  if (!cfg.enabled) fail(403, 'Az átutalás jelenleg nem elérhető.');
  const to = byName(req.body?.username);
  if (to.id === req.user.id) fail(400, 'Magadnak nem utalhatsz.', { field: 'username' });
  if (to.banned) fail(400, 'Kitiltott játékosnak nem utalhatsz.', { field: 'username' });
  const amount = int(req.body?.amount, { min: Math.max(1, cfg.min || 1), max: 1_000_000, name: 'Az összeg' });
  const note = req.body?.note ? text(req.body.note, { max: 100, name: 'A megjegyzés' }) : '';
  const fee = Math.ceil((amount * (cfg.feePercent || 0)) / 100);
  const balance = tx(() => {
    const b = addCredits(req.user.id, -(amount + fee), `Átutalás: ${to.username}${fee ? ` (díj: ${fee})` : ''}`, { ref: `transfer:${to.id}` });
    addCredits(to.id, amount, `Átutalás tőle: ${req.user.username}${note ? ` – „${note}”` : ''}`, { ref: `transfer:${req.user.id}` });
    return b;
  });
  audit(req, 'wallet.transfer', to.id, { amount, fee, note });
  res.json({ ok: true, credits: balance, fee, to: to.username });
});

// ── Kódbeváltás (kupon) ──────────────────────────────────────────

router.post('/wallet/redeem', requireUser, (req, res) => {
  limit(`redeem|${req.user.id}`, 10, 600_000);
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) fail(400, 'Érvénytelen kód.', { field: 'code' });
  const done = tx(() => {
    const c = q.get("SELECT * FROM coupons WHERE code_upper = ? AND kind = 'coupon'", code);
    const t = now();
    if (!c || !c.active || (c.starts_at && c.starts_at > t)) fail(404, 'Nincs ilyen érvényes kód.', { field: 'code' });
    if (c.ends_at && c.ends_at <= t) fail(410, 'Ez a kód már lejárt.', { field: 'code' });
    if (q.get('SELECT 1 FROM coupon_uses WHERE coupon_id = ? AND user_id = ?', c.id, req.user.id)) fail(409, 'Ezt a kódot már beváltottad.', { field: 'code' });
    if (c.max_uses && c.uses >= c.max_uses) fail(410, 'Ezt a kódot már az összes lehetséges alkalommal beváltották.', { field: 'code' });
    if (c.required_rank && (currentRank(req.user) || '').toLowerCase() !== c.required_rank.toLowerCase()) {
      fail(403, `Ezt a kódot csak ${c.required_rank} rangú játékosok válthatják be.`, { field: 'code' });
    }
    q.run('INSERT INTO coupon_uses (coupon_id, user_id, created_at) VALUES (?, ?, ?)', c.id, req.user.id, t);
    q.run('UPDATE coupons SET uses = uses + 1 WHERE id = ?', c.id);
    return applyRewards(req.user, parseJson(c.rewards, []), `Kódbeváltás: ${c.code}`);
  });
  audit(req, 'wallet.redeem', req.user.id, { code });
  res.json({ ok: true, rewards: done, user: { credits: fresh(req.user.id).credits } });
});

/** A creator kód jutalma: a regisztrációkor megadott kódért, az e-mail megerősítése után. */
export function rewardCreatorCode(userId) {
  const u = fresh(userId);
  if (!u?.creator_code || u.creator_rewarded || !u.email_verified) return;
  tx(() => {
    const c = q.get("SELECT * FROM coupons WHERE code_upper = ? AND kind = 'creator'", u.creator_code.toUpperCase());
    q.run('UPDATE users SET creator_rewarded = 1 WHERE id = ?', u.id);
    if (!c) return;
    const rewards = parseJson(c.rewards, []);
    if (rewards.length) applyRewards(u, rewards, `Creator kód: ${c.code}`);
  });
}

// ── Piac és csere ────────────────────────────────────────────────

function returnExpired() {
  const days = getSetting('market').offerDays || 7;
  const old = q.all("SELECT * FROM market_listings WHERE status = 'active' AND target_id IS NOT NULL AND created_at < ?", now() - days * DAY);
  for (const l of old) {
    tx(() => {
      q.run("UPDATE market_listings SET status = 'expired', closed_at = ? WHERE id = ?", now(), l.id);
      q.run('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, ?, ?, ?)', l.seller_id, l.cosmetic_id, 'market', now());
    });
  }
}

function listingView(l) {
  const c = q.get('SELECT name, texture_hash FROM cosmetics WHERE id = ?', l.cosmetic_id);
  const seller = fresh(l.seller_id);
  const target = l.target_id ? fresh(l.target_id) : null;
  const buyer = l.buyer_id ? fresh(l.buyer_id) : null;
  return {
    id: l.id,
    cosmetic: { id: l.cosmetic_id, name: c?.name || l.cosmetic_id, texture: c?.texture_hash ? `${config.publicUrl}/textures/capes/${c.texture_hash}.png` : null },
    price: l.price,
    seller: seller ? { id: seller.id, username: seller.username, skin: miniUser(seller).skin } : null,
    target: target ? { id: target.id, username: target.username } : null,
    buyer: buyer ? { id: buyer.id, username: buyer.username } : null,
    message: l.message,
    status: l.status,
    createdAt: l.created_at,
    closedAt: l.closed_at,
  };
}

router.get('/market', requireUser, (req, res) => {
  returnExpired();
  const me = req.user.id;
  const cfg = getSetting('market');
  res.json({
    settings: cfg,
    listings: q.all("SELECT * FROM market_listings WHERE status = 'active' AND target_id IS NULL ORDER BY created_at DESC LIMIT 200").map(listingView),
    mine: q.all("SELECT * FROM market_listings WHERE status = 'active' AND seller_id = ? ORDER BY created_at DESC", me).map(listingView),
    incoming: q.all("SELECT * FROM market_listings WHERE status = 'active' AND target_id = ? ORDER BY created_at DESC", me).map(listingView),
    history: q
      .all("SELECT * FROM market_listings WHERE status != 'active' AND (seller_id = ? OR buyer_id = ? OR target_id = ?) ORDER BY closed_at DESC LIMIT 50", me, me, me)
      .map(listingView),
    owned: q
      .all('SELECT c.id, c.name FROM user_cosmetics uc JOIN cosmetics c ON c.id = uc.cosmetic_id WHERE uc.user_id = ? ORDER BY c.name', me)
      .map((c) => ({ id: c.id, name: c.name })),
  });
});

router.post('/market', requireUser, (req, res) => {
  limit(`market|${req.user.id}`, 20, 600_000);
  assertShopOpen();
  const cfg = getSetting('market');
  if (!cfg.enabled) fail(403, 'A piac jelenleg nem elérhető.');
  const cosmeticId = String(req.body?.cosmeticId || '');
  const target = req.body?.username ? byName(req.body.username) : null;
  if (target?.id === req.user.id) fail(400, 'Magadnak nem küldhetsz ajánlatot.', { field: 'username' });
  const price = int(req.body?.price, { min: target ? 0 : 1, max: 1_000_000, name: 'Az ár' });
  const message = req.body?.message ? text(req.body.message, { max: 120, name: 'Az üzenet' }) : null;
  const id = tx(() => {
    const owned = q.get('SELECT 1 FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', req.user.id, cosmeticId);
    if (!owned) fail(400, 'Ez a kozmetikum nincs meg neked (vagy már meghirdetted).', { field: 'cosmeticId' });
    // letétbe kerül: amíg a hirdetés él, nem viselheted és nem ajánlhatod fel másnak
    q.run('DELETE FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', req.user.id, cosmeticId);
    q.run('UPDATE users SET cape_id = NULL WHERE id = ? AND cape_id = ?', req.user.id, cosmeticId);
    return Number(
      q.run(
        'INSERT INTO market_listings (seller_id, cosmetic_id, price, target_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        req.user.id,
        cosmeticId,
        price,
        target?.id ?? null,
        message,
        now(),
      ).lastInsertRowid,
    );
  });
  audit(req, target ? 'market.offer' : 'market.list', id, { cosmeticId, price, target: target?.username });
  res.status(201).json({ ok: true, id });
});

function closeListing(l, status, to) {
  q.run('UPDATE market_listings SET status = ?, closed_at = ?, buyer_id = ? WHERE id = ?', status, now(), status === 'sold' ? to : null, l.id);
  q.run('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, ?, ?, ?)', to, l.cosmetic_id, 'market', now());
}

router.post('/market/:id/buy', requireUser, (req, res) => {
  limit(`buy|${req.user.id}`, 20, 60_000);
  assertShopOpen();
  const id = int(req.params.id, { min: 1 });
  const fee = getSetting('market').feePercent || 0;
  const result = tx(() => {
    const l = q.get("SELECT * FROM market_listings WHERE id = ? AND status = 'active'", id);
    if (!l) fail(404, 'Ez a hirdetés már nem elérhető.');
    if (l.seller_id === req.user.id) fail(400, 'A saját hirdetésedet nem veheted meg.');
    if (l.target_id && l.target_id !== req.user.id) fail(403, 'Ez az ajánlat nem neked szól.');
    if (q.get('SELECT 1 FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', req.user.id, l.cosmetic_id)) fail(409, 'Ez a kozmetikum már megvan neked.');
    const name = q.get('SELECT name FROM cosmetics WHERE id = ?', l.cosmetic_id)?.name || l.cosmetic_id;
    if (l.price > 0) {
      const tax = Math.floor((l.price * fee) / 100);
      addCredits(req.user.id, -l.price, `Piac: ${name} vásárlása`, { ref: `market:${l.id}` });
      addCredits(l.seller_id, l.price - tax, `Piac: ${name} eladása${tax ? ` (adó: ${tax})` : ''}`, { ref: `market:${l.id}` });
    }
    closeListing(l, 'sold', req.user.id);
    return { name };
  });
  audit(req, 'market.buy', id);
  res.json({ ok: true, ...result, credits: fresh(req.user.id).credits });
});

router.post('/market/:id/cancel', requireUser, (req, res) => {
  const id = int(req.params.id, { min: 1 });
  tx(() => {
    const l = q.get("SELECT * FROM market_listings WHERE id = ? AND status = 'active'", id);
    if (!l) fail(404, 'Ez a hirdetés már nem aktív.');
    const isSeller = l.seller_id === req.user.id;
    const isTarget = l.target_id === req.user.id;
    if (!isSeller && !isTarget) fail(403, 'Ez nem a te hirdetésed.');
    closeListing(l, isSeller ? 'cancelled' : 'declined', l.seller_id);
  });
  res.json({ ok: true });
});

// ── Casino ───────────────────────────────────────────────────────

const TIERS = { none: 0, common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5 };
export const TIER_LABELS = { none: 'Nincs nyeremény', common: 'Gyakori', uncommon: 'Nem gyakori', rare: 'Ritka', epic: 'Epikus', legendary: 'Legendás' };

export function prizeList(cfg) {
  const prizes = (cfg.prizes || []).filter((p) => p.weight > 0);
  const total = prizes.reduce((s, p) => s + p.weight, 0) || 1;
  return prizes.map((p) => ({
    id: p.id,
    name: p.name,
    tier: p.tier,
    tierLabel: TIER_LABELS[p.tier] || p.tier,
    kind: p.kind,
    chance: Math.round((p.weight / total) * 10000) / 100,
  }));
}

function casinoState(u) {
  const cfg = getSetting('casino');
  const today = q.get('SELECT seconds FROM playtime WHERE user_id = ? AND day = ?', u.id, dayKey())?.seconds ?? 0;
  return {
    enabled: Boolean(cfg.enabled),
    spins: u.casino_spins,
    days: u.casino_days,
    requiredDays: cfg.requiredDays,
    minMinutes: cfg.minMinutes,
    todaySeconds: today,
    todayCounted: u.casino_last_day === dayKey(),
    spinPrice: cfg.spinPrice || 0,
    pityLeft: Math.max(0, (cfg.pityLimit || 0) - (u.casino_pity || 0)),
    pityLimit: cfg.pityLimit || 0,
    totalSpins: q.get('SELECT COUNT(*) AS n FROM casino_spins WHERE user_id = ?', u.id).n,
    totalWins: q.get("SELECT COUNT(*) AS n FROM casino_spins WHERE user_id = ? AND tier != 'none'", u.id).n,
    credits: u.credits,
  };
}

router.get('/casino', requireUser, (req, res) => {
  const cfg = getSetting('casino');
  res.json({
    state: casinoState(fresh(req.user.id)),
    prizes: prizeList(cfg),
    history: q.all('SELECT prize_name, tier, paid, created_at FROM casino_spins WHERE user_id = ? ORDER BY id DESC LIMIT 20', req.user.id),
    recentWins: q
      .all(
        `SELECT s.prize_name, s.tier, s.created_at, u.username FROM casino_spins s JOIN users u ON u.id = s.user_id
         WHERE s.tier IN ('rare','epic','legendary') ORDER BY s.id DESC LIMIT 10`,
      )
      .map((r) => ({ ...r, tierLabel: TIER_LABELS[r.tier] })),
  });
});

function pick(prizes) {
  const total = prizes.reduce((s, p) => s + p.weight, 0);
  if (total <= 0) return null;
  let r = crypto.randomInt(total);
  for (const p of prizes) {
    r -= p.weight;
    if (r < 0) return p;
  }
  return prizes[prizes.length - 1];
}

router.post('/casino/spin', requireUser, (req, res) => {
  limit(`spin|${req.user.id}`, 30, 60_000);
  const cfg = getSetting('casino');
  if (!cfg.enabled) fail(403, 'A casino jelenleg zárva van.');
  const paid = Boolean(req.body?.paid);
  const result = tx(() => {
    const u = fresh(req.user.id);
    if (paid) {
      assertShopOpen();
      if (!cfg.spinPrice) fail(400, 'Pörgetést most nem lehet vásárolni.');
      addCredits(u.id, -cfg.spinPrice, 'Casino: pörgetés vásárlása', { ref: 'casino' });
    } else {
      if (u.casino_spins < 1) fail(400, 'Nincs ingyenes pörgetésed. Játssz még pár aktív napot!');
      q.run('UPDATE users SET casino_spins = casino_spins - 1 WHERE id = ?', u.id);
    }
    const all = (cfg.prizes || []).filter((p) => p.weight > 0);
    // garancia: ha pityLimit pörgetésen át nem jött legalább ritka nyeremény, a következő az lesz
    const pity = cfg.pityLimit > 0 && (u.casino_pity || 0) + 1 >= cfg.pityLimit;
    const pool = pity ? all.filter((p) => TIERS[p.tier] >= TIERS.rare) : all;
    const prize = pick(pool.length ? pool : all) || { id: 'none', name: 'Most nem nyertél', tier: 'none', kind: 'none' };
    let label = prize.name;
    if (prize.kind === 'credits' || prize.kind === 'spins') {
      applyRewards(u, [{ type: prize.kind, amount: Number(prize.amount) || 1 }], `Casino nyeremény: ${prize.name}`);
    } else if (prize.kind === 'product' && prize.productId) {
      applyRewards(u, [{ type: 'product', productId: Number(prize.productId) }], `Casino nyeremény: ${prize.name}`);
    } else if (prize.kind === 'badge' && prize.badgeId) {
      applyRewards(u, [{ type: 'badge', badgeId: Number(prize.badgeId) }], 'Casino');
    } else if (prize.kind === 'cosmetic') {
      const pool2 = (prize.cosmeticIds || []).filter(
        (id) => q.get('SELECT 1 FROM cosmetics WHERE id = ?', id) && !q.get('SELECT 1 FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', u.id, id),
      );
      if (pool2.length) {
        const id = pool2[crypto.randomInt(pool2.length)];
        applyRewards(u, [{ type: 'cosmetic', cosmeticId: id }], 'Casino');
        label = `${q.get('SELECT name FROM cosmetics WHERE id = ?', id).name} (kozmetikum)`;
      } else {
        // ha már minden megvan a készletből, kreditet kap helyette
        applyRewards(u, [{ type: 'credits', amount: 100 }], 'Casino nyeremény (kozmetikum helyett)');
        label = '100 kredit (minden kozmetikum megvolt)';
      }
    } else if (prize.kind === 'command' && Array.isArray(prize.commands)) {
      queueCommands(u, prize.commands, { server: prize.server || '*' });
    }
    const rareOrBetter = TIERS[prize.tier] >= TIERS.rare;
    q.run('UPDATE users SET casino_pity = ? WHERE id = ?', rareOrBetter ? 0 : (u.casino_pity || 0) + 1, u.id);
    q.run('INSERT INTO casino_spins (user_id, prize_id, prize_name, tier, paid, created_at) VALUES (?, ?, ?, ?, ?, ?)', u.id, prize.id, label, prize.tier, paid ? 1 : 0, now());
    return { win: prize.kind !== 'none', prize: { id: prize.id, name: label, tier: prize.tier, tierLabel: TIER_LABELS[prize.tier] }, pity };
  });
  res.json({ ...result, state: casinoState(fresh(req.user.id)) });
});

// ── Tagfelvétel ──────────────────────────────────────────────────

export const APP_STATUS = { pending: 'Elbírálásra vár', interview: 'Szóbelire behívva', accepted: 'Elfogadva', rejected: 'Elutasítva' };

export function roundView(r) {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    questions: parseJson(r.questions, []),
    open: Boolean(r.open) && (!r.ends_at || r.ends_at > now()),
    active: Boolean(r.open),
    endsAt: r.ends_at,
    createdAt: r.created_at,
  };
}

function slotsOf(roundId) {
  return q
    .all('SELECT s.*, (SELECT COUNT(*) FROM applications a WHERE a.slot_id = s.id) AS taken FROM app_slots s WHERE s.round_id = ? ORDER BY s.starts_at', roundId)
    .map((s) => ({ id: s.id, startsAt: s.starts_at, capacity: s.capacity, taken: s.taken }));
}

router.get('/apply', requireUser, (req, res) => {
  const rounds = q.all('SELECT * FROM app_rounds WHERE open = 1 ORDER BY created_at DESC').map(roundView);
  const mine = q
    .all(
      'SELECT a.*, r.title FROM applications a JOIN app_rounds r ON r.id = a.round_id WHERE a.user_id = ? ORDER BY a.created_at DESC',
      req.user.id,
    )
    .map((a) => ({
      id: a.id,
      roundId: a.round_id,
      title: a.title,
      status: a.status,
      statusLabel: APP_STATUS[a.status],
      note: a.note,
      slotId: a.slot_id,
      slots: a.status === 'interview' ? slotsOf(a.round_id).filter((s) => s.startsAt > now()) : [],
      createdAt: a.created_at,
    }));
  res.json({ rounds, mine });
});

router.post('/apply/:roundId', requireUser, (req, res) => {
  limit(`apply|${req.user.id}`, 10, 3_600_000);
  const r = q.get('SELECT * FROM app_rounds WHERE id = ?', int(req.params.roundId, { min: 1 }));
  if (!r || !roundView(r).open) fail(404, 'Ez a tagfelvétel már nem fogad jelentkezést.');
  const questions = parseJson(r.questions, []);
  const raw = Array.isArray(req.body?.answers) ? req.body.answers : [];
  const answers = questions.map((qu, i) => {
    const a = String(raw[i] ?? '').trim();
    if (qu.required !== false && !a) fail(400, `Válaszolj erre a kérdésre: „${qu.text}”`, { field: `q${i}` });
    if (a.length > 3000) fail(400, `A(z) ${i + 1}. válasz túl hosszú (legfeljebb 3000 karakter).`, { field: `q${i}` });
    return a;
  });
  if (q.get('SELECT 1 FROM applications WHERE round_id = ? AND user_id = ?', r.id, req.user.id)) fail(409, 'Erre már jelentkeztél.');
  q.run(
    'INSERT INTO applications (round_id, user_id, answers, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    r.id,
    req.user.id,
    JSON.stringify(answers),
    now(),
    now(),
  );
  res.status(201).json({ ok: true });
});

router.post('/apply/app/:id/slot', requireUser, (req, res) => {
  const a = q.get('SELECT * FROM applications WHERE id = ? AND user_id = ?', int(req.params.id, { min: 1 }), req.user.id);
  if (!a || a.status !== 'interview') fail(400, 'Ehhez a jelentkezéshez most nem választhatsz időpontot.');
  const slotId = int(req.body?.slotId, { min: 1, name: 'Az időpont' });
  tx(() => {
    const s = q.get('SELECT * FROM app_slots WHERE id = ? AND round_id = ?', slotId, a.round_id);
    if (!s || s.starts_at <= now()) fail(400, 'Ez az időpont nem választható.');
    const taken = q.get('SELECT COUNT(*) AS n FROM applications WHERE slot_id = ? AND id != ?', s.id, a.id).n;
    if (taken >= s.capacity) fail(409, 'Ez az időpont már betelt.');
    q.run('UPDATE applications SET slot_id = ?, updated_at = ? WHERE id = ?', s.id, now(), a.id);
  });
  res.json({ ok: true });
});

router.delete('/apply/app/:id', requireUser, (req, res) => {
  q.run("DELETE FROM applications WHERE id = ? AND user_id = ? AND status IN ('pending','interview')", int(req.params.id, { min: 1 }), req.user.id);
  res.json({ ok: true });
});

// ── Média naptár (médiásoknak és a csapatnak) ────────────────────

const mediaOk = (u) => hasPerm(u, 'media') || isManager(u);

router.get('/media', requireUser, (req, res) => {
  if (!mediaOk(req.user)) fail(403, 'A média naptárt csak a médiások és a csapat látja.');
  const from = Number(req.query.from) || now() - 31 * DAY;
  const to = Number(req.query.to) || now() + 62 * DAY;
  const rows = q.all(
    'SELECT e.*, u.username FROM media_events e JOIN users u ON u.id = e.user_id WHERE e.starts_at >= ? AND e.starts_at < ? ORDER BY e.starts_at',
    from,
    to,
  );
  res.json({
    events: rows.map((e) => ({
      id: e.id,
      kind: e.kind,
      title: e.title,
      url: e.url,
      startsAt: e.starts_at,
      endsAt: e.ends_at,
      username: e.username,
      mine: e.user_id === req.user.id,
    })),
    canManage: isManager(req.user),
  });
});

function mediaInput(b) {
  const kind = b?.kind === 'video' ? 'video' : 'live';
  const startsAt = Number(b?.startsAt);
  if (!Number.isFinite(startsAt) || startsAt <= 0) fail(400, 'Add meg az időpontot.', { field: 'startsAt' });
  const endsAt = b?.endsAt ? Number(b.endsAt) : null;
  if (endsAt && endsAt <= startsAt) fail(400, 'A vége legyen a kezdés után.', { field: 'endsAt' });
  const url = b?.url ? text(b.url, { max: 300, name: 'A link' }) : null;
  if (url && !/^https?:\/\//.test(url)) fail(400, 'A link http(s):// kezdetű legyen.', { field: 'url' });
  return { kind, title: text(b?.title, { max: 100, name: 'A cím', field: 'title' }), url, startsAt, endsAt };
}

router.post('/media', requireUser, (req, res) => {
  if (!mediaOk(req.user)) fail(403, 'Ehhez nincs jogosultságod.');
  const e = mediaInput(req.body);
  const r = q.run(
    'INSERT INTO media_events (user_id, kind, title, url, starts_at, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    req.user.id,
    e.kind,
    e.title,
    e.url,
    e.startsAt,
    e.endsAt,
    now(),
  );
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.put('/media/:id', requireUser, (req, res) => {
  const ev = q.get('SELECT * FROM media_events WHERE id = ?', int(req.params.id, { min: 1 }));
  if (!ev || (ev.user_id !== req.user.id && !isManager(req.user))) fail(404, 'Nincs ilyen bejegyzés.');
  const e = mediaInput(req.body);
  q.run('UPDATE media_events SET kind = ?, title = ?, url = ?, starts_at = ?, ends_at = ? WHERE id = ?', e.kind, e.title, e.url, e.startsAt, e.endsAt, ev.id);
  res.json({ ok: true });
});

router.delete('/media/:id', requireUser, (req, res) => {
  const ev = q.get('SELECT * FROM media_events WHERE id = ?', int(req.params.id, { min: 1 }));
  if (!ev || (ev.user_id !== req.user.id && !isManager(req.user))) fail(404, 'Nincs ilyen bejegyzés.');
  q.run('DELETE FROM media_events WHERE id = ?', ev.id);
  res.json({ ok: true });
});

// ── Kitiltáscsökkentés ───────────────────────────────────────────

router.get('/sanction', requireUser, (req, res) => {
  const cfg = getSetting('sanction');
  const u = req.user;
  res.json({
    enabled: Boolean(cfg.enabled),
    price: cfg.price,
    banned: Boolean(u.banned),
    reason: u.ban_reason,
    expiresAt: u.ban_expires_at ?? null,
    credits: u.credits,
  });
});

router.post('/sanction/reduce', requireUser, (req, res) => {
  limit(`sanction|${req.user.id}`, 10, 600_000);
  assertShopOpen();
  const cfg = getSetting('sanction');
  if (!cfg.enabled) fail(403, 'A kitiltáscsökkentés jelenleg nem elérhető.');
  const result = tx(() => {
    const u = fresh(req.user.id);
    if (!u.banned) fail(400, 'Nincs aktív kitiltásod.');
    if (!u.ban_expires_at) fail(400, 'A végleges kitiltás nem csökkenthető – a feloldását ticketben kérheted.');
    const left = u.ban_expires_at - now();
    if (left < 10 * 60_000) fail(400, 'A kitiltásod már néhány percen belül lejár.');
    addCredits(u.id, -cfg.price, 'Kitiltáscsökkentés (−50%)', { ref: 'sanction' });
    const until = now() + Math.ceil(left / 2);
    q.run('UPDATE users SET ban_expires_at = ? WHERE id = ?', until, u.id);
    return until;
  });
  audit(req, 'sanction.reduce', req.user.id, { until: result });
  res.json({ ok: true, expiresAt: result });
});

// ── Szezonális témák (teszt módban csak a témakezelők látják) ──

router.get('/themes', (req, res) => {
  const s = getSetting('themes');
  const list = [...s.enabled, ...(hasPerm(req.user, 'themes') ? s.test || [] : [])];
  res.json({
    themes: list.map((key) => ({
      key,
      name: SEASONAL_THEMES[key],
      test: !s.enabled.includes(key),
      isNew: Boolean(s.since?.[key] && now() - s.since[key] < 14 * DAY),
    })),
  });
});

// ── Személyes kedvezmény és jelvények ───────────────────────────

router.get('/me/perks', requireUser, (req, res) => {
  res.json({
    discount: personalDiscount(req.user),
    discountExpiresAt: req.user.discount_expires_at,
    badges: badgesOf(req.user.id),
  });
});

export default router;

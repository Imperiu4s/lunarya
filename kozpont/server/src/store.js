// Kredit, vásárlás és a megvett termékek kiosztása (parancsok, rang, kozmetikum, szolgáltatás).
import { config } from './config.js';
import { q, tx, now } from './db.js';
import { personalDiscount } from './auth.js';
import { getSetting } from './settings.js';
import { checkUsername, fail, parseJson } from './util.js';
import { recordSupport, rememberCreator } from './creators.js';

export const CATEGORIES = {
  rank: 'Rangok',
  cosmetic: 'Kliens-kozmetikumok',
  command: 'Csomagok',
  service: 'Fiókszolgáltatások',
};

const DAY = 86_400_000;

/** Kredit jóváírása (+) vagy levonása (−) naplózva. Visszaadja az új egyenleget. */
export function addCredits(userId, amount, reason, { ref = null, actorId = null, allowNegative = false } = {}) {
  return tx(() => {
    const u = q.get('SELECT credits FROM users WHERE id = ?', userId);
    if (!u) fail(404, 'Nincs ilyen felhasználó.');
    const balance = u.credits + amount;
    if (balance < 0 && !allowNegative) fail(402, 'Nincs elég kredited.', { code: 'credits' });
    q.run('UPDATE users SET credits = ? WHERE id = ?', balance, userId);
    q.run(
      'INSERT INTO credit_transactions (user_id, amount, balance_after, reason, ref, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      userId,
      amount,
      balance,
      reason,
      ref,
      actorId,
      now(),
    );
    return balance;
  });
}

// ── Vásárlások leállítása, akciók ────────────────────────────────

/** Ha az admin leállította a vásárlásokat, minden fizetős művelet ezzel az üzenettel áll meg. */
export function assertShopOpen() {
  const lock = getSetting('shopLock');
  if (lock.locked) fail(423, lock.message || 'A vásárlás most szünetel.', { code: 'shoplock' });
}

export const currentRank = (u) => (u?.rank && (!u.rank_expires_at || u.rank_expires_at > now()) ? u.rank : null);

export function activeDiscounts() {
  return q.all('SELECT * FROM discounts WHERE active = 1 AND (ends_at IS NULL OR ends_at > ?)', now());
}

function audienceOk(d, user) {
  const a = String(d.audience || '').trim();
  if (!a) return true;
  if (!user) return false;
  if (a === 'staff') return user.role !== 'user';
  const rank = currentRank(user);
  return Boolean(rank) && rank.toLowerCase() === a.toLowerCase();
}

function scopeOk(d, p) {
  if (d.scope === 'category') return d.target === p.category;
  if (d.scope === 'product') return String(d.target) === String(p.id);
  return true;
}

/** Az összes érvényes akció és az egyéni kedvezmény összege (legfeljebb 90%). */
export function discountFor(user, p, list = activeDiscounts()) {
  const pct = list.filter((d) => scopeOk(d, p) && audienceOk(d, user)).reduce((sum, d) => sum + d.percent, 0) + personalDiscount(user);
  return Math.min(90, Math.max(0, pct));
}

export const applyDiscount = (price, pct) => (pct ? Math.max(0, Math.round((price * (100 - pct)) / 100)) : price);

/** Elérhető-e még a termék (a csomagoknak lehet lejárata). */
export const productAvailable = (p) => {
  const until = Number(parseJson(p.data).until) || 0;
  return !until || until > now();
};

export function productView(p, { admin = false, user = null, discounts = null } = {}) {
  const data = parseJson(p.data);
  const pct = admin ? 0 : discountFor(user, p, discounts || activeDiscounts());
  const out = {
    id: p.id,
    category: p.category,
    name: p.name,
    description: p.description,
    price: applyDiscount(p.price, pct),
    originalPrice: pct ? p.price : null,
    discount: pct,
    image: p.image,
    featured: Boolean(p.featured),
    rank: data.rank || null,
    days: data.days || null,
    cosmetic: data.cosmetic || null,
    cosmetics: Array.isArray(data.cosmetics) ? data.cosmetics : [],
    until: Number(data.until) || null,
    service: data.service || null,
  };
  if (admin) {
    out.data = data;
    out.active = Boolean(p.active);
    out.sort = p.sort;
  }
  return out;
}

function fill(cmd, vars) {
  return cmd.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

export function queueCommands(user, commands, { server = '*', requireOnline = false, orderId = null, vars = {} } = {}) {
  const all = { username: user.username, uuid: user.uuid, order: orderId ?? '', ...vars };
  for (const raw of commands || []) {
    const command = fill(String(raw).replace(/^\//, ''), all).trim();
    if (!command) continue;
    q.run(
      'INSERT INTO deliveries (user_id, username, order_id, server, command, require_online, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      user.id,
      user.username,
      orderId,
      server || '*',
      command,
      requireOnline ? 1 : 0,
      now(),
    );
  }
}

/** Fiókszolgáltatások előzetes ellenőrzése (pl. az új név szabad-e), még a fizetés előtt. */
function checkService(user, data, params) {
  if (data.service === 'rename') {
    const newName = checkUsername(params?.newName);
    if (newName.toLowerCase() === user.username_lower && newName === user.username) {
      fail(400, 'Az új név megegyezik a mostanival.', { field: 'newName' });
    }
    const taken = q.get('SELECT id FROM users WHERE username_lower = ?', newName.toLowerCase());
    if (taken && taken.id !== user.id) fail(409, 'Ez a játékosnév már foglalt.', { field: 'newName' });
    const cd = config.renameCooldownDays * DAY;
    if (user.renamed_at && now() - user.renamed_at < cd) {
      const days = Math.ceil((user.renamed_at + cd - now()) / DAY);
      fail(400, `Névváltás legközelebb ${days} nap múlva lehetséges.`);
    }
    return { newName };
  }
  return {};
}

/** Egy termék megvásárlása kreditből. Minden egy tranzakcióban: vagy minden megtörténik, vagy semmi. */
export function purchase(user, productId, params = {}, { creator } = {}) {
  return tx(() => {
    assertShopOpen();
    const p = q.get('SELECT * FROM products WHERE id = ? AND active = 1', productId);
    if (!p || !productAvailable(p)) fail(404, 'Ez a termék nem érhető el.');
    const fresh = q.get('SELECT * FROM users WHERE id = ?', user.id);
    if (fresh.banned) fail(403, 'Kitiltott fiókkal nem lehet vásárolni.');
    const data = parseJson(p.data);
    const pct = discountFor(fresh, p);
    const price = applyDiscount(p.price, pct);
    if (p.category === 'cosmetic' && data.cosmetic) {
      if (q.get('SELECT 1 FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', fresh.id, data.cosmetic)) {
        fail(409, 'Ez a kozmetikum már a tiéd.');
      }
    }
    const svc = checkService(fresh, data, params);
    if (price > 0) addCredits(fresh.id, -price, `Vásárlás: ${p.name}${pct ? ` (−${pct}%)` : ''}`, { ref: `product:${p.id}` });
    const notes = [svc.newName ? `Új név: ${svc.newName}` : null, pct ? `${pct}% kedvezmény` : null].filter(Boolean);
    const order = q.run(
      'INSERT INTO orders (user_id, product_id, product_name, price, created_at, note) VALUES (?, ?, ?, ?, ?, ?)',
      fresh.id,
      p.id,
      p.name,
      price,
      now(),
      notes.length ? notes.join(' · ') : null,
    );
    const orderId = Number(order.lastInsertRowid);
    if (creator && price > 0) recordSupport(creator, fresh.id, { kind: 'shop', ref: `order:${orderId}`, item: p.name, credits: price });
    if (creator !== undefined) rememberCreator(fresh.id, creator);
    grant(fresh, p, data, orderId, svc);
    return { orderId, credits: q.get('SELECT credits FROM users WHERE id = ?', fresh.id).credits };
  });
}

function grant(user, p, data, orderId, svc) {
  const vars = {};
  if (data.service === 'rename') {
    vars.oldname = user.username;
    vars.newname = svc.newName;
    // az UUID marad: a szerver (Velocity-plugin) a Központ UUID-ját adja a játékosnak,
    // így a névváltás után is megmarad minden (tárgyak, rang, telkek)
    q.run(
      'UPDATE users SET username = ?, username_lower = ?, renamed_at = ? WHERE id = ?',
      svc.newName,
      svc.newName.toLowerCase(),
      now(),
      user.id,
    );
    user = { ...user, username: svc.newName };
  }
  if (data.rank) {
    const days = Number(data.days) || 0;
    const base = user.rank === data.rank && user.rank_expires_at > now() ? user.rank_expires_at : now();
    q.run('UPDATE users SET rank = ?, rank_expires_at = ? WHERE id = ?', data.rank, days ? base + days * DAY : null, user.id);
  }
  const cosmetics = [data.cosmetic, ...(Array.isArray(data.cosmetics) ? data.cosmetics : [])].filter(Boolean);
  for (const c of new Set(cosmetics)) {
    if (!q.get('SELECT 1 FROM cosmetics WHERE id = ?', String(c))) continue;
    q.run(
      'INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, ?, ?, ?)',
      user.id,
      String(c),
      `order:${orderId}`,
      now(),
    );
  }
  if (Array.isArray(data.commands) && data.commands.length) {
    queueCommands(user, data.commands, {
      server: data.server,
      requireOnline: Boolean(data.requireOnline),
      orderId,
      vars,
    });
  }
}

/** Ajándék vagy kézi kiosztás az adminfelületről (kreditlevonás nélkül). */
export function grantFree(user, productId, actorId, note = null) {
  return tx(() => {
    const p = q.get('SELECT * FROM products WHERE id = ?', productId);
    if (!p) fail(404, 'Nincs ilyen termék.');
    const data = parseJson(p.data);
    if (data.service === 'rename') fail(400, 'A névváltást nem lehet ajándékként kiosztani.');
    const order = q.run(
      'INSERT INTO orders (user_id, product_id, product_name, price, status, note, created_at) VALUES (?, ?, ?, 0, ?, ?, ?)',
      user.id,
      p.id,
      p.name,
      'gift',
      note || (actorId ? `Kiosztotta: #${actorId}` : 'Ajándék'),
      now(),
    );
    grant(user, p, data, Number(order.lastInsertRowid), {});
    return Number(order.lastInsertRowid);
  });
}

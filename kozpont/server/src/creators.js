// Creator kódok: a játékos vásárláskor (boltban kreditért, vagy kreditfeltöltéskor pénzért) megadhatja egy
// tartalomkészítő kódját, és ezzel őt támogatja. Az adminfelület creatoronként mutatja a támogatásokat és a jutalékot.
import { q, now } from './db.js';
import { fail } from './util.js';

const usable = (c, t = now()) => Boolean(c && c.active && !(c.starts_at && c.starts_at > t) && !(c.ends_at && c.ends_at <= t));

/** Az érvényes creator kód sora; üres kódra null, ismeretlen vagy lejárt kódra hiba. */
export function findCreator(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  const row = q.get("SELECT * FROM coupons WHERE code_upper = ? AND kind = 'creator'", c);
  if (!usable(row)) fail(400, 'Nincs ilyen érvényes creator kód.', { field: 'creatorCode' });
  return row;
}

/** A korábban (pl. fizetés indításakor) ellenőrzött kód, akkor is, ha azóta lejárt. */
export const creatorByCode = (code) => (code ? q.get("SELECT * FROM coupons WHERE code_upper = ? AND kind = 'creator'", String(code).toUpperCase()) : null);

/** A játékos legutóbb használt creator kódja: a következő vásárlásnál ez jelenik meg előre kitöltve. */
export function rememberCreator(userId, creator) {
  q.run('UPDATE users SET creator_code = ? WHERE id = ?', creator ? creator.code : null, userId);
}

export function recordSupport(creator, userId, { kind, ref, item = null, credits = 0, amount = null, currency = null }) {
  q.run(
    'INSERT INTO creator_support (coupon_id, user_id, kind, ref, item, credits, amount, currency, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    creator.id,
    userId ?? null,
    kind,
    ref,
    item,
    credits,
    amount,
    currency,
    now(),
  );
}

/** Visszatérítéskor a támogatás nem számít bele a creator összesítőjébe. */
export function reverseSupport(ref) {
  q.run('UPDATE creator_support SET reversed = 1 WHERE ref = ?', ref);
}

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** Összesítő egy creator kódhoz (a visszatérített támogatások nélkül). */
export function creatorStats(coupon) {
  const since = monthStart();
  const row = q.get(
    `SELECT COUNT(*) AS purchases, COUNT(DISTINCT user_id) AS supporters,
       COALESCE(SUM(CASE WHEN kind = 'shop' THEN credits END), 0) AS shopCredits,
       COALESCE(SUM(CASE WHEN kind = 'topup' THEN credits END), 0) AS topupCredits,
       COALESCE(SUM(CASE WHEN created_at >= ? THEN credits END), 0) AS monthCredits,
       COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 END), 0) AS monthPurchases,
       MAX(created_at) AS lastAt
     FROM creator_support WHERE coupon_id = ? AND reversed = 0`,
    since,
    since,
    coupon.id,
  );
  const money = q.all(
    `SELECT currency, ROUND(SUM(amount), 2) AS amount FROM creator_support
     WHERE coupon_id = ? AND reversed = 0 AND kind = 'topup' AND amount IS NOT NULL GROUP BY currency`,
    coupon.id,
  );
  const pct = coupon.percent || 0;
  return {
    ...row,
    money,
    commission: {
      percent: pct,
      credits: Math.floor(((row.shopCredits || 0) * pct) / 100),
      money: money.map((m) => ({ currency: m.currency, amount: Math.round(m.amount * pct) / 100 })),
    },
  };
}

export function creatorSupports(couponId) {
  return q.all(
    `SELECT s.id, s.kind, s.item, s.credits, s.amount, s.currency, s.reversed, s.created_at, u.username
     FROM creator_support s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.coupon_id = ? ORDER BY s.created_at DESC LIMIT 300`,
    couponId,
  );
}

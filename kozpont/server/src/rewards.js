// Jutalmak kiosztása (kupon, creator kód, casino): kredit, termék (rang, csomag), kozmetikum,
// casino pörgetés, jelvény, egyéni kedvezmény.
import { q, tx, now } from './db.js';
import { addCredits, grantFree } from './store.js';
import { fail, parseJson } from './util.js';

export const REWARD_TYPES = {
  credits: 'Kredit',
  product: 'Termék (rang, csomag)',
  cosmetic: 'Kozmetikum',
  spins: 'Casino pörgetés',
  badge: 'Jelvény',
  discount: 'Egyéni kedvezmény (%)',
};

const DAY = 86_400_000;

/** Az adminfelületről érkező jutalomlista ellenőrzése és tisztítása. */
export function cleanRewards(list, { allowEmpty = false } = {}) {
  if (!Array.isArray(list)) fail(400, 'A jutalmak listája hibás.');
  if (!list.length && !allowEmpty) fail(400, 'Adj meg legalább egy jutalmat.');
  if (list.length > 10) fail(400, 'Legfeljebb 10 jutalom adható meg.');
  return list.map((r, i) => {
    const n = `${i + 1}. jutalom`;
    const type = String(r?.type || '');
    if (!REWARD_TYPES[type]) fail(400, `${n}: ismeretlen típus.`);
    const out = { type };
    if (type === 'credits' || type === 'spins' || type === 'discount') {
      const max = type === 'credits' ? 1_000_000 : type === 'spins' ? 100 : 90;
      const amount = Number(r.amount);
      if (!Number.isInteger(amount) || amount < 1 || amount > max) fail(400, `${n}: az érték 1 és ${max} között lehet.`);
      out.amount = amount;
    }
    if (type === 'discount' && r.days) {
      const days = Number(r.days);
      if (!Number.isInteger(days) || days < 1 || days > 365) fail(400, `${n}: a kedvezmény 1–365 napig tarthat.`);
      out.days = days;
    }
    if (type === 'product') {
      const p = q.get('SELECT id, name, data FROM products WHERE id = ?', Number(r.productId));
      if (!p) fail(400, `${n}: nincs ilyen termék.`);
      if (parseJson(p.data).service) fail(400, `${n}: fiókszolgáltatás nem adható jutalomként.`);
      out.productId = p.id;
    }
    if (type === 'cosmetic') {
      if (!q.get('SELECT 1 FROM cosmetics WHERE id = ?', String(r.cosmeticId))) fail(400, `${n}: nincs ilyen kozmetikum.`);
      out.cosmeticId = String(r.cosmeticId);
    }
    if (type === 'badge') {
      if (!q.get('SELECT 1 FROM badges WHERE id = ?', Number(r.badgeId))) fail(400, `${n}: nincs ilyen jelvény.`);
      out.badgeId = Number(r.badgeId);
    }
    return out;
  });
}

/** Ember által olvasható leírás (a játékosnak és az adminnak). */
export function describeReward(r) {
  switch (r.type) {
    case 'credits':
      return `${new Intl.NumberFormat('hu-HU').format(r.amount)} kredit`;
    case 'spins':
      return `${r.amount} casino pörgetés`;
    case 'discount':
      return `${r.amount}% kedvezmény${r.days ? ` ${r.days} napig` : ''}`;
    case 'product':
      return q.get('SELECT name FROM products WHERE id = ?', r.productId)?.name || 'Törölt termék';
    case 'cosmetic':
      return `${q.get('SELECT name FROM cosmetics WHERE id = ?', r.cosmeticId)?.name || 'Törölt kozmetikum'} (kozmetikum)`;
    case 'badge':
      return `${q.get('SELECT name FROM badges WHERE id = ?', r.badgeId)?.name || 'Törölt jelvény'} jelvény`;
    default:
      return 'Ismeretlen jutalom';
  }
}

/** A jutalmak kiosztása egy tranzakcióban. Visszaadja a leírásukat. */
export function applyRewards(user, rewards, source) {
  return tx(() => {
    const done = [];
    for (const r of rewards) {
      switch (r.type) {
        case 'credits':
          addCredits(user.id, r.amount, source.slice(0, 200), { ref: 'reward' });
          break;
        case 'spins':
          q.run('UPDATE users SET casino_spins = casino_spins + ? WHERE id = ?', r.amount, user.id);
          break;
        case 'discount': {
          const fresh = q.get('SELECT discount, discount_expires_at FROM users WHERE id = ?', user.id);
          const current = fresh.discount && (!fresh.discount_expires_at || fresh.discount_expires_at > now()) ? fresh.discount : 0;
          if (r.amount >= current) {
            q.run('UPDATE users SET discount = ?, discount_expires_at = ? WHERE id = ?', r.amount, r.days ? now() + r.days * DAY : null, user.id);
          }
          break;
        }
        case 'product':
          if (q.get('SELECT 1 FROM products WHERE id = ?', r.productId)) grantFree(q.get('SELECT * FROM users WHERE id = ?', user.id), r.productId, null, source);
          break;
        case 'cosmetic':
          q.run('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, ?, ?, ?)', user.id, r.cosmeticId, 'reward', now());
          break;
        case 'badge':
          q.run('INSERT OR IGNORE INTO user_badges (user_id, badge_id, created_at) VALUES (?, ?, ?)', user.id, r.badgeId, now());
          break;
        default:
          continue;
      }
      done.push(describeReward(r));
    }
    return done;
  });
}

// Tebex (Headless API) kreditfeltöltés: kosár létrehozása, fizetés a Tebex oldalán, majd a
// Tebex webhookja jóváírja a kreditet. A kreditet mindig csak az aláírt webhook írja jóvá.
import crypto from 'node:crypto';
import { config } from './config.js';
import { q, tx, now } from './db.js';
import { addCredits } from './store.js';
import { fail } from './util.js';
import { creatorByCode, recordSupport, reverseSupport } from './creators.js';

let cache = { at: 0, packages: [] };

async function tebex(pathname, { method = 'GET', body } = {}) {
  const res = await fetch(`${config.tebex.api}${pathname}`, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`[tebex] ${method} ${pathname} → ${res.status}: ${JSON.stringify(json).slice(0, 400)}`);
    fail(502, 'A fizetési szolgáltató (Tebex) most nem érhető el. Próbáld újra később.');
  }
  return json;
}

/** A kreditcsomagok (Tebex-csomag + a hozzá rendelt kreditmennyiség), 5 percig gyorsítótárazva. */
export async function creditPackages() {
  const { publicToken, packages } = config.tebex;
  if (!publicToken || !packages.size) return [];
  if (Date.now() - cache.at < 300_000) return cache.packages;
  try {
    const json = await tebex(`/api/accounts/${publicToken}/packages`);
    const list = (json.data || [])
      .filter((p) => packages.has(Number(p.id)))
      .map((p) => ({
        id: Number(p.id),
        name: p.name,
        credits: packages.get(Number(p.id)),
        price: Number(p.total_price ?? p.base_price ?? 0),
        currency: p.currency || 'HUF',
        image: p.image || null,
      }))
      .sort((a, b) => a.credits - b.credits);
    cache = { at: Date.now(), packages: list };
  } catch (e) {
    if (!cache.packages.length) throw e;
  }
  return cache.packages;
}

/** Kosár a játékosnak egy kreditcsomaggal; a fizetőoldal címét adja vissza. */
export async function createCheckout(user, packageId, creator = null) {
  const { publicToken, packages } = config.tebex;
  if (!publicToken) fail(503, 'A kreditfeltöltés még nincs beállítva.');
  if (!packages.has(packageId)) fail(400, 'Nincs ilyen kreditcsomag.');
  const basket = await tebex(`/api/accounts/${publicToken}/baskets`, {
    method: 'POST',
    body: {
      complete_url: `${config.publicUrl}/kredit?sikeres=1`,
      cancel_url: `${config.publicUrl}/kredit?megszakitva=1`,
      complete_auto_redirect: true,
      username: user.username,
      custom: { user_id: user.id, username: user.username, ...(creator ? { creator: creator.code } : {}) },
    },
  });
  const ident = basket.data?.ident;
  if (!ident) fail(502, 'A Tebex nem hozott létre kosarat.');
  const filled = await tebex(`/api/baskets/${ident}/packages`, {
    method: 'POST',
    body: { package_id: packageId, quantity: 1 },
  });
  const url = filled.data?.links?.checkout || basket.data?.links?.checkout;
  if (!url) fail(502, 'A Tebex nem adott fizetési linket.');
  return url;
}

/** X-Signature = HMAC-SHA256(titok, SHA256(nyers törzs)), hexadecimálisan. */
export function verifySignature(rawBody, signature) {
  const secret = config.tebex.webhookSecret;
  if (!secret || !signature) return false;
  const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  const expected = crypto.createHmac('sha256', secret).update(bodyHash).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function findUser(subject) {
  const custom = subject.custom || {};
  if (custom.user_id) {
    const u = q.get('SELECT * FROM users WHERE id = ?', Number(custom.user_id));
    if (u) return u;
  }
  const name = subject.customer?.username?.username || subject.products?.[0]?.username?.username;
  return name ? q.get('SELECT * FROM users WHERE username_lower = ?', String(name).toLowerCase()) : null;
}

function creditsFor(subject) {
  let total = 0;
  for (const p of subject.products || []) {
    const per = config.tebex.packages.get(Number(p.id)) || 0;
    total += per * Math.max(1, Number(p.quantity) || 1);
  }
  return total;
}

/** A webhook feldolgozása; visszaadja, mit kell válaszolni. */
export function handleWebhook(event) {
  const type = event.type;
  const subject = event.subject || {};
  if (type === 'validation.webhook') return { id: event.id };
  const txn = String(subject.transaction_id || '');
  if (!txn) return { ok: true, ignored: true };

  if (type === 'payment.completed') {
    return tx(() => {
      if (q.get('SELECT 1 FROM tebex_payments WHERE transaction_id = ?', txn)) return { ok: true, duplicate: true };
      const user = findUser(subject);
      const credits = creditsFor(subject);
      q.run(
        'INSERT INTO tebex_payments (transaction_id, user_id, username, credits, price, currency, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        txn,
        user?.id ?? null,
        user?.username ?? subject.customer?.username?.username ?? null,
        credits,
        String(subject.price?.amount ?? ''),
        subject.price?.currency ?? null,
        user && credits > 0 ? 'credited' : 'unmatched',
        now(),
        now(),
      );
      const creator = creatorByCode(subject.custom?.creator);
      if (creator) {
        const amount = Number(subject.price?.amount);
        recordSupport(creator, user?.id, {
          kind: 'topup',
          ref: `tebex:${txn}`,
          item: `${credits} kredit`,
          credits,
          amount: Number.isFinite(amount) ? amount : null,
          currency: subject.price?.currency ?? null,
        });
      }
      if (user && credits > 0) {
        addCredits(user.id, credits, 'Kreditfeltöltés (Tebex)', { ref: `tebex:${txn}` });
      } else {
        console.warn(`[tebex] ${txn}: nem párosítható fizetés (felhasználó: ${user?.username ?? '?'}, kredit: ${credits})`);
      }
      return { ok: true };
    });
  }

  if (type === 'payment.refunded' || type === 'payment.dispute.opened' || type === 'payment.dispute.lost') {
    return tx(() => {
      const pay = q.get('SELECT * FROM tebex_payments WHERE transaction_id = ?', txn);
      reverseSupport(`tebex:${txn}`);
      if (!pay || pay.status !== 'credited' || !pay.user_id) return { ok: true };
      addCredits(pay.user_id, -pay.credits, type === 'payment.refunded' ? 'Visszatérítés (Tebex)' : 'Vitatott fizetés (Tebex)', {
        ref: `tebex:${txn}`,
        allowNegative: true,
      });
      q.run('UPDATE tebex_payments SET status = ?, updated_at = ? WHERE transaction_id = ?', 'reversed', now(), txn);
      return { ok: true };
    });
  }

  if (type === 'payment.dispute.won') {
    return tx(() => {
      const pay = q.get('SELECT * FROM tebex_payments WHERE transaction_id = ?', txn);
      if (!pay || pay.status !== 'reversed' || !pay.user_id) return { ok: true };
      addCredits(pay.user_id, pay.credits, 'Vitatott fizetés lezárva (Tebex)', { ref: `tebex:${txn}` });
      q.run('UPDATE tebex_payments SET status = ?, updated_at = ? WHERE transaction_id = ?', 'credited', now(), txn);
      return { ok: true };
    });
  }
  return { ok: true, ignored: true };
}

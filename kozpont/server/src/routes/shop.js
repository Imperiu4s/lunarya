// Bolt: termékek kreditért, kreditfeltöltés Tebexen keresztül.
import { Router } from 'express';
import { config } from '../config.js';
import { q } from '../db.js';
import { requireUser } from '../auth.js';
import { CATEGORIES, productView, purchase } from '../store.js';
import { audit, fail, int, limit } from '../util.js';
import { creditPackages, createCheckout } from '../tebex.js';

const router = Router();

router.get('/products', (_req, res) => {
  const rows = q.all('SELECT * FROM products WHERE active = 1 ORDER BY sort, price, id');
  res.json({ categories: CATEGORIES, products: rows.map((p) => productView(p)) });
});

router.post('/buy', requireUser, (req, res) => {
  limit(`buy|${req.user.id}`, 20, 60_000);
  const productId = int(req.body?.productId, { min: 1, name: 'A termék' });
  if (config.requireEmailVerification && !req.user.email_verified) {
    fail(403, 'Vásárlás előtt erősítsd meg az e-mail-címed.', { code: 'unverified' });
  }
  const result = purchase(req.user, productId, req.body?.params || {});
  audit(req, 'shop.buy', productId, { order: result.orderId });
  res.json({ ok: true, ...result });
});

router.get('/credit-packages', async (_req, res) => {
  res.json({ enabled: Boolean(config.tebex.publicToken), packages: await creditPackages() });
});

router.post('/checkout', requireUser, async (req, res) => {
  limit(`checkout|${req.user.id}`, 10, 600_000);
  if (config.requireEmailVerification && !req.user.email_verified) {
    fail(403, 'Kreditfeltöltés előtt erősítsd meg az e-mail-címed.', { code: 'unverified' });
  }
  const packageId = int(req.body?.packageId, { min: 1, name: 'A csomag' });
  const url = await createCheckout(req.user, packageId);
  audit(req, 'tebex.checkout', packageId);
  res.json({ url });
});

export default router;

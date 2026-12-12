// Az Express-alkalmazás összeállítása (a tesztek is ezt használják).
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { config } from './config.js';
import { loadUser, sameOrigin } from './auth.js';
import { HttpError } from './util.js';
import authRoutes from './routes/auth.js';
import accountRoutes from './routes/account.js';
import shopRoutes from './routes/shop.js';
import ticketRoutes from './routes/tickets.js';
import adminRoutes from './routes/admin.js';
import manageRoutes from './routes/manage.js';
import communityRoutes from './routes/community.js';
import plusRoutes from './plus.js';
import { gameRouter, profileRouter, serverRouter } from './routes/game.js';
import { launcherRouter, newsRouter, siteRouter, statusRouter } from './routes/content.js';
import { handleWebhook, verifySignature } from './tebex.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
    });
    next();
  });

  // A nyilvános weboldal (lunarya.hu) kiszolgálása a saját címein, ha a weboldal/dist elkészült.
  const websiteHosts = new Set(config.websiteHosts);
  if (websiteHosts.size && fs.existsSync(path.join(config.websiteDist, 'index.html'))) {
    const site = express.Router();
    const canonical = config.websiteUrl ? new URL(config.websiteUrl).hostname : null;
    site.use((req, res, next) => {
      if (canonical && req.hostname !== canonical && req.hostname === `www.${canonical}`) {
        return res.redirect(301, `${config.websiteUrl}${req.originalUrl}`);
      }
      next();
    });
    site.use('/assets', express.static(path.join(config.websiteDist, 'assets'), { maxAge: '365d', immutable: true, fallthrough: false }));
    site.use(express.static(config.websiteDist, { index: false, maxAge: '1d' }));
    const siteIndex = path.join(config.websiteDist, 'index.html');
    site.get(/.*/, (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(siteIndex));
    app.use((req, res, next) =>
      websiteHosts.has(req.hostname) ? site(req, res, () => res.status(404).type('text').send('Nem található.')) : next(),
    );
  }

  // A Tebex webhook aláírását a nyers törzsön kell ellenőrizni, ezért ez a JSON-feldolgozás előtt jön.
  app.post('/api/tebex/webhook', express.raw({ type: '*/*', limit: '256kb' }), (req, res) => {
    const raw = req.body instanceof Buffer ? req.body : Buffer.alloc(0);
    if (!verifySignature(raw, req.headers['x-signature'])) {
      return res.status(403).json({ error: 'Érvénytelen aláírás.' });
    }
    let event;
    try {
      event = JSON.parse(raw.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Hibás JSON.' });
    }
    res.json(handleWebhook(event));
  });

  // A nyilvános weboldal (WEBSITE_URL / CORS_ORIGINS) olvashatja a nyilvános adatokat és azt,
  // hogy ki van belépve. Csak olvasás (GET), csak ezekre az útvonalakra.
  const CORS_PATHS = ['/api/site', '/api/news', '/api/status', '/api/shop/products', '/api/launcher/latest', '/api/auth/me'];
  app.use('/api', (req, res, next) => {
    res.vary('Origin');
    const origin = req.headers.origin;
    const path = req.originalUrl.split('?')[0];
    if (
      origin &&
      config.corsOrigins.includes(origin) &&
      (req.method === 'GET' || req.method === 'HEAD') &&
      CORS_PATHS.some((p) => path === p || path.startsWith(`${p}/`))
    ) {
      res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' });
    }
    next();
  });

  app.use('/api', express.json({ limit: '300kb' }));
  app.use('/api', loadUser, sameOrigin);
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/me', accountRoutes);
  app.use('/api/shop', shopRoutes);
  app.use('/api/tickets', ticketRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/admin', manageRoutes);
  app.use('/api/game', gameRouter);
  app.use('/api/server', serverRouter);
  app.use('/api/news', newsRouter);
  app.use('/api/status', statusRouter);
  app.use('/api/launcher', launcherRouter);
  app.use('/api/site', siteRouter);
  app.use('/api/plus', plusRoutes);
  app.use('/api', communityRoutes);
  app.use('/api', profileRouter);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Nincs ilyen API-végpont.' }));

  // Skinek és köpenyek
  app.use(
    '/textures',
    express.static(path.join(config.dataDir, 'textures'), {
      maxAge: '365d',
      immutable: true,
      fallthrough: false,
      setHeaders: (res) => res.set('Access-Control-Allow-Origin', '*'),
    }),
  );

  // A weboldal (React-alkalmazás); minden más útvonal az index.html-t kapja.
  if (fs.existsSync(config.webDist)) {
    app.use(express.static(config.webDist, { index: false, maxAge: '1h' }));
    const index = path.join(config.webDist, 'index.html');
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(index));
  } else {
    app.get('/', (_req, res) =>
      res.type('text').send('A Lunarya Központ API fut. A weboldalt a kozpont/web mappában az „npm run build” készíti el.'),
    );
  }

  // Hibakezelés: a HttpError üzenete megy a felhasználónak, minden más naplózva.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
    }
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Hibás kérés (JSON).' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'A kérés túl nagy.' });
    if (err?.status === 404 || err?.statusCode === 404) return res.status(404).json({ error: 'Nem található.' });
    console.error(err);
    res.status(500).json({ error: 'Váratlan hiba történt. Próbáld újra később.' });
  });

  return app;
}

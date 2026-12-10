// A SolarCenterből átvett funkciók tesztje: közösség, gazdaság, biztonság, jogok és az új adminoldalak.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lunarya-kozosseg-'));
Object.assign(process.env, {
  LUNARYA_ENV_FILE: path.join(dataDir, 'nincs.env'),
  DATA_DIR: dataDir,
  PUBLIC_URL: 'http://kozpont.test',
  SERVER_API_KEYS: 'szerverkulcs',
  REQUIRE_EMAIL_VERIFICATION: 'false',
  WEB_DIST: path.join(dataDir, 'nincs-web'),
  WEBSITE_DIST: path.join(dataDir, 'nincs-weboldal'),
});

const { openDb, closeDb, q } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const { totpCode } = await import('../src/totp.js');

let server;
let base;

before(async () => {
  openDb(path.join(dataDir, 'teszt.db'));
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  closeDb();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  return async function call(method, url, body, headers = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: 'http://kozpont.test', ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, json: await res.json().catch(() => null) };
  };
}

const anon = client();
const admin = client();
const anna = client();
const bence = client();
const support = client();
const srv = (method, url, body) => anon(method, url, body, { 'X-Server-Key': 'szerverkulcs', 'X-Server-Name': 'lobby' });
const ok = (r, status = 200) => assert.equal(r.status, status, JSON.stringify(r.json));
const credits = (name) => q.get('SELECT credits FROM users WHERE username = ?', name).credits;
const give = (name, n) => q.run('UPDATE users SET credits = credits + ? WHERE username = ?', n, name);

test('regisztráció: névszűrő, hírlevél', async () => {
  ok(await admin('POST', '/api/auth/register', { username: 'Gazda', email: 'gazda@example.com', password: 'jelszo123', terms: true }), 201);
  q.run("UPDATE users SET role = 'admin' WHERE username = 'Gazda'");

  let r = await anon('POST', '/api/auth/register', { username: 'K0cs0g_1', email: 'x1@example.com', password: 'jelszo123', terms: true });
  assert.equal(r.status, 400);
  assert.equal(r.json.field, 'username');

  ok(await admin('POST', '/api/admin/names', { pattern: 'tiltott', match: 'contains', kind: 'block' }), 201);
  r = await anon('POST', '/api/auth/register', { username: 'xTiltottx', email: 'x2@example.com', password: 'jelszo123', terms: true });
  assert.equal(r.status, 400);
  r = await admin('GET', '/api/admin/names/check?name=Fassz');
  assert.equal(r.json.ok, false);

  r = await anna('POST', '/api/auth/register', { username: 'Anna', email: 'anna@example.com', password: 'jelszo123', terms: true, newsletter: true });
  ok(r, 201);
  assert.equal(r.json.user.newsletter, true);
  give('Anna', 200);
  ok(await bence('POST', '/api/auth/register', { username: 'Bence', email: 'bence@example.com', password: 'jelszo123', terms: true }), 201);
  ok(await support('POST', '/api/auth/register', { username: 'Segito', email: 'segito@example.com', password: 'jelszo123', terms: true }), 201);
  q.run("UPDATE users SET role = 'support' WHERE username = 'Segito'");
});

test('jogok: a support csak az alapjogait éri el, egyedi jog adható', async () => {
  let r = await support('GET', '/api/admin/users');
  ok(r);
  r = await support('GET', '/api/admin/coupons');
  assert.equal(r.status, 403);
  r = await anna('GET', '/api/admin/users');
  assert.equal(r.status, 403);
  const id = q.get("SELECT id FROM users WHERE username = 'Segito'").id;
  ok(await admin('PUT', `/api/admin/users/${id}/perms`, { perms: ['coupons', 'nincs-ilyen'] }));
  r = await support('GET', '/api/admin/coupons');
  ok(r);
  r = await support('GET', '/api/auth/me');
  assert.ok(r.json.user.perms.includes('coupons'));
  assert.ok(r.json.user.perms.includes('tickets'));
  r = await support('PUT', `/api/admin/users/${id}/perms`, { perms: ['casino'] });
  assert.equal(r.status, 403);
});

test('díjmentes átutalás, kódbeváltás', async () => {
  give('Bence', 1000);
  let r = await bence('POST', '/api/wallet/transfer', { username: 'Anna', amount: 100, note: 'Köszi!' });
  ok(r);
  assert.equal(credits('Bence'), 900);
  assert.equal(credits('Anna'), 300);
  r = await bence('POST', '/api/wallet/transfer', { username: 'Bence', amount: 100 });
  assert.equal(r.status, 400);
  r = await bence('POST', '/api/wallet/transfer', { username: 'Anna', amount: 5000 });
  assert.equal(r.status, 402);

  ok(await admin('POST', '/api/admin/badges', { name: 'Veterán', color: '#ffaa00', icon: 'star' }), 201);
  const badgeId = q.get("SELECT id FROM badges WHERE name = 'Veterán'").id;
  ok(await admin('POST', '/api/admin/coupons', { code: 'NYAR2026', maxUses: 1, rewards: [{ type: 'credits', amount: 50 }, { type: 'badge', badgeId }, { type: 'spins', amount: 2 }] }));
  r = await anna('POST', '/api/wallet/redeem', { code: 'nyar2026' });
  ok(r);
  assert.equal(r.json.rewards.length, 3);
  r = await anna('POST', '/api/wallet/redeem', { code: 'NYAR2026' });
  assert.equal(r.status, 409);
  r = await bence('POST', '/api/wallet/redeem', { code: 'NYAR2026' });
  assert.equal(r.status, 410);
  r = await anna('GET', '/api/players/Anna');
  assert.equal(r.json.player.badges[0].name, 'Veterán');
  r = await anna('GET', '/api/me/transactions?q=átutalás');
  assert.equal(r.json.transactions.length, 1);
});

test('barátok, játékidő a szerver jelzéseiből, casino', async () => {
  let r = await anna('POST', '/api/friends', { username: 'Bence' });
  assert.equal(r.json.status, 'pending');
  r = await bence('GET', '/api/friends');
  assert.equal(r.json.incoming[0].username, 'Anna');
  r = await bence('POST', '/api/friends', { username: 'Anna' });
  assert.equal(r.json.status, 'accepted');

  // két jelzés 40 mp különbséggel: 40 mp játékidő, és online
  await srv('GET', '/api/server/deliveries?online=Anna');
  q.run("UPDATE users SET last_seen_at = last_seen_at - 40000 WHERE username = 'Anna'");
  await srv('GET', '/api/server/deliveries?online=Anna');
  r = await anna('GET', '/api/me/playtime');
  assert.ok(r.json.total >= 39 && r.json.total <= 41, JSON.stringify(r.json));
  r = await bence('GET', '/api/friends');
  assert.equal(r.json.friends[0].online, true);

  r = await anna('GET', '/api/casino');
  assert.equal(r.json.state.spins, 2);
  r = await anna('POST', '/api/casino/spin');
  ok(r);
  assert.equal(r.json.state.spins + (r.json.prize.id === 'spin' ? 0 : 1), r.json.prize.id === 'spin' ? 2 : 2);
  r = await bence('POST', '/api/casino/spin');
  assert.equal(r.status, 400);
  r = await bence('POST', '/api/casino/spin', { paid: true });
  assert.equal(r.status, 400); // alapból nem lehet pörgetést venni
});

test('piac: hirdetés, letét, vásárlás adóval, célzott ajánlat elutasítása', async () => {
  q.run("INSERT INTO cosmetics (id, type, name, created_at) VALUES ('kopeny_hold', 'cape', 'Hold köpeny', 1), ('kopeny_nap', 'cape', 'Nap köpeny', 1)");
  const annaId = q.get("SELECT id FROM users WHERE username = 'Anna'").id;
  q.run("INSERT INTO user_cosmetics (user_id, cosmetic_id, source, created_at) VALUES (?, 'kopeny_hold', 't', 1), (?, 'kopeny_nap', 't', 1)", annaId, annaId);
  let r = await anna('POST', '/api/market', { cosmeticId: 'kopeny_hold', price: 500 });
  ok(r, 201);
  const listing = r.json.id;
  assert.equal(q.get("SELECT COUNT(*) AS n FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = 'kopeny_hold'", annaId).n, 0);
  const before = credits('Anna');
  give('Bence', 1000);
  r = await bence('POST', `/api/market/${listing}/buy`);
  ok(r);
  assert.equal(credits('Anna'), before + 450);
  r = await bence('GET', '/api/me/cosmetics');
  assert.ok(r.json.cosmetics.some((c) => c.id === 'kopeny_hold'));

  r = await anna('POST', '/api/market', { cosmeticId: 'kopeny_nap', price: 0, username: 'Bence', message: 'Ajándék' });
  ok(r, 201);
  r = await bence('GET', '/api/market');
  assert.equal(r.json.incoming.length, 1);
  ok(await bence('POST', `/api/market/${r.json.incoming[0].id}/cancel`));
  assert.equal(q.get("SELECT COUNT(*) AS n FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = 'kopeny_nap'", annaId).n, 1);
});

test('akció és egyéni kedvezmény a vásárlásnál, vásárlások leállítása', async () => {
  ok(await admin('POST', '/api/admin/products', { category: 'rank', name: 'VIP', price: 1000, data: { rank: 'VIP', days: 30 } }), 201);
  const pid = q.get("SELECT id FROM products WHERE name = 'VIP'").id;
  ok(await admin('POST', '/api/admin/discounts', { name: 'Nyári akció', percent: 20, scope: 'category', target: 'rank' }), 201);
  const bid = q.get("SELECT id FROM users WHERE username = 'Bence'").id;
  ok(await admin('POST', `/api/admin/users/${bid}/discount`, { percent: 10, days: 3 }));
  let r = await bence('GET', '/api/shop/products');
  const p = r.json.products.find((x) => x.id === pid);
  assert.equal(p.discount, 30);
  assert.equal(p.price, 700);
  assert.equal(p.originalPrice, 1000);

  ok(await admin('PUT', '/api/admin/shop-lock', { locked: true, message: 'Karbantartás' }));
  r = await bence('POST', '/api/shop/buy', { productId: pid });
  assert.equal(r.status, 423);
  assert.equal(r.json.error, 'Karbantartás');
  ok(await admin('PUT', '/api/admin/shop-lock', { locked: false }));
  const c0 = credits('Bence');
  ok(await bence('POST', '/api/shop/buy', { productId: pid }));
  assert.equal(credits('Bence'), c0 - 700);
});

test('creator kód vásárláskor: ellenőrzés, megjegyzés, támogatás az adminban', async () => {
  ok(await admin('POST', '/api/admin/coupons', { kind: 'creator', code: 'NOEMI', creator: 'Noemi', percent: 10 }));
  let r = await anon('GET', '/api/shop/creator?code=noemi');
  ok(r);
  assert.equal(r.json.creator, 'Noemi');
  r = await anon('GET', '/api/shop/creator?code=rossz');
  assert.equal(r.status, 400);

  ok(await admin('POST', '/api/admin/products', { category: 'command', name: 'Kezdőcsomag', price: 500, data: {} }), 201);
  const pid = q.get("SELECT id FROM products WHERE name = 'Kezdőcsomag'").id;
  give('Bence', 2000);
  const c0 = credits('Bence');
  r = await bence('POST', '/api/shop/buy', { productId: pid, creatorCode: 'rossz' });
  assert.equal(r.status, 400);
  assert.equal(r.json.field, 'creatorCode');
  assert.equal(credits('Bence'), c0); // hibás kódnál nincs levonás
  ok(await bence('POST', '/api/shop/buy', { productId: pid, creatorCode: 'noemi' }));
  const paid = c0 - credits('Bence'); // a támogatás a ténylegesen fizetett (kedvezményes) ár
  r = await bence('GET', '/api/auth/me');
  assert.equal(r.json.user.creatorCode, 'NOEMI');
  // a regisztrációnál már nem kell creator kód
  r = await anon('POST', '/api/auth/register', { username: 'Csaba', email: 'csaba@example.com', password: 'jelszo123', terms: true, creatorCode: 'akarmi' });
  ok(r, 201);

  r = await admin('GET', '/api/admin/coupons?kind=creator');
  const noemi = r.json.coupons.find((c) => c.code === 'NOEMI');
  assert.equal(noemi.stats.purchases, 1);
  assert.equal(noemi.stats.shopCredits, paid);
  assert.equal(noemi.stats.commission.credits, Math.floor(paid / 10));
  r = await admin('GET', `/api/admin/coupons/${noemi.id}/supports`);
  assert.equal(r.json.supports[0].username, 'Bence');
  // a kód nem váltható be kuponként
  r = await bence('POST', '/api/wallet/redeem', { code: 'NOEMI' });
  assert.equal(r.status, 404);
  // üres kóddal a játékos már nem támogat senkit
  ok(await bence('POST', '/api/shop/buy', { productId: pid, creatorCode: '' }));
  r = await bence('GET', '/api/auth/me');
  assert.equal(r.json.user.creatorCode, null);
});

test('kétlépcsős azonosítás: bekapcsolás, belépés kóddal és helyreállítási kóddal', async () => {
  let r = await bence('POST', '/api/me/2fa/setup', { password: 'rossz' });
  assert.equal(r.status, 400);
  r = await bence('POST', '/api/me/2fa/setup', { password: 'jelszo123' });
  ok(r);
  const secret = r.json.secret;
  assert.match(r.json.url, /^otpauth:\/\/totp\//);
  r = await bence('POST', '/api/me/2fa/enable', { code: '000000' });
  assert.equal(r.status, 400);
  r = await bence('POST', '/api/me/2fa/enable', { code: totpCode(secret) });
  ok(r);
  const recovery = r.json.recoveryCodes;
  assert.equal(recovery.length, 8);

  const fresh = client();
  r = await fresh('POST', '/api/auth/login', { login: 'Bence', password: 'jelszo123' });
  assert.equal(r.json.twoFactor, true);
  r = await fresh('GET', '/api/auth/me');
  assert.equal(r.json.user, null);
  r = await fresh('POST', '/api/auth/login', { login: 'Bence', password: 'jelszo123', code: '123456' });
  assert.equal(r.status, 401);
  r = await fresh('POST', '/api/auth/login', { login: 'Bence', password: 'jelszo123', code: totpCode(secret) });
  ok(r);
  assert.equal(r.json.user.twoFactor, true);

  const other = client();
  r = await other('POST', '/api/auth/login', { login: 'Bence', password: 'jelszo123', code: recovery[0].toLowerCase() });
  ok(r);
  r = await other('POST', '/api/auth/login', { login: 'Bence', password: 'jelszo123', code: recovery[0] });
  assert.equal(r.status, 401);

  const bid = q.get("SELECT id FROM users WHERE username = 'Bence'").id;
  ok(await admin('POST', `/api/admin/users/${bid}/2fa-reset`));
  r = await client()('POST', '/api/auth/login', { login: 'Bence', password: 'jelszo123' });
  ok(r);
  assert.equal(r.json.twoFactor, undefined);
});

test('ideiglenes kitiltás, csökkentés kreditért, automatikus feloldás', async () => {
  const aid = q.get("SELECT id FROM users WHERE username = 'Anna'").id;
  ok(await admin('POST', `/api/admin/users/${aid}/ban`, { banned: true, reason: 'Spam', minutes: 600 }));
  give('Anna', 5000);
  let r = await anna('GET', '/api/sanction');
  assert.equal(r.json.banned, true);
  const until = r.json.expiresAt;
  r = await anna('POST', '/api/sanction/reduce');
  ok(r);
  assert.ok(r.json.expiresAt < until - 4 * 3_600_000);
  r = await anna('POST', '/api/wallet/transfer', { username: 'Bence', amount: 10 });
  assert.equal(r.status, 403);
  q.run('UPDATE users SET ban_expires_at = ? WHERE id = ?', Date.now() - 1000, aid);
  r = await anna('GET', '/api/auth/me');
  assert.equal(r.json.user.banned, false);
});

test('tagfelvétel, teendők, látogatottság', async () => {
  let r = await admin('POST', '/api/admin/applications/rounds', { title: 'Staff', questions: [{ text: 'Miért?' }, { text: 'Hány éves vagy?' }] });
  ok(r, 201);
  const round = r.json.id;
  r = await anna('POST', `/api/apply/${round}`, { answers: ['Mert szeretném'] });
  assert.equal(r.status, 400);
  ok(await anna('POST', `/api/apply/${round}`, { answers: ['Mert szeretném', '17'] }), 201);
  r = await admin('GET', `/api/admin/applications/rounds/${round}`);
  const app = r.json.applications[0];
  ok(await admin('POST', `/api/admin/applications/rounds/${round}/slots`, { startsAt: Date.now() + 86_400_000, capacity: 1 }), 201);
  ok(await admin('POST', `/api/admin/applications/app/${app.id}/status`, { status: 'interview', note: 'Gyere szóbelire!' }));
  r = await anna('GET', '/api/apply');
  assert.equal(r.json.mine[0].status, 'interview');
  ok(await anna('POST', `/api/apply/app/${app.id}/slot`, { slotId: r.json.mine[0].slots[0].id }));

  r = await anna('GET', '/api/admin/users');
  assert.equal(r.status, 403);

  ok(await support('POST', '/api/admin/tasks', { kind: 'bug', title: 'A lobby portál nem működik', urgency: 3 }), 201);
  r = await admin('GET', '/api/admin/tasks');
  assert.equal(r.json.tasks.length, 1);
  ok(await admin('PUT', `/api/admin/tasks/${r.json.tasks[0].id}`, { status: 'done' }));

  ok(await anon('POST', '/api/track', { path: '/bolt', ref: 'https://www.google.com/search' }));
  ok(await anon('POST', '/api/track', { path: '/bolt' }));
  r = await admin('GET', '/api/admin/analytics?days=7');
  assert.equal(r.json.totalViews, 2);
  assert.equal(r.json.totalVisitors, 1);
  assert.equal(r.json.referrers[0].key, 'google.com');
});

test('adminoldalak válaszolnak', async () => {
  for (const url of [
    '/api/admin/users-stats',
    '/api/admin/perms',
    '/api/admin/logs/credits',
    '/api/admin/audit?user=Anna',
    '/api/admin/staff-stats',
    '/api/admin/revenue',
    `/api/admin/revenue/${new Date().toISOString().slice(0, 7)}`,
    '/api/admin/badges',
    '/api/admin/skins',
    '/api/admin/names',
    '/api/admin/names/scan',
    '/api/admin/rank-perks',
    '/api/admin/applications',
    '/api/admin/casino',
    '/api/admin/discounts',
    '/api/admin/coupons?kind=creator',
    '/api/admin/themes',
    '/api/admin/shop-lock',
    '/api/admin/economy',
    '/api/admin/market',
    '/api/admin/payments/config',
    '/api/staff/my-stats',
    '/api/themes',
    '/api/shop/ranks',
  ]) {
    const r = await admin('GET', url);
    assert.equal(r.status, 200, `${url}: ${JSON.stringify(r.json)}`);
  }
  let r = await admin('PUT', '/api/admin/casino', { enabled: true, requiredDays: 3, minMinutes: 5, spinPrice: 100, pityLimit: 5, prizes: [{ kind: 'none', weight: 10 }, { name: '10 kredit', kind: 'credits', amount: 10, tier: 'common', weight: 10 }] });
  ok(r);
  assert.equal(r.json.preview.length, 2);
  r = await admin('PUT', '/api/admin/themes', { enabled: ['winter'], test: ['halloween'] });
  ok(r);
  r = await anon('GET', '/api/themes');
  assert.deepEqual(r.json.themes.map((t) => t.key), ['winter']);
  r = await admin('GET', '/api/themes');
  assert.deepEqual(r.json.themes.map((t) => t.key), ['winter', 'halloween']);
});

// A Központ API végponttól végpontig tesztje (npm test).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lunarya-test-'));
Object.assign(process.env, {
  LUNARYA_ENV_FILE: path.join(dataDir, 'nincs.env'),
  DATA_DIR: dataDir,
  PUBLIC_URL: 'http://kozpont.test',
  WEBSITE_URL: 'http://weboldal.test',
  SERVER_API_KEYS: 'szerverkulcs',
  TEBEX_WEBHOOK_SECRET: 'tebex-titok',
  TEBEX_PACKAGES: '111:1000,222:5000',
  REQUIRE_EMAIL_VERIFICATION: 'false',
  WEB_DIST: path.join(dataDir, 'nincs-web'),
  WEBSITE_DIST: path.join(dataDir, 'weboldal'),
});

fs.mkdirSync(path.join(dataDir, 'weboldal', 'assets'), { recursive: true });
fs.writeFileSync(path.join(dataDir, 'weboldal', 'index.html'), '<!doctype html><title>Lunarya weboldal</title>');
fs.writeFileSync(path.join(dataDir, 'weboldal', 'assets', 'app.js'), 'console.log(1)');

const { openDb, closeDb, q } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');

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

/** Egyszerű kliens sütikezeléssel (mint egy böngésző a saját oldalán). */
function client() {
  let cookie = '';
  return async function call(method, url, body, headers = {}) {
    const res = await fetch(base + url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://kozpont.test',
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  };
}

const anon = client();
const alice = client();
const bob = client();
const server_ = (method, url, body) => anon(method, url, body, { 'X-Server-Key': 'szerverkulcs', 'X-Server-Name': 'lobby' });

function signedWebhook(event) {
  const raw = JSON.stringify(event);
  const sig = crypto.createHmac('sha256', 'tebex-titok').update(crypto.createHash('sha256').update(raw).digest('hex')).digest('hex');
  return fetch(`${base}/api/tebex/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': sig }, body: raw });
}

/** Egy 64×64-es, teljesen átlátszatlan PNG (skin teszteléshez). */
function png(w, h) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h, 0x80);
  for (let y = 0; y < h; y++) raw[y * (w * 4 + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('regisztráció, bejelentkezés, hibás adatok', async () => {
  let r = await alice('POST', '/api/auth/register', { username: 'Alice_01', email: 'alice@example.com', password: 'jelszo123', terms: true });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.user.username, 'Alice_01');
  assert.match(r.json.user.uuid, /^[0-9a-f-]{36}$/);

  r = await anon('POST', '/api/auth/register', { username: 'alice_01', email: 'masik@example.com', password: 'jelszo123', terms: true });
  assert.equal(r.status, 409);
  r = await anon('POST', '/api/auth/register', { username: 'a b', email: 'x@example.com', password: 'jelszo123', terms: true });
  assert.equal(r.status, 400);
  r = await anon('POST', '/api/auth/register', { username: 'Bobby', email: 'bob@example.com', password: 'rovid', terms: true });
  assert.equal(r.status, 400);

  r = await bob('POST', '/api/auth/register', { username: 'Bob', email: 'bob@example.com', password: 'jelszo456', terms: true });
  assert.equal(r.status, 201);

  r = await alice('GET', '/api/auth/me');
  assert.equal(r.json.user.username, 'Alice_01');
  r = await anon('POST', '/api/auth/login', { login: 'Alice_01', password: 'rossz12345' });
  assert.equal(r.status, 401);
  r = await anon('POST', '/api/auth/login', { login: 'alice@example.com', password: 'jelszo123' });
  assert.equal(r.status, 200);
});

test('más oldalról érkező (CSRF) kérés elutasítva', async () => {
  const r = await alice('POST', '/api/me/sessions/logout-all', {}, { Origin: 'https://gonosz.example' });
  assert.equal(r.status, 403);
});

test('a különálló weboldal (CORS) csak a nyilvános adatokat olvashatja', async () => {
  const get = (url, origin) => fetch(base + url, { headers: { Origin: origin } });

  let r = await get('/api/site', 'http://weboldal.test');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), 'http://weboldal.test');
  assert.equal(r.headers.get('access-control-allow-credentials'), 'true');
  const site = await r.json();
  assert.equal(site.centerUrl, 'http://kozpont.test');
  assert.equal(site.websiteUrl, 'http://weboldal.test');
  assert.equal(typeof site.registered, 'number');

  for (const url of ['/api/news?limit=3', '/api/status', '/api/shop/products', '/api/launcher/latest', '/api/auth/me']) {
    r = await get(url, 'http://weboldal.test');
    assert.equal(r.headers.get('access-control-allow-origin'), 'http://weboldal.test', url);
  }

  // idegen oldal nem kap CORS-engedélyt, és a privát végpontok sem nyitottak a weboldalnak
  r = await get('/api/site', 'https://gonosz.example');
  assert.equal(r.headers.get('access-control-allow-origin'), null);
  r = await get('/api/me', 'http://weboldal.test');
  assert.equal(r.headers.get('access-control-allow-origin'), null);

  // a weboldalról sem lehet módosító kérést küldeni
  const w = await alice('POST', '/api/me/sessions/logout-all', {}, { Origin: 'http://weboldal.test' });
  assert.equal(w.status, 403);

  r = await get('/api/news/999999', 'http://weboldal.test');
  assert.equal(r.status, 404);
});

test('a weboldalt a saját címén ugyanez a folyamat szolgálja ki', async () => {
  const { request } = await import('node:http');
  const get = (url, host) =>
    new Promise((resolve, reject) => {
      const req = request(base + url, { headers: { Host: host } }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      });
      req.on('error', reject);
      req.end();
    });

  let r = await get('/', 'weboldal.test');
  assert.equal(r.status, 200);
  assert.match(r.body, /Lunarya weboldal/);
  r = await get('/hirek/5', 'weboldal.test');
  assert.match(r.body, /Lunarya weboldal/, 'egyoldalas alkalmazás: minden útvonal az index.html');
  r = await get('/assets/app.js', 'weboldal.test');
  assert.equal(r.status, 200);
  assert.match(r.headers['cache-control'], /immutable/);
  r = await get('/assets/nincs.js', 'weboldal.test');
  assert.equal(r.status, 404);
  r = await get('/rolunk', 'www.weboldal.test');
  assert.equal(r.status, 404, 'a www csak akkor irányít át, ha a CORS-listában is szerepel');

  // a Központ címén továbbra is a Központ válaszol
  r = await get('/api/site', 'kozpont.test');
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(r.body).centerUrl, 'http://kozpont.test');
});

test('launcher-bejelentkezés és szerverre csatlakozás igazolása', async () => {
  let r = await anon('POST', '/api/auth/launcher-login', { login: 'Alice_01', password: 'jelszo123', device: 'Teszt PC' });
  assert.equal(r.status, 200);
  const token = r.json.token;
  const auth = { Authorization: `Bearer ${token}` };

  r = await anon('GET', '/api/auth/me', undefined, auth);
  assert.equal(r.json.user.username, 'Alice_01');

  // a launcher tokenje a weboldal többi részéhez (pl. vásárlás) nem használható
  r = await anon('GET', '/api/me/orders', undefined, auth);
  assert.equal(r.status, 401);

  const nonce = crypto.randomBytes(16).toString('hex');
  r = await anon('POST', '/api/game/join', { nonce }, auth);
  assert.equal(r.status, 200);

  // webes munkamenettel nem lehet csatlakozást igazolni
  r = await alice('POST', '/api/game/join', { nonce: crypto.randomBytes(16).toString('hex') });
  assert.equal(r.status, 401);

  r = await anon('GET', `/api/server/has-joined?username=Alice_01&nonce=${nonce}`);
  assert.equal(r.status, 401, 'szerverkulcs nélkül tilos');
  r = await server_('GET', `/api/server/has-joined?username=Bob&nonce=${nonce}`);
  assert.equal(r.status, 404, 'más névvel nem használható');

  const nonce2 = crypto.randomBytes(16).toString('hex');
  await anon('POST', '/api/game/join', { nonce: nonce2 }, auth);
  r = await server_('GET', `/api/server/has-joined?username=alice_01&nonce=${nonce2}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.username, 'Alice_01');
  r = await server_('GET', `/api/server/has-joined?username=alice_01&nonce=${nonce2}`);
  assert.equal(r.status, 404, 'egyszer használatos');
});

test('Tebex: aláírt webhook jóváír, ismétlés nem duplikál, hamis aláírás elutasítva', async () => {
  const alice_ = q.get("SELECT id FROM users WHERE username = 'Alice_01'");
  let res = await signedWebhook({ id: 'v1', type: 'validation.webhook', subject: {} });
  assert.deepEqual(await res.json(), { id: 'v1' });

  const event = {
    id: 'e1',
    type: 'payment.completed',
    subject: {
      transaction_id: 'tbx-1',
      price: { amount: 1990, currency: 'HUF' },
      customer: { username: { username: 'Alice_01' } },
      custom: { user_id: alice_.id },
      products: [{ id: 222, quantity: 1 }],
    },
  };
  res = await signedWebhook(event);
  assert.equal(res.status, 200);
  res = await signedWebhook(event);
  assert.equal((await res.json()).duplicate, true);
  let r = await alice('GET', '/api/me');
  assert.equal(r.json.user.credits, 5000);

  res = await fetch(`${base}/api/tebex/webhook`, { method: 'POST', headers: { 'X-Signature': 'abc' }, body: JSON.stringify(event) });
  assert.equal(res.status, 403);

  // creator kóddal indított feltöltés: a támogatás rögzül, visszatérítéskor visszavonódik
  q.run("INSERT INTO coupons (kind, code, code_upper, creator, rewards, percent, active, created_at) VALUES ('creator', 'Noemi', 'NOEMI', 'Noemi', '[]', 10, 1, ?)", Date.now());
  res = await signedWebhook({ id: 'e2', type: 'payment.completed', subject: { ...event.subject, transaction_id: 'tbx-2', custom: { user_id: alice_.id, creator: 'NOEMI' } } });
  assert.equal(res.status, 200);
  const sup = q.get("SELECT * FROM creator_support WHERE ref = 'tebex:tbx-2'");
  assert.equal(sup.amount, 1990);
  assert.equal(sup.currency, 'HUF');
  assert.equal(sup.credits, 5000);
  res = await signedWebhook({ id: 'e3', type: 'payment.refunded', subject: { transaction_id: 'tbx-2' } });
  assert.equal(res.status, 200);
  assert.equal(q.get("SELECT reversed FROM creator_support WHERE ref = 'tebex:tbx-2'").reversed, 1);
  r = await alice('GET', '/api/me');
  assert.equal(r.json.user.credits, 5000);
});

test('vásárlás kreditből, kiosztás a szerveren, névváltás', async () => {
  q.run("UPDATE users SET role = 'admin' WHERE username = 'Bob'");
  let r = await bob('POST', '/api/admin/products', {
    category: 'rank',
    name: 'VIP',
    description: 'teszt',
    price: 1500,
    data: { rank: 'VIP', days: 30, commands: ['lp user {username} parent addtemp vip 30d'] },
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const vip = r.json.id;
  r = await bob('POST', '/api/admin/products', { category: 'service', name: 'Névváltás', price: 1000, data: { service: 'rename' } });
  const rename = r.json.id;

  r = await alice('POST', '/api/shop/buy', { productId: vip });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.credits, 3500);
  r = await alice('GET', '/api/me');
  assert.equal(r.json.user.rank, 'VIP');

  r = await server_('GET', '/api/server/deliveries?online=');
  assert.equal(r.json.deliveries.length, 1);
  assert.equal(r.json.deliveries[0].command, 'lp user Alice_01 parent addtemp vip 30d');
  const id = r.json.deliveries[0].id;
  r = await server_('GET', '/api/server/deliveries?online=');
  assert.equal(r.json.deliveries.length, 0, 'lefoglalt tétel nem jön újra');
  await server_('POST', '/api/server/deliveries/ack', { done: [id] });
  assert.equal(q.get('SELECT status FROM deliveries WHERE id = ?', id).status, 'done');

  const uuid = q.get("SELECT uuid FROM users WHERE username = 'Alice_01'").uuid;
  r = await alice('POST', '/api/shop/buy', { productId: rename, params: { newName: 'Bob' } });
  assert.equal(r.status, 409, 'foglalt név');
  r = await alice('POST', '/api/shop/buy', { productId: rename, params: { newName: 'Alicia' } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  r = await alice('GET', '/api/me');
  assert.equal(r.json.user.username, 'Alicia');
  assert.equal(r.json.user.uuid, uuid, 'az UUID a névváltás után is marad');
  assert.equal(r.json.user.credits, 2500);

  r = await alice('POST', '/api/shop/buy', { productId: vip });
  r = await alice('POST', '/api/shop/buy', { productId: vip });
  assert.equal(r.status, 402, 'nincs elég kredit');
});

test('kreditek kezelése a szerverről (a játékosnak nem kell fent lennie)', async () => {
  const id = (name) => q.get('SELECT id FROM users WHERE username = ?', name).id;
  const start = q.get("SELECT credits FROM users WHERE username = 'Bob'").credits;

  let r = await server_('POST', '/api/server/credits', { username: 'bob', action: 'give', amount: 500, reason: 'eseménynyeremény', actor: 'Alicia' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json, { ok: true, username: 'Bob', credits: start + 500, change: 500 });
  const last = q.get('SELECT * FROM credit_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 1', id('Bob'));
  assert.equal(last.amount, 500);
  assert.equal(last.reason, 'Jóváírás a szerveren (lobby, Alicia): eseménynyeremény');
  assert.equal(last.ref, 'server:lobby');
  assert.equal(last.actor_id, null, 'a szervertől jövő név csak felirat, nem köti fiókhoz');

  r = await server_('POST', '/api/server/credits', { username: 'Bob', action: 'take', amount: start + 501 });
  assert.equal(r.status, 402, 'többet nem lehet levonni, mint amennyi van');
  assert.equal(r.json.credits, start + 500);
  r = await server_('POST', '/api/server/credits', { username: 'Bob', action: 'take', amount: 200 });
  assert.equal(r.json.credits, start + 300);
  assert.equal(r.json.change, -200);
  r = await server_('POST', '/api/server/credits', { username: 'Bob', action: 'set', amount: 42 });
  assert.equal(r.json.credits, 42);
  assert.equal(r.json.change, 42 - (start + 300));
  const count = q.get('SELECT COUNT(*) AS n FROM credit_transactions WHERE user_id = ?', id('Bob')).n;
  r = await server_('POST', '/api/server/credits', { username: 'Bob', action: 'set', amount: 42 });
  assert.equal(r.json.change, 0);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM credit_transactions WHERE user_id = ?', id('Bob')).n, count, 'változás nélkül nincs új tétel');
  assert.ok(q.get("SELECT 1 FROM audit_log WHERE action = 'server.credits' AND target = ?", String(id('Bob'))));

  r = await server_('POST', '/api/server/credits', { username: 'Nincs_Ilyen', action: 'give', amount: 1 });
  assert.equal(r.status, 404);
  for (const bad of [
    { username: 'Bob', action: 'give', amount: 0 },
    { username: 'Bob', action: 'give', amount: -5 },
    { username: 'Bob', action: 'give', amount: 1.5 },
    { username: 'Bob', action: 'give', amount: 10_000_001 },
    { username: 'Bob', action: 'lop', amount: 5 },
    { username: 'a b', action: 'give', amount: 5 },
  ]) {
    r = await server_('POST', '/api/server/credits', bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  r = await anon('POST', '/api/server/credits', { username: 'Bob', action: 'give', amount: 5 });
  assert.equal(r.status, 401, 'szerverkulcs nélkül tilos');
  assert.equal(q.get("SELECT credits FROM users WHERE username = 'Bob'").credits, 42);

  r = await server_('GET', '/api/server/credits?names=bob,ALICIA,nincs_ilyen,rossz%20nev');
  assert.equal(r.status, 200);
  const balances = Object.fromEntries(r.json.balances.map((b) => [b.username, b.credits]));
  assert.deepEqual(Object.keys(balances).sort(), ['Alicia', 'Bob']);
  assert.equal(balances.Bob, 42);

  r = await server_('GET', '/api/server/credits/top?limit=5');
  const top = r.json.top;
  assert.ok(top.length >= 2);
  assert.ok(top.every((t, i) => i === 0 || top[i - 1].credits >= t.credits), 'csökkenő sorrend');
  r = await anon('GET', '/api/server/credits/top');
  assert.equal(r.status, 401);
});

test('ticket nyitása, válasz a csapattól, lezárás', async () => {
  let r = await alice('POST', '/api/tickets', { category: 'payment', subject: 'Nem jött meg a rang', message: 'Megvettem a VIP-et, de nem kaptam meg.' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const id = r.json.id;
  r = await bob('GET', '/api/tickets?all=1');
  assert.ok(r.json.tickets.some((t) => t.id === id));
  r = await bob('POST', `/api/tickets/${id}/reply`, { message: 'Megnéztük, már megvan!' });
  assert.equal(r.status, 200);
  r = await alice('GET', `/api/tickets/${id}`);
  assert.equal(r.json.ticket.status, 'answered');
  assert.equal(r.json.messages.length, 2);
  assert.equal(r.json.messages[1].staff, true);
  r = await client()('GET', `/api/tickets/${id}`);
  assert.equal(r.status, 401);
  const carol = client();
  await carol('POST', '/api/auth/register', { username: 'Carol', email: 'carol@example.com', password: 'jelszo789', terms: true });
  r = await carol('GET', `/api/tickets/${id}`);
  assert.equal(r.status, 404, 'más ticketjét nem látja');
  r = await alice('POST', `/api/tickets/${id}/status`, { status: 'closed' });
  assert.equal(r.status, 200);
});

test('skin feltöltése és nyilvános profil', async () => {
  let r = await alice('POST', '/api/me/skin', { image: `data:image/png;base64,${png(32, 32).toString('base64')}` });
  assert.equal(r.status, 400, 'rossz méret');
  r = await alice('POST', '/api/me/skin', { image: `data:image/png;base64,${png(64, 64).toString('base64')}`, model: 'slim' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  r = await anon('GET', '/api/profiles?names=alicia,bob,nincsilyen');
  assert.equal(r.json.profiles.length, 2);
  const a = r.json.profiles.find((p) => p.username === 'Alicia');
  assert.equal(a.skin.model, 'slim');
  // a launcher a fiók UUID-jával (kötőjelek nélkül) kéri le a skint
  r = await anon('GET', `/api/profile/${a.uuid.replaceAll('-', '')}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.username, 'Alicia');
  assert.equal(r.json.skin.url, a.skin.url);
  r = await anon('GET', '/api/profile/alicia');
  assert.equal(r.json.uuid, a.uuid);
  const tex = await fetch(base + new URL(a.skin.url).pathname);
  assert.equal(tex.status, 200);
  assert.equal(tex.headers.get('content-type'), 'image/png');
});

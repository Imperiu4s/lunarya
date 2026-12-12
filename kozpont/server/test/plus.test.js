// A kliens barát- és partirendszerének (/api/plus) tesztje, a WebSocket-értesítésekkel együtt.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lunarya-plus-'));
Object.assign(process.env, {
  LUNARYA_ENV_FILE: path.join(dataDir, 'nincs.env'),
  DATA_DIR: dataDir,
  PUBLIC_URL: 'http://kozpont.test',
  SERVER_API_KEYS: 'szerverkulcs',
  REQUIRE_EMAIL_VERIFICATION: 'false',
  WEB_DIST: path.join(dataDir, 'nincs-web'),
  WEBSITE_DIST: path.join(dataDir, 'nincs-weboldal'),
});

const { openDb, closeDb } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const { attachPlusSockets, resetPlusState } = await import('../src/plus.js');

let server;
let base;
const sockets = [];

before(async () => {
  openDb(path.join(dataDir, 'teszt.db'));
  server = createApp().listen(0);
  attachPlusSockets(server);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  for (const s of sockets) s.destroy();
  resetPlusState();
  server.close();
  closeDb();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function call(method, url, body, token) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

const ok = (r, status = 200) => assert.equal(r.status, status, JSON.stringify(r.json));

async function player(name) {
  ok(await call('POST', '/api/auth/register', { username: name, email: `${name.toLowerCase()}@example.com`, password: 'jelszo123', terms: true }), 201);
  const r = await call('POST', '/api/auth/launcher-login', { login: name, password: 'jelszo123', device: 'Teszt' });
  ok(r);
  const me = await call('GET', '/api/auth/me', undefined, r.json.token);
  return { name, token: r.json.token, uuid: me.json.user.uuid };
}

/** Egy egyszerű WebSocket-kliens: kézfogás, maszkolt küldés, a bejövő szöveges üzenetek sorban. */
function connect(token) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(server.address().port, '127.0.0.1');
    sockets.push(socket);
    const key = crypto.randomBytes(16).toString('base64');
    let buf = Buffer.alloc(0);
    let open = false;
    const messages = [];
    const waiters = [];
    const deliver = () => {
      for (let i = 0; i < waiters.length; i++) {
        const w = waiters[i];
        const at = messages.findIndex(w.match);
        if (at >= 0) {
          waiters.splice(i--, 1);
          w.resolve(messages.splice(at, 1)[0]);
        }
      }
    };
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!open) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buf.subarray(0, end).toString();
        buf = buf.subarray(end + 4);
        if (!head.startsWith('HTTP/1.1 101')) return reject(new Error(head.split('\r\n')[0]));
        open = true;
        resolve({
          send(packet) {
            const payload = Buffer.from(JSON.stringify(packet));
            const mask = crypto.randomBytes(4);
            const masked = Buffer.from(payload.map((b, i) => b ^ mask[i & 3]));
            socket.write(Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, masked]));
          },
          next(type, timeout = 2000) {
            return new Promise((res, rej) => {
              const w = { match: (m) => m.type === type, resolve: res };
              waiters.push(w);
              deliver();
              setTimeout(() => rej(new Error(`nem jött ${type}`)), timeout).unref();
            });
          },
          close: () => socket.destroy(),
        });
      }
      while (buf.length >= 2) {
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          off = 4;
        }
        if (buf.length < off + len) return;
        const opcode = buf[0] & 0x0f;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (opcode === 0x1) {
          messages.push(JSON.parse(payload.toString()));
          deliver();
        }
      }
    });
    socket.on('error', reject);
    socket.write(
      `GET /api/plus/websocket HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\nAuthorization: Bearer ${token}\r\n\r\n`,
    );
  });
}

let anna;
let bence;
let cili;

test('játékosok: feloldás UUID-ból és név alapján, token nélkül nincs hozzáférés', async () => {
  anna = await player('Anna');
  bence = await player('Bence');
  cili = await player('Cili');

  assert.equal((await call('GET', '/api/plus/v1/social/friends')).status, 401);
  let r = await call('POST', '/api/plus/players/resolve', { ids: [anna.uuid, bence.uuid.replaceAll('-', ''), 'nem-uuid'] }, anna.token);
  ok(r);
  assert.deepEqual(r.json.players.map((p) => p.username).sort(), ['Anna', 'Bence']);
  r = await call('GET', '/api/plus/players/by-username/bence', undefined, anna.token);
  ok(r);
  assert.equal(r.json.id, bence.uuid);
  r = await call('GET', '/api/plus/players/by-username/Senki', undefined, anna.token);
  assert.equal(r.status, 404);
  assert.equal(r.json.error, 'player_not_found');
  assert.match(r.json.message, /Nincs ilyen/);

  await assert.rejects(connect('rossz-token'), /401/);
});

test('barátkérés élő értesítéssel, elfogadás, jelenlét és törlés', async () => {
  const bws = await connect(bence.token);
  let r = await call('POST', `/api/plus/social/requests/${bence.uuid}`, undefined, anna.token);
  ok(r);
  assert.equal(r.json.player, bence.uuid);
  const got = await bws.next('FriendRequestReceived');
  assert.equal(got.sender, anna.uuid);
  assert.equal(got.request_id, r.json.id);

  r = await call('GET', '/api/plus/v1/social/requests/incoming', undefined, bence.token);
  assert.equal(r.json.items.length, 1);
  r = await call('GET', '/api/plus/v1/social/requests/outgoing', undefined, anna.token);
  assert.equal(r.json.items[0].player, bence.uuid);

  const aws = await connect(anna.token);
  ok(await call('POST', `/api/plus/social/requests/${got.request_id}/accept`, undefined, bence.token), 204);
  const updated = await aws.next('FriendRequestUpdated');
  assert.equal(updated.status, 'accepted');

  r = await call('GET', '/api/plus/v1/social/friends', undefined, anna.token);
  assert.equal(r.json.items.length, 1);
  assert.equal(r.json.items[0].player, bence.uuid);
  assert.equal(r.json.items[0].online, true);

  // láthatatlan mód: a barát offline-nak látja
  ok(await call('PUT', '/api/plus/account/status', { status: 'offline' }, bence.token), 204);
  // (az elfogadáskor kapott online-jelzés után jön a láthatatlanság)
  let presence;
  do presence = await aws.next('PlayerPresence');
  while (presence.online);
  assert.equal(presence.player, bence.uuid);
  r = await call('GET', '/api/plus/account/status', undefined, bence.token);
  assert.equal(r.json.status, 'offline');
  ok(await call('PUT', '/api/plus/account/status', { status: 'online' }, bence.token), 204);

  // a kölcsönös kérés azonnal barátság (null válasz)
  const cws = await connect(cili.token);
  ok(await call('POST', `/api/plus/social/requests/${anna.uuid}`, undefined, cili.token));
  r = await call('POST', '/api/plus/social/requests/Cili', undefined, anna.token);
  ok(r);
  assert.equal(r.json, null);
  assert.equal((await cws.next('FriendRequestUpdated')).status, 'accepted');

  // a weboldal is látja a barátságot
  r = await call('GET', '/api/plus/v1/social/friends', undefined, cili.token);
  assert.equal(r.json.items.length, 1);

  ok(await call('DELETE', `/api/plus/social/friends/${anna.uuid}`, undefined, cili.token), 204);
  assert.equal((await aws.next('FriendRemoved')).player, cili.uuid);
  aws.close();
  bws.close();
  cws.close();
});

test('tiltás: megszünteti a barátságot és megakadályozza a kérést', async () => {
  ok(await call('POST', `/api/plus/social/requests/${cili.uuid}`, undefined, bence.token));
  ok(await call('POST', `/api/plus/social/blocked/${bence.uuid}`, undefined, cili.token), 204);
  let r = await call('GET', '/api/plus/v1/social/requests/incoming', undefined, cili.token);
  assert.equal(r.json.items.length, 0);
  r = await call('POST', `/api/plus/social/requests/${cili.uuid}`, undefined, bence.token);
  assert.equal(r.status, 403);
  r = await call('GET', '/api/plus/v1/social/blocked', undefined, cili.token);
  assert.equal(r.json.items[0].player, bence.uuid);
  ok(await call('DELETE', `/api/plus/social/blocked/${bence.uuid}`, undefined, cili.token), 204);
});

test('parti: meghívás, elfogadás, állapot, vezetőváltás, kirúgás és feloszlatás', async () => {
  let r = await call('GET', '/api/plus/v1/party', undefined, anna.token);
  assert.equal(r.status, 204);

  // nem barátot nem lehet meghívni
  r = await call('POST', '/api/plus/v1/party/invites', { player: cili.uuid }, anna.token);
  assert.equal(r.status, 403);
  assert.equal(r.json.error, 'not_friends');

  const aws = await connect(anna.token);
  const bws = await connect(bence.token);
  r = await call('POST', '/api/plus/v1/party/invites', { player: bence.uuid }, anna.token);
  ok(r);
  const invite = r.json;
  assert.equal(invite.recipient, bence.uuid);
  assert.equal((await bws.next('PartyInviteReceived')).invite.id, invite.id);

  r = await call('GET', '/api/plus/v1/party', undefined, anna.token);
  ok(r);
  assert.equal(r.json.leader, anna.uuid);
  assert.equal(r.json.id, invite.party_id);

  r = await call('GET', '/api/plus/v1/party/invites/incoming', undefined, bence.token);
  assert.equal(r.json.length, 1);

  r = await call('POST', `/api/plus/v1/party/invites/${invite.id}/accept`, { leave_current: false }, bence.token);
  ok(r);
  assert.equal(r.json.members.length, 2);
  assert.equal((await aws.next('PartyInviteUpdated')).status, 'accepted');
  assert.equal((await aws.next('PartyUpdated')).party.members.length, 2);

  bws.send({ type: 'SetPartyState', state: { location: { kind: 'server', display: 'Lunarya' } } });
  const state = await aws.next('PartyMemberStateChanged');
  assert.equal(state.player, bence.uuid);
  assert.equal(state.state.location.display, 'Lunarya');

  // csak a vezető rúghat ki
  r = await call('DELETE', `/api/plus/v1/party/members/${anna.uuid}`, undefined, bence.token);
  assert.equal(r.status, 403);

  r = await call('POST', '/api/plus/v1/party/leader', { player: bence.uuid }, anna.token);
  ok(r);
  assert.equal(r.json.leader, bence.uuid);

  ok(await call('DELETE', `/api/plus/v1/party/members/${anna.uuid}`, undefined, bence.token), 204);
  assert.equal((await aws.next('PartyLeft')).reason, 'kicked');
  r = await call('GET', '/api/plus/v1/party', undefined, anna.token);
  assert.equal(r.status, 204);

  // a hang még nem elérhető, de érthető hibával
  r = await call('POST', '/api/plus/v1/party/voice/token', undefined, bence.token);
  assert.equal(r.status, 503);
  assert.equal(r.json.error, 'voice_unavailable');

  ok(await call('DELETE', '/api/plus/v1/party', undefined, bence.token), 204);
  r = await call('GET', '/api/plus/v1/party', undefined, bence.token);
  assert.equal(r.status, 204);

  // a feloszlatott parti csevegője megszűnt; a nem támogatott funkciók érthető választ adnak
  r = await call('GET', '/api/plus/v1/groups?limit=50', undefined, bence.token);
  assert.deepEqual(r.json, { items: [], cursor: null });
  r = await call('GET', '/api/plus/cosmetics/catalog', undefined, bence.token);
  assert.equal(r.status, 404);
  aws.close();
  bws.close();
});

test('csevegés: privát üzenet barátnak, élő értesítés, olvasottság, szerkesztés és törlés', async () => {
  // Anna és Bence barátok, Cili nem barátja Annának
  let r = await call('POST', `/api/plus/groups/dm/${cili.uuid}`, undefined, anna.token);
  assert.equal(r.status, 403);
  assert.equal(r.json.error, 'not_friends');

  r = await call('POST', `/api/plus/groups/dm/${bence.uuid}`, undefined, anna.token);
  ok(r);
  const dm = r.json;
  assert.equal(dm.kind, 'dm');
  assert.deepEqual([...dm.members].sort(), [anna.uuid, bence.uuid].sort());
  // ugyanaz a beszélgetés mindkét irányból
  r = await call('POST', `/api/plus/groups/dm/${anna.uuid}`, undefined, bence.token);
  assert.equal(r.json.id, dm.id);

  const bws = await connect(bence.token);
  r = await call('POST', `/api/plus/groups/${dm.id}/messages`, { content: '  Szia Bence!  ', idempotency_key: 'k1' }, anna.token);
  ok(r);
  const sent = r.json;
  assert.equal(sent.content, 'Szia Bence!');
  assert.equal(sent.sender, anna.uuid);
  const got = await bws.next('GroupMessageReceived');
  assert.deepEqual([got.group_id, got.message_id, got.sender, got.content], [dm.id, sent.id, anna.uuid, 'Szia Bence!']);
  // ugyanazzal a kulccsal nem lesz dupla üzenet
  r = await call('POST', `/api/plus/groups/${dm.id}/messages`, { content: 'Szia Bence!', idempotency_key: 'k1' }, anna.token);
  assert.equal(r.json.id, sent.id);

  r = await call('GET', '/api/plus/v1/groups', undefined, bence.token);
  assert.equal(r.json.items.length, 1);
  assert.equal(r.json.items[0].unread, true);
  assert.equal(r.json.items[0].last_message.content, 'Szia Bence!');
  r = await call('GET', '/api/plus/v1/groups', undefined, anna.token);
  assert.equal(r.json.items[0].unread, false);

  r = await call('GET', `/api/plus/groups/${dm.id}/messages`, undefined, bence.token);
  assert.equal(r.json.length, 1);
  ok(await call('POST', `/api/plus/groups/${dm.id}/read/${sent.id}`, undefined, bence.token), 204);
  r = await call('GET', '/api/plus/v1/groups', undefined, bence.token);
  assert.equal(r.json.items[0].unread, false);

  // üres és túl hosszú üzenet
  assert.equal((await call('POST', `/api/plus/groups/${dm.id}/messages`, { content: '   ' }, bence.token)).status, 400);
  assert.equal((await call('POST', `/api/plus/groups/${dm.id}/messages`, { content: 'a'.repeat(501) }, bence.token)).status, 400);

  // szerkeszteni és törölni csak a sajátját lehet
  r = await call('PATCH', `/api/plus/groups/${dm.id}/messages/${sent.id}`, { content: 'Szia!' }, bence.token);
  assert.equal(r.status, 403);
  r = await call('PATCH', `/api/plus/groups/${dm.id}/messages/${sent.id}`, { content: 'Szia!' }, anna.token);
  ok(r);
  assert.ok(r.json.edited_at);
  assert.equal((await bws.next('GroupMessageEdited')).content, 'Szia!');
  assert.equal((await call('DELETE', `/api/plus/groups/${dm.id}/messages/${sent.id}`, undefined, bence.token)).status, 403);
  ok(await call('DELETE', `/api/plus/groups/${dm.id}/messages/${sent.id}`, undefined, anna.token), 204);
  assert.equal((await bws.next('GroupMessageDeleted')).message_id, sent.id);

  // kívülálló nem látja, és tiltás után nem lehet írni
  assert.equal((await call('GET', `/api/plus/groups/${dm.id}/messages`, undefined, cili.token)).status, 404);
  ok(await call('POST', `/api/plus/social/blocked/${anna.uuid}`, undefined, bence.token), 204);
  r = await call('POST', `/api/plus/groups/${dm.id}/messages`, { content: 'Hahó' }, anna.token);
  assert.equal(r.status, 403);
  ok(await call('DELETE', `/api/plus/social/blocked/${anna.uuid}`, undefined, bence.token), 204);
  bws.close();
});

test('csevegés: csoport a barátokkal, meghívás, kilépés és a parti csevegője', async () => {
  // újra barátok (a tiltás megszüntette a barátságot)
  const req = await call('POST', `/api/plus/social/requests/${bence.uuid}`, undefined, anna.token);
  ok(await call('POST', `/api/plus/social/requests/${req.json.id}/accept`, undefined, bence.token), 204);

  // a nem barát Cili kimarad a csoportból, és meghívni sem lehet
  let r = await call('POST', '/api/plus/groups', { name: '  Esti   csapat ', members: [bence.uuid, cili.uuid] }, anna.token);
  ok(r);
  const group = r.json;
  assert.equal(group.kind, 'group');
  assert.equal(group.name, 'Esti csapat');
  assert.deepEqual([...group.members].sort(), [anna.uuid, bence.uuid].sort());
  assert.equal((await call('POST', `/api/plus/groups/${group.id}/members/${cili.uuid}`, undefined, anna.token)).status, 403);
  assert.equal((await call('POST', '/api/plus/groups', { name: ' ', members: [] }, anna.token)).status, 400);

  ok(await call('POST', `/api/plus/groups/${group.id}/messages`, { content: 'Ki jön ma?' }, bence.token));
  // tagot csak a létrehozó távolíthat el; kilépni bárki kiléphet
  assert.equal((await call('DELETE', `/api/plus/groups/${group.id}/members/${anna.uuid}`, undefined, bence.token)).status, 403);
  ok(await call('DELETE', `/api/plus/groups/${group.id}/members/${bence.uuid}`, undefined, bence.token), 204);
  assert.equal((await call('GET', `/api/plus/groups/${group.id}/messages`, undefined, bence.token)).status, 404);
  ok(await call('DELETE', `/api/plus/groups/${group.id}/members/${anna.uuid}`, undefined, anna.token), 204);
  r = await call('GET', '/api/plus/v1/groups', undefined, anna.token);
  assert.equal(r.json.items.some((g) => g.id === group.id), false);

  // a parti csevegője a parti tagjaival együtt változik
  r = await call('POST', '/api/plus/v1/party', {}, anna.token);
  ok(r);
  const chatId = r.json.chat_group_id;
  assert.ok(chatId);
  const invite = await call('POST', '/api/plus/v1/party/invites', { player: bence.uuid }, anna.token);
  ok(invite);
  r = await call('POST', `/api/plus/v1/party/invites/${invite.json.id}/accept`, {}, bence.token);
  ok(r);
  assert.equal(r.json.chat_group_id, chatId);
  r = await call('GET', '/api/plus/v1/groups', undefined, bence.token);
  const partyChat = r.json.items.find((g) => g.id === chatId);
  assert.equal(partyChat.kind, 'party');
  assert.deepEqual([...partyChat.members].sort(), [anna.uuid, bence.uuid].sort());
  const aws = await connect(anna.token);
  ok(await call('POST', `/api/plus/groups/${chatId}/messages`, { content: 'Mehetünk?' }, bence.token));
  assert.equal((await aws.next('GroupMessageReceived')).group_id, chatId);
  // a partiból kilépő már nem olvassa, a feloszlatott parti csevegője megszűnik
  ok(await call('POST', '/api/plus/v1/party/leave', undefined, bence.token), 204);
  assert.equal((await call('GET', `/api/plus/groups/${chatId}/messages`, undefined, bence.token)).status, 404);
  ok(await call('DELETE', '/api/plus/v1/party', undefined, anna.token), 204);
  assert.equal((await call('GET', `/api/plus/groups/${chatId}/messages`, undefined, anna.token)).status, 404);
  aws.close();
});

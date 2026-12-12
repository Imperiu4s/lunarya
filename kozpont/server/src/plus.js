// A Lunarya kliens barát- és partirendszere (/api/plus). A kliens a PolyPlus protokollját beszéli:
// HTTP a listákhoz és a műveletekhez, WebSocket (/api/plus/websocket) az élő értesítésekhez.
// A barátságok közösek a weboldallal (friends tábla); a parti a memóriában él, mert csak játék közben számít.
import crypto from 'node:crypto';
import { Router } from 'express';
import { q, tx, now, onOpen } from './db.js';
import { requireUser } from './auth.js';
import { isOnline } from './playtime.js';
import { fail, limit, sha256, USERNAME_RE } from './util.js';

const router = Router();

const MAX_LIST = 1000;
const PARTY_SIZE = 8;
const INVITE_MS = 5 * 60_000;
/** Ennyi ideig marad meg egy parti, ha egyik tagja sincs fent. */
const PARTY_IDLE_MS = 30 * 60_000;
const UUID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

const iso = (ms) => new Date(ms).toISOString();

/** Hiba a kliensnek: {error: kód, message: magyar szöveg}. */
const plusFail = (status, code, message) => fail(status, code, { message });

// ── Játékosok ────────────────────────────────────────────────────

function dashed(uuid) {
  const h = String(uuid).replaceAll('-', '').toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const byId = (id) => q.get('SELECT * FROM users WHERE id = ?', id);

/** A játékos UUID-ja vagy neve alapján. */
function findPlayer(ref) {
  const s = String(ref ?? '').trim();
  if (UUID_RE.test(s)) return q.get('SELECT * FROM users WHERE uuid = ?', dashed(s));
  if (USERNAME_RE.test(s)) return q.get('SELECT * FROM users WHERE username_lower = ?', s.toLowerCase());
  return undefined;
}

function player(ref) {
  const u = findPlayer(ref);
  if (!u) plusFail(404, 'player_not_found', 'Nincs ilyen Lunarya-játékos.');
  return u;
}

const uuidOf = (userId) => byId(userId)?.uuid ?? null;

// ── Kapcsolatok ──────────────────────────────────────────────────

const sockets = new Map(); // felhasználó → nyitott WebSocket-kapcsolatai
const lastConnected = new Map(); // felhasználó → mikor volt utoljára fent a kliensével

const connected = (userId) => (sockets.get(userId)?.size ?? 0) > 0;

/** Amit a barátai látnak: fent van-e (a kliensével vagy a szerveren) és nem láthatatlan-e. */
function visibleOnline(u) {
  return !u.appear_offline && (connected(u.id) || isOnline(u));
}

function send(userId, packet) {
  const set = sockets.get(userId);
  if (!set) return;
  for (const conn of set) conn.send(packet);
}

function friendIds(userId) {
  return q
    .all(
      "SELECT CASE WHEN from_id = ? THEN to_id ELSE from_id END AS id FROM friends WHERE (from_id = ? OR to_id = ?) AND status = 'accepted'",
      userId,
      userId,
      userId,
    )
    .map((r) => r.id);
}

function areFriends(a, b) {
  return Boolean(
    q.get(
      "SELECT 1 FROM friends WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) AND status = 'accepted'",
      a,
      b,
      b,
      a,
    ),
  );
}

function blockedEither(a, b) {
  return Boolean(q.get('SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?)', a, b, b, a));
}

/** Közli a barátaival (és a partitársaival), hogy most fent van-e. */
function broadcastPresence(userId) {
  const u = byId(userId);
  if (!u) return;
  const online = visibleOnline(u);
  const packet = { type: 'PlayerPresence', player: u.uuid, online, status: online ? 'online' : 'offline' };
  for (const id of friendIds(userId)) send(id, packet);
  const party = partyOf(userId);
  if (party) broadcastParty(party);
}

// ── Barátok: események (a weboldal is ezeket hívja) ──────────────

/** Barátkérés érkezett (pending sor) vagy a kölcsönös kérés miatt azonnal barátok lettek. */
export function friendRequestSent(fromId, toId) {
  const row = q.get('SELECT rowid AS id, * FROM friends WHERE from_id = ? AND to_id = ?', fromId, toId);
  if (!row) return;
  const sender = uuidOf(fromId);
  if (row.status === 'pending') send(toId, { type: 'FriendRequestReceived', request_id: row.id, sender });
}

/** Elfogadott kérés: mindkét fél listája frissül. */
export function friendRequestAccepted(fromId, toId) {
  const row = q.get('SELECT rowid AS id FROM friends WHERE from_id = ? AND to_id = ?', fromId, toId);
  if (!row) return;
  const packet = { type: 'FriendRequestUpdated', request_id: row.id, status: 'accepted' };
  send(fromId, packet);
  send(toId, packet);
  broadcastPresence(fromId);
  broadcastPresence(toId);
}

/** Barátság vagy kérés megszűnt (a sor törlése előtt kell hívni az azonosítóért). */
function friendRowGone(row, byUserId, status) {
  const otherId = row.from_id === byUserId ? row.to_id : row.from_id;
  if (row.status === 'accepted') {
    send(otherId, { type: 'FriendRemoved', player: uuidOf(byUserId) });
  } else {
    send(otherId, { type: 'FriendRequestUpdated', request_id: row.id, status });
  }
}

/** A weboldalról törölt barátság vagy kérés: a játékban is eltűnik. */
export function friendRowsRemoved(rows, byUserId) {
  for (const row of rows) friendRowGone(row, byUserId, row.from_id === byUserId ? 'cancelled' : 'declined');
}

// ── Barátok: HTTP ────────────────────────────────────────────────

router.use(requireUser);

const page = (items) => ({ items: items.slice(0, MAX_LIST), cursor: null });

router.get('/v1/social/friends', (req, res) => {
  const rows = q.all(
    "SELECT * FROM friends WHERE (from_id = ? OR to_id = ?) AND status = 'accepted' ORDER BY created_at DESC",
    req.user.id,
    req.user.id,
  );
  const items = [];
  for (const r of rows) {
    const other = byId(r.from_id === req.user.id ? r.to_id : r.from_id);
    if (!other) continue;
    const online = visibleOnline(other);
    items.push({ player: other.uuid, kind: 'friend', since: iso(r.created_at), online, status: online ? 'online' : 'offline' });
  }
  items.sort((a, b) => Number(b.online) - Number(a.online));
  res.json(page(items));
});

router.delete('/social/friends/:player', (req, res) => {
  const other = player(req.params.player);
  const row = q.get(
    "SELECT rowid AS id, * FROM friends WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) AND status = 'accepted'",
    req.user.id,
    other.id,
    other.id,
    req.user.id,
  );
  if (row) {
    q.run('DELETE FROM friends WHERE rowid = ?', row.id);
    friendRowGone(row, req.user.id, 'cancelled');
  }
  res.status(204).end();
});

function requestItems(sql, userId, otherCol) {
  return q
    .all(sql, userId)
    .map((r) => {
      const other = byId(r[otherCol]);
      return other ? { id: r.id, player: other.uuid, created_at: iso(r.created_at) } : null;
    })
    .filter(Boolean);
}

router.get('/v1/social/requests/incoming', (req, res) => {
  res.json(page(requestItems("SELECT rowid AS id, * FROM friends WHERE to_id = ? AND status = 'pending' ORDER BY created_at DESC", req.user.id, 'from_id')));
});

router.get('/v1/social/requests/outgoing', (req, res) => {
  res.json(page(requestItems("SELECT rowid AS id, * FROM friends WHERE from_id = ? AND status = 'pending' ORDER BY created_at DESC", req.user.id, 'to_id')));
});

router.post('/social/requests/:id/accept', (req, res) => {
  const row = q.get("SELECT rowid AS id, * FROM friends WHERE rowid = ? AND to_id = ? AND status = 'pending'", Number(req.params.id) || 0, req.user.id);
  if (!row) plusFail(404, 'request_not_found', 'Ez a barátkérés már nem érvényes.');
  q.run("UPDATE friends SET status = 'accepted', created_at = ? WHERE rowid = ?", now(), row.id);
  friendRequestAccepted(row.from_id, row.to_id);
  res.status(204).end();
});

router.post('/social/requests/:id/decline', (req, res) => {
  const row = q.get("SELECT rowid AS id, * FROM friends WHERE rowid = ? AND to_id = ? AND status = 'pending'", Number(req.params.id) || 0, req.user.id);
  if (row) {
    q.run('DELETE FROM friends WHERE rowid = ?', row.id);
    friendRowGone(row, req.user.id, 'declined');
  }
  res.status(204).end();
});

router.delete('/social/requests/:id', (req, res) => {
  const row = q.get("SELECT rowid AS id, * FROM friends WHERE rowid = ? AND from_id = ? AND status = 'pending'", Number(req.params.id) || 0, req.user.id);
  if (row) {
    q.run('DELETE FROM friends WHERE rowid = ?', row.id);
    friendRowGone(row, req.user.id, 'cancelled');
  }
  res.status(204).end();
});

/** Barátkérés küldése; ha ő már jelölt minket, azonnal barátok lesztek (ekkor null a válasz). */
router.post('/social/requests/:player', (req, res) => {
  limit(`plus-friend|${req.user.id}`, 30, 600_000);
  const other = player(req.params.player);
  if (other.id === req.user.id) plusFail(400, 'self', 'Magadat nem jelölheted barátnak.');
  if (blockedEither(req.user.id, other.id)) plusFail(403, 'blocked', 'Ennek a játékosnak nem küldhetsz barátkérést.');
  const result = tx(() => {
    const mine = q.get('SELECT rowid AS id, * FROM friends WHERE from_id = ? AND to_id = ?', req.user.id, other.id);
    const theirs = q.get('SELECT rowid AS id, * FROM friends WHERE from_id = ? AND to_id = ?', other.id, req.user.id);
    if (mine?.status === 'accepted' || theirs?.status === 'accepted') plusFail(409, 'already_friends', `${other.username} már a barátod.`);
    if (mine) return { request: mine };
    if (theirs) {
      q.run("UPDATE friends SET status = 'accepted', created_at = ? WHERE rowid = ?", now(), theirs.id);
      return { accepted: theirs };
    }
    if (q.get("SELECT COUNT(*) AS n FROM friends WHERE from_id = ? AND status = 'pending'", req.user.id).n >= 50) {
      plusFail(400, 'too_many_requests', 'Túl sok elfogadatlan barátkérésed van.');
    }
    q.run("INSERT INTO friends (from_id, to_id, status, created_at) VALUES (?, ?, 'pending', ?)", req.user.id, other.id, now());
    return { request: q.get('SELECT rowid AS id, * FROM friends WHERE from_id = ? AND to_id = ?', req.user.id, other.id), fresh: true };
  });
  if (result.accepted) {
    friendRequestAccepted(other.id, req.user.id);
    return res.json(null);
  }
  if (result.fresh) friendRequestSent(req.user.id, other.id);
  res.json({ id: result.request.id, player: other.uuid, created_at: iso(result.request.created_at) });
});

router.get('/v1/social/blocked', (req, res) => {
  const items = q
    .all('SELECT * FROM blocks WHERE user_id = ? ORDER BY created_at DESC', req.user.id)
    .map((r) => {
      const other = byId(r.blocked_id);
      return other ? { player: other.uuid, since: iso(r.created_at) } : null;
    })
    .filter(Boolean);
  res.json(page(items));
});

router.post('/social/blocked/:player', (req, res) => {
  const other = player(req.params.player);
  if (other.id === req.user.id) plusFail(400, 'self', 'Magadat nem tilthatod le.');
  const rows = q.all(
    'SELECT rowid AS id, * FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)',
    req.user.id,
    other.id,
    other.id,
    req.user.id,
  );
  tx(() => {
    q.run('INSERT OR IGNORE INTO blocks (user_id, blocked_id, created_at) VALUES (?, ?, ?)', req.user.id, other.id, now());
    q.run('DELETE FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', req.user.id, other.id, other.id, req.user.id);
  });
  for (const row of rows) friendRowGone(row, req.user.id, row.from_id === req.user.id ? 'cancelled' : 'declined');
  for (const invite of invites.values()) {
    const pair = [invite.senderId, invite.recipientId];
    if (invite.status === 'pending' && pair.includes(req.user.id) && pair.includes(other.id)) closeInvite(invite, 'cancelled');
  }
  res.status(204).end();
});

router.delete('/social/blocked/:player', (req, res) => {
  const other = player(req.params.player);
  q.run('DELETE FROM blocks WHERE user_id = ? AND blocked_id = ?', req.user.id, other.id);
  res.status(204).end();
});

// ── Állapot és játékosok ─────────────────────────────────────────

router.get('/account/status', (req, res) => {
  res.json({ status: req.user.appear_offline ? 'offline' : 'online' });
});

router.put('/account/status', (req, res) => {
  const status = req.body?.status;
  if (status !== 'online' && status !== 'offline') plusFail(400, 'invalid_status', 'Ismeretlen állapot.');
  q.run('UPDATE users SET appear_offline = ? WHERE id = ?', status === 'offline' ? 1 : 0, req.user.id);
  broadcastPresence(req.user.id);
  res.status(204).end();
});

router.post('/players/resolve', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 200) : [];
  const players = [];
  for (const id of ids) {
    if (!UUID_RE.test(String(id))) continue;
    const u = q.get('SELECT uuid, username FROM users WHERE uuid = ?', dashed(id));
    if (u) players.push({ id: u.uuid, username: u.username });
  }
  res.json({ players });
});

router.get('/players/by-username/:name', (req, res) => {
  const name = String(req.params.name ?? '').trim();
  const u = USERNAME_RE.test(name) ? q.get('SELECT uuid, username FROM users WHERE username_lower = ?', name.toLowerCase()) : null;
  if (!u) plusFail(404, 'player_not_found', `Nincs ilyen Lunarya-játékos: ${name}`);
  res.json({ id: u.uuid, username: u.username });
});

// ── Csevegés: privát üzenetek, csoportok, parti ──────────────────
// A kliens a PolyPlus „groups” API-ját használja. Privát üzenet csak barátok között mehet,
// csoportba a tagok a saját barátaikat hívhatják meg; a parti csevegőjének tagjai a parti tagjai.

const MESSAGE_MAX = 500;
const GROUP_NAME_MAX = 32;
const GROUP_SIZE = 20;
const PAGE_SIZE = 50;
const PAGE_MAX = 100;
const NOBODY = '00000000-0000-0000-0000-000000000000';

const chatGroup = (id) => q.get('SELECT * FROM chat_groups WHERE id = ?', Number(id) || 0);
const chatMemberIds = (groupId) => q.all('SELECT user_id FROM chat_members WHERE group_id = ? ORDER BY joined_at', groupId).map((r) => r.user_id);
const isChatMember = (groupId, userId) => Boolean(q.get('SELECT 1 FROM chat_members WHERE group_id = ? AND user_id = ?', groupId, userId));

function messageJson(m) {
  return {
    id: m.id,
    sender: (m.sender_id && uuidOf(m.sender_id)) || NOBODY,
    content: m.content,
    sent_at: iso(m.created_at),
    edited_at: m.edited_at ? iso(m.edited_at) : null,
    session_invite: null,
  };
}

function groupJson(group, userId) {
  const members = chatMemberIds(group.id).map(uuidOf).filter(Boolean);
  const last = q.get('SELECT * FROM chat_messages WHERE group_id = ? ORDER BY id DESC LIMIT 1', group.id);
  const read = q.get('SELECT last_read_id FROM chat_members WHERE group_id = ? AND user_id = ?', group.id, userId)?.last_read_id ?? 0;
  const unread = Boolean(
    q.get('SELECT 1 FROM chat_messages WHERE group_id = ? AND id > ? AND (sender_id IS NULL OR sender_id != ?) LIMIT 1', group.id, read, userId),
  );
  return {
    id: group.id,
    kind: group.kind,
    name: group.name ?? null,
    members,
    last_message: last ? { content: last.content, sender: (last.sender_id && uuidOf(last.sender_id)) || NOBODY, sent_at: iso(last.created_at) } : null,
    unread,
    special: false,
  };
}

/** A beszélgetés, ha tagja vagy; különben 404 (nem áruljuk el, hogy létezik). */
function memberGroup(req) {
  const group = chatGroup(req.params.id);
  if (!group || !isChatMember(group.id, req.user.id)) plusFail(404, 'group_not_found', 'Nincs ilyen beszélgetés.');
  return group;
}

function messageText(body) {
  const content = String(body?.content ?? '').replace(/\r\n?/g, '\n').trim();
  if (!content) plusFail(400, 'empty_message', 'Üres üzenetet nem küldhetsz.');
  if ([...content].length > MESSAGE_MAX) plusFail(400, 'message_too_long', `Egy üzenet legfeljebb ${MESSAGE_MAX} karakter lehet.`);
  return content;
}

function groupName(value) {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!name) plusFail(400, 'invalid_name', 'Adj nevet a csoportnak.');
  if ([...name].length > GROUP_NAME_MAX) plusFail(400, 'invalid_name', `A csoport neve legfeljebb ${GROUP_NAME_MAX} karakter lehet.`);
  return name;
}

/** Privát üzenetet csak a barátodnak küldhetsz, és tiltás esetén egyik irányban sem. */
function requireDmPeer(group, userId) {
  const otherId = chatMemberIds(group.id).find((id) => id !== userId);
  if (!otherId || blockedEither(userId, otherId) || !areFriends(userId, otherId)) {
    plusFail(403, 'not_friends', 'Csak a barátaiddal cseveghetsz.');
  }
}

function addChatMember(groupId, userId) {
  q.run('INSERT OR IGNORE INTO chat_members (group_id, user_id, joined_at, last_read_id) VALUES (?, ?, ?, (SELECT COALESCE(MAX(id), 0) FROM chat_messages WHERE group_id = ?))', groupId, userId, now(), groupId);
}

function sendToGroup(groupId, packet) {
  for (const id of chatMemberIds(groupId)) send(id, packet);
}

router.get('/v1/groups', (req, res) => {
  const groups = q.all(
    `SELECT g.* FROM chat_groups g JOIN chat_members m ON m.group_id = g.id AND m.user_id = ?
     ORDER BY COALESCE((SELECT MAX(id) FROM chat_messages WHERE group_id = g.id), 0) DESC, g.created_at DESC`,
    req.user.id,
  );
  res.json(page(groups.map((g) => groupJson(g, req.user.id))));
});

router.get('/groups/delegations', (_req, res) => res.json([]));
router.get('/special-chat', (_req, res) => res.json({}));
router.get('/sessions/invites/incoming', (_req, res) => res.json([]));

/** Privát beszélgetés megnyitása (ha még nincs, létrejön). */
router.post('/groups/dm/:player', (req, res) => {
  const other = player(req.params.player);
  if (other.id === req.user.id) plusFail(400, 'self', 'Magadnak nem írhatsz.');
  const key = [req.user.id, other.id].sort((a, b) => a - b).join(':');
  let group = q.get('SELECT * FROM chat_groups WHERE dm_key = ?', key);
  if (!group) {
    if (blockedEither(req.user.id, other.id) || !areFriends(req.user.id, other.id)) {
      plusFail(403, 'not_friends', 'Csak a barátaiddal cseveghetsz.');
    }
    group = tx(() => {
      const id = Number(q.run("INSERT INTO chat_groups (kind, dm_key, created_at) VALUES ('dm', ?, ?)", key, now()).lastInsertRowid);
      addChatMember(id, req.user.id);
      addChatMember(id, other.id);
      return chatGroup(id);
    });
  }
  res.json(groupJson(group, req.user.id));
});

/** Új csoport a megadott barátokkal. */
router.post('/groups', (req, res) => {
  limit(`plus-group|${req.user.id}`, 10, 600_000);
  const name = groupName(req.body?.name);
  const refs = Array.isArray(req.body?.members) ? req.body.members.slice(0, GROUP_SIZE * 2) : [];
  const members = [];
  for (const ref of refs) {
    const u = findPlayer(ref);
    if (!u || u.id === req.user.id || members.includes(u.id)) continue;
    if (blockedEither(req.user.id, u.id) || !areFriends(req.user.id, u.id)) continue;
    members.push(u.id);
  }
  if (members.length + 1 > GROUP_SIZE) plusFail(400, 'group_full', `Egy csoportban legfeljebb ${GROUP_SIZE} tag lehet.`);
  const group = tx(() => {
    const id = Number(q.run("INSERT INTO chat_groups (kind, name, owner_id, created_at) VALUES ('group', ?, ?, ?)", name, req.user.id, now()).lastInsertRowid);
    addChatMember(id, req.user.id);
    for (const userId of members) addChatMember(id, userId);
    return chatGroup(id);
  });
  res.json(groupJson(group, req.user.id));
});

router.post('/groups/:id/members/:player', (req, res) => {
  const group = memberGroup(req);
  if (group.kind !== 'group') plusFail(400, 'not_a_group', 'Ebbe a beszélgetésbe nem hívhatsz meg senkit.');
  const other = player(req.params.player);
  if (!isChatMember(group.id, other.id)) {
    if (blockedEither(req.user.id, other.id) || !areFriends(req.user.id, other.id)) {
      plusFail(403, 'not_friends', 'Csak a barátaidat hívhatod meg.');
    }
    if (chatMemberIds(group.id).length >= GROUP_SIZE) plusFail(409, 'group_full', `Egy csoportban legfeljebb ${GROUP_SIZE} tag lehet.`);
    addChatMember(group.id, other.id);
  }
  res.status(204).end();
});

/** Kilépés a csoportból, vagy (a tulajdonosnak) egy tag eltávolítása. */
router.delete('/groups/:id/members/:player', (req, res) => {
  const group = memberGroup(req);
  if (group.kind !== 'group') plusFail(400, 'not_a_group', 'Ebből a beszélgetésből nem léphetsz ki.');
  const other = player(req.params.player);
  if (other.id !== req.user.id && group.owner_id !== req.user.id) plusFail(403, 'not_owner', 'Tagot csak a csoport létrehozója távolíthat el.');
  tx(() => {
    q.run('DELETE FROM chat_members WHERE group_id = ? AND user_id = ?', group.id, other.id);
    const left = chatMemberIds(group.id);
    if (left.length === 0) q.run('DELETE FROM chat_groups WHERE id = ?', group.id);
    else if (group.owner_id === other.id) q.run('UPDATE chat_groups SET owner_id = ? WHERE id = ?', left[0], group.id);
  });
  res.status(204).end();
});

router.get('/groups/:id/messages', (req, res) => {
  const group = memberGroup(req);
  const count = Math.min(Math.max(Number(req.query.limit) || PAGE_SIZE, 1), PAGE_MAX);
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const rows = q.all('SELECT * FROM chat_messages WHERE group_id = ? AND id < ? ORDER BY id DESC LIMIT ?', group.id, before, count);
  res.json(rows.reverse().map(messageJson));
});

router.post('/groups/:id/messages', (req, res) => {
  const group = memberGroup(req);
  limit(`plus-msg|${req.user.id}`, 40, 60_000);
  const content = messageText(req.body);
  if (group.kind === 'dm') requireDmPeer(group, req.user.id);
  const key = typeof req.body?.idempotency_key === 'string' ? req.body.idempotency_key.slice(0, 100) : null;
  if (key) {
    const same = q.get('SELECT * FROM chat_messages WHERE sender_id = ? AND idempotency_key = ?', req.user.id, key);
    if (same) return res.json(messageJson(same));
  }
  const message = tx(() => {
    const id = Number(
      q.run('INSERT INTO chat_messages (group_id, sender_id, content, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?)', group.id, req.user.id, content, key, now())
        .lastInsertRowid,
    );
    q.run('UPDATE chat_members SET last_read_id = ? WHERE group_id = ? AND user_id = ?', id, group.id, req.user.id);
    return q.get('SELECT * FROM chat_messages WHERE id = ?', id);
  });
  sendToGroup(group.id, { type: 'GroupMessageReceived', group_id: group.id, message_id: message.id, sender: req.user.uuid, content });
  res.json(messageJson(message));
});

function ownMessage(req, group) {
  const message = q.get('SELECT * FROM chat_messages WHERE id = ? AND group_id = ?', Number(req.params.mid) || 0, group.id);
  if (!message) plusFail(404, 'message_not_found', 'Ez az üzenet már nem létezik.');
  return message;
}

router.patch('/groups/:id/messages/:mid', (req, res) => {
  const group = memberGroup(req);
  const message = ownMessage(req, group);
  if (message.sender_id !== req.user.id) plusFail(403, 'not_sender', 'Csak a saját üzenetedet szerkesztheted.');
  const content = messageText(req.body);
  q.run('UPDATE chat_messages SET content = ?, edited_at = ? WHERE id = ?', content, now(), message.id);
  sendToGroup(group.id, { type: 'GroupMessageEdited', group_id: group.id, message_id: message.id, content });
  res.json(messageJson(q.get('SELECT * FROM chat_messages WHERE id = ?', message.id)));
});

router.delete('/groups/:id/messages/:mid', (req, res) => {
  const group = memberGroup(req);
  const message = ownMessage(req, group);
  if (message.sender_id !== req.user.id && group.owner_id !== req.user.id) plusFail(403, 'not_sender', 'Csak a saját üzenetedet törölheted.');
  q.run('DELETE FROM chat_messages WHERE id = ?', message.id);
  sendToGroup(group.id, { type: 'GroupMessageDeleted', group_id: group.id, message_id: message.id });
  res.status(204).end();
});

router.post('/groups/:id/read/:mid', (req, res) => {
  const group = memberGroup(req);
  q.run('UPDATE chat_members SET last_read_id = MAX(last_read_id, ?) WHERE group_id = ? AND user_id = ?', Number(req.params.mid) || 0, group.id, req.user.id);
  res.status(204).end();
});

router.post('/groups/:id/claim', (_req) => plusFail(404, 'group_not_found', 'Nincs ilyen beszélgetés.'));

// A parti csevegője: a parti a memóriában él, így újraindításkor a régi parti-csevegők törlődnek
onOpen.push(() => q.run("DELETE FROM chat_groups WHERE kind = 'party'"));

function createPartyChat(party) {
  const id = Number(q.run("INSERT INTO chat_groups (kind, name, owner_id, created_at) VALUES ('party', 'Party', ?, ?)", party.leader, now()).lastInsertRowid);
  party.chatGroupId = id;
}

function dropPartyChat(party) {
  if (party.chatGroupId) q.run('DELETE FROM chat_groups WHERE id = ?', party.chatGroupId);
  party.chatGroupId = null;
}


// ── Parti ────────────────────────────────────────────────────────

const parties = new Map(); // azonosító → parti
const memberships = new Map(); // felhasználó → parti azonosítója
const invites = new Map(); // azonosító → meghívó

const partyOf = (userId) => {
  const id = memberships.get(userId);
  return id ? parties.get(id) : undefined;
};

function partyJson(party) {
  const members = [];
  for (const [userId, m] of party.members) {
    const uuid = uuidOf(userId);
    if (!uuid) continue;
    members.push({
      player: uuid,
      joined_at: iso(m.joinedAt),
      online: connected(userId),
      voice_hard_muted: m.hardMuted,
      soundboard_muted: m.soundboardMuted,
      state: m.state ?? null,
    });
  }
  return {
    id: party.id,
    leader: uuidOf(party.leader),
    created_at: iso(party.createdAt),
    settings: { ...party.settings },
    chat_group_id: party.chatGroupId ?? null,
    voice: { room_name: null, transport: 'p2p', rtc_available: false },
    members,
  };
}

function broadcastParty(party, except) {
  const packet = { type: 'PartyUpdated', party: partyJson(party) };
  for (const userId of party.members.keys()) if (userId !== except) send(userId, packet);
}

function settingsFrom(body, base = { voice_mode: 'party', invite_policy: 'leader' }) {
  const out = { ...base };
  if (body?.voice_mode === 'party' || body?.voice_mode === 'proximity') out.voice_mode = body.voice_mode;
  if (body?.invite_policy === 'leader' || body?.invite_policy === 'members') out.invite_policy = body.invite_policy;
  return out;
}

function createParty(userId, body) {
  const party = {
    id: crypto.randomUUID(),
    leader: userId,
    createdAt: now(),
    settings: settingsFrom(body),
    members: new Map(),
  };
  parties.set(party.id, party);
  createPartyChat(party);
  join(party, userId);
  return party;
}

function join(party, userId) {
  party.members.set(userId, { joinedAt: now(), state: null, hardMuted: false, soundboardMuted: false });
  memberships.set(userId, party.id);
  if (party.chatGroupId) addChatMember(party.chatGroupId, userId);
}

function inviteJson(invite) {
  const party = parties.get(invite.partyId);
  return {
    id: invite.id,
    party_id: invite.partyId,
    sender: uuidOf(invite.senderId),
    recipient: uuidOf(invite.recipientId),
    status: invite.status,
    created_at: iso(invite.createdAt),
    expires_at: iso(invite.expiresAt),
    party_size: party?.members.size ?? 1,
  };
}

function closeInvite(invite, status) {
  invite.status = status;
  invites.delete(invite.id);
  const packet = { type: 'PartyInviteUpdated', invite_id: invite.id, status };
  send(invite.senderId, packet);
  send(invite.recipientId, packet);
}

function disband(party, reason) {
  parties.delete(party.id);
  dropPartyChat(party);
  for (const userId of party.members.keys()) {
    memberships.delete(userId);
    send(userId, { type: 'PartyLeft', party_id: party.id, reason });
  }
  for (const invite of [...invites.values()]) if (invite.partyId === party.id) closeInvite(invite, 'cancelled');
}

/** Kilépés vagy kirúgás; az üres parti megszűnik, a vezető helyére a legrégebbi tag lép. */
function removeMember(party, userId, reason) {
  party.members.delete(userId);
  memberships.delete(userId);
  if (party.chatGroupId) q.run('DELETE FROM chat_members WHERE group_id = ? AND user_id = ?', party.chatGroupId, userId);
  if (reason !== 'left') send(userId, { type: 'PartyLeft', party_id: party.id, reason });
  if (party.members.size === 0) {
    disband(party, 'disbanded');
    return;
  }
  if (party.leader === userId) {
    party.leader = [...party.members.entries()].sort((a, b) => a[1].joinedAt - b[1].joinedAt)[0][0];
  }
  broadcastParty(party);
}

function requireParty(userId) {
  const party = partyOf(userId);
  if (!party) plusFail(404, 'not_in_party', 'Nem vagy partiban.');
  return party;
}

function requireLeader(party, userId) {
  if (party.leader !== userId) plusFail(403, 'not_leader', 'Ezt csak a parti vezetője teheti meg.');
}

function memberOf(party, ref) {
  const u = player(ref);
  if (!party.members.has(u.id)) plusFail(404, 'not_member', 'Ő nem tagja a partinak.');
  return u;
}

/** A lejárt meghívók törlése (a küldő és a címzett is értesül). */
function expireInvites() {
  const t = now();
  for (const invite of [...invites.values()]) if (invite.expiresAt <= t) closeInvite(invite, 'expired');
}

router.get('/v1/party', (req, res) => {
  const party = partyOf(req.user.id);
  if (!party) return res.status(204).end();
  res.json(partyJson(party));
});

router.post('/v1/party', (req, res) => {
  if (partyOf(req.user.id)) plusFail(409, 'already_in_party', 'Már partiban vagy.');
  res.json(partyJson(createParty(req.user.id, req.body)));
});

router.put('/v1/party/settings', (req, res) => {
  const party = requireParty(req.user.id);
  requireLeader(party, req.user.id);
  party.settings = settingsFrom(req.body, party.settings);
  broadcastParty(party);
  res.json(partyJson(party));
});

router.post('/v1/party/leave', (req, res) => {
  removeMember(requireParty(req.user.id), req.user.id, 'left');
  res.status(204).end();
});

router.delete('/v1/party', (req, res) => {
  const party = requireParty(req.user.id);
  requireLeader(party, req.user.id);
  disband(party, 'disbanded');
  res.status(204).end();
});

router.post('/v1/party/leader', (req, res) => {
  const party = requireParty(req.user.id);
  requireLeader(party, req.user.id);
  party.leader = memberOf(party, req.body?.player).id;
  broadcastParty(party);
  res.json(partyJson(party));
});

router.delete('/v1/party/members/:player', (req, res) => {
  const party = requireParty(req.user.id);
  requireLeader(party, req.user.id);
  const target = memberOf(party, req.params.player);
  if (target.id === req.user.id) plusFail(400, 'self', 'Magadat nem rúghatod ki; lépj ki a partiból.');
  removeMember(party, target.id, 'kicked');
  res.status(204).end();
});

for (const [path, field, key] of [
  ['voice', 'hardMuted', 'hard_muted'],
  ['soundboard', 'soundboardMuted', 'muted'],
]) {
  router.put(`/v1/party/members/:player/${path}`, (req, res) => {
    const party = requireParty(req.user.id);
    requireLeader(party, req.user.id);
    const target = memberOf(party, req.params.player);
    party.members.get(target.id)[field] = req.body?.[key] === true;
    broadcastParty(party);
    res.status(204).end();
  });
}

router.post('/v1/party/invites', (req, res) => {
  limit(`plus-invite|${req.user.id}`, 40, 600_000);
  expireInvites();
  const target = player(req.body?.player);
  if (target.id === req.user.id) plusFail(400, 'self', 'Magadat nem hívhatod meg.');
  if (blockedEither(req.user.id, target.id)) plusFail(403, 'blocked', 'Ezt a játékost nem hívhatod meg.');
  if (!areFriends(req.user.id, target.id)) plusFail(403, 'not_friends', 'Csak a barátaidat hívhatod meg a partiba.');
  const party = partyOf(req.user.id) ?? createParty(req.user.id);
  if (party.leader !== req.user.id && party.settings.invite_policy !== 'members') {
    plusFail(403, 'not_leader', 'Ebben a partiban csak a vezető hívhat meg másokat.');
  }
  if (party.members.has(target.id)) plusFail(409, 'already_member', `${target.username} már a partiban van.`);
  if (party.members.size >= PARTY_SIZE) plusFail(409, 'party_full', `Egy partiban legfeljebb ${PARTY_SIZE} játékos lehet.`);
  for (const invite of invites.values()) {
    if (invite.partyId === party.id && invite.recipientId === target.id) return res.json(inviteJson(invite));
  }
  const t = now();
  const invite = {
    id: crypto.randomUUID(),
    partyId: party.id,
    senderId: req.user.id,
    recipientId: target.id,
    status: 'pending',
    createdAt: t,
    expiresAt: t + INVITE_MS,
  };
  invites.set(invite.id, invite);
  const json = inviteJson(invite);
  send(target.id, { type: 'PartyInviteReceived', invite: json });
  res.json(json);
});

router.get('/v1/party/invites/incoming', (req, res) => {
  expireInvites();
  res.json([...invites.values()].filter((i) => i.recipientId === req.user.id).map(inviteJson));
});

router.get('/v1/party/invites/outgoing', (req, res) => {
  expireInvites();
  res.json([...invites.values()].filter((i) => i.senderId === req.user.id).map(inviteJson));
});

function ownInvite(req, field) {
  expireInvites();
  const invite = invites.get(String(req.params.id));
  if (!invite || invite[field] !== req.user.id) plusFail(404, 'invite_not_found', 'Ez a meghívó már nem érvényes.');
  return invite;
}

router.post('/v1/party/invites/:id/accept', (req, res) => {
  const invite = ownInvite(req, 'recipientId');
  const party = parties.get(invite.partyId);
  if (!party) {
    invites.delete(invite.id);
    plusFail(404, 'invite_not_found', 'Ez a parti már megszűnt.');
  }
  const current = partyOf(req.user.id);
  if (current && current.id !== party.id) {
    if (req.body?.leave_current !== true) plusFail(409, 'already_in_party', 'Már partiban vagy; előbb lépj ki belőle.');
    removeMember(current, req.user.id, 'left');
  }
  if (!party.members.has(req.user.id)) {
    if (party.members.size >= PARTY_SIZE) plusFail(409, 'party_full', 'A parti megtelt.');
    join(party, req.user.id);
  }
  closeInvite(invite, 'accepted');
  broadcastParty(party, req.user.id);
  res.json(partyJson(party));
});

router.post('/v1/party/invites/:id/decline', (req, res) => {
  closeInvite(ownInvite(req, 'recipientId'), 'declined');
  res.status(204).end();
});

router.delete('/v1/party/invites/:id', (req, res) => {
  closeInvite(ownInvite(req, 'senderId'), 'cancelled');
  res.status(204).end();
});

// A hangcsevegés és a közös játék még nem érhető el
router.all(/^\/v1\/party\/(voice|sessions|join-requests)(\/.*)?$/, () => {
  plusFail(503, 'voice_unavailable', 'A hangcsevegés és a közös játék a Lunaryán még nem érhető el.');
});

router.use((_req, _res) => plusFail(404, 'not_found', 'Ez a funkció a Lunaryán még nem érhető el.'));

export default router;

// ── WebSocket ────────────────────────────────────────────────────

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 64 * 1024;
const PING_MS = 25_000;
const MAX_STATE = 4096;

function frame(opcode, payload) {
  const len = payload.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeUInt32BE(0, 2);
    head.writeUInt32BE(len, 6);
  }
  return Buffer.concat([head, payload]);
}

/** Egy keret a puffer elejéről; null, ha még nincs meg egészben. */
function parseFrame(buf) {
  if (buf.length < 2) return null;
  const fin = (buf[0] & 0x80) !== 0;
  const rsv = buf[0] & 0x70;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let off = 2;
  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2);
    off = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    if (buf.readUInt32BE(2) !== 0) return { error: 1009 };
    len = buf.readUInt32BE(6);
    off = 10;
  }
  if (rsv || !masked) return { error: 1002 };
  if (len > MAX_MESSAGE) return { error: 1009 };
  if (buf.length < off + 4 + len) return null;
  const mask = buf.subarray(off, off + 4);
  off += 4;
  const payload = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) payload[i] = buf[off + i] ^ mask[i & 3];
  return { fin, opcode, payload, size: off + len };
}

class Connection {
  constructor(socket, userId) {
    this.socket = socket;
    this.userId = userId;
    this.buf = Buffer.alloc(0);
    this.parts = null;
    this.partsLen = 0;
    this.closed = false;
    this.alive = true;
    socket.setNoDelay(true);
    socket.on('data', (chunk) => this.onData(chunk));
    socket.on('close', () => this.onClose());
    socket.on('error', () => socket.destroy());
  }

  send(packet) {
    if (this.closed) return;
    this.socket.write(frame(0x1, Buffer.from(JSON.stringify(packet), 'utf8')));
  }

  ping() {
    if (this.closed) return;
    if (!this.alive) {
      this.socket.destroy();
      return;
    }
    this.alive = false;
    this.socket.write(frame(0x9, Buffer.alloc(0)));
  }

  close(code = 1000) {
    if (this.closed) return;
    this.closed = true;
    const body = Buffer.alloc(2);
    body.writeUInt16BE(code, 0);
    this.socket.end(frame(0x8, body));
    setTimeout(() => this.socket.destroy(), 2000).unref();
  }

  onData(chunk) {
    this.alive = true;
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    while (!this.closed) {
      const f = parseFrame(this.buf);
      if (!f) return;
      if (f.error) return this.close(f.error);
      this.buf = this.buf.subarray(f.size);
      this.onFrame(f);
    }
  }

  onFrame({ fin, opcode, payload }) {
    if (opcode >= 0x8) {
      if (!fin || payload.length > 125) return this.close(1002);
      if (opcode === 0x8) return this.close(payload.length >= 2 ? payload.readUInt16BE(0) : 1000);
      if (opcode === 0x9) this.socket.write(frame(0xa, payload));
      return;
    }
    if (opcode === 0x0) {
      if (!this.parts) return this.close(1002);
    } else if (opcode === 0x1 || opcode === 0x2) {
      if (this.parts) return this.close(1002);
      this.parts = { opcode, chunks: [] };
      this.partsLen = 0;
    } else {
      return this.close(1002);
    }
    this.partsLen += payload.length;
    if (this.partsLen > MAX_MESSAGE) return this.close(1009);
    this.parts.chunks.push(payload);
    if (!fin) return;
    const { opcode: kind, chunks } = this.parts;
    this.parts = null;
    if (kind === 0x1) this.onMessage(Buffer.concat(chunks).toString('utf8'));
  }

  onMessage(text) {
    let packet;
    try {
      packet = JSON.parse(text);
    } catch {
      return;
    }
    if (packet?.type === 'SetPartyState') setPartyState(this.userId, packet.state);
  }

  onClose() {
    this.closed = true;
    const set = sockets.get(this.userId);
    if (!set) return;
    set.delete(this);
    if (set.size) return;
    sockets.delete(this.userId);
    lastConnected.set(this.userId, now());
    broadcastPresence(this.userId);
  }
}

function setPartyState(userId, state) {
  const party = partyOf(userId);
  if (!party || !state || typeof state !== 'object') return;
  if (JSON.stringify(state).length > MAX_STATE) return;
  party.members.get(userId).state = state;
  const packet = { type: 'PartyMemberStateChanged', party_id: party.id, player: uuidOf(userId), state };
  for (const id of party.members.keys()) if (id !== userId) send(id, packet);
}

function sessionUser(header) {
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token || token.length >= 200) return null;
  const s = q.get('SELECT * FROM sessions WHERE id = ?', sha256(token));
  if (!s || s.expires_at <= now()) return null;
  const u = byId(s.user_id);
  return u && !u.banned ? u : null;
}

/** A /api/plus/websocket kapcsolatok fogadása a HTTP-szerveren. */
export function attachPlusSockets(server) {
  server.on('upgrade', (req, socket) => {
    socket.on('error', () => socket.destroy());
    const path = String(req.url || '').split('?')[0];
    if (path !== '/api/plus/websocket') {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }
    const user = sessionUser(req.headers.authorization);
    if (!user) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      return;
    }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const conn = new Connection(socket, user.id);
    let set = sockets.get(user.id);
    const first = !set;
    if (!set) sockets.set(user.id, (set = new Set()));
    set.add(conn);
    if (first) broadcastPresence(user.id);
  });

  const timer = setInterval(() => {
    for (const set of sockets.values()) for (const conn of set) conn.ping();
    // a régóta gazdátlan partik és a lejárt meghívók takarítása
    const t = now();
    for (const party of [...parties.values()]) {
      const idle = [...party.members.keys()].every((id) => !connected(id) && t - (lastConnected.get(id) ?? party.createdAt) > PARTY_IDLE_MS);
      if (idle) disband(party, 'expired');
    }
    expireInvites();
  }, PING_MS);
  timer.unref();
  server.on('close', () => clearInterval(timer));
}

/** Teszteléshez: a memóriában tartott partik törlése. */
export function resetPlusState() {
  parties.clear();
  memberships.clear();
  invites.clear();
}

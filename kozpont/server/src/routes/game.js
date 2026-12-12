// A kliens (csatlakozás-igazolás, skinek) és a Minecraft-szerver pluginjai felé menő API.
import { Router } from 'express';
import { config } from '../config.js';
import { q, tx, now } from '../db.js';
import { liftExpiredBan, serverKey } from '../auth.js';
import { addCredits } from '../store.js';
import { heartbeat } from '../playtime.js';
import { audit, fail, int, limit, text, USERNAME_RE } from '../util.js';

export const gameRouter = Router();
export const serverRouter = Router();
export const profileRouter = Router();

const JOIN_TTL = 60_000;
const NONCE_RE = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * A kliens (a launcher tokenjével) igazolja, hogy ő csatlakozik: a proxy által küldött
 * egyszer használatos azonosítót (nonce) a fiókjához köti. A proxy ezután a
 * /server/has-joined végponton ellenőrzi.
 */
gameRouter.post('/join', (req, res) => {
  if (!req.user || req.session?.kind !== 'launcher') fail(401, 'Jelentkezz be a Lunarya launcherben.', { code: 'session' });
  if (req.user.banned) fail(403, 'A fiókod ki van tiltva.', { code: 'banned' });
  limit(`join|${req.user.id}`, 30, 60_000);
  const nonce = String(req.body?.nonce || '');
  if (!NONCE_RE.test(nonce)) fail(400, 'Érvénytelen csatlakozási azonosító.');
  q.run('DELETE FROM game_joins WHERE created_at < ?', now() - JOIN_TTL);
  q.run('INSERT OR REPLACE INTO game_joins (nonce, user_id, ip, created_at) VALUES (?, ?, ?, ?)', nonce, req.user.id, req.ip ?? null, now());
  res.json({ ok: true, username: req.user.username });
});

serverRouter.use(serverKey);

serverRouter.get('/has-joined', (req, res) => {
  const username = String(req.query.username || '');
  const nonce = String(req.query.nonce || '');
  if (!NONCE_RE.test(nonce) || !USERNAME_RE.test(username)) fail(400, 'Hiányzó adatok.');
  const result = tx(() => {
    const row = q.get('SELECT * FROM game_joins WHERE nonce = ?', nonce);
    if (!row || row.created_at < now() - JOIN_TTL) return null;
    q.run('DELETE FROM game_joins WHERE nonce = ?', nonce);
    return liftExpiredBan(q.get('SELECT * FROM users WHERE id = ?', row.user_id));
  });
  if (!result || result.username_lower !== username.toLowerCase()) {
    return res.status(404).json({ ok: false, error: 'A csatlakozás nincs igazolva.' });
  }
  if (result.banned) {
    const until = result.ban_expires_at ? ` (lejár: ${new Date(result.ban_expires_at).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' })})` : '';
    return res.status(403).json({ ok: false, banned: true, error: `${result.ban_reason || 'Ki vagy tiltva a szerverről.'}${until}` });
  }
  q.run('UPDATE users SET last_join_at = ? WHERE id = ?', now(), result.id);
  const rank = result.rank && (!result.rank_expires_at || result.rank_expires_at > now()) ? result.rank : null;
  res.json({ ok: true, uuid: result.uuid, username: result.username, role: result.role, rank });
});

/** A szerveren kiosztandó parancsok (vásárlások). A lekért tételeket a szerver lefoglalja. */
serverRouter.get('/deliveries', (req, res) => {
  const server = req.serverName;
  const online = String(req.query.online || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => USERNAME_RE.test(s))
    .slice(0, 500);
  // a fent lévő játékosok listájából számoljuk a játékidőt és az online állapotot
  heartbeat(server, online);
  const claimed = tx(() => {
    // beragadt (10 percnél régebben lefoglalt, nem visszaigazolt) tételek újra sorra kerülnek
    q.run("UPDATE deliveries SET status = 'pending' WHERE status = 'claimed' AND delivered_at < ? AND attempts < 3", now() - 600_000);
    const marks = online.map(() => '?').join(',');
    const rows = q.all(
      `SELECT * FROM deliveries WHERE status = 'pending' AND (server = '*' OR server = ?)
       AND (require_online = 0${online.length ? ` OR lower(username) IN (${marks})` : ''}) ORDER BY id LIMIT 50`,
      server,
      ...online,
    );
    for (const r of rows) {
      q.run("UPDATE deliveries SET status = 'claimed', delivered_by = ?, attempts = attempts + 1, delivered_at = ? WHERE id = ?", server, now(), r.id);
    }
    return rows;
  });
  res.json({
    deliveries: claimed.map((d) => ({ id: d.id, username: d.username, command: d.command, requireOnline: Boolean(d.require_online) })),
  });
});

serverRouter.post('/deliveries/ack', (req, res) => {
  const ids = (list) => (Array.isArray(list) ? list.map(Number).filter(Number.isInteger).slice(0, 200) : []);
  tx(() => {
    for (const id of ids(req.body?.done)) {
      q.run("UPDATE deliveries SET status = 'done', delivered_at = ? WHERE id = ? AND status = 'claimed'", now(), id);
    }
    for (const id of ids(req.body?.failed)) {
      q.run(
        "UPDATE deliveries SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'pending' END WHERE id = ? AND status = 'claimed'",
        id,
      );
    }
  });
  res.json({ ok: true });
});

serverRouter.get('/user/:username', (req, res) => {
  const u = liftExpiredBan(q.get('SELECT * FROM users WHERE username_lower = ?', String(req.params.username).toLowerCase()));
  if (!u) return res.status(404).json({ ok: false });
  res.json({ ok: true, uuid: u.uuid, username: u.username, banned: Boolean(u.banned), rank: u.rank, role: u.role });
});

// ── Kreditek a szerverről (a pluginok /kredit parancsa és helyőrzője) ──
// A játékosnak nem kell fent lennie: a Központ név alapján kezeli a fiókot.

const CREDIT_MAX = 10_000_000;
const CREDIT_ACTIONS = { give: 'Jóváírás', take: 'Levonás', set: 'Egyenleg beállítása' };

function nameList(raw, max) {
  return [
    ...new Set(
      String(raw || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => USERNAME_RE.test(s)),
    ),
  ].slice(0, max);
}

/** Egyenlegek név szerint: ?names=a,b,c (a nem létező nevek kimaradnak). */
serverRouter.get('/credits', (req, res) => {
  const names = nameList(req.query.names, 200);
  if (!names.length) return res.json({ balances: [] });
  const rows = q.all(`SELECT username, credits FROM users WHERE username_lower IN (${names.map(() => '?').join(',')})`, ...names);
  res.json({ balances: rows.map((r) => ({ username: r.username, credits: r.credits })) });
});

/** A legtöbb kredittel rendelkező (nem kitiltott) játékosok. */
serverRouter.get('/credits/top', (req, res) => {
  const n = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 50);
  const rows = q.all(
    'SELECT username, credits FROM users WHERE banned = 0 AND credits > 0 ORDER BY credits DESC, username_lower LIMIT ?',
    n,
  );
  res.json({ top: rows.map((r) => ({ username: r.username, credits: r.credits })) });
});

/**
 * Kredit jóváírása, levonása vagy beállítása.
 * Törzs: { username, action: give|take|set, amount, reason?, actor? }
 * A változás a játékos kredittörténetében is megjelenik (melyik szerveren, ki végezte – ez utóbbi csak felirat).
 */
serverRouter.post('/credits', (req, res) => {
  const username = String(req.body?.username || '').trim();
  if (!USERNAME_RE.test(username)) fail(400, 'Érvénytelen játékosnév.');
  const action = String(req.body?.action || '');
  if (!CREDIT_ACTIONS[action]) fail(400, 'Ismeretlen művelet (give, take, set).');
  const amount = int(req.body?.amount, { min: action === 'set' ? 0 : 1, max: CREDIT_MAX, name: 'Az összeg' });
  const note = req.body?.reason ? text(req.body.reason, { max: 100, name: 'Az indok' }) : '';
  // Csak felirat a kredittörténetben (pl. „konzol”): a szervertől jövő nevet nem kötjük fiókhoz,
  // különben egy „konzol” nevű játékos nevén jelennének meg a konzolos módosítások.
  const actorName = String(req.body?.actor || '').replace(/[^\p{L}\p{N}_ .-]/gu, '').trim().slice(0, 32) || 'konzol';

  const result = tx(() => {
    const u = q.get('SELECT id, username, credits FROM users WHERE username_lower = ?', username.toLowerCase());
    if (!u) fail(404, `Nincs ilyen Lunarya-fiók: ${username}`);
    const change = action === 'give' ? amount : action === 'take' ? -amount : amount - u.credits;
    if (action === 'take' && u.credits < amount) {
      fail(402, `${u.username} egyenlege csak ${u.credits} kredit.`, { code: 'credits', credits: u.credits });
    }
    if (u.credits + change > CREDIT_MAX) fail(400, `Az egyenleg legfeljebb ${CREDIT_MAX} kredit lehet.`);
    if (change === 0) return { u, change, credits: u.credits };
    const reason = `${CREDIT_ACTIONS[action]} a szerveren (${req.serverName}, ${actorName})${note ? `: ${note}` : ''}`;
    const credits = addCredits(u.id, change, reason.slice(0, 200), { ref: `server:${req.serverName}` });
    return { u, change, credits };
  });
  if (result.change !== 0) {
    audit(req, 'server.credits', result.u.id, { action, amount, change: result.change, server: req.serverName, actor: actorName, note });
  }
  res.json({ ok: true, username: result.u.username, credits: result.credits, change: result.change });
});

// ── Nyilvános profilok (a kliens ezekből rajzolja a skineket és köpenyeket) ──

function profile(u) {
  const cape = u.cape_id ? q.get('SELECT texture_hash FROM cosmetics WHERE id = ?', u.cape_id) : null;
  return {
    username: u.username,
    uuid: u.uuid,
    skin: u.skin_hash ? { url: `${config.publicUrl}/textures/skins/${u.skin_hash}.png`, model: u.skin_model } : null,
    cape: cape?.texture_hash ? { url: `${config.publicUrl}/textures/capes/${cape.texture_hash}.png` } : null,
    rank: u.rank && (!u.rank_expires_at || u.rank_expires_at > now()) ? u.rank : null,
  };
}

profileRouter.get('/profiles', (req, res) => {
  const names = String(req.query.names || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => USERNAME_RE.test(s))
    .slice(0, 100);
  if (!names.length) return res.json({ profiles: [] });
  const rows = q.all(`SELECT * FROM users WHERE username_lower IN (${names.map(() => '?').join(',')})`, ...names);
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ profiles: rows.map(profile) });
});

/** Játékos profilja név vagy UUID alapján (a launcher a UUID-dal kéri a skint). */
profileRouter.get('/profile/:username', (req, res) => {
  const ref = String(req.params.username).trim();
  const hex = ref.replaceAll('-', '').toLowerCase();
  const u = /^[0-9a-f]{32}$/.test(hex)
    ? q.get('SELECT * FROM users WHERE uuid = ?', `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`)
    : q.get('SELECT * FROM users WHERE username_lower = ?', ref.toLowerCase());
  if (!u) fail(404, 'Nincs ilyen játékos.');
  res.set('Cache-Control', 'public, max-age=60');
  res.json(profile(u));
});

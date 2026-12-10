// Hírek, a szerver állapota és a launcher frissítései.
import net from 'node:net';
import { Router } from 'express';
import { config } from '../config.js';
import { q } from '../db.js';

export const newsRouter = Router();
export const statusRouter = Router();
export const launcherRouter = Router();
export const siteRouter = Router();

siteRouter.get('/', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    downloadUrl: config.site.downloadUrl,
    discordUrl: config.site.discordUrl,
    server: { host: config.minecraft.host, port: config.minecraft.port },
    tebex: Boolean(config.tebex.publicToken),
    emailVerification: config.requireEmailVerification,
    centerUrl: config.publicUrl,
    websiteUrl: config.websiteUrl || null,
    registered: q.get('SELECT COUNT(*) AS n FROM users').n,
  });
});

export function newsView(n) {
  return { id: n.id, title: n.title, body: n.body, tag: n.tag, pinned: Boolean(n.pinned), author: n.author ?? null, publishedAt: n.published_at };
}

newsRouter.get('/', (req, res) => {
  const max = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  const rows = q.all(
    'SELECT n.*, u.username AS author FROM news n LEFT JOIN users u ON u.id = n.author_id WHERE n.published_at <= ? ORDER BY n.pinned DESC, n.published_at DESC LIMIT ?',
    Date.now(),
    max,
  );
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ news: rows.map(newsView) });
});

newsRouter.get('/:id', (req, res) => {
  const row = q.get(
    'SELECT n.*, u.username AS author FROM news n LEFT JOIN users u ON u.id = n.author_id WHERE n.id = ? AND n.published_at <= ?',
    Number(req.params.id) || 0,
    Date.now(),
  );
  if (!row) return res.status(404).json({ error: 'Nincs ilyen hír.' });
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ news: newsView(row) });
});

// ── A Minecraft-szerver állapota (Server List Ping), 30 mp-ig gyorsítótárazva ──

let statusCache = { at: 0, value: null };

function varint(n) {
  const out = [];
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return Buffer.from(out);
}

function packet(id, payload) {
  const body = Buffer.concat([varint(id), payload]);
  return Buffer.concat([varint(body.length), body]);
}

function readVarint(buf, offset) {
  let value = 0;
  let shift = 0;
  for (let i = offset; i < buf.length && i < offset + 5; i++) {
    value |= (buf[i] & 0x7f) << shift;
    shift += 7;
    if (!(buf[i] & 0x80)) return [value, i + 1];
  }
  return null;
}

export function pingServer(host, port, timeout = 3000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const sock = net.connect({ host, port });
    let data = Buffer.alloc(0);
    const done = (v) => {
      sock.destroy();
      resolve(v);
    };
    sock.setTimeout(timeout, () => done({ online: false }));
    sock.on('error', () => done({ online: false }));
    sock.on('connect', () => {
      const hostBuf = Buffer.from(host, 'utf8');
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(port);
      sock.write(packet(0, Buffer.concat([varint(767), varint(hostBuf.length), hostBuf, portBuf, varint(1)])));
      sock.write(packet(0, Buffer.alloc(0)));
    });
    sock.on('data', (chunk) => {
      data = Buffer.concat([data, chunk]);
      const len = readVarint(data, 0);
      if (!len || data.length < len[1] + len[0]) return;
      const id = readVarint(data, len[1]);
      const strLen = id && readVarint(data, id[1]);
      if (!strLen) return done({ online: false });
      try {
        const json = JSON.parse(data.toString('utf8', strLen[1], strLen[1] + strLen[0]));
        done({
          online: true,
          players: json.players?.online ?? 0,
          max: json.players?.max ?? 0,
          version: json.version?.name ?? null,
          latency: Date.now() - started,
        });
      } catch {
        done({ online: false });
      }
    });
  });
}

statusRouter.get('/', async (_req, res) => {
  if (!statusCache.value || Date.now() - statusCache.at > 30_000) {
    statusCache = { at: Date.now(), value: await pingServer(config.minecraft.host, config.minecraft.port) };
  }
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ address: config.minecraft.host, ...statusCache.value });
});

// ── Launcher-frissítés ───────────────────────────────────────────────

let githubCache = { at: 0, value: null };

/** A legfrissebb launcher a GitHub-kiadások közül (ha a Központban nincs feltöltve). */
async function latestFromGithub() {
  if (!config.launcher.githubRepo) return null;
  if (Date.now() - githubCache.at < 600_000) return githubCache.value;
  githubCache.at = Date.now();
  try {
    const r = await fetch(`https://api.github.com/repos/${config.launcher.githubRepo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Lunarya-Kozpont' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return githubCache.value;
    const rel = await r.json();
    const exe = rel.assets?.find((a) => a.name === config.launcher.asset);
    const sumAsset = rel.assets?.find((a) => a.name === `${config.launcher.asset}.sha256`);
    let sha256 = /sha256:\s*([0-9a-f]{64})/i.exec(rel.body || '')?.[1] ?? null;
    if (!sha256 && sumAsset) {
      const s = await fetch(sumAsset.browser_download_url, { signal: AbortSignal.timeout(8000) });
      sha256 = /([0-9a-f]{64})/i.exec(await s.text())?.[1] ?? null;
    }
    if (!exe || !sha256) return githubCache.value;
    githubCache.value = {
      version: String(rel.tag_name || '').replace(/^v/, ''),
      url: exe.browser_download_url,
      sha256: sha256.toLowerCase(),
      notes: rel.body || '',
      mandatory: /\[kötelező\]|\[mandatory\]/i.test(rel.body || ''),
      publishedAt: Date.parse(rel.published_at) || null,
    };
  } catch {
    // marad a korábbi érték
  }
  return githubCache.value;
}

launcherRouter.get('/latest', async (_req, res) => {
  const row = q.get('SELECT * FROM launcher_releases ORDER BY created_at DESC LIMIT 1');
  const latest = row
    ? { version: row.version, url: row.url, sha256: row.sha256, notes: row.notes, mandatory: Boolean(row.mandatory), publishedAt: row.created_at }
    : await latestFromGithub();
  res.set('Cache-Control', 'public, max-age=120');
  res.json({ latest: latest ?? null });
});

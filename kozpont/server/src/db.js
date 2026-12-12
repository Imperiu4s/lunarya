// SQLite-adatbázis (a Node beépített node:sqlite modulja, nincs natív függőség).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

const MIGRATIONS = [
  // 1: alapséma
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL,
    username_lower TEXT NOT NULL UNIQUE,
    uuid TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    email_lower TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0,
    role TEXT NOT NULL DEFAULT 'user',
    credits INTEGER NOT NULL DEFAULT 0,
    rank TEXT,
    rank_expires_at INTEGER,
    skin_hash TEXT,
    skin_model TEXT NOT NULL DEFAULT 'classic',
    cape_id TEXT,
    banned INTEGER NOT NULL DEFAULT 0,
    ban_reason TEXT,
    renamed_at INTEGER,
    created_at INTEGER NOT NULL,
    last_login_at INTEGER,
    last_join_at INTEGER
  );

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    device TEXT,
    ip TEXT,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE email_tokens (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    new_email TEXT,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  );

  CREATE TABLE game_joins (
    nonce TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ip TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE credit_transactions (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref TEXT,
    actor_id INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX credit_tx_user ON credit_transactions(user_id, created_at);

  CREATE TABLE cosmetics (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL DEFAULT 'cape',
    name TEXT NOT NULL,
    texture_hash TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE user_cosmetics (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
    source TEXT,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, cosmetic_id)
  );

  CREATE TABLE products (
    id INTEGER PRIMARY KEY,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL,
    image TEXT,
    data TEXT NOT NULL DEFAULT '{}',
    active INTEGER NOT NULL DEFAULT 1,
    featured INTEGER NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE orders (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    price INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    note TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX orders_user ON orders(user_id, created_at);

  CREATE TABLE deliveries (
    id INTEGER PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username TEXT NOT NULL,
    order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    server TEXT NOT NULL DEFAULT '*',
    command TEXT NOT NULL,
    require_online INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    delivered_by TEXT,
    created_at INTEGER NOT NULL,
    delivered_at INTEGER
  );
  CREATE INDEX deliveries_pending ON deliveries(status, server);

  CREATE TABLE tebex_payments (
    transaction_id TEXT PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username TEXT,
    credits INTEGER NOT NULL,
    price TEXT,
    currency TEXT,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE tickets (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    closed_at INTEGER
  );
  CREATE INDEX tickets_user ON tickets(user_id, updated_at);
  CREATE INDEX tickets_status ON tickets(status, updated_at);

  CREATE TABLE ticket_messages (
    id INTEGER PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    staff INTEGER NOT NULL DEFAULT 0,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX ticket_messages_ticket ON ticket_messages(ticket_id, created_at);

  CREATE TABLE news (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    tag TEXT,
    pinned INTEGER NOT NULL DEFAULT 0,
    author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    published_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE launcher_releases (
    version TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    mandatory INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target TEXT,
    data TEXT,
    ip TEXT,
    created_at INTEGER NOT NULL
  );
  `,
  // 2: közösség, biztonság, akciók és a bővített adminfelület
  `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_by INTEGER,
    updated_at INTEGER NOT NULL
  );

  ALTER TABLE users ADD COLUMN permissions TEXT;
  ALTER TABLE users ADD COLUMN ban_expires_at INTEGER;
  ALTER TABLE users ADD COLUMN discount INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN discount_expires_at INTEGER;
  ALTER TABLE users ADD COLUMN totp_secret TEXT;
  ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN recovery_codes TEXT;
  ALTER TABLE users ADD COLUMN newsletter INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN creator_code TEXT;
  ALTER TABLE users ADD COLUMN last_seen_at INTEGER;
  ALTER TABLE users ADD COLUMN last_server TEXT;
  ALTER TABLE users ADD COLUMN casino_spins INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN casino_days INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN casino_last_day TEXT;
  ALTER TABLE users ADD COLUMN casino_pity INTEGER NOT NULL DEFAULT 0;

  CREATE TABLE playtime (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    seconds INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day)
  );
  CREATE INDEX playtime_day ON playtime(day);

  CREATE TABLE friends (
    from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (from_id, to_id)
  );
  CREATE INDEX friends_to ON friends(to_id);

  CREATE TABLE badges (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#8b7bff',
    icon TEXT NOT NULL DEFAULT 'award',
    description TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE user_badges (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, badge_id)
  );

  CREATE TABLE coupons (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'coupon',
    code TEXT NOT NULL,
    code_upper TEXT NOT NULL UNIQUE,
    creator TEXT,
    rewards TEXT NOT NULL DEFAULT '[]',
    max_uses INTEGER,
    uses INTEGER NOT NULL DEFAULT 0,
    required_rank TEXT,
    starts_at INTEGER,
    ends_at INTEGER,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE coupon_uses (
    coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (coupon_id, user_id)
  );

  CREATE TABLE discounts (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    percent INTEGER NOT NULL,
    scope TEXT NOT NULL DEFAULT 'all',
    target TEXT,
    audience TEXT,
    ends_at INTEGER,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE market_listings (
    id INTEGER PRIMARY KEY,
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
    price INTEGER NOT NULL,
    target_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    message TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    buyer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    closed_at INTEGER
  );
  CREATE INDEX market_status ON market_listings(status, created_at);

  CREATE TABLE casino_spins (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    prize_id TEXT,
    prize_name TEXT NOT NULL,
    tier TEXT NOT NULL,
    paid INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX casino_spins_user ON casino_spins(user_id, created_at);

  CREATE TABLE skin_library (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'skin',
    name TEXT NOT NULL,
    texture_hash TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT 'classic',
    author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    author_name TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE skin_submissions (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    texture_hash TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT 'classic',
    status TEXT NOT NULL DEFAULT 'pending',
    reason TEXT,
    reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER
  );

  CREATE TABLE banned_textures (
    hash TEXT PRIMARY KEY,
    actor_id INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE name_rules (
    id INTEGER PRIMARY KEY,
    pattern TEXT NOT NULL,
    match_type TEXT NOT NULL DEFAULT 'contains',
    kind TEXT NOT NULL DEFAULT 'block',
    note TEXT,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE staff_tasks (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'task',
    server TEXT,
    category TEXT,
    urgency INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    closed_at INTEGER
  );

  CREATE TABLE app_rounds (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    questions TEXT NOT NULL DEFAULT '[]',
    open INTEGER NOT NULL DEFAULT 1,
    ends_at INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE app_slots (
    id INTEGER PRIMARY KEY,
    round_id INTEGER NOT NULL REFERENCES app_rounds(id) ON DELETE CASCADE,
    starts_at INTEGER NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE applications (
    id INTEGER PRIMARY KEY,
    round_id INTEGER NOT NULL REFERENCES app_rounds(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    answers TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    note TEXT,
    slot_id INTEGER REFERENCES app_slots(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (round_id, user_id)
  );

  CREATE TABLE page_views (
    day TEXT NOT NULL,
    path TEXT NOT NULL,
    device TEXT NOT NULL,
    referrer TEXT NOT NULL DEFAULT '',
    views INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, path, device, referrer)
  );

  CREATE TABLE daily_visitors (
    day TEXT PRIMARY KEY,
    visitors INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE visit_hashes (
    day TEXT NOT NULL,
    hash TEXT NOT NULL,
    PRIMARY KEY (day, hash)
  );
  `,
  // 3: creator kód vásárláskor – a támogatások creatoronként
  `
  ALTER TABLE coupons ADD COLUMN percent INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE creator_support (
    id INTEGER PRIMARY KEY,
    coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    kind TEXT NOT NULL,
    ref TEXT NOT NULL,
    item TEXT,
    credits INTEGER NOT NULL DEFAULT 0,
    amount REAL,
    currency TEXT,
    reversed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX creator_support_coupon ON creator_support(coupon_id, created_at);
  CREATE INDEX creator_support_ref ON creator_support(ref);
  `,
  // 4: a kliens barátlistájának tiltásai és a játékbeli állapot (online / láthatatlan)
  `
  CREATE TABLE blocks (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, blocked_id)
  );
  CREATE INDEX blocks_blocked ON blocks(blocked_id);
  ALTER TABLE users ADD COLUMN appear_offline INTEGER NOT NULL DEFAULT 0;
  `,
  // 5: csevegés a kliensben – privát üzenetek, csoportok és a parti csevegője
  `
  CREATE TABLE chat_groups (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    name TEXT,
    owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    dm_key TEXT UNIQUE,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE chat_members (
    group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at INTEGER NOT NULL,
    last_read_id INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (group_id, user_id)
  );
  CREATE INDEX chat_members_user ON chat_members(user_id);
  CREATE TABLE chat_messages (
    id INTEGER PRIMARY KEY,
    group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
    sender_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    content TEXT NOT NULL,
    idempotency_key TEXT,
    created_at INTEGER NOT NULL,
    edited_at INTEGER
  );
  CREATE INDEX chat_messages_group ON chat_messages(group_id, id);
  CREATE UNIQUE INDEX chat_messages_idem ON chat_messages(sender_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
  `,
];

let db;
const cache = new Map();
/** Más modulok gyorsítótárai, amelyeket az adatbázis megnyitásakor üríteni kell. */
export const onOpen = [];

export function openDb(file = path.join(config.dataDir, 'kozpont.db')) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  cache.clear();
  for (const fn of onOpen) fn();
  return db;
}

export function closeDb() {
  cache.clear();
  db?.close();
  db = undefined;
}

function stmt(sql) {
  let s = cache.get(sql);
  if (!s) {
    s = db.prepare(sql);
    cache.set(sql, s);
  }
  return s;
}

export const q = {
  get: (sql, ...p) => stmt(sql).get(...p),
  all: (sql, ...p) => stmt(sql).all(...p),
  run: (sql, ...p) => stmt(sql).run(...p),
};

let depth = 0;
/** Tranzakció: hibánál minden visszagörgetődik. Egymásba ágyazva a külső számít. */
export function tx(fn) {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    depth--;
  }
}

export const now = () => Date.now();

// Kezelőparancsok – a parancssorból (npm run cli -- …) és a futó szerver konzoljáról
// (pl. a Pterodactyl-panel „Console” fülén) is kiadhatók.
import { q, now } from './db.js';
import { addCredits } from './store.js';
import { randomToken } from './util.js';

export const HELP = [
  'Parancsok:',
  '  admin <játékos>              adminná teszi',
  '  support <játékos>            supporttá teszi (felhasználók és ticketek)',
  '  user <játékos>               visszaállítja sima játékossá',
  '  credits <játékos> <összeg>   kredit jóváírása (negatív: levonás)',
  '  server-key                   új szerverkulcs a pluginokhoz',
  '  seed                         mintatermékek és -hír (üres boltba)',
  '  stats                        fiókok, ticketek és termékek száma',
].join('\n');

function user(name) {
  const u = q.get('SELECT * FROM users WHERE username_lower = ?', String(name || '').toLowerCase());
  if (!u) throw new Error(`Nincs ilyen játékos: ${name || '(üres)'}`);
  return u;
}

function seed() {
  if (q.get('SELECT 1 FROM products')) return 'A boltban már vannak termékek, nem hozok létre mintákat.';
  const t = now();
  const add = (category, name, description, price, data, featured = 0) =>
    q.run(
      'INSERT INTO products (category, name, description, price, data, featured, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      category,
      name,
      description,
      price,
      JSON.stringify(data),
      featured,
      t,
    );
  add('rank', 'VIP rang (30 nap)', 'Színes név, /kit vip, 2 extra otthon és elsőbbség teltháznál.', 1500,
    { rank: 'VIP', days: 30, commands: ['lp user {username} parent addtemp vip 30d'] }, 1);
  add('rank', 'MVP rang (30 nap)', 'Minden VIP előny, plusz /fly a lobbyban és havi MVP-láda.', 3000,
    { rank: 'MVP', days: 30, commands: ['lp user {username} parent addtemp mvp 30d'] });
  add('command', 'Kezdőcsomag', 'Vas felszerelés, 32 kenyér és 1000 játékpénz.', 500,
    { commands: ['give {username} iron_sword 1', 'give {username} bread 32', 'eco give {username} 1000'], requireOnline: true });
  add('service', 'Névváltás', 'Új játékosnév – a tárgyaid, rangod és telkeid megmaradnak.', 2000, { service: 'rename' });
  add('service', 'Kitiltás feloldása', 'Egyszeri feloldás (súlyos csalásnál nem érvényes).', 4000, { commands: ['unban {username}'] });
  if (!q.get('SELECT 1 FROM news')) {
    q.run('INSERT INTO news (title, body, tag, pinned, published_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)',
      'Megnyílt a Lunarya Központ!',
      'Mostantól itt regisztrálhatsz, tölthetsz fel kreditet, állíthatsz be skint és kérhetsz segítséget ticketben. A szerverre csak a Lunarya klienssel lehet fellépni.',
      'Újdonság', t, t);
  }
  return 'Mintatermékek és -hír létrehozva.';
}

/** Egy parancs végrehajtása; a kimenet szöveg, hiba esetén Error-t dob. */
export function runCommand(cmd, args = []) {
  switch (String(cmd || '').toLowerCase()) {
    case 'admin':
    case 'support':
    case 'user': {
      const u = user(args[0]);
      q.run('UPDATE users SET role = ? WHERE id = ?', cmd.toLowerCase(), u.id);
      return `${u.username} szerepe mostantól: ${cmd.toLowerCase()}`;
    }
    case 'credits': {
      const u = user(args[0]);
      const amount = Number(args[1]);
      if (!Number.isInteger(amount)) throw new Error('Az összeg egész szám legyen.');
      const balance = addCredits(u.id, amount, args.slice(2).join(' ') || 'Kézi jóváírás', { allowNegative: true });
      return `${u.username} egyenlege: ${balance} kredit`;
    }
    case 'server-key':
      return `Új szerverkulcs – írd a .env SERVER_API_KEYS sorába és a pluginok config fájljába, majd indítsd újra:\n${randomToken(32)}`;
    case 'seed':
      return seed();
    case 'stats': {
      const n = (sql) => q.get(sql).n;
      return [
        `Fiókok: ${n('SELECT COUNT(*) AS n FROM users')}`,
        `Nyitott ticketek: ${n("SELECT COUNT(*) AS n FROM tickets WHERE status != 'closed'")}`,
        `Aktív termékek: ${n('SELECT COUNT(*) AS n FROM products WHERE active = 1')}`,
      ].join('\n');
    }
    case '':
    case 'help':
    case 'sugo':
    case 'súgó':
      return HELP;
    default:
      throw new Error(`Ismeretlen parancs: ${cmd}. Írd be: help`);
  }
}

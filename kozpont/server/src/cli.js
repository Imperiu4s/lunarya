// Parancssori segéd a szerverhez:
//   npm run cli -- admin <játékosnév>          adminná teszi
//   npm run cli -- support <játékosnév>        supporttá teszi
//   npm run cli -- credits <játékosnév> <kredit> [indok]
//   npm run cli -- server-key                  új szerverkulcsot generál
//   npm run cli -- seed                        mintatermékeket és -hírt hoz létre (üres boltba)
import { openDb, q, now } from './db.js';
import { addCredits } from './store.js';
import { randomToken } from './util.js';

const [cmd, ...args] = process.argv.slice(2);
openDb();

function user(name) {
  const u = q.get('SELECT * FROM users WHERE username_lower = ?', String(name || '').toLowerCase());
  if (!u) {
    console.error(`Nincs ilyen játékos: ${name}`);
    process.exit(1);
  }
  return u;
}

switch (cmd) {
  case 'admin':
  case 'support':
  case 'user': {
    const u = user(args[0]);
    q.run('UPDATE users SET role = ? WHERE id = ?', cmd, u.id);
    console.log(`${u.username} szerepe mostantól: ${cmd}`);
    break;
  }
  case 'credits': {
    const u = user(args[0]);
    const amount = Number(args[1]);
    if (!Number.isInteger(amount)) {
      console.error('Az összeg egész szám legyen.');
      process.exit(1);
    }
    const balance = addCredits(u.id, amount, args.slice(2).join(' ') || 'Kézi jóváírás', { allowNegative: true });
    console.log(`${u.username} egyenlege: ${balance} kredit`);
    break;
  }
  case 'server-key':
    console.log(`Új szerverkulcs (írd a .env SERVER_API_KEYS sorába és a pluginok config fájljába):\n${randomToken(32)}`);
    break;
  case 'seed': {
    if (q.get('SELECT 1 FROM products')) {
      console.log('A boltban már vannak termékek, nem hozok létre mintákat.');
      break;
    }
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
    q.run('INSERT INTO news (title, body, tag, pinned, published_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)',
      'Megnyílt a Lunarya Központ!',
      'Mostantól itt regisztrálhatsz, tölthetsz fel kreditet, állíthatsz be skint és kérhetsz segítséget ticketben. A szerverre csak a Lunarya klienssel lehet fellépni.',
      'Újdonság', t, t);
    console.log('Mintatermékek és -hír létrehozva.');
    break;
  }
  default:
    console.log('Használat: npm run cli -- <admin|support|user|credits|server-key|seed> ...');
}

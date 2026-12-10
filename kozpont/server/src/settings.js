// Az adminfelületről állítható beállítások (kulcs → JSON), alapértékekkel.
import { onOpen, q, now } from './db.js';
import { parseJson } from './util.js';

export const DEFAULTS = {
  // Vásárlások leállítása: a bolt, a feltöltés, az átutalás, a piac és a casino pörgetésvásárlás is áll.
  shopLock: { locked: false, message: 'A vásárlás most karbantartás miatt szünetel. Hamarosan újra elérhető.' },
  // Kreditátutalás játékosok között
  transfer: { enabled: true, feePercent: 10, min: 10 },
  // Piac és csere: ennyi százalék adó vonódik le az eladó bevételéből
  market: { enabled: true, feePercent: 10, offerDays: 7 },
  // Casino: ennyi aktív nap (legalább minMinutes perc játék egy napon) után jár egy ingyenes pörgetés
  casino: {
    enabled: true,
    requiredDays: 5,
    minMinutes: 5,
    spinPrice: 0,
    pityLimit: 10,
    prizes: [
      { id: 'none', name: 'Most nem nyertél', tier: 'none', kind: 'none', weight: 400 },
      { id: 'cr_25', name: '25 kredit', tier: 'common', kind: 'credits', amount: 25, weight: 220 },
      { id: 'cr_50', name: '50 kredit', tier: 'common', kind: 'credits', amount: 50, weight: 140 },
      { id: 'cr_100', name: '100 kredit', tier: 'uncommon', kind: 'credits', amount: 100, weight: 70 },
      { id: 'spin', name: '+1 ingyenes pörgetés', tier: 'uncommon', kind: 'spins', amount: 1, weight: 45 },
      { id: 'cr_250', name: '250 kredit', tier: 'rare', kind: 'credits', amount: 250, weight: 18 },
      { id: 'cr_500', name: '500 kredit', tier: 'epic', kind: 'credits', amount: 500, weight: 6 },
      { id: 'jackpot', name: 'JACKPOT – 1000 kredit', tier: 'legendary', kind: 'credits', amount: 1000, weight: 1 },
    ],
  },
  // Kitiltáscsökkentés: ennyi kreditért felére csökken az ideiglenes kitiltás hátralévő ideje
  sanction: { enabled: true, price: 1500 },
  // Csapat statisztika: ennyi lezárt ticket / válasz / kitiltás ér 1 pontot (0 = nem jár érte pont)
  staffPoints: { perClosedTicket: 1, perReply: 5, perBan: 1 },
  // Rangok előnyei a Rangok oldal összehasonlító táblázatához
  rankPerks: { servers: ['Általános'], ranks: {} },
  // A support szerep alapjogai (az admin mindenhez hozzáfér)
  rolePerms: { support: ['users', 'tickets', 'tasks'] },
  // Bekapcsolt szezonális témák
  themes: { enabled: [], test: [] },
  // Teendők tábla: szerverek és kategóriák
  tasks: { servers: ['Lobby', 'Survival', 'Proxy', 'Központ', 'Kliens'], categories: ['Hiba', 'Fejlesztés', 'Szabályzat', 'Esemény', 'Egyéb'] },
};

/** Ünnepi témák a Központhoz (a téma neve → felirat). A témaválasztóban 2 hétig „Új” jelölést kapnak. */
export const SEASONAL_THEMES = {
  winter: 'Tél (havazás)',
  christmas: 'Karácsony',
  newyear: 'Szilveszter',
  valentine: 'Valentin-nap',
  spring: 'Tavasz',
  summer: 'Nyár',
  halloween: 'Halloween',
  autumn: 'Ősz',
};

const cache = new Map();

export function getSetting(key) {
  if (cache.has(key)) return cache.get(key);
  const row = q.get('SELECT value FROM settings WHERE key = ?', key);
  const def = DEFAULTS[key] ?? {};
  const value = row ? { ...structuredClone(def), ...parseJson(row.value, {}) } : structuredClone(def);
  cache.set(key, value);
  return value;
}

export function setSetting(key, value, actorId = null) {
  q.run(
    `INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    key,
    JSON.stringify(value),
    actorId,
    now(),
  );
  cache.delete(key);
  return getSetting(key);
}

export function settingMeta(key) {
  const row = q.get('SELECT s.updated_at, u.username FROM settings s LEFT JOIN users u ON u.id = s.updated_by WHERE s.key = ?', key);
  return row ? { updatedAt: row.updated_at, updatedBy: row.username } : null;
}

// az adatbázis cseréjekor (tesztek) a gyorsítótár is ürül
onOpen.push(() => cache.clear());

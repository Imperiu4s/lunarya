// Jogosultságok: az admin mindenhez hozzáfér; a support a szerepe alapjogait kapja (Jogok oldal,
// „Szerep szerint”), és bárkinek adhatók egyedi jogok is („Játékos szerint”). A tényleges jog a kettő összege.
import { getSetting } from './settings.js';
import { fail, parseJson } from './util.js';

export const PERMISSIONS = {
  users: 'Felhasználók megtekintése és kitiltása',
  'users.manage': 'Felhasználók kezelése (kredit, kiosztás, kedvezmény, jelvény, 2FA, skin)',
  tickets: 'Ticketek kezelése',
  tasks: 'Teendők tábla',
  logs: 'Naplók (vásárlás- és adminnapló)',
  staffstats: 'Csapat statisztika',
  products: 'Termékek és csomagok',
  ranks: 'Rangok előnyei',
  cosmetics: 'Kozmetikumok és piacmoderálás',
  discounts: 'Akciók',
  coupons: 'Kuponok és creator kódok',
  casino: 'Casino jutalmak',
  economy: 'Gazdaság (átutalás, piac, kitiltáscsökkentés)',
  shoplock: 'Vásárlások leállítása',
  deliveries: 'Kiosztások',
  payments: 'Fizetések (Tebex)',
  revenue: 'Havi bevétel',
  analytics: 'Látogatottság',
  news: 'Hírek és felhívások',
  badges: 'Jelvények',
  skins: 'Alap skinek és beküldések',
  names: 'Tiltott nevek',
  applications: 'Tagfelvételek',
  themes: 'Szezonális témák',
  releases: 'Launcher-kiadások',
  media: 'Média naptár (médiásoknak)',
};

const KEYS = Object.keys(PERMISSIONS);

export function userPerms(u) {
  if (!u) return [];
  if (u.role === 'admin') return [...KEYS];
  const own = parseJson(u.permissions, []);
  const role = u.role === 'support' ? getSetting('rolePerms').support || [] : [];
  return KEYS.filter((k) => own.includes(k) || role.includes(k));
}

export function hasPerm(u, key) {
  return Boolean(u) && (u.role === 'admin' || userPerms(u).includes(key));
}

/** Van-e joga bármelyik adminoldalhoz (a médiás jog önmagában nem az). */
export function isManager(u) {
  return userPerms(u).some((k) => k !== 'media');
}

export function cleanPerms(list) {
  return Array.isArray(list) ? [...new Set(list.filter((k) => KEYS.includes(k)))] : [];
}

/** Middleware: a felsorolt jogok bármelyike elég. */
export function requirePerm(...keys) {
  return (req, _res, next) => {
    if (!req.user) fail(401, 'Ehhez be kell jelentkezned.');
    if (!keys.some((k) => hasPerm(req.user, k))) fail(403, 'Ehhez nincs jogosultságod.');
    next();
  };
}

export function requireManager(req, _res, next) {
  if (!req.user) fail(401, 'Ehhez be kell jelentkezned.');
  if (!isManager(req.user)) fail(403, 'Ehhez nincs jogosultságod.');
  next();
}

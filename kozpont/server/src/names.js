// Tiltott felhasználónevek: beépített szűrő a csúnya, sértő és gyűlöletkeltő kifejezésekre
// (leet-írással és betűismétléssel együtt), plusz az adminfelületen felvett tiltások és kivételek.
import { q } from './db.js';

// részletként is tiltott kifejezések (a normalizált névben keresve)
const CONTAINS = [
  'kurva', 'geci', 'fasz', 'picsa', 'kocsog', 'buzi', 'ribanc', 'lotyo', 'csicska', 'baszd', 'baszo', 'bazdmeg', 'anyad', 'seggfej', 'segglyuk',
  'punci', 'cigo', 'nigger', 'nigga', 'faggot', 'hitler', 'nazi', 'nacizmus', 'holokauszt', 'holocaust', 'siegheil', 'whore',
  'slut', 'cunt', 'fuck', 'bitch', 'pussy', 'penis', 'vagina', 'retard', 'porn', 'pedofil', 'zsidozo', 'gyoker', 'idiota',
];
// csak pontos egyezésként tiltott (rövid vagy más szavakban is előforduló) szavak
const EXACT = [
  'szar', 'fos', 'pina', 'pedo', 'dick', 'shit', 'sex', 'szex', 'hulye', 'admin', 'moderator', 'owner', 'tulajdonos', 'lunarya', 'staff',
  'support', 'console', 'konzol',
];

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i' };

/** Kisbetű, leet-írás feloldása, aláhúzás nélkül, az ismétlődő betűk egyre csökkentve. */
export function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[0-9@$!]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');
}

const collapse = (s) => normalizeName(s);

/**
 * Átmenne-e a név a regisztráción?
 * Visszaad: { ok, reason, source } – source: 'allow' | 'rule' | 'builtin' | null
 */
export function nameVerdict(name) {
  const lower = String(name || '').toLowerCase();
  const norm = normalizeName(name);
  const rules = q.all('SELECT * FROM name_rules');
  const hit = (r) => {
    const p = String(r.pattern).toLowerCase();
    if (r.match_type === 'exact') return lower === p || norm === collapse(p);
    return lower.includes(p) || (collapse(p) && norm.includes(collapse(p)));
  };
  const allow = rules.find((r) => r.kind === 'allow' && hit(r));
  if (allow) return { ok: true, reason: `Kivétel: ${allow.pattern}`, source: 'allow' };
  const block = rules.find((r) => r.kind === 'block' && hit(r));
  if (block) return { ok: false, reason: block.note || `Tiltott név vagy névrészlet: ${block.pattern}`, source: 'rule', pattern: block.pattern };
  const word = CONTAINS.find((w) => norm.includes(collapse(w)));
  if (word) return { ok: false, reason: 'A név sértő vagy nem megengedett kifejezést tartalmaz.', source: 'builtin', pattern: word };
  const exact = EXACT.find((w) => norm === collapse(w));
  if (exact) return { ok: false, reason: 'Ez a név nem választható.', source: 'builtin', pattern: exact };
  return { ok: true, reason: null, source: null };
}

// ── Gyanús e-mail-címek (a meglévő fiókok átvizsgálásához) ──

const DISPOSABLE = [
  'mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com',
  'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'fakeinbox.com', 'throwawaymail.com', 'mohmal.com',
  'emailondeck.com', 'mintemail.com', 'tempail.com', 'tempmailo.com', 'minuteinbox.com', 'moakt.com',
];
const TYPOS = ['gmial.com', 'gmal.com', 'gmail.co', 'gmai.com', 'gnail.com', 'gmail.hu', 'hotmial.com', 'hotmal.com', 'freemial.hu', 'fremail.hu', 'citromial.hu', 'yaho.com', 'outlok.com'];

export function emailIssue(email, verified, createdAt) {
  const [local = '', domain = ''] = String(email).toLowerCase().split('@');
  if (!domain || !domain.includes('.')) return 'Érvénytelen formátum';
  if (DISPOSABLE.includes(domain)) return 'Eldobható e-mail-szolgáltató';
  if (TYPOS.includes(domain)) return 'Valószínűleg elírt domain';
  if (/^[a-z0-9]{14,}$/.test(local) && /\d.*\d.*\d/.test(local) && !/[aeiou]{1}/.test(local.replace(/\d/g, '').slice(0, 6))) {
    return 'Véletlenszerűnek tűnő név';
  }
  if (!verified && createdAt && Date.now() - createdAt > 2 * 86_400_000) return '2 napja nincs megerősítve';
  return null;
}

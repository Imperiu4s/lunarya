// Játékidő: a szerver pluginja 15 másodpercenként elküldi, kik vannak fent (a kiosztások lekérésekor).
// Ebből számoljuk a napi online időt, az „online” állapotot és a casino aktív napjait.
import { q, tx, now } from './db.js';
import { getSetting } from './settings.js';

const MAX_GAP = 60_000; // két jelzés között legfeljebb ennyi idő számít játéknak
export const ONLINE_MS = 90_000;

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit' });

/** A nap (YYYY-MM-DD) magyar idő szerint. */
export const dayKey = (t = now()) => dayFmt.format(new Date(t));

export function lastDays(n, t = now()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(dayKey(t - i * 86_400_000));
  return [...new Set(out)];
}

export const isOnline = (u) => Boolean(u?.last_seen_at && now() - u.last_seen_at < ONLINE_MS);

/** A szerver jelzése: ezek a játékosok most fent vannak rajta. */
export function heartbeat(server, names) {
  if (!names.length) return;
  const t = now();
  const day = dayKey(t);
  const casino = getSetting('casino');
  tx(() => {
    for (const name of names) {
      const u = q.get('SELECT id, last_seen_at, casino_last_day, casino_days FROM users WHERE username_lower = ?', name);
      if (!u) continue;
      const gap = u.last_seen_at ? t - u.last_seen_at : Infinity;
      q.run('UPDATE users SET last_seen_at = ?, last_server = ? WHERE id = ?', t, server, u.id);
      if (gap > MAX_GAP || gap <= 0) continue;
      const secs = Math.round(gap / 1000);
      q.run(
        `INSERT INTO playtime (user_id, day, seconds) VALUES (?, ?, ?)
         ON CONFLICT(user_id, day) DO UPDATE SET seconds = seconds + excluded.seconds`,
        u.id,
        day,
        secs,
      );
      // aktív nap a casinóhoz: az első alkalommal, amikor a napi játékidő eléri a küszöböt
      if (casino.enabled && u.casino_last_day !== day) {
        const today = q.get('SELECT seconds FROM playtime WHERE user_id = ? AND day = ?', u.id, day)?.seconds ?? 0;
        if (today >= (casino.minMinutes || 5) * 60) {
          const days = (u.casino_days || 0) + 1;
          const need = Math.max(1, casino.requiredDays || 5);
          if (days >= need) {
            q.run('UPDATE users SET casino_last_day = ?, casino_days = 0, casino_spins = casino_spins + 1 WHERE id = ?', day, u.id);
          } else {
            q.run('UPDATE users SET casino_last_day = ?, casino_days = ? WHERE id = ?', day, days, u.id);
          }
        }
      }
    }
  });
}

/** Napi bontás az utolsó n napra (a hiányzó napok 0-val). */
export function playtimeDays(userId, n) {
  const days = lastDays(n);
  const rows = q.all(`SELECT day, seconds FROM playtime WHERE user_id = ? AND day >= ?`, userId, days[0]);
  const map = new Map(rows.map((r) => [r.day, r.seconds]));
  return days.map((day) => ({ day, seconds: map.get(day) || 0 }));
}

export function totalPlaytime(userId) {
  return q.get('SELECT COALESCE(SUM(seconds), 0) AS s FROM playtime WHERE user_id = ?', userId).s;
}

// A bővített Központ közös elemei: adatbetöltés, oszlopdiagram, jelvény, játékidő, dátummezők,
// jutalomszerkesztő (kupon, creator kód), megerősítő gomb.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Camera,
  Code,
  Crown,
  Flame,
  Gem,
  Hammer,
  Heart,
  Leaf,
  Medal,
  Moon,
  Music,
  Plus,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Sun,
  Swords,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import { get } from '../api.js';
import { Face } from './ui.jsx';

/** GET-kérés betöltése állapottal; a deps változásakor újratölt. */
export function useLoad(path, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = () =>
    path
      ? get(path)
          .then((d) => {
            setData(d);
            setError(null);
          })
          .catch((e) => setError(e.message))
      : Promise.resolve();
  useEffect(() => {
    setData(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, load, setData };
}

/** Másodpercek emberi formában: „3 ó 12 p”. */
export function duration(sec, short = false) {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (short) return h ? `${h} ó` : `${m} p`;
  if (!h) return `${m} perc`;
  return m ? `${h} ó ${m} p` : `${h} óra`;
}

const DAY_NAMES = ['V', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo'];
export const dayLabel = (day, long) => {
  const d = new Date(`${day}T12:00:00`);
  return long ? d.toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' }) : DAY_NAMES[d.getDay()];
};

/**
 * Egyszerű oszlopdiagram. items: [{ label, value, title? }]; a legnagyobb érték tölti ki a magasságot.
 */
export function Bars({ items, height = 150, format = (v) => v, tone = 'accent', labelEvery = 1 }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="bars" style={{ height }} role="img" aria-label="Oszlopdiagram">
      {items.map((it, i) => (
        <div key={i} className="bar-col" title={it.title || `${it.label}: ${format(it.value)}`}>
          <div className="bar-track">
            <div className={`bar ${tone}`} style={{ height: `${Math.max(it.value ? 4 : 0, (it.value / max) * 100)}%` }} />
          </div>
          <span className="bar-label">{i % labelEvery === 0 ? it.label : ''}</span>
        </div>
      ))}
    </div>
  );
}

/** Vízszintes arányjelző sor (top listákhoz). */
export function MeterRow({ label, value, max, right }) {
  return (
    <div className="meter-row">
      <div className="spread">
        <span className="ellipsis">{label}</span>
        <span className="faint nowrap">{right ?? value}</span>
      </div>
      <div className="meter">
        <span style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} />
      </div>
    </div>
  );
}

export const BADGE_ICON = {
  award: Award,
  star: Star,
  crown: Crown,
  heart: Heart,
  shield: Shield,
  flame: Flame,
  gem: Gem,
  zap: Zap,
  trophy: Trophy,
  sparkles: Sparkles,
  moon: Moon,
  sun: Sun,
  leaf: Leaf,
  music: Music,
  camera: Camera,
  code: Code,
  hammer: Hammer,
  swords: Swords,
  rocket: Rocket,
  medal: Medal,
};

export function Badge({ badge, small }) {
  const Icon = BADGE_ICON[badge.icon] || Award;
  return (
    <span className={`badge-chip${small ? ' sm' : ''}`} style={{ '--bc': badge.color }} title={badge.description || badge.name}>
      <Icon />
      {badge.name}
    </span>
  );
}

/** Játékosnév fejjel, a profiljára mutató linkkel. */
export function PlayerLink({ name, skin, size = 26, online }) {
  return (
    <Link to={`/jatekosok/${encodeURIComponent(name)}`} className="who player-link">
      <span className="face-wrap">
        <Face skin={skin} size={size} />
        {online !== undefined && <span className={`status-dot ${online ? 'on' : 'off'}`} />}
      </span>
      <span>{name}</span>
    </Link>
  );
}

// ── Dátum ↔ <input type="datetime-local"> ─────────────────────────

export function toLocalInput(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const fromLocalInput = (v) => (v ? new Date(v).getTime() : null);

/** Kétlépcsős megerősítés: első kattintásra „Biztos?”, másodikra végrehajtja. */
export function ConfirmButton({ onConfirm, children, confirmText = 'Biztos? Kattints újra', className = 'btn danger sm', disabled }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? confirmText : children}
    </button>
  );
}

// ── Jutalomszerkesztő (kupon, creator kód) ────────────────────────

export function RewardEditor({ value, onChange, options }) {
  const set = (i, patch) => onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="stack s">
      {value.map((r, i) => (
        <div key={i} className="reward-row">
          <select value={r.type} onChange={(e) => set(i, { type: e.target.value })}>
            {Object.entries(options.rewardTypes).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {['credits', 'spins', 'discount'].includes(r.type) && (
            <input
              type="number"
              min="1"
              placeholder={r.type === 'discount' ? '%' : 'Mennyiség'}
              value={r.amount ?? ''}
              onChange={(e) => set(i, { amount: e.target.value === '' ? '' : Number(e.target.value) })}
            />
          )}
          {r.type === 'discount' && (
            <input type="number" min="1" placeholder="Napig (üres = örök)" value={r.days ?? ''} onChange={(e) => set(i, { days: e.target.value === '' ? undefined : Number(e.target.value) })} />
          )}
          {r.type === 'product' && (
            <select value={r.productId ?? ''} onChange={(e) => set(i, { productId: Number(e.target.value) })}>
              <option value="">Válassz terméket…</option>
              {options.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          {r.type === 'cosmetic' && (
            <select value={r.cosmeticId ?? ''} onChange={(e) => set(i, { cosmeticId: e.target.value })}>
              <option value="">Válassz kozmetikumot…</option>
              {options.cosmetics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {r.type === 'badge' && (
            <select value={r.badgeId ?? ''} onChange={(e) => set(i, { badgeId: Number(e.target.value) })}>
              <option value="">Válassz jelvényt…</option>
              {options.badges.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <button type="button" className="btn ghost icon sm" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Jutalom törlése">
            <Trash2 />
          </button>
        </div>
      ))}
      {value.length < 10 && (
        <div>
          <button type="button" className="btn outline sm" onClick={() => onChange([...value, { type: 'credits', amount: 100 }])}>
            <Plus /> Jutalom hozzáadása
          </button>
        </div>
      )}
    </div>
  );
}

/** Ugyanaz a csillagszám-formázás mindenhol. */
export const pct = (v) => `${new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 }).format(v)}%`;

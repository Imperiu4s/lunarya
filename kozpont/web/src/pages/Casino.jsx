// Casino: szerencsekerék. Ingyenes pörgetés jár az aktív napokért (legalább néhány perc játék egy napon),
// és – ha az admin engedi – kreditért is lehet pörgetni. A nyereményt a szerver sorsolja, a kerék csak megmutatja.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Dices, Gem, Gift, History, ShieldCheck, Sparkles, Star, Trophy, X } from 'lucide-react';
import { ago, num, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { duration, pct, useLoad } from '../components/extra.jsx';
import { Alert, CardHead, Credits, Empty, PageHead, Pill, Skeleton, Spinner, Stat, Tile, useToast } from '../components/ui.jsx';

const TIER_TONE = { none: 'gray', common: 'gray', uncommon: 'teal', rare: 'info', epic: 'pink', legendary: 'gold' };
const KIND_ICON = { credits: Gem, spins: Dices, cosmetic: Sparkles, product: Gift, badge: Star, command: Gift, none: X };
const SPIN_MS = 5600;
const LIGHTS = 24;

function shortLabel(p) {
  if (p.kind === 'none') return '';
  if (p.tier === 'legendary' && /jackpot/i.test(p.name)) return 'JACKPOT';
  if (p.kind === 'credits') return `${num(p.amount)} kredit`;
  if (p.kind === 'spins') return `+${num(p.amount)} pörgetés`;
  return p.name.length > 14 ? `${p.name.slice(0, 13)}…` : p.name;
}

const polar = (r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
};

function slicePath(r, from, to) {
  const [x1, y1] = polar(r, from);
  const [x2, y2] = polar(r, to);
  return `M0 0 L${x1.toFixed(3)} ${y1.toFixed(3)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(3)} ${y2.toFixed(3)} Z`;
}

/** A kerék cikkei: a nyeremények egyenlő cikkekben, köztük a „nincs nyeremény” mezőkkel. */
function useSegments(prizes) {
  return useMemo(() => {
    if (!prizes) return [];
    const wins = prizes.filter((p) => p.kind !== 'none');
    const none = prizes.find((p) => p.kind === 'none');
    if (!none) return wins;
    return wins.flatMap((p) => [p, none]);
  }, [prizes]);
}

function Wheel({ segments, rotation, spinning, winner }) {
  const n = Math.max(1, segments.length);
  const a = 360 / n;
  return (
    <div className={`wheel${spinning ? ' spinning' : ''}`}>
      <svg viewBox="-110 -110 220 220" className="wheel-svg" role="img" aria-label="Szerencsekerék">
        <defs>
          <linearGradient id="wheel-rim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f7d88f" />
            <stop offset="0.5" stopColor="#b98a2e" />
            <stop offset="1" stopColor="#f3cf7a" />
          </linearGradient>
          <radialGradient id="wheel-hub" cx="0.35" cy="0.3" r="0.9">
            <stop offset="0" stopColor="#bfb2ff" />
            <stop offset="1" stopColor="#5b46d6" />
          </radialGradient>
        </defs>
        <circle r="106" className="wheel-rim" />
        <g className="wheel-rotor" style={{ transform: `rotate(${rotation}deg)`, transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(0.15, 0.72, 0.1, 1)` : 'none' }}>
          {segments.map((p, i) => {
            const Icon = KIND_ICON[p.kind] || Gift;
            const c = i * a;
            const label = shortLabel(p);
            return (
              <g key={i} className={`wheel-seg tier-${p.tier}${i % 2 ? ' alt' : ''}${winner === i ? ' win' : ''}`}>
                <path d={slicePath(96, c - a / 2, c + a / 2)} />
                <g transform={`rotate(${c})`}>
                  <Icon x={-6} y={-90} width={12} height={12} className="wheel-icon" />
                  {label && (
                    <text x="0" y="-56" transform="rotate(90 0 -56)" className="wheel-label" textAnchor="middle" dominantBaseline="central">
                      {label}
                    </text>
                  )}
                </g>
              </g>
            );
          })}
          <circle r="96" className="wheel-inner-ring" />
        </g>
        {Array.from({ length: LIGHTS }, (_, i) => {
          const [x, y] = polar(101.5, (i * 360) / LIGHTS);
          return <circle key={i} cx={x} cy={y} r="2.3" className={`wheel-light${i % 2 ? ' odd' : ''}`} />;
        })}
        <circle r="19" fill="url(#wheel-hub)" className="wheel-hub" />
        <Dices x={-9} y={-9} width={18} height={18} className="wheel-hub-icon" />
        <path d="M-9 -112 L9 -112 L0 -92 Z" className="wheel-pointer" />
      </svg>
    </div>
  );
}

export function Casino() {
  const { refresh } = useAuth();
  const toast = useToast();
  const { data, load, setData } = useLoad('/casino');
  const segments = useSegments(data?.prizes);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState(null);
  const [rotation, setRotation] = useState(0);
  const [winner, setWinner] = useState(null);

  async function spin(paid = false) {
    if (spinning || !segments.length) return;
    setSpinning(true);
    setResult(null);
    setWinner(null);
    try {
      const r = await post('/casino/spin', { paid });
      const n = segments.length;
      const a = 360 / n;
      const hits = segments.map((p, i) => (p.id === r.prize.id || (r.prize.tier === 'none' && p.kind === 'none') ? i : -1)).filter((i) => i >= 0);
      const idx = hits.length ? hits[Math.floor(Math.random() * hits.length)] : 0;
      const jitter = (Math.random() - 0.5) * a * 0.7;
      // a kiválasztott cikk közepe a felső mutató alá kerül, előtte néhány teljes kör
      setRotation((rot) => rot - (rot % 360) + 360 * 6 + ((360 - idx * a) % 360) + jitter);
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      setTimeout(
        () => {
          setResult(r);
          setWinner(idx);
          setSpinning(false);
          setData((d) => ({ ...d, state: r.state }));
          load();
          refresh();
          if (r.win) toast(`Nyertél: ${r.prize.name}!`);
        },
        reduce ? 300 : SPIN_MS + 150,
      );
    } catch (e) {
      toast(e.message, 'error');
      setSpinning(false);
    }
  }

  if (!data) return <Skeleton rows={8} />;
  const s = data.state;
  const progress = Math.min(100, (s.days / Math.max(1, s.requiredDays)) * 100);
  return (
    <>
      <PageHead
        icon={Dices}
        tone="pink"
        title="Casino – Szerencsekerék"
        sub={`Minden nap, amikor legalább ${s.minMinutes} percet játszol a szerveren, egy aktív napnak számít. ${s.requiredDays} aktív nap után jár egy ingyenes pörgetés – a nyereményt a rendszer automatikusan jóváírja.`}
      />
      {!s.enabled && <Alert kind="warn">A casino most zárva van.</Alert>}
      <div className="card glow casino">
        <Wheel segments={segments} rotation={rotation} spinning={spinning} winner={winner} />
        <div className="casino-side">
          <div className="casino-spins">
            <span className="faint">Ingyenes pörgetéseid</span>
            <strong>{num(s.spins)}</strong>
          </div>
          {result && !spinning ? (
            result.win ? (
              <div className={`casino-result win tier-${result.prize.tier}`}>
                <Trophy />
                <div>
                  <div className="faint">Nyertél</div>
                  <strong>{result.prize.name}</strong>
                  <div className="row tight mt-s">
                    <Pill tone={TIER_TONE[result.prize.tier]}>{result.prize.tierLabel}</Pill>
                    {result.pity && <Pill icon={ShieldCheck}>Garantált</Pill>}
                  </div>
                </div>
              </div>
            ) : (
              <div className="casino-result">
                <X />
                <div>Most nem nyertél – legközelebb több szerencsét!</div>
              </div>
            )
          ) : (
            <p className="faint" style={{ margin: 0 }}>
              {spinning ? 'Pörög a kerék…' : s.spins ? 'Pörgesd meg a kereket – a nyereményt azonnal jóváírjuk.' : 'Most nincs ingyenes pörgetésed – gyűjts aktív napokat a szerveren!'}
            </p>
          )}
          <div className="stack s">
            <button className="btn lg" onClick={() => spin(false)} disabled={spinning || !s.spins || !s.enabled}>
              {spinning ? <Spinner inline /> : <Dices />} Pörgetés
            </button>
            {s.spinPrice > 0 && (
              <button className="btn outline lg" onClick={() => spin(true)} disabled={spinning || s.credits < s.spinPrice || !s.enabled}>
                Pörgetés kreditért – <Credits value={s.spinPrice} />
              </button>
            )}
          </div>
          <p className="casino-note">
            A kerék cikkei a nyereményeket mutatják; a valódi esélyek az alábbi táblázatban vannak.
          </p>
        </div>
      </div>

      <div className="grid g4 mt" style={{ marginTop: 22 }}>
        <Stat icon={Dices} tone="pink" label="Pörgetéseid" value={num(s.spins)} />
        <Stat
          icon={CalendarCheck}
          tone="teal"
          label="Aktív napok a következőig"
          value={`${s.days} / ${s.requiredDays}`}
          foot={
            <div className="meter" style={{ width: '100%' }}>
              <span style={{ width: `${progress}%` }} />
            </div>
          }
        />
        <Stat
          icon={History}
          tone="info"
          label="Mai játékidő"
          value={duration(s.todaySeconds)}
          foot={s.todayCounted ? 'A mai nap már beszámított.' : `Még ${Math.max(0, s.minMinutes - Math.floor(s.todaySeconds / 60))} perc a mai aktív naphoz.`}
        />
        <Stat icon={Trophy} tone="gold" label="Nyeremények" value={`${num(s.totalWins)} / ${num(s.totalSpins)}`} foot={s.pityLimit ? `Garantált ritka nyeremény legkésőbb ${s.pityLeft} pörgetésen belül.` : null} />
      </div>

      <div className="grid g2 mt" style={{ marginTop: 22, alignItems: 'start' }}>
        <div className="card">
          <CardHead icon={Gift} title="Nyeremények és esélyek" sub="Minden pörgetés független a többitől." />
          <div className="table-wrap">
            <table className="table">
              <tbody>
                {data.prizes
                  .filter((p) => p.kind !== 'none')
                  .map((p) => {
                    const Icon = KIND_ICON[p.kind] || Gift;
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className="who">
                            <Tile icon={Icon} size="sm" tone={TIER_TONE[p.tier]} />
                            {p.name}
                          </div>
                        </td>
                        <td>
                          <Pill tone={TIER_TONE[p.tier]}>{p.tierLabel}</Pill>
                        </td>
                        <td className="num">{pct(p.chance)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack">
          <div className="card">
            <CardHead icon={Trophy} title="Friss nagy nyeremények" />
            {!data.recentWins.length ? (
              <Empty icon={Trophy} title="Még senki sem nyert nagyot" />
            ) : (
              <div className="list">
                {data.recentWins.map((w, i) => (
                  <div key={i} className="list-item">
                    <Tile icon={Trophy} size="sm" tone={TIER_TONE[w.tier]} />
                    <div className="grow">
                      <div className="title">{w.prize_name}</div>
                      <div className="meta">
                        <Link to={`/jatekosok/${encodeURIComponent(w.username)}`}>{w.username}</Link> · {ago(w.created_at)}
                      </div>
                    </div>
                    <Pill tone={TIER_TONE[w.tier]}>{w.tierLabel}</Pill>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card">
            <CardHead icon={History} title="Pörgetéseid" />
            {!data.history.length ? (
              <Empty icon={Dices} title="Még nem pörgettél" />
            ) : (
              <div className="list">
                {data.history.map((h, i) => (
                  <div key={i} className="list-item">
                    <div className="grow">
                      <div className="title">{h.prize_name}</div>
                      <div className="meta">
                        {ago(h.created_at)}
                        {h.paid ? ' · vásárolt pörgetés' : ''}
                      </div>
                    </div>
                    {h.tier !== 'none' && <Pill tone={TIER_TONE[h.tier]}>{h.tier === 'legendary' ? 'Legendás' : 'Nyert'}</Pill>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

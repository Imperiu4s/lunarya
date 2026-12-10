// Casino: ingyenes pörgetés az aktív napokért (legalább néhány perc játék egy napon).
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Dices, Gem, Gift, History, ShieldCheck, Sparkles, Star, Trophy, X } from 'lucide-react';
import { ago, num, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { duration, pct, useLoad } from '../components/extra.jsx';
import { Alert, CardHead, Credits, Empty, PageHead, Pill, Skeleton, Spinner, Stat, Tile, useToast } from '../components/ui.jsx';

const TIER_TONE = { none: 'gray', common: 'gray', uncommon: 'teal', rare: 'info', epic: 'pink', legendary: 'gold' };
const KIND_ICON = { credits: Gem, spins: Dices, cosmetic: Sparkles, product: Gift, badge: Star, command: Gift, none: X };
const TILE_W = 132;

function PrizeTile({ p }) {
  const Icon = KIND_ICON[p.kind] || Gift;
  return (
    <div className={`reel-tile tier-${p.tier}`}>
      <Icon />
      <span>{p.name}</span>
    </div>
  );
}

export function Casino() {
  const { refresh } = useAuth();
  const toast = useToast();
  const { data, load, setData } = useLoad('/casino');
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState(null);
  const [offset, setOffset] = useState(0);
  const [instant, setInstant] = useState(false);
  const reelRef = useRef(null);

  // a pörgő szalag: a nyeremények többször egymás után, a „nincs nyeremény” is benne
  const strip = useMemo(() => {
    if (!data) return [];
    const base = [...data.prizes];
    if (!base.some((p) => p.kind === 'none')) base.push({ id: 'none', name: 'Most nem nyertél', tier: 'none', kind: 'none' });
    return Array.from({ length: 8 }, () => base).flat();
  }, [data]);

  async function spin(paid = false) {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    try {
      const r = await post('/casino/spin', { paid });
      const base = strip.length / 8;
      const target = strip.findIndex((p, i) => i >= base * 6 && (p.id === r.prize.id || (r.prize.tier === 'none' && p.kind === 'none')));
      const idx = target >= 0 ? target : base * 6;
      const width = reelRef.current?.clientWidth || 600;
      setInstant(true);
      setOffset(0);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setInstant(false);
          setOffset(idx * TILE_W - width / 2 + TILE_W / 2 + (Math.random() * 40 - 20));
        }),
      );
      setTimeout(() => {
        setResult(r);
        setSpinning(false);
        setData((d) => ({ ...d, state: r.state }));
        load();
        refresh();
        if (r.win) toast(`Nyertél: ${r.prize.name}!`);
      }, 4200);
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
        title="Casino"
        sub={`Minden nap, amikor legalább ${s.minMinutes} percet játszol a szerveren, egy aktív napnak számít. ${s.requiredDays} aktív nap után jár egy ingyenes pörgetés – a nyereményt a rendszer automatikusan jóváírja.`}
      />
      {!s.enabled && <Alert kind="warn">A casino most zárva van.</Alert>}
      <div className="card glow casino">
        <div className="reel" ref={reelRef}>
          <div className="reel-strip" style={{ transform: `translateX(${-offset}px)`, transition: instant ? 'none' : 'transform 4s cubic-bezier(0.12, 0.8, 0.18, 1)' }}>
            {strip.map((p, i) => (
              <PrizeTile key={i} p={p} />
            ))}
          </div>
          <div className="reel-marker" />
        </div>
        <div className="casino-foot">
          {result && !spinning ? (
            result.win ? (
              <div className={`casino-result tier-${result.prize.tier}`}>
                <Trophy /> Nyertél: <strong>{result.prize.name}</strong>
                <Pill tone={TIER_TONE[result.prize.tier]}>{result.prize.tierLabel}</Pill>
                {result.pity && <Pill icon={ShieldCheck}>Garantált</Pill>}
              </div>
            ) : (
              <div className="casino-result">Most nem nyertél – legközelebb több szerencsét!</div>
            )
          ) : (
            <div className="faint">{s.spins ? `${s.spins} ingyenes pörgetésed van.` : 'Most nincs ingyenes pörgetésed – gyűjts aktív napokat!'}</div>
          )}
          <div className="row">
            <button className="btn lg" onClick={() => spin(false)} disabled={spinning || !s.spins || !s.enabled}>
              {spinning ? <Spinner inline /> : <Dices />} Pörgetés {s.spins ? `(${s.spins})` : ''}
            </button>
            {s.spinPrice > 0 && (
              <button className="btn outline lg" onClick={() => spin(true)} disabled={spinning || s.credits < s.spinPrice || !s.enabled}>
                Pörgetés vásárlása – <Credits value={s.spinPrice} />
              </button>
            )}
          </div>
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

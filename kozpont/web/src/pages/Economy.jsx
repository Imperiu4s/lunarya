// Kredit-gazdaság: átutalás, kódbeváltás, piac és csere, rangok összehasonlítása, kitiltáscsökkentés.
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowRightLeft,
  Check,
  Clock,
  Crown,
  Gavel,
  Gift,
  Hourglass,
  Inbox,
  Info,
  Send,
  ShoppingCart,
  Store,
  Tag,
  Ticket,
  TicketCheck,
  X,
} from 'lucide-react';
import { ago, date, num, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { CapeFront } from '../components/Skin.jsx';
import { useLoad } from '../components/extra.jsx';
import {
  Alert,
  CardHead,
  Credits,
  Empty,
  Field,
  IconInput,
  Modal,
  PageHead,
  Pill,
  Seg,
  Skeleton,
  Spinner,
  Tile,
  useForm,
  useToast,
} from '../components/ui.jsx';

// ── Átutalás ─────────────────────────────────────────────────────

export function Transfer() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const { data: cfg } = useLoad('/wallet/transfer');
  const f = useForm({ username: '', amount: '', note: '' });
  const amount = Number(f.values.amount) || 0;
  const fee = cfg ? Math.ceil((amount * cfg.feePercent) / 100) : 0;
  const send = f.submit(async (v) => {
    const r = await post('/wallet/transfer', { username: v.username.trim(), amount: Number(v.amount), note: v.note });
    toast(`Elküldve ${r.to} részére: ${num(Number(v.amount))} kredit.`);
    f.setValues({ username: '', amount: '', note: '' });
    refresh();
  });
  return (
    <>
      <PageHead
        icon={ArrowRightLeft}
        title="Átutalás"
        sub={cfg ? `Küldj kreditet más játékosoknak. Minden átutalásra ${cfg.feePercent}% díj kerül felszámításra.` : 'Küldj kreditet más játékosoknak.'}
      />
      <div className="grid g-side" style={{ alignItems: 'start' }}>
        <form className="card pad-l stack" onSubmit={send}>
          {cfg && !cfg.enabled && <Alert kind="warn">Az átutalás jelenleg ki van kapcsolva.</Alert>}
          <Alert kind="error">{f.formError}</Alert>
          <Field label="Címzett játékosneve" error={f.fieldError('username')}>
            <input value={f.values.username} onChange={f.set('username')} placeholder="Játékosnév" maxLength={16} required />
          </Field>
          <Field label="Összeg (kredit)" hint={cfg ? `Legalább ${num(cfg.min)} kredit.` : null}>
            <input type="number" min={cfg?.min || 1} value={f.values.amount} onChange={f.set('amount')} placeholder="0" required />
          </Field>
          <Field label="Megjegyzés a címzettnek (nem kötelező)" aside={<span className="faint">{f.values.note.length} / 100</span>}>
            <input value={f.values.note} onChange={f.set('note')} maxLength={100} placeholder="Pl. Köszi a segítséget!" />
          </Field>
          <div className="summary">
            <div className="grow">
              {amount > 0 ? (
                <>
                  Levonás: <strong>{num(amount + fee)} kredit</strong>{' '}
                  <span className="faint">
                    ({num(amount)} + {num(fee)} díj)
                  </span>
                </>
              ) : (
                <span className="faint">Add meg az összeget a díj kiszámításához.</span>
              )}
            </div>
            <Credits value={user.credits} />
          </div>
          <div>
            <button className="btn" disabled={f.busy || !cfg?.enabled}>
              {f.busy ? <Spinner inline /> : <Send />} Átutalás
            </button>
          </div>
        </form>
        <div className="card pad stack s">
          <strong className="row tight">
            <Info size={16} /> Tudnivalók
          </strong>
          <p className="faint" style={{ margin: 0 }}>
            A kredit azonnal megérkezik a címzetthez, és mindkettőtöknél megjelenik az Előzményekben. Az átutalás nem vonható vissza, ezért figyelj a névre.
          </p>
          <Link to="/fiok/elozmenyek" className="btn ghost sm" style={{ alignSelf: 'flex-start' }}>
            Kreditmozgásaim <ArrowRight />
          </Link>
        </div>
      </div>
    </>
  );
}

// ── Kódbeváltás ──────────────────────────────────────────────────

export function Redeem() {
  const { refresh } = useAuth();
  const f = useForm({ code: '' });
  const [done, setDone] = useState(null);
  const send = f.submit(async (v) => {
    const r = await post('/wallet/redeem', { code: v.code.trim() });
    setDone(r.rewards);
    f.setValues({ code: '' });
    refresh();
  });
  return (
    <>
      <PageHead icon={TicketCheck} title="Kódbeváltás" sub="Írd be az eseményen, hívásban vagy ajándékba kapott kódodat." />
      <div className="grid g-side" style={{ alignItems: 'start' }}>
        <form className="card pad-l stack" onSubmit={send}>
          {done && (
            <Alert kind="ok" title="Sikeres beváltás!">
              Megkaptad: {done.join(', ')}.
            </Alert>
          )}
          <Alert kind="error">{f.formError}</Alert>
          <Field label="Ajándékkód" error={f.fieldError('code')}>
            <IconInput icon={Ticket} value={f.values.code} onChange={f.set('code')} placeholder="Pl. NYAR2026" maxLength={32} required style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }} />
          </Field>
          <div>
            <button className="btn" disabled={f.busy}>
              {f.busy ? <Spinner inline /> : <Check />} Beváltás
            </button>
          </div>
        </form>
        <div className="card pad stack">
          {[
            ['1', 'Szerezd meg a kódot', 'Discord-eseményből, hívásból, vagy ajándékba kaptad valakitől.'],
            ['2', 'Add meg itt', 'Írd be pontosan, ahogy kaptad, majd kattints a Beváltásra.'],
            ['3', 'Kész', 'A kredit és a jelvény azonnal a tiéd, a rangot a szerver másodperceken belül beállítja.'],
          ].map(([n, t, d]) => (
            <div key={n} className="row nw" style={{ alignItems: 'flex-start' }}>
              <span className="step-num">{n}</span>
              <div>
                <strong>{t}</strong>
                <div className="faint">{d}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ── Piac és csere ────────────────────────────────────────────────

function CosmeticArt({ c, scale = 4.5 }) {
  return <div className="art">{c.texture ? <CapeFront src={c.texture} scale={scale} /> : <Tile icon={Tag} size="lg" />}</div>;
}

const LISTING_STATUS = { sold: ['ok', 'Eladva'], cancelled: ['gray', 'Visszavonva'], declined: ['gray', 'Elutasítva'], expired: ['warn', 'Lejárt'], removed: ['err', 'Levéve'] };

export function Market() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const { data, load } = useLoad('/market');
  const [tab, setTab] = useState('offers');
  const [selling, setSelling] = useState(null);
  const act = (fn, msg) => async () => {
    try {
      await fn();
      toast(msg);
      load();
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const fee = data?.settings.feePercent ?? 10;
  return (
    <>
      <PageHead
        icon={Store}
        title="Piac és csere"
        sub={`Add el a felesleges kozmetikumaidat kreditért, vagy ajánld fel közvetlenül egy játékosnak. Eladáskor ${fee}% adó vonódik le – a vevő a teljes árat fizeti.`}
        actions={
          <button className="btn" onClick={() => setSelling({ target: false })} disabled={!data?.owned.length}>
            <Tag /> Hirdetés feladása
          </button>
        }
      />
      {data && !data.settings.enabled && <Alert kind="warn">A piac jelenleg zárva van.</Alert>}
      <div className="mb">
        <Seg
          value={tab}
          onChange={setTab}
          items={[
            { value: 'offers', label: 'Kínálat', icon: Store, count: data?.listings.length },
            { value: 'mine', label: 'Hirdetéseim', icon: Tag, count: data?.mine.length },
            { value: 'incoming', label: 'Nekem szóló ajánlatok', icon: Inbox, count: data?.incoming.length },
            { value: 'history', label: 'Előzmények', icon: Clock },
          ]}
        />
      </div>
      {!data ? (
        <Skeleton rows={6} />
      ) : tab === 'offers' ? (
        !data.listings.length ? (
          <div className="card">
            <Empty icon={Store} title="Most nincs semmi a piacon" text="Legyél te az első, aki meghirdet valamit." />
          </div>
        ) : (
          <div className="cape-grid market">
            {data.listings.map((l) => (
              <div key={l.id} className="cape static listing">
                <CosmeticArt c={l.cosmetic} />
                <span className="name">{l.cosmetic.name}</span>
                <span className="faint">{l.seller?.username}</span>
                <Credits value={l.price} />
                {l.seller?.id === user.id ? (
                  <Pill tone="gray">A te hirdetésed</Pill>
                ) : (
                  <button className="btn sm block" onClick={act(() => post(`/market/${l.id}/buy`), `Megvetted: ${l.cosmetic.name}`)}>
                    <ShoppingCart /> Megveszem
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      ) : tab === 'mine' ? (
        <div className="card">
          <CardHead icon={Tag} title="Aktív hirdetéseim és ajánlataim" sub="Amíg a hirdetés él, a kozmetikum letétben van: nem viselheted és nem ajánlhatod fel másnak.">
            <button className="btn outline sm" onClick={() => setSelling({ target: true })} disabled={!data.owned.length}>
              <Gift /> Ajánlat egy játékosnak
            </button>
          </CardHead>
          {!data.mine.length ? (
            <Empty icon={Tag} title="Nincs aktív hirdetésed" />
          ) : (
            <div className="list">
              {data.mine.map((l) => (
                <div key={l.id} className="list-item">
                  <Tile icon={l.target ? Gift : Store} size="sm" tone={l.target ? 'pink' : ''} />
                  <div className="grow">
                    <div className="title">{l.cosmetic.name}</div>
                    <div className="meta">{l.target ? `Ajánlat neki: ${l.target.username}` : 'Nyilvános hirdetés'} · {ago(l.createdAt)}</div>
                  </div>
                  {l.price ? <Credits value={l.price} /> : <Pill tone="pink">Ajándék</Pill>}
                  <button className="btn ghost sm" onClick={act(() => post(`/market/${l.id}/cancel`), 'Visszavonva, a kozmetikum visszakerült hozzád.')}>
                    <X /> Visszavonás
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'incoming' ? (
        <div className="card">
          <CardHead icon={Inbox} title="Nekem szóló ajánlatok" sub={`Az el nem bírált ajánlat ${data.settings.offerDays} nap után visszakerül a küldőhöz.`} />
          {!data.incoming.length ? (
            <Empty icon={Inbox} title="Nincs beérkezett ajánlatod" />
          ) : (
            <div className="list">
              {data.incoming.map((l) => (
                <div key={l.id} className="list-item">
                  <div className="cape mini">
                    <CosmeticArt c={l.cosmetic} scale={2.5} />
                  </div>
                  <div className="grow">
                    <div className="title">{l.cosmetic.name}</div>
                    <div className="meta">
                      Tőle: {l.seller?.username}
                      {l.message ? ` · „${l.message}”` : ''}
                    </div>
                  </div>
                  {l.price ? <Credits value={l.price} /> : <Pill tone="pink">Ajándék</Pill>}
                  <button className="btn sm" onClick={act(() => post(`/market/${l.id}/buy`), 'Elfogadva – a kozmetikum a tiéd.')}>
                    <Check /> Elfogadom
                  </button>
                  <button className="btn ghost icon sm" title="Elutasítás" onClick={act(() => post(`/market/${l.id}/cancel`), 'Ajánlat elutasítva.')}>
                    <X />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          {!data.history.length ? (
            <Empty icon={Clock} title="Még nincs előzmény" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Kozmetikum</th>
                    <th>Eladó</th>
                    <th>Vevő / címzett</th>
                    <th className="num">Ár</th>
                    <th>Állapot</th>
                    <th>Időpont</th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.map((l) => {
                    const [tone, label] = LISTING_STATUS[l.status] || ['gray', l.status];
                    return (
                      <tr key={l.id}>
                        <td>{l.cosmetic.name}</td>
                        <td>{l.seller?.username}</td>
                        <td>{l.buyer?.username || l.target?.username || '–'}</td>
                        <td className="num">{l.price ? <Credits value={l.price} /> : 'Ajándék'}</td>
                        <td>
                          <Pill tone={tone} dot>
                            {label}
                          </Pill>
                        </td>
                        <td className="faint nowrap">{date(l.closedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {selling && data && (
        <SellModal
          owned={data.owned}
          fee={fee}
          target={selling.target}
          onClose={() => setSelling(null)}
          onDone={() => {
            setSelling(null);
            toast('Elküldve – a kozmetikum letétbe került.');
            load();
          }}
        />
      )}
    </>
  );
}

function SellModal({ owned, fee, target, onClose, onDone }) {
  const f = useForm({ cosmeticId: owned[0]?.id || '', price: '', username: '', message: '' });
  const price = Number(f.values.price) || 0;
  return (
    <Modal title={target ? 'Ajánlat egy játékosnak' : 'Hirdetés feladása'} icon={target ? Gift : Tag} onClose={onClose}>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          await post('/market', { cosmeticId: v.cosmeticId, price: Number(v.price) || 0, ...(target ? { username: v.username.trim(), message: v.message } : {}) });
          onDone();
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        {target && (
          <Field label="Kinek" error={f.fieldError('username')}>
            <input value={f.values.username} onChange={f.set('username')} placeholder="Játékosnév" maxLength={16} required />
          </Field>
        )}
        <Field label="Kozmetikum" error={f.fieldError('cosmeticId')}>
          <select value={f.values.cosmeticId} onChange={f.set('cosmeticId')}>
            {owned.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={target ? 'Ár (kredit) – 0 = ajándék' : 'Ár (kredit)'} hint={price ? `Eladáskor ${num(price - Math.floor((price * fee) / 100))} kreditet kapsz (${fee}% adó).` : null}>
          <input type="number" min={target ? 0 : 1} value={f.values.price} onChange={f.set('price')} placeholder="Pl. 1000" required />
        </Field>
        {target && (
          <Field label="Üzenet (nem kötelező)">
            <input value={f.values.message} onChange={f.set('message')} maxLength={120} placeholder="Pl. megbeszéltük a Discordon" />
          </Field>
        )}
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy ? <Spinner inline /> : <Send />} {target ? 'Ajánlat küldése' : 'Hirdetés feladása'}
          </button>
          <button type="button" className="btn outline" onClick={onClose}>
            Mégse
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── Rangok ───────────────────────────────────────────────────────

export function Ranks() {
  const { user } = useAuth();
  const { data } = useLoad('/shop/ranks');
  const groups = useMemo(() => {
    if (!data) return [];
    const by = new Map();
    for (const p of data.products) {
      const key = p.rank || p.name;
      if (!by.has(key)) by.set(key, []);
      by.get(key).push(p);
    }
    return [...by].map(([rank, products]) => ({ rank, products, cfg: data.perks.ranks?.[rank] || { color: '#8b7bff', perks: {} } }));
  }, [data]);
  const servers = data?.perks.servers || ['Általános'];
  const rows = useMemo(() => {
    const out = [];
    for (const s of servers) {
      const perks = [...new Set(groups.flatMap((g) => g.cfg.perks?.[s] || []))];
      if (perks.length) out.push({ server: s, perks });
    }
    return out;
  }, [groups, servers]);
  return (
    <>
      <PageHead icon={Crown} tone="gold" title="Rangok" sub="Hasonlítsd össze a rangokat, és vedd meg kreditből – a szerver automatikusan beállítja." />
      {!data ? (
        <Skeleton rows={6} />
      ) : !groups.length ? (
        <div className="card">
          <Empty icon={Crown} title="Most nincs megvásárolható rang" />
        </div>
      ) : (
        <div className="stack l">
          <div className="rank-grid">
            {groups.map((g) => (
              <div key={g.rank} className="card rank-card" style={{ '--rc': g.cfg.color }}>
                <div className="rank-name">
                  <Crown /> {g.rank}
                </div>
                <div className="stack s">
                  {g.products.map((p) => (
                    <Link key={p.id} to={user ? `/bolt?kategoria=rank&termek=${p.id}` : '/belepes?vissza=/rangok'} className="rank-price">
                      <span>{p.days ? `${p.days} nap` : 'Örökös'}</span>
                      <span className="row tight">
                        {p.originalPrice && <s className="faint">{num(p.originalPrice)}</s>}
                        <Credits value={p.price} />
                      </span>
                    </Link>
                  ))}
                </div>
                <ul className="perk-list">
                  {servers.flatMap((s) =>
                    (g.cfg.perks?.[s] || []).map((perk) => (
                      <li key={`${s}-${perk}`}>
                        <Check />
                        <span>
                          {servers.length > 1 && s !== servers[0] ? <span className="faint">{s}: </span> : null}
                          {perk}
                        </span>
                      </li>
                    )),
                  )}
                </ul>
              </div>
            ))}
          </div>
          {rows.length > 0 && groups.length > 1 && (
            <div className="card">
              <CardHead icon={Crown} title="Összehasonlítás" />
              <div className="table-wrap">
                <table className="table compare">
                  <thead>
                    <tr>
                      <th>Előny</th>
                      {groups.map((g) => (
                        <th key={g.rank} style={{ color: g.cfg.color }}>
                          {g.rank}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <Fragment key={r.server}>
                        {servers.length > 1 && (
                          <tr className="group-row">
                            <td colSpan={groups.length + 1}>{r.server}</td>
                          </tr>
                        )}
                        {r.perks.map((perk) => (
                          <tr key={`${r.server}-${perk}`}>
                            <td>{perk}</td>
                            {groups.map((g) => (
                              <td key={g.rank}>{(g.cfg.perks?.[r.server] || []).includes(perk) ? <Check className="ok-text" /> : <span className="faint">–</span>}</td>
                            ))}
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <Alert kind="info" title="Csak kreditből">
            Ha nincs elég kredited, a vásárlás nem történik meg és semmi sem vonódik le. <Link to="/kredit">Kredit feltöltése</Link>
          </Alert>
        </div>
      )}
    </>
  );
}

// ── Kitiltáscsökkentés ───────────────────────────────────────────

export function Sanction() {
  const { refresh } = useAuth();
  const toast = useToast();
  const { data, load } = useLoad('/sanction');
  const [busy, setBusy] = useState(false);
  const reduce = async () => {
    setBusy(true);
    try {
      const r = await post('/sanction/reduce');
      toast(`Kész! Az új lejárat: ${date(r.expiresAt)}.`);
      load();
      refresh();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHead icon={Gavel} title="Kitiltáscsökkentés" sub="Itt felére csökkentheted az ideiglenes kitiltásod hátralévő idejét. A végleges kitiltás feloldását ticketben kérheted." />
      {!data ? (
        <Skeleton rows={3} />
      ) : !data.banned ? (
        <div className="card">
          <Empty icon={Check} title="Nincs aktív kitiltásod" text="Így tovább! Ha egyszer mégis szükség lenne rá, itt csökkentheted." />
        </div>
      ) : (
        <div className="grid g-side" style={{ alignItems: 'start' }}>
          <div className="card pad-l stack">
            <div className="row nw">
              <Tile icon={Gavel} tone="err" size="lg" />
              <div>
                <div style={{ fontWeight: 650, fontSize: '1.1rem' }}>Ki vagy tiltva</div>
                <div className="faint">Indok: {data.reason || '–'}</div>
              </div>
            </div>
            {data.expiresAt ? (
              <>
                <div className="summary">
                  <Hourglass size={18} />
                  <div className="grow">
                    Lejár: <strong>{date(data.expiresAt)}</strong>
                  </div>
                </div>
                {data.enabled ? (
                  <div className="row">
                    <button className="btn" onClick={reduce} disabled={busy || data.credits < data.price}>
                      {busy ? <Spinner inline /> : <Clock />} Csökkentés felére – <Credits value={data.price} />
                    </button>
                    {data.credits < data.price && (
                      <Link className="btn outline" to="/kredit">
                        Kredit feltöltése
                      </Link>
                    )}
                  </div>
                ) : (
                  <Alert kind="warn">A kitiltáscsökkentés most nem elérhető.</Alert>
                )}
              </>
            ) : (
              <Alert kind="warn" title="Végleges kitiltás">
                Ez nem csökkenthető. Ha szerinted tévedés történt, <Link to="/ticketek/uj">nyiss ticketet</Link> a „Kitiltás fellebbezése” kategóriában.
              </Alert>
            )}
          </div>
          <div className="card pad stack s">
            <strong className="row tight">
              <Info size={16} /> Tudnivalók
            </strong>
            <p className="faint" style={{ margin: 0 }}>
              A csökkentés azonnal érvényes, a szerveren a következő csatlakozáskor már az új lejárat számít. Többször is csökkentheted, minden alkalommal a még hátralévő idő feleződik.
            </p>
          </div>
        </div>
      )}
    </>
  );
}

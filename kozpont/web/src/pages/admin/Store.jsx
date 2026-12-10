// Adminfelület – bolt és gazdaság: casino, akciók, kuponok és creator kódok, szezonális témák,
// vásárlások leállítása, gazdasági beállítások (átutalás, piac, kitiltáscsökkentés), piacmoderálás.
import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  BadgePercent,
  Dices,
  Gavel,
  Gem,
  Lock,
  LockOpen,
  Megaphone,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Store,
  TicketCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { date, del, get, num, post, put } from '../../api.js';
import { ConfirmButton, fromLocalInput, pct, RewardEditor, toLocalInput, useLoad } from '../../components/extra.jsx';
import { Alert, CardHead, CopyButton, Credits, Empty, Field, Modal, PageHead, Pill, Skeleton, Spinner, Stat, Switch, useForm, useToast } from '../../components/ui.jsx';

// ── Casino jutalmak ──────────────────────────────────────────────

const TIER_TONE = { none: 'gray', common: 'gray', uncommon: 'teal', rare: 'info', epic: 'pink', legendary: 'gold' };

export function AdminCasino() {
  const toast = useToast();
  const { data, error, setData } = useLoad('/admin/casino');
  const [lists, setLists] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState(false);
  const cur = cfg || data?.config;
  const total = cur ? cur.prizes.reduce((s, p) => s + (Number(p.weight) || 0), 0) : 0;
  const set = (patch) => setCfg({ ...cur, ...patch });
  const setPrize = (i, patch) => set({ prizes: cur.prizes.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  useEffect(() => {
    Promise.all([get('/admin/products').catch(() => ({ products: [] })), get('/admin/cosmetics').catch(() => ({ cosmetics: [] })), get('/admin/badges').catch(() => ({ badges: [] }))]).then(
      ([p, c, b]) => setLists({ products: p.products, cosmetics: c.cosmetics, badges: b.badges }),
    );
  }, []);
  async function save() {
    setBusy(true);
    try {
      const body = {
        ...cur,
        prizes: cur.prizes.map((p) => ({ ...p, weight: Number(p.weight) || 0, amount: p.amount === undefined ? undefined : Number(p.amount) })),
      };
      const r = await put('/admin/casino', body);
      setData((d) => ({ ...d, config: r.config, preview: r.preview }));
      setCfg(null);
      toast('A casino beállításai mentve.');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead
        icon={Dices}
        tone="pink"
        title="Casino jutalmak"
        sub="Az aktív napokért járó ingyenes pörgetés beállításai és a nyeremények. Az esély a súlyok arányából jön."
        actions={
          <>
            {data && (
              <button className="btn outline" onClick={() => setCfg(structuredClone(data.defaults))}>
                <RotateCcw /> Alapértékek
              </button>
            )}
            <button className="btn" disabled={!cfg || busy} onClick={save}>
              {busy && <Spinner inline />} Mentés
            </button>
          </>
        }
      />
      <Alert kind="error">{error}</Alert>
      {!cur ? (
        <Skeleton rows={6} />
      ) : (
        <div className="stack l">
          <div className="grid g3">
            <Stat icon={Dices} tone="pink" label="Pörgetés (30 nap)" value={num(data.stats.spins30)} />
            <Stat icon={Gem} tone="gold" label="Ebből vásárolt" value={num(data.stats.paid30)} />
            <Stat icon={Users} tone="info" label="Felhasználatlan pörgetés" value={num(data.stats.waiting)} />
          </div>
          <div className="card pad stack">
            <Switch checked={cur.enabled} onChange={(e) => set({ enabled: e.target.checked })}>
              A casino nyitva van
            </Switch>
            <div className="grid g4">
              <Field label="Aktív nap kell egy pörgetéshez">
                <input type="number" min="1" max="60" value={cur.requiredDays} onChange={(e) => set({ requiredDays: Number(e.target.value) })} />
              </Field>
              <Field label="Ennyi perc játék = aktív nap">
                <input type="number" min="1" max="600" value={cur.minMinutes} onChange={(e) => set({ minMinutes: Number(e.target.value) })} />
              </Field>
              <Field label="Pörgetés ára (0 = nem vehető)">
                <input type="number" min="0" value={cur.spinPrice} onChange={(e) => set({ spinPrice: Number(e.target.value) })} />
              </Field>
              <Field label="Garantált ritka (pörgetésenként, 0 = ki)">
                <input type="number" min="0" max="200" value={cur.pityLimit} onChange={(e) => set({ pityLimit: Number(e.target.value) })} />
              </Field>
            </div>
          </div>
          <div className="card">
            <CardHead title="Nyeremények" sub="A „Nincs nyeremény” sor súlya adja a vesztés esélyét." >
              <button className="btn outline sm" onClick={() => set({ prizes: [...cur.prizes, { name: '', kind: 'credits', amount: 100, tier: 'common', weight: 10 }] })}>
                <Plus /> Nyeremény
              </button>
            </CardHead>
            <div className="table-wrap">
              <table className="table prize-table">
                <thead>
                  <tr>
                    <th>Név</th>
                    <th>Típus</th>
                    <th>Érték</th>
                    <th>Ritkaság</th>
                    <th className="num">Súly</th>
                    <th className="num">Esély</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {cur.prizes.map((p, i) => (
                    <tr key={i}>
                      <td>
                        <input value={p.name} onChange={(e) => setPrize(i, { name: e.target.value })} maxLength={60} placeholder="Pl. 100 kredit" />
                      </td>
                      <td>
                        <select value={p.kind} onChange={(e) => setPrize(i, { kind: e.target.value, ...(e.target.value === 'none' ? { tier: 'none' } : {}) })}>
                          {Object.entries(data.kinds).map(([k, l]) => (
                            <option key={k} value={k}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {(p.kind === 'credits' || p.kind === 'spins') && <input type="number" min="1" value={p.amount ?? ''} onChange={(e) => setPrize(i, { amount: e.target.value })} />}
                        {p.kind === 'product' && (
                          <select value={p.productId || ''} onChange={(e) => setPrize(i, { productId: Number(e.target.value) })}>
                            <option value="">Termék…</option>
                            {lists?.products.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                          </select>
                        )}
                        {p.kind === 'badge' && (
                          <select value={p.badgeId || ''} onChange={(e) => setPrize(i, { badgeId: Number(e.target.value) })}>
                            <option value="">Jelvény…</option>
                            {lists?.badges.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                          </select>
                        )}
                        {p.kind === 'cosmetic' && (
                          <select
                            multiple
                            value={p.cosmeticIds || []}
                            onChange={(e) => setPrize(i, { cosmeticIds: [...e.target.selectedOptions].map((o) => o.value) })}
                            style={{ minHeight: 70 }}
                            title="Ctrl + kattintással több is választható"
                          >
                            {lists?.cosmetics.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                          </select>
                        )}
                        {p.kind === 'command' && (
                          <textarea
                            rows={2}
                            value={Array.isArray(p.commands) ? p.commands.join('\n') : p.commands || ''}
                            onChange={(e) => setPrize(i, { commands: e.target.value.split('\n') })}
                            placeholder="give {username} diamond 5"
                            className="mono"
                          />
                        )}
                        {p.kind === 'none' && <span className="faint">–</span>}
                      </td>
                      <td>
                        <select value={p.tier} onChange={(e) => setPrize(i, { tier: e.target.value })} disabled={p.kind === 'none'}>
                          {Object.entries(data.tiers)
                            .filter(([k]) => (p.kind === 'none' ? k === 'none' : k !== 'none'))
                            .map(([k, l]) => (
                              <option key={k} value={k}>
                                {l}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="num">
                        <input type="number" min="0" value={p.weight} onChange={(e) => setPrize(i, { weight: e.target.value })} style={{ width: 90 }} />
                      </td>
                      <td className="num">
                        <Pill tone={TIER_TONE[p.tier]}>{total ? pct(((Number(p.weight) || 0) / total) * 100) : '–'}</Pill>
                      </td>
                      <td>
                        <button className="btn ghost icon sm" onClick={() => set({ prizes: cur.prizes.filter((_, j) => j !== i) })} aria-label="Törlés">
                          <Trash2 />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ── Akciók ───────────────────────────────────────────────────────

const SCOPE = { all: 'Minden termék', category: 'Kategória', product: 'Egy termék' };

export function AdminDiscounts() {
  const toast = useToast();
  const { data, error, load } = useLoad('/admin/discounts');
  const [edit, setEdit] = useState(null);
  const target = (d) =>
    d.scope === 'category' ? data.categories[d.target] : d.scope === 'product' ? data.products.find((p) => String(p.id) === String(d.target))?.name || `#${d.target}` : 'Minden termék';
  return (
    <>
      <PageHead
        icon={BadgePercent}
        tone="ok"
        title="Akciók"
        sub="Időzített leárazások a boltban. Ha több akció is érvényes, összeadódnak (legfeljebb 90%-ig), a játékos egyéni kedvezményével együtt."
        actions={
          <button className="btn" onClick={() => setEdit({ name: '', percent: 10, scope: 'all', target: '', audience: '', active: true })}>
            <Plus /> Új akció
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={4} />
        ) : !data.discounts.length ? (
          <Empty icon={BadgePercent} title="Nincs akció" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Név</th>
                  <th className="num">Kedvezmény</th>
                  <th>Mire</th>
                  <th>Kinek</th>
                  <th>Lejár</th>
                  <th>Állapot</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.discounts.map((d) => (
                  <tr key={d.id} className="click" onClick={() => setEdit(d)}>
                    <td style={{ fontWeight: 600 }}>{d.name}</td>
                    <td className="num">
                      <Pill tone="ok">−{d.percent}%</Pill>
                    </td>
                    <td className="faint">{target(d)}</td>
                    <td className="faint">{d.audience ? `${d.audience} rangúak` : 'Mindenki'}</td>
                    <td className="faint nowrap">{d.ends_at ? date(d.ends_at) : 'Nincs vége'}</td>
                    <td>{d.expired ? <Pill tone="gray">Lejárt</Pill> : d.active ? <Pill tone="ok" dot>Aktív</Pill> : <Pill tone="gray" dot>Szünetel</Pill>}</td>
                    <td>
                      <Pencil className="chev" size={16} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {edit && data && (
        <DiscountModal
          item={edit}
          data={data}
          onClose={() => setEdit(null)}
          onDone={(msg) => {
            setEdit(null);
            toast(msg);
            load();
          }}
        />
      )}
    </>
  );
}

function DiscountModal({ item, data, onClose, onDone }) {
  const f = useForm({ name: item.name, percent: item.percent, scope: item.scope, target: item.target || '', audience: item.audience || '', endsAt: toLocalInput(item.ends_at), active: item.active });
  return (
    <Modal title={item.id ? 'Akció szerkesztése' : 'Új akció'} icon={BadgePercent} onClose={onClose}>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          const body = { ...v, percent: Number(v.percent), endsAt: fromLocalInput(v.endsAt), audience: v.audience || null };
          if (item.id) await put(`/admin/discounts/${item.id}`, body);
          else await post('/admin/discounts', body);
          onDone('Akció mentve.');
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        <div className="grid g-21">
          <Field label="Név" error={f.fieldError('name')}>
            <input value={f.values.name} onChange={f.set('name')} maxLength={60} required placeholder="Pl. Téli akció" />
          </Field>
          <Field label="Kedvezmény (%)">
            <input type="number" min="1" max="90" value={f.values.percent} onChange={f.set('percent')} required />
          </Field>
        </div>
        <div className="grid g2">
          <Field label="Mire vonatkozik">
            <select value={f.values.scope} onChange={(e) => f.setValues((x) => ({ ...x, scope: e.target.value, target: '' }))}>
              {Object.entries(SCOPE).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          {f.values.scope !== 'all' && (
            <Field label={f.values.scope === 'category' ? 'Kategória' : 'Termék'} error={f.fieldError('target')}>
              <select value={f.values.target} onChange={f.set('target')} required>
                <option value="">Válassz…</option>
                {f.values.scope === 'category'
                  ? Object.entries(data.categories).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))
                  : data.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
              </select>
            </Field>
          )}
        </div>
        <div className="grid g2">
          <Field label="Kinek" hint="Csak az adott rangú játékosok kapják.">
            <select value={f.values.audience} onChange={f.set('audience')}>
              <option value="">Mindenkinek</option>
              {data.ranks.map((r) => (
                <option key={r} value={r}>
                  {r} rangúaknak
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vége (nem kötelező)">
            <input type="datetime-local" value={f.values.endsAt} onChange={f.set('endsAt')} />
          </Field>
        </div>
        <Switch checked={f.values.active} onChange={f.set('active')}>
          Aktív
        </Switch>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy && <Spinner inline />} Mentés
          </button>
          {item.id && (
            <ConfirmButton className="btn danger" onConfirm={() => del(`/admin/discounts/${item.id}`).then(() => onDone('Akció törölve.'))}>
              <Trash2 /> Törlés
            </ConfirmButton>
          )}
        </div>
      </form>
    </Modal>
  );
}

// ── Kuponok ──────────────────────────────────────────────────────

export function AdminCoupons() {
  const toast = useToast();
  const { data, error, load } = useLoad('/admin/coupons?kind=coupon');
  const [edit, setEdit] = useState(null);
  const [uses, setUses] = useState(null);
  return (
    <>
      <PageHead
        icon={TicketCheck}
        tone="info"
        title="Kuponok"
        sub="Ajándékkódok eseményekre és nyereményjátékokra. A játékos a Kódbeváltás oldalon váltja be, fiókonként egyszer."
        actions={
          <button className="btn" onClick={() => setEdit({ code: '', rewards: [{ type: 'credits', amount: 100 }], max_uses: null, active: true })}>
            <Plus /> Új kupon
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={4} />
        ) : !data.coupons.length ? (
          <Empty icon={TicketCheck} title="Még nincs kupon" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Kód</th>
                  <th>Jutalom</th>
                  <th className="num">Felhasználva</th>
                  <th>Érvényes</th>
                  <th>Állapot</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.coupons.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <code>{c.code}</code>
                    </td>
                    <td className="faint">{c.rewardText.join(', ') || '–'}</td>
                    <td className="num">
                      <button type="button" className="linklike" onClick={() => setUses(c)}>
                        {num(c.uses)}
                        {c.max_uses ? ` / ${num(c.max_uses)}` : ''}
                      </button>
                    </td>
                    <td className="faint nowrap">
                      {c.starts_at ? date(c.starts_at, false) : ''}
                      {c.starts_at || c.ends_at ? ' – ' : 'Korlátlan'}
                      {c.ends_at ? date(c.ends_at, false) : ''}
                      {c.required_rank ? ` · ${c.required_rank}` : ''}
                    </td>
                    <td>{c.expired ? <Pill tone="gray">Lejárt</Pill> : c.active ? <Pill tone="ok" dot>Aktív</Pill> : <Pill tone="gray" dot>Kikapcsolva</Pill>}</td>
                    <td>
                      <button className="btn ghost icon sm" title="Szerkesztés" onClick={() => setEdit(c)}>
                        <Pencil />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {edit && data && (
        <CouponModal
          item={edit}
          data={data}
          onClose={() => setEdit(null)}
          onDone={(msg) => {
            setEdit(null);
            toast(msg);
            load();
          }}
        />
      )}
      {uses && <UsesModal coupon={uses} onClose={() => setUses(null)} />}
    </>
  );
}

function CouponModal({ item, data, onClose, onDone }) {
  const f = useForm({
    code: item.code,
    maxUses: item.max_uses || '',
    requiredRank: item.required_rank || '',
    startsAt: toLocalInput(item.starts_at),
    endsAt: toLocalInput(item.ends_at),
    active: item.active,
  });
  const [rewards, setRewards] = useState(item.rewards || []);
  return (
    <Modal title={item.id ? `${item.code} szerkesztése` : 'Új kupon'} icon={TicketCheck} onClose={onClose} wide>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          const body = {
            ...v,
            kind: 'coupon',
            rewards,
            maxUses: v.maxUses ? Number(v.maxUses) : null,
            requiredRank: v.requiredRank || null,
            startsAt: fromLocalInput(v.startsAt),
            endsAt: fromLocalInput(v.endsAt),
          };
          if (item.id) await put(`/admin/coupons/${item.id}?kind=coupon`, body);
          else await post('/admin/coupons?kind=coupon', body);
          onDone('Kupon mentve.');
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        <div className="grid g2">
          <Field label="Kód" error={f.fieldError('code')} hint="3–32 karakter; a kis- és nagybetű mindegy.">
            <input value={f.values.code} onChange={f.set('code')} maxLength={32} required style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }} />
          </Field>
          <Field label="Csak ennek a rangnak (nem kötelező)">
            <select value={f.values.requiredRank} onChange={f.set('requiredRank')}>
              <option value="">Bárki beválthatja</option>
              {data.ranks.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid g3">
          <Field label="Felhasználható (összesen)">
            <input type="number" min="1" value={f.values.maxUses} onChange={f.set('maxUses')} placeholder="Korlátlan" />
          </Field>
          <Field label="Kezdete">
            <input type="datetime-local" value={f.values.startsAt} onChange={f.set('startsAt')} />
          </Field>
          <Field label="Vége">
            <input type="datetime-local" value={f.values.endsAt} onChange={f.set('endsAt')} />
          </Field>
        </div>
        <div className="stack s">
          <div className="field-label">Jutalmak</div>
          <RewardEditor value={rewards} onChange={setRewards} options={data} />
        </div>
        <Switch checked={f.values.active} onChange={f.set('active')}>
          Aktív
        </Switch>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy && <Spinner inline />} Mentés
          </button>
          {item.id && (
            <ConfirmButton className="btn danger" onConfirm={() => del(`/admin/coupons/${item.id}`).then(() => onDone('Törölve.'))}>
              <Trash2 /> Törlés
            </ConfirmButton>
          )}
        </div>
      </form>
    </Modal>
  );
}

function UsesModal({ coupon, onClose }) {
  const { data } = useLoad(`/admin/coupons/${coupon.id}/uses`, [coupon.id]);
  return (
    <Modal title={`${coupon.code} – beváltások`} icon={Users} onClose={onClose}>
      {!data ? (
        <Spinner />
      ) : !data.uses.length ? (
        <Empty icon={Users} title="Még senki sem használta" />
      ) : (
        <div className="list">
          {data.uses.map((u, i) => (
            <div key={i} className="list-item">
              <div className="grow title">{u.username}</div>
              <span className="faint">{date(u.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

// ── Creator kódok ────────────────────────────────────────────────

const moneyFmt = (amount, currency) => {
  try {
    return new Intl.NumberFormat('hu-HU', { style: 'currency', currency: currency || 'HUF', maximumFractionDigits: currency === 'HUF' || !currency ? 0 : 2 }).format(amount);
  } catch {
    return `${num(amount)} ${currency || ''}`.trim();
  }
};
const moneyList = (list) => (list?.length ? list.map((m) => moneyFmt(m.amount, m.currency)).join(' + ') : '–');

export function AdminCreators() {
  const toast = useToast();
  const { data, error, load } = useLoad('/admin/coupons?kind=creator');
  const [edit, setEdit] = useState(null);
  const [open, setOpen] = useState(null);
  const list = data?.coupons || [];
  const sum = (k) => list.reduce((s, c) => s + (c.stats?.[k] || 0), 0);
  return (
    <>
      <PageHead
        icon={Megaphone}
        tone="pink"
        title="Creator kódok"
        sub="A játékosok vásárláskor – a boltban és kreditfeltöltéskor – megadhatják egy tartalomkészítő kódját, így őt támogatják. Itt látod, ki mennyi támogatást kapott, és mennyi jutalék jár neki."
        actions={
          <button className="btn" onClick={() => setEdit({ code: '', creator: '', percent: 10, active: true })}>
            <Plus /> Új creator kód
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      {data && (
        <div className="grid g3 mb">
          <Stat icon={Megaphone} tone="pink" label="Támogatott vásárlás (hónap)" value={num(sum('monthPurchases'))} foot={`Összesen ${num(sum('purchases'))}`} />
          <Stat icon={Gem} tone="gold" label="Kredit creator kóddal (hónap)" value={num(sum('monthCredits'))} />
          <Stat icon={Users} tone="info" label="Aktív creator" value={num(list.filter((c) => c.active && !c.expired).length)} />
        </div>
      )}
      <div className="card">
        {!data ? (
          <Skeleton rows={4} />
        ) : !list.length ? (
          <Empty icon={Megaphone} title="Még nincs creator kód" text="Hozz létre egyet, és add oda a tartalomkészítőnek – a linkjével a kód magától kitöltődik a vásárlásnál." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Creator</th>
                  <th className="num">Támogatók</th>
                  <th className="num">Vásárlás</th>
                  <th className="num">Boltban költött</th>
                  <th className="num">Feltöltés</th>
                  <th className="num">Jár neki</th>
                  <th>Állapot</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id} className="click" onClick={() => setOpen(c)}>
                    <td>
                      <div style={{ fontWeight: 650 }}>{c.creator || '–'}</div>
                      <code className="faint">{c.code}</code>
                    </td>
                    <td className="num">{num(c.stats.supporters)}</td>
                    <td className="num">
                      {num(c.stats.purchases)}
                      {c.stats.monthPurchases > 0 && <div className="faint">ebben a hónapban: {num(c.stats.monthPurchases)}</div>}
                    </td>
                    <td className="num">
                      <Credits value={c.stats.shopCredits} />
                    </td>
                    <td className="num nowrap">{moneyList(c.stats.money)}</td>
                    <td className="num nowrap">
                      {c.percent ? (
                        <>
                          {c.stats.commission.money.length > 0 && <div>{moneyList(c.stats.commission.money)}</div>}
                          {(c.stats.commission.credits > 0 || !c.stats.commission.money.length) && (
                            <div>
                              {c.stats.commission.money.length ? '+ ' : ''}
                              <Credits value={c.stats.commission.credits} />
                            </div>
                          )}
                          <div className="faint">{c.percent}% jutalék</div>
                        </>
                      ) : (
                        <span className="faint">Nincs jutalék</span>
                      )}
                    </td>
                    <td>{c.expired ? <Pill tone="gray">Lejárt</Pill> : c.active ? <Pill tone="ok" dot>Aktív</Pill> : <Pill tone="gray" dot>Kikapcsolva</Pill>}</td>
                    <td>
                      <button
                        className="btn ghost icon sm"
                        title="Szerkesztés"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEdit(c);
                        }}
                      >
                        <Pencil />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {edit && (
        <CreatorModal
          item={edit}
          onClose={() => setEdit(null)}
          onDone={(msg) => {
            setEdit(null);
            toast(msg);
            load();
          }}
        />
      )}
      {open && <SupportsModal coupon={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CreatorModal({ item, onClose, onDone }) {
  const f = useForm({
    code: item.code,
    creator: item.creator || '',
    percent: item.percent ?? 0,
    startsAt: toLocalInput(item.starts_at),
    endsAt: toLocalInput(item.ends_at),
    active: item.active,
  });
  const link = `${window.location.origin}/bolt?creator=${encodeURIComponent((f.values.code || '').toUpperCase())}`;
  return (
    <Modal title={item.id ? `${item.code} szerkesztése` : 'Új creator kód'} icon={Megaphone} tone="pink" onClose={onClose}>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          const body = { ...v, kind: 'creator', percent: Number(v.percent) || 0, startsAt: fromLocalInput(v.startsAt), endsAt: fromLocalInput(v.endsAt) };
          if (item.id) await put(`/admin/coupons/${item.id}?kind=creator`, body);
          else await post('/admin/coupons?kind=creator', body);
          onDone('Creator kód mentve.');
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        <div className="grid g2">
          <Field label="Creator neve" error={f.fieldError('creator')}>
            <input value={f.values.creator} onChange={f.set('creator')} maxLength={60} required placeholder="Pl. Noemi" />
          </Field>
          <Field label="Kód" error={f.fieldError('code')} hint="Ezt írják be a játékosok vásárláskor.">
            <input value={f.values.code} onChange={f.set('code')} maxLength={32} required style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }} />
          </Field>
        </div>
        <Field label="Jutalék (%)" hint="A támogatott vásárlások ennyi százaléka jár a creatornak. Csak kimutatás: a kifizetést ti intézitek.">
          <input type="number" min="0" max="100" value={f.values.percent} onChange={f.set('percent')} />
        </Field>
        <div className="grid g2">
          <Field label="Kezdete (nem kötelező)">
            <input type="datetime-local" value={f.values.startsAt} onChange={f.set('startsAt')} />
          </Field>
          <Field label="Vége (nem kötelező)">
            <input type="datetime-local" value={f.values.endsAt} onChange={f.set('endsAt')} />
          </Field>
        </div>
        {f.values.code.length >= 3 && (
          <div className="summary">
            <div className="grow">
              <div className="faint">A creator linkje – ezzel a kód magától kitöltődik:</div>
              <code className="ellipsis" style={{ display: 'block' }}>
                {link}
              </code>
            </div>
            <CopyButton text={link} />
          </div>
        )}
        <Switch checked={f.values.active} onChange={f.set('active')}>
          Aktív
        </Switch>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy && <Spinner inline />} Mentés
          </button>
          {item.id && (
            <ConfirmButton className="btn danger" onConfirm={() => del(`/admin/coupons/${item.id}`).then(() => onDone('Creator kód törölve.'))}>
              <Trash2 /> Törlés a statisztikával
            </ConfirmButton>
          )}
        </div>
      </form>
    </Modal>
  );
}

function SupportsModal({ coupon, onClose }) {
  const { data } = useLoad(`/admin/coupons/${coupon.id}/supports`, [coupon.id]);
  return (
    <Modal title={`${coupon.creator || coupon.code} támogatásai`} sub={`Kód: ${coupon.code}`} icon={Megaphone} tone="pink" onClose={onClose} wide>
      {!data ? (
        <Spinner />
      ) : !data.supports.length ? (
        <Empty icon={Megaphone} title="Még senki sem vásárolt ezzel a kóddal" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Játékos</th>
                <th>Hol</th>
                <th>Mit</th>
                <th className="num">Összeg</th>
                <th>Mikor</th>
              </tr>
            </thead>
            <tbody>
              {data.supports.map((s) => (
                <tr key={s.id} style={s.reversed ? { opacity: 0.5 } : null}>
                  <td style={{ fontWeight: 600 }}>{s.username || 'Törölt fiók'}</td>
                  <td>{s.kind === 'topup' ? <Pill tone="gold">Kreditfeltöltés</Pill> : <Pill tone="info">Bolt</Pill>}</td>
                  <td className="faint">
                    {s.item || '–'}
                    {s.reversed ? ' · visszatérítve' : ''}
                  </td>
                  <td className="num nowrap">{s.kind === 'topup' && s.amount != null ? moneyFmt(s.amount, s.currency) : <Credits value={s.credits} />}</td>
                  <td className="faint nowrap">{date(s.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

// ── Szezonális témák ─────────────────────────────────────────────

export function AdminThemes() {
  const toast = useToast();
  const { data, error, setData } = useLoad('/admin/themes');
  const save = async (enabled, test) => {
    try {
      const r = await put('/admin/themes', { enabled, test });
      setData((d) => ({ ...d, settings: r.settings }));
      toast('Témák mentve.');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <>
      <PageHead
        icon={Palette}
        tone="pink"
        title="Szezonális témák"
        sub="Ünnepi és évszakos kinézet a Központnak. A bekapcsolt téma mindenkinél él, aki nem választott mást; a teszt témát csak a témakezelők látják."
      />
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <Skeleton rows={4} />
      ) : (
        <div className="theme-admin">
          {Object.entries(data.themes).map(([key, name]) => {
            const { enabled, test } = data.settings;
            const on = enabled.includes(key);
            const isTest = (test || []).includes(key);
            return (
              <div key={key} className="card pad stack s">
                <div className={`swatch big theme-${key}`} />
                <div className="spread">
                  <strong>{name}</strong>
                  {on ? <Pill tone="ok" dot>Bekapcsolva</Pill> : isTest ? <Pill tone="warn" dot>Teszt</Pill> : <Pill tone="gray">Ki</Pill>}
                </div>
                {on && data.settings.since?.[key] && <span className="faint">Bekapcsolva: {date(data.settings.since[key], false)}</span>}
                <div className="row tight">
                  <button className={`btn sm ${on ? 'outline' : ''}`} onClick={() => save(on ? enabled.filter((k) => k !== key) : [...enabled, key], (test || []).filter((k) => k !== key))}>
                    {on ? 'Kikapcsolás' : 'Bekapcsolás'}
                  </button>
                  {!on && (
                    <button className="btn ghost sm" onClick={() => save(enabled, isTest ? test.filter((k) => k !== key) : [...(test || []), key])}>
                      {isTest ? 'Teszt vége' : 'Tesztelés'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

// ── Vásárlások leállítása ────────────────────────────────────────

export function AdminShopLock() {
  const toast = useToast();
  const { data, error, setData } = useLoad('/admin/shop-lock');
  const [message, setMessage] = useState(null);
  const msg = message ?? data?.message ?? '';
  const save = async (locked) => {
    try {
      const r = await put('/admin/shop-lock', { locked, message: msg });
      setData((d) => ({ ...d, ...r }));
      setMessage(null);
      toast(locked ? 'A vásárlások leállítva.' : 'A vásárlások újra engedélyezve.');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <>
      <PageHead
        icon={Lock}
        tone="warn"
        title="Vásárlások leállítása"
        sub="Vészfék: karbantartáskor vagy hiba esetén azonnal leállít minden kreditköltést (bolt, piac, casino-vásárlás, kitiltáscsökkentés) és a kreditfeltöltést."
      />
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <Skeleton rows={3} />
      ) : (
        <div className="card pad-l stack" style={{ maxWidth: 680 }}>
          <div className="summary">
            {data.locked ? <Lock /> : <LockOpen />}
            <div className="grow">
              <strong>{data.locked ? 'A vásárlások most le vannak állítva' : 'A vásárlások engedélyezve vannak'}</strong>
              {data.meta?.updatedAt && (
                <div className="faint">
                  Utoljára módosította: {data.meta.updatedBy || '–'}, {date(data.meta.updatedAt)}
                </div>
              )}
            </div>
            {data.locked ? <Pill tone="warn" dot>Leállítva</Pill> : <Pill tone="ok" dot>Működik</Pill>}
          </div>
          <Field label="Üzenet a játékosoknak">
            <textarea rows={3} value={msg} onChange={(e) => setMessage(e.target.value)} maxLength={300} />
          </Field>
          <div className="row">
            {data.locked ? (
              <button className="btn" onClick={() => save(false)}>
                <LockOpen /> Vásárlások engedélyezése
              </button>
            ) : (
              <ConfirmButton className="btn danger" confirmText="Biztosan leállítod?" onConfirm={() => save(true)}>
                <Lock /> Vásárlások leállítása
              </ConfirmButton>
            )}
            {data.locked && message !== null && (
              <button className="btn outline" onClick={() => save(true)}>
                Üzenet mentése
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ── Gazdaság ─────────────────────────────────────────────────────

export function AdminEconomy() {
  const toast = useToast();
  const { data, error, setData } = useLoad('/admin/economy');
  const [draft, setDraft] = useState(null);
  const cur = draft || data;
  const set = (k, patch) => setDraft({ ...cur, [k]: { ...cur[k], ...patch } });
  async function save() {
    try {
      const r = await put('/admin/economy', cur);
      setData(r);
      setDraft(null);
      toast('Beállítások mentve.');
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  const n = (k, f) => (e) => set(k, { [f]: Number(e.target.value) });
  return (
    <>
      <PageHead
        icon={Scale}
        title="Gazdaság"
        sub="Az átutalás (díjmentes), a piac és a kitiltáscsökkentés szabályai."
        actions={
          <button className="btn" disabled={!draft} onClick={save}>
            Mentés
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      {!cur ? (
        <Skeleton rows={5} />
      ) : (
        <div className="grid g3" style={{ alignItems: 'start' }}>
          <div className="card pad stack">
            <h2 className="row tight" style={{ margin: 0 }}>
              <ArrowRightLeft size={18} /> Átutalás
            </h2>
            <Switch checked={cur.transfer.enabled} onChange={(e) => set('transfer', { enabled: e.target.checked })}>
              Engedélyezve
            </Switch>
            <Field label="Legkisebb összeg">
              <input type="number" min="1" value={cur.transfer.min} onChange={n('transfer', 'min')} />
            </Field>
          </div>
          <div className="card pad stack">
            <h2 className="row tight" style={{ margin: 0 }}>
              <Store size={18} /> Piac és csere
            </h2>
            <Switch checked={cur.market.enabled} onChange={(e) => set('market', { enabled: e.target.checked })}>
              Engedélyezve
            </Switch>
            <Field label="Adó eladáskor (%)" hint="Az eladótól vonódik le.">
              <input type="number" min="0" max="50" value={cur.market.feePercent} onChange={n('market', 'feePercent')} />
            </Field>
            <Field label="Célzott ajánlat lejárata (nap)">
              <input type="number" min="1" max="60" value={cur.market.offerDays} onChange={n('market', 'offerDays')} />
            </Field>
          </div>
          <div className="card pad stack">
            <h2 className="row tight" style={{ margin: 0 }}>
              <Gavel size={18} /> Kitiltáscsökkentés
            </h2>
            <Switch checked={cur.sanction.enabled} onChange={(e) => set('sanction', { enabled: e.target.checked })}>
              Engedélyezve
            </Switch>
            <Field label="Ár (kredit)" hint="Ennyiért feleződik az ideiglenes kitiltás hátralévő ideje.">
              <input type="number" min="1" value={cur.sanction.price} onChange={n('sanction', 'price')} />
            </Field>
          </div>
        </div>
      )}
    </>
  );
}

// ── Piac moderálás ───────────────────────────────────────────────

export function AdminMarket() {
  const { data, error, load } = useLoad('/admin/market');
  const toast = useToast();
  return (
    <>
      <PageHead icon={Store} title="Piac moderálás" sub="Az aktív hirdetések és ajánlatok. Levételkor a kozmetikum mindig visszakerül az eladóhoz." />
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={5} />
        ) : !data.listings.length ? (
          <Empty icon={Store} title="Nincs aktív hirdetés" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Kozmetikum</th>
                  <th>Eladó</th>
                  <th>Kinek</th>
                  <th className="num">Ár</th>
                  <th>Feladva</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.listings.map((l) => (
                  <tr key={l.id}>
                    <td style={{ fontWeight: 600 }}>{l.cosmetic}</td>
                    <td>{l.seller}</td>
                    <td className="faint">{l.target || 'Nyilvános'}</td>
                    <td className="num">{l.price ? <Credits value={l.price} /> : 'Ajándék'}</td>
                    <td className="faint nowrap">{date(l.created_at)}</td>
                    <td>
                      <ConfirmButton
                        className="btn ghost sm"
                        onConfirm={() =>
                          post(`/admin/market/${l.id}/remove`)
                            .then(() => {
                              toast('Hirdetés levéve, a kozmetikum visszakerült az eladóhoz.');
                              load();
                            })
                            .catch((e) => toast(e.message, 'error'))
                        }
                      >
                        Levétel
                      </ConfirmButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

// Adminfelület: áttekintés, felhasználók, ticketek, termékek, kozmetikumok, hírek, kiosztások,
// fizetések, launcher-kiadások, napló. A support csak a felhasználókat és a ticketeket látja.
import { useEffect, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import {
  Activity,
  Ban,
  ChartColumn,
  ChevronRight,
  CircleCheck,
  CreditCard,
  Gamepad2,
  Gem,
  Gift,
  Inbox,
  LogOut,
  MailCheck,
  Newspaper,
  Package,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Rocket,
  ScrollText,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Terminal,
  Trash2,
  TriangleAlert,
  Truck,
  Upload,
  UserPlus,
  Users,
  Ticket,
  TrendingUp,
} from 'lucide-react';
import { ago, date, del, fileToDataUrl, get, num, post, put } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { CapeFront } from '../../components/Skin.jsx';
import {
  Alert,
  CardHead,
  Credits,
  Empty,
  Face,
  Field,
  IconInput,
  Modal,
  PageHead,
  Pill,
  Seg,
  Skeleton,
  Spinner,
  Stat,
  Switch,
  Tile,
  useForm,
  useToast,
} from '../../components/ui.jsx';
import { CAT_ICON } from '../Shop.jsx';
import { TicketTable, useTicketMeta } from '../Tickets.jsx';

function useLoad(path, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = () =>
    get(path)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    setData(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, load };
}

export function AdminLayout() {
  return <Outlet />;
}

export function AdminHome() {
  const { data, error } = useLoad('/admin/stats');
  return (
    <>
      <PageHead icon={ChartColumn} title="Adminfelület" sub="A Lunarya Központ állapota egy pillantásra." />
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <div className="grid g3">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="card stat">
              <div className="skel" style={{ width: 42, height: 42, borderRadius: 12 }} />
              <div className="grow stack s">
                <div className="skel" style={{ height: 12, width: '60%' }} />
                <div className="skel" style={{ height: 22, width: '40%' }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="stack l">
          <div>
            <div className="section-title">
              <h2>Játékosok</h2>
            </div>
            <div className="grid g3">
              <Stat icon={Users} label="Regisztrált felhasználó" value={num(data.users)} />
              <Stat icon={UserPlus} tone="teal" label="Új regisztráció (24 óra)" value={num(data.usersToday)} />
              <Stat icon={Gamepad2} tone="info" label="Játszott (24 óra)" value={num(data.joinedToday)} />
            </div>
          </div>
          <div>
            <div className="section-title">
              <h2>Teendők</h2>
            </div>
            <div className="grid g3">
              <Stat
                icon={Ticket}
                tone={data.openTickets ? 'warn' : 'ok'}
                label="Nyitott ticketek"
                value={num(data.openTickets)}
                foot={<Link to="/admin/ticketek">Ticketek <ChevronRight /></Link>}
              />
              <Stat icon={Truck} tone="info" label="Kiosztásra vár" value={num(data.pendingDeliveries)} foot={<Link to="/admin/kiosztasok">Kiosztások <ChevronRight /></Link>} />
              <Stat icon={TriangleAlert} tone={data.failedDeliveries ? 'err' : 'ok'} label="Sikertelen kiosztás" value={num(data.failedDeliveries)} />
            </div>
          </div>
          <div>
            <div className="section-title">
              <h2>Bevétel és kredit</h2>
            </div>
            <div className="grid g3">
              <Stat icon={Gem} tone="gold" label="Kredit a játékosoknál" value={num(data.creditsInCirculation)} />
              <Stat icon={TrendingUp} tone="ok" label="Eladott kredit (30 nap)" value={num(data.creditsSold30d)} />
              <Stat icon={ShoppingBag} tone="pink" label="Vásárlások (30 nap)" value={num(data.orders30d)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ── Felhasználók ─────────────────────────────────────────────────

const ROLE_LABEL = { user: 'Játékos', support: 'Support', admin: 'Admin' };

export function AdminUsers() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const { data, error, load } = useLoad(`/admin/users?q=${encodeURIComponent(q)}`, [q]);
  const [open, setOpen] = useState(null);
  return (
    <>
      <PageHead icon={Users} title="Felhasználók" sub="Keresés, kredit, rang, kitiltás és kiosztás." />
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(search);
        }}
      >
        <div className="search">
          <IconInput icon={Search} placeholder="Keresés név vagy e-mail alapján…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <button className="btn">Keresés</button>
      </form>
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={6} />
        ) : !data.users.length ? (
          <Empty icon={Search} title="Nincs találat" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Játékos</th>
                  <th>E-mail</th>
                  <th>Szerep</th>
                  <th className="num">Kredit</th>
                  <th>Utoljára játszott</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id} className="click" onClick={() => setOpen(u.id)}>
                    <td>
                      <div className="who">
                        <Face skin={u.skin?.url} size={30} />
                        <span>{u.username}</span>
                        {u.banned && <Pill tone="err">Kitiltva</Pill>}
                        {u.rank && <Pill tone="gold">{u.rank}</Pill>}
                      </div>
                    </td>
                    <td className="faint">
                      {u.email} {!u.emailVerified && <Pill tone="warn">nincs megerősítve</Pill>}
                    </td>
                    <td>{u.role === 'user' ? <span className="faint">Játékos</span> : <Pill icon={ShieldCheck}>{ROLE_LABEL[u.role]}</Pill>}</td>
                    <td className="num">
                      <Credits value={u.credits} />
                    </td>
                    <td className="faint nowrap">{ago(u.lastJoinAt)}</td>
                    <td style={{ width: 30 }}>
                      <ChevronRight className="chev" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {open && (
        <UserModal
          id={open}
          onClose={() => {
            setOpen(null);
            load();
          }}
        />
      )}
    </>
  );
}

function UserModal({ id, onClose }) {
  const { user: me } = useAuth();
  const toast = useToast();
  const { data, error, load } = useLoad(`/admin/users/${id}`, [id]);
  const [products, setProducts] = useState([]);
  const credits = useForm({ amount: '', reason: '' });
  const ban = useForm({ reason: '' });
  const [grant, setGrant] = useState('');
  const [command, setCommand] = useState('');
  const admin = me.role === 'admin';

  useEffect(() => {
    if (admin)
      get('/admin/products')
        .then((r) => setProducts(r.products))
        .catch(() => {});
  }, [admin]);

  const act = (fn, msg) => async () => {
    try {
      await fn();
      toast(msg);
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  if (error)
    return (
      <Modal title="Felhasználó" onClose={onClose}>
        <Alert kind="error">{error}</Alert>
      </Modal>
    );
  if (!data)
    return (
      <Modal title="Felhasználó" onClose={onClose}>
        <Spinner />
      </Modal>
    );
  const u = data.user;
  return (
    <Modal
      title={
        <span className="row tight">
          {u.username}
          {u.banned ? <Pill tone="err">Kitiltva</Pill> : <Pill tone="ok" dot>Aktív</Pill>}
          {u.rank && <Pill tone="gold">{u.rank}</Pill>}
        </span>
      }
      sub={`#${u.id} · ${u.email}`}
      onClose={onClose}
      wide
    >
      <div className="stack">
        <dl className="kv" style={{ margin: 0 }}>
          <div>
            <dt>Kredit</dt>
            <dd>
              <Credits value={u.credits} />
            </dd>
          </div>
          <div>
            <dt>Szerep</dt>
            <dd>{ROLE_LABEL[u.role]}</dd>
          </div>
          <div>
            <dt>Regisztrált</dt>
            <dd>{date(u.createdAt, false)}</dd>
          </div>
          <div>
            <dt>Belépett</dt>
            <dd>{ago(u.lastLoginAt)}</dd>
          </div>
          <div>
            <dt>Játszott</dt>
            <dd>{ago(u.lastJoinAt)}</dd>
          </div>
          <div>
            <dt>Munkamenetek</dt>
            <dd>{data.sessions}</dd>
          </div>
        </dl>
        <div className="faint">
          UUID: <code>{u.uuid}</code>
        </div>

        {admin && (
          <form
            className="panel"
            onSubmit={credits.submit(async (v) => {
              await post(`/admin/users/${id}/credits`, { amount: Number(v.amount), reason: v.reason });
              credits.setValues({ amount: '', reason: '' });
              toast('Kredit módosítva.');
              load();
            })}
          >
            <div className="title">
              <Gem /> Kredit módosítása
            </div>
            <Alert kind="error">{credits.error?.message}</Alert>
            <div className="row">
              <input style={{ maxWidth: 140 }} type="number" placeholder="+500 / -200" value={credits.values.amount} onChange={credits.set('amount')} required />
              <input style={{ flex: 1, minWidth: 160, width: 'auto' }} placeholder="Indok (a játékos is látja)" value={credits.values.reason} onChange={credits.set('reason')} />
              <button className="btn sm">Mentés</button>
            </div>
          </form>
        )}

        <div className="panel">
          <div className="title">
            <Ban /> Kitiltás
          </div>
          {u.banned ? (
            <div className="spread">
              <span className="muted">Indok: {u.banReason || '–'}</span>
              <button className="btn outline sm" onClick={act(() => post(`/admin/users/${id}/ban`, { banned: false }), 'Kitiltás feloldva.')}>
                Kitiltás feloldása
              </button>
            </div>
          ) : (
            <div className="row nw">
              <input placeholder="Indok" value={ban.values.reason} onChange={ban.set('reason')} />
              <button className="btn danger sm" onClick={act(() => post(`/admin/users/${id}/ban`, { banned: true, reason: ban.values.reason }), 'Kitiltva.')}>
                <Ban /> Kitiltás
              </button>
            </div>
          )}
        </div>

        {admin && (
          <div className="panel stack s">
            <div className="title" style={{ marginBottom: 2 }}>
              <ShieldCheck /> Műveletek
            </div>
            <div className="row">
              <select style={{ maxWidth: 200 }} value={u.role} onChange={(e) => act(() => post(`/admin/users/${id}/role`, { role: e.target.value }), 'Szerep módosítva.')()}>
                <option value="user">Játékos</option>
                <option value="support">Support</option>
                <option value="admin">Admin</option>
              </select>
              {!u.emailVerified && (
                <button className="btn outline sm" onClick={act(() => post(`/admin/users/${id}/verify`), 'E-mail megerősítve.')}>
                  <MailCheck /> E-mail megerősítése
                </button>
              )}
              <button className="btn outline sm" onClick={act(() => post(`/admin/users/${id}/logout-all`), 'Kijelentkeztetve mindenhonnan.')}>
                <LogOut /> Kijelentkeztetés mindenhonnan
              </button>
            </div>
            <div className="row nw">
              <select value={grant} onChange={(e) => setGrant(e.target.value)}>
                <option value="">Termék ajándékozása…</option>
                {products
                  .filter((p) => p.service !== 'rename')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
              <button className="btn sm" disabled={!grant} onClick={act(() => post(`/admin/users/${id}/grant`, { productId: Number(grant) }), 'Termék kiosztva.')}>
                <Gift /> Kiosztás
              </button>
            </div>
            <div className="row nw">
              <IconInput icon={Terminal} placeholder="Parancs a szerveren (pl. give {username} diamond 1)" value={command} onChange={(e) => setCommand(e.target.value)} />
              <button className="btn sm" disabled={!command} onClick={act(() => post(`/admin/users/${id}/command`, { command }), 'Parancs sorba állítva.')}>
                <Send /> Küldés
              </button>
            </div>
          </div>
        )}

        <details className="fold">
          <summary>
            <ChevronRight /> Kreditmozgások ({data.transactions.length})
          </summary>
          <div className="table-wrap">
            <table className="table">
              <tbody>
                {data.transactions.map((t) => (
                  <tr key={t.id}>
                    <td>{t.reason}</td>
                    <td className={`num ${t.amount >= 0 ? 'amount-plus' : 'amount-minus'}`}>{t.amount}</td>
                    <td className="faint nowrap">{date(t.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <details className="fold">
          <summary>
            <ChevronRight /> Kiosztások ({data.deliveries.length})
          </summary>
          <div className="table-wrap">
            <table className="table">
              <tbody>
                {data.deliveries.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <code>{d.command}</code>
                    </td>
                    <td>
                      <DeliveryPill status={d.status} />
                    </td>
                    <td className="faint nowrap">{date(d.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </Modal>
  );
}

// ── Ticketek ─────────────────────────────────────────────────────

export function AdminTickets() {
  const meta = useTicketMeta();
  const [status, setStatus] = useState('active');
  const { data } = useLoad(`/tickets?all=1&status=${status}`, [status]);
  return (
    <>
      <PageHead icon={Ticket} tone="info" title="Ticketek" sub="A játékosok kérdései és bejelentései." />
      <div className="mb">
        <Seg
          value={status}
          onChange={setStatus}
          items={[
            { value: 'active', label: 'Aktív' },
            { value: 'open', label: 'Nyitott' },
            { value: 'answered', label: 'Megválaszolva' },
            { value: 'waiting', label: 'Válaszra vár' },
            { value: 'closed', label: 'Lezárva' },
          ]}
        />
      </div>
      <div className="card">
        <TicketTable tickets={data?.tickets} meta={meta} staff />
      </div>
    </>
  );
}

// ── Termékek ─────────────────────────────────────────────────────

const PRODUCT_HELP = `A termék adatai (JSON). Lehetséges mezők:
  "commands": ["lp user {username} parent addtemp vip 30d"]  – a szerveren futtatott parancsok
  "requireOnline": true   – csak akkor fut, ha a játékos online
  "server": "survival"    – melyik szerveren (alap: bármelyik, "*")
  "rank": "VIP", "days": 30 – a Központban mutatott rang és lejárata
  "cosmetic": "cape_galaxy" – kiosztott kozmetikum azonosítója
  "service": "rename"     – névváltás (a játékos megadja az új nevet)
Helyettesítők: {username} {uuid} {order} {oldname} {newname}`;

export function AdminProducts() {
  const { data, error, load } = useLoad('/admin/products');
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  return (
    <>
      <PageHead
        icon={Package}
        title="Termékek"
        sub="A bolt kínálata. Az ár kreditben értendő; a rejtett termék nem látszik a boltban."
        actions={
          <button className="btn" onClick={() => setEdit({ category: 'rank', name: '', description: '', price: 1000, data: {}, active: true, featured: false, sort: 0 })}>
            <Plus /> Új termék
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={5} />
        ) : !data.products.length ? (
          <Empty icon={Package} title="Még nincs termék" text="Tipp: a szerveren az „npm run cli -- seed” mintatermékeket hoz létre." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Név</th>
                  <th>Kategória</th>
                  <th className="num">Ár</th>
                  <th>Állapot</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.products.map((p) => {
                  const Icon = CAT_ICON[p.category] || Package;
                  return (
                    <tr key={p.id} className="click" onClick={() => setEdit(p)}>
                      <td>
                        <div className="who">
                          <Tile icon={Icon} size="sm" />
                          {p.name}
                          {p.featured && <Pill tone="gold">Népszerű</Pill>}
                        </div>
                      </td>
                      <td className="faint">{data.categories[p.category]}</td>
                      <td className="num">
                        <Credits value={p.price} />
                      </td>
                      <td>
                        {p.active ? (
                          <Pill tone="ok" dot>
                            Látható
                          </Pill>
                        ) : (
                          <Pill tone="gray" dot>
                            Rejtett
                          </Pill>
                        )}
                      </td>
                      <td style={{ width: 30 }}>
                        <Pencil className="chev" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {edit && data && (
        <ProductModal
          product={edit}
          categories={data.categories}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            toast('Termék mentve.');
            load();
          }}
        />
      )}
    </>
  );
}

function ProductModal({ product, categories, onClose, onSaved }) {
  const f = useForm({ ...product, data: JSON.stringify(product.data || {}, null, 2) });
  const save = f.submit(async (v) => {
    let data;
    try {
      data = JSON.parse(v.data || '{}');
    } catch {
      throw new Error('A JSON hibás.');
    }
    const body = { ...v, price: Number(v.price), sort: Number(v.sort) || 0, data };
    if (product.id) await put(`/admin/products/${product.id}`, body);
    else await post('/admin/products', body);
    onSaved();
  });
  return (
    <Modal title={product.id ? 'Termék szerkesztése' : 'Új termék'} icon={Package} onClose={onClose} wide>
      <form className="stack" onSubmit={save}>
        <Alert kind="error">{f.error?.message}</Alert>
        <div className="grid g2">
          <Field label="Név">
            <input value={f.values.name} onChange={f.set('name')} required />
          </Field>
          <Field label="Kategória">
            <select value={f.values.category} onChange={f.set('category')}>
              {Object.entries(categories).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ár (kredit)">
            <input type="number" min="0" value={f.values.price} onChange={f.set('price')} required />
          </Field>
          <Field label="Sorrend">
            <input type="number" value={f.values.sort} onChange={f.set('sort')} />
          </Field>
        </div>
        <Field label="Leírás">
          <textarea value={f.values.description} onChange={f.set('description')} style={{ minHeight: 80 }} />
        </Field>
        <Field label="Kép címe (nem kötelező)">
          <input value={f.values.image || ''} onChange={f.set('image')} placeholder="https://…" />
        </Field>
        <Field label="Adatok (JSON)">
          <textarea value={f.values.data} onChange={f.set('data')} className="mono" style={{ minHeight: 150 }} />
        </Field>
        <pre className="help">{PRODUCT_HELP}</pre>
        <div className="row" style={{ gap: 22 }}>
          <Switch checked={f.values.active} onChange={f.set('active')}>
            Látható a boltban
          </Switch>
          <Switch checked={f.values.featured} onChange={f.set('featured')}>
            „Népszerű” címke
          </Switch>
        </div>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy ? <Spinner inline /> : <CircleCheck />} Mentés
          </button>
          {product.id && (
            <button
              type="button"
              className="btn danger"
              style={{ marginLeft: 'auto' }}
              onClick={async () => {
                if (confirm('Biztosan törlöd? (Ha már vettek belőle, csak elrejtjük.)')) {
                  await del(`/admin/products/${product.id}`);
                  onSaved();
                }
              }}
            >
              <Trash2 /> Törlés
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

// ── Kozmetikumok ─────────────────────────────────────────────────

export function AdminCosmetics() {
  const { data, error, load } = useLoad('/admin/cosmetics');
  const toast = useToast();
  const f = useForm({ id: '', name: '', image: null });
  const save = f.submit(async (v) => {
    await post('/admin/cosmetics', v);
    f.setValues({ id: '', name: '', image: null });
    toast('Kozmetikum mentve.');
    load();
  });
  return (
    <>
      <PageHead icon={Sparkles} tone="pink" title="Kozmetikumok" sub="Köpenyek, amelyeket a boltban árulhatsz, és a Lunarya kliens megjelenít." />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <form className="card pad stack" onSubmit={save}>
          <h2 style={{ margin: 0 }}>Köpeny hozzáadása</h2>
          <p className="faint" style={{ margin: 0 }}>
            64×32-es PNG (vagy HD: 128×64, 256×128, 512×256). A boltban egy „Kliens-kozmetikumok” termék adataiban hivatkozz rá:{' '}
            <code>{'{"cosmetic": "azonosito"}'}</code>
          </p>
          <Alert kind="error">{f.error?.message}</Alert>
          <Field label="Azonosító" hint="Kisbetűk, számok, aláhúzás – pl. cape_galaxy">
            <input value={f.values.id} onChange={f.set('id')} pattern="[a-z0-9_]{2,32}" required />
          </Field>
          <Field label="Név">
            <input value={f.values.name} onChange={f.set('name')} required />
          </Field>
          <Field label="Textúra (PNG)">
            <input
              type="file"
              accept="image/png"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                const url = file ? await fileToDataUrl(file) : null;
                f.setValues((v) => ({ ...v, image: url }));
              }}
            />
          </Field>
          {f.values.image && (
            <div className="summary">
              <CapeFront src={f.values.image} scale={4} />
              <span className="faint">Előnézet (a köpeny eleje)</span>
            </div>
          )}
          <div>
            <button className="btn" disabled={f.busy}>
              <Upload /> Mentés
            </button>
          </div>
        </form>
        <div className="card">
          <CardHead icon={Sparkles} title="Köpenyek" sub={data ? `${data.cosmetics.length} darab` : undefined} />
          <Alert kind="error">{error}</Alert>
          {!data ? (
            <Skeleton rows={3} />
          ) : !data.cosmetics.length ? (
            <Empty icon={Sparkles} title="Még nincs köpeny" />
          ) : (
            <div className="list">
              {data.cosmetics.map((c) => (
                <div key={c.id} className="list-item">
                  {c.texture_hash ? <CapeFront src={`/textures/capes/${c.texture_hash}.png`} scale={3} /> : <Tile icon={Sparkles} size="sm" />}
                  <div className="grow">
                    <div className="title">{c.name}</div>
                    <div className="meta mono">{c.id}</div>
                  </div>
                  <button
                    className="btn ghost sm icon"
                    title="Törlés"
                    onClick={async () => {
                      if (confirm('Törlöd? A játékosoktól is elvész.')) {
                        await del(`/admin/cosmetics/${c.id}`);
                        load();
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ── Hírek ────────────────────────────────────────────────────────

export function AdminNews() {
  const { data, load } = useLoad('/admin/news');
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  return (
    <>
      <PageHead
        icon={Newspaper}
        title="Hírek"
        sub="A hírek a Lunarya weboldal főoldalán és Hírek oldalán jelennek meg."
        actions={
          <button className="btn" onClick={() => setEdit({ title: '', body: '', tag: '', pinned: false })}>
            <Plus /> Új hír
          </button>
        }
      />
      <div className="card">
        {!data ? (
          <Skeleton rows={4} />
        ) : !data.news.length ? (
          <Empty icon={Newspaper} title="Még nincs hír" />
        ) : (
          <div className="list">
            {data.news.map((n) => (
              <a
                key={n.id}
                href="#"
                className="list-item"
                onClick={(e) => {
                  e.preventDefault();
                  setEdit(n);
                }}
              >
                <Tile icon={n.pinned ? Pin : Newspaper} size="sm" tone={n.pinned ? 'gold' : ''} />
                <div className="grow">
                  <div className="title">{n.title}</div>
                  <div className="meta">
                    {n.author || '–'} · {date(n.publishedAt)}
                  </div>
                </div>
                {n.tag && <Pill tone="gray">{n.tag}</Pill>}
                <Pencil size={16} className="faint" />
              </a>
            ))}
          </div>
        )}
      </div>
      {edit && (
        <NewsModal
          item={edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            toast('Hír mentve.');
            load();
          }}
        />
      )}
    </>
  );
}

function NewsModal({ item, onClose, onSaved }) {
  const f = useForm({ ...item, tag: item.tag || '' });
  const save = f.submit(async (v) => {
    if (item.id) await put(`/admin/news/${item.id}`, v);
    else await post('/admin/news', v);
    onSaved();
  });
  return (
    <Modal title={item.id ? 'Hír szerkesztése' : 'Új hír'} icon={Newspaper} onClose={onClose} wide>
      <form className="stack" onSubmit={save}>
        <Alert kind="error">{f.error?.message}</Alert>
        <div className="grid g-21">
          <Field label="Cím">
            <input value={f.values.title} onChange={f.set('title')} required />
          </Field>
          <Field label="Címke" hint="pl. Újdonság, Esemény">
            <input value={f.values.tag} onChange={f.set('tag')} />
          </Field>
        </div>
        <Field label="Szöveg">
          <textarea value={f.values.body} onChange={f.set('body')} style={{ minHeight: 220 }} required />
        </Field>
        <Switch checked={f.values.pinned} onChange={f.set('pinned')}>
          Kiemelt (mindig felül)
        </Switch>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            <CircleCheck /> Mentés
          </button>
          {item.id && (
            <button
              type="button"
              className="btn danger"
              style={{ marginLeft: 'auto' }}
              onClick={async () => {
                if (confirm('Biztosan törlöd?')) {
                  await del(`/admin/news/${item.id}`);
                  onSaved();
                }
              }}
            >
              <Trash2 /> Törlés
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

// ── Kiosztások, fizetések, kiadások, napló ──────────────────────

const DELIVERY = { pending: ['warn', 'Várakozik'], claimed: ['info', 'Folyamatban'], done: ['ok', 'Kész'], failed: ['err', 'Sikertelen'] };

function DeliveryPill({ status }) {
  const [tone, label] = DELIVERY[status] || ['gray', status];
  return (
    <Pill tone={tone} dot>
      {label}
    </Pill>
  );
}

export function AdminDeliveries() {
  const [status, setStatus] = useState('');
  const { data, load } = useLoad(`/admin/deliveries?status=${status}`, [status]);
  return (
    <>
      <PageHead icon={Truck} title="Kiosztások" sub="A szerveren futtatandó parancsok. A Paper-plugin veszi fel és nyugtázza őket." />
      <div className="mb">
        <Seg
          value={status}
          onChange={setStatus}
          items={[
            { value: '', label: 'Mind' },
            { value: 'pending', label: 'Várakozik' },
            { value: 'claimed', label: 'Folyamatban' },
            { value: 'done', label: 'Kész' },
            { value: 'failed', label: 'Sikertelen' },
          ]}
        />
      </div>
      <div className="card">
        {!data ? (
          <Skeleton rows={5} />
        ) : !data.deliveries.length ? (
          <Empty icon={Inbox} title="Nincs kiosztás" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Játékos</th>
                  <th>Parancs</th>
                  <th>Szerver</th>
                  <th>Állapot</th>
                  <th>Létrejött</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.deliveries.map((d) => (
                  <tr key={d.id}>
                    <td style={{ fontWeight: 600 }}>{d.username}</td>
                    <td>
                      <code>{d.command}</code>
                      {d.require_online ? (
                        <span style={{ marginLeft: 6 }}>
                          <Pill tone="gray">online kell</Pill>
                        </span>
                      ) : null}
                    </td>
                    <td className="faint">{d.delivered_by || d.server}</td>
                    <td>
                      <DeliveryPill status={d.status} />
                    </td>
                    <td className="faint nowrap">{date(d.created_at)}</td>
                    <td>
                      {(d.status === 'failed' || d.status === 'claimed') && (
                        <button className="btn outline sm" onClick={() => post(`/admin/deliveries/${d.id}/retry`).then(load)}>
                          <RefreshCw /> Újra
                        </button>
                      )}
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

export function AdminPayments() {
  const { data } = useLoad('/admin/payments');
  const tone = { credited: ['ok', 'Jóváírva'], reversed: ['err', 'Visszavonva'] };
  return (
    <>
      <PageHead icon={CreditCard} tone="gold" title="Fizetések" sub="A Tebexen keresztül érkezett kreditvásárlások." />
      <div className="card">
        {!data ? (
          <Skeleton rows={5} />
        ) : !data.payments.length ? (
          <Empty icon={CreditCard} title="Még nem érkezett fizetés" text="A Tebex webhookja ide írja a sikeres és a visszatérített fizetéseket." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Tranzakció</th>
                  <th>Játékos</th>
                  <th className="num">Kredit</th>
                  <th className="num">Összeg</th>
                  <th>Állapot</th>
                  <th>Időpont</th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((p) => {
                  const [t, l] = tone[p.status] || ['warn', p.status];
                  return (
                    <tr key={p.transaction_id}>
                      <td>
                        <code>{p.transaction_id}</code>
                      </td>
                      <td style={{ fontWeight: 600 }}>{p.username || '–'}</td>
                      <td className="num">
                        <Credits value={p.credits} />
                      </td>
                      <td className="num">
                        {p.price} {p.currency}
                      </td>
                      <td>
                        <Pill tone={t} dot>
                          {l}
                        </Pill>
                      </td>
                      <td className="faint nowrap">{date(p.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

export function AdminReleases() {
  const { data, load } = useLoad('/admin/releases');
  const toast = useToast();
  const f = useForm({ version: '', url: '', sha256: '', notes: '', mandatory: false });
  const save = f.submit(async (v) => {
    await post('/admin/releases', v);
    f.setValues({ version: '', url: '', sha256: '', notes: '', mandatory: false });
    toast('Kiadás közzétéve – a launcherek a következő indításkor frissülnek.');
    load();
  });
  return (
    <>
      <PageHead icon={Rocket} title="Launcher-kiadások" sub="A launcher induláskor innen nézi meg a legfrissebb verziót. Ha itt nincs kiadás, a GitHub legfrissebbjét használja." />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <form className="card pad stack" onSubmit={save}>
          <h2 style={{ margin: 0 }}>Új kiadás</h2>
          <Alert kind="error">{f.error?.message}</Alert>
          <Field label="Verzió" hint="pl. 1.2.0 – nagyobb kell legyen, mint a jelenlegi">
            <input value={f.values.version} onChange={f.set('version')} required />
          </Field>
          <Field label="LunaryaLauncher.exe letöltési címe (https)">
            <input value={f.values.url} onChange={f.set('url')} required />
          </Field>
          <Field label="SHA-256" hint="PowerShellben: Get-FileHash LunaryaLauncher.exe">
            <input className="mono" value={f.values.sha256} onChange={f.set('sha256')} required />
          </Field>
          <Field label="Újdonságok">
            <textarea value={f.values.notes} onChange={f.set('notes')} style={{ minHeight: 90 }} />
          </Field>
          <Switch checked={f.values.mandatory} onChange={f.set('mandatory')}>
            Kötelező frissítés
          </Switch>
          <div>
            <button className="btn" disabled={f.busy}>
              <Rocket /> Közzététel
            </button>
          </div>
        </form>
        <div className="card">
          <CardHead icon={Rocket} title="Kiadások" />
          {!data ? (
            <Skeleton rows={3} />
          ) : !data.releases.length ? (
            <Empty icon={Rocket} title="Nincs kiadás a Központban" text="A launcherek a GitHub legfrissebb kiadását kapják (GITHUB_REPO)." />
          ) : (
            <div className="list">
              {data.releases.map((r) => (
                <div key={r.version} className="list-item">
                  <Tile icon={Rocket} size="sm" />
                  <div className="grow">
                    <div className="title row tight">
                      v{r.version} {r.mandatory ? <Pill tone="warn">kötelező</Pill> : null}
                    </div>
                    <div className="meta">{date(r.created_at)}</div>
                  </div>
                  <button className="btn ghost sm icon" title="Törlés" onClick={() => del(`/admin/releases/${r.version}`).then(load)}>
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function AdminAudit() {
  const { data } = useLoad('/admin/audit');
  return (
    <>
      <PageHead icon={ScrollText} title="Napló" sub="Minden fontos művelet: ki, mikor, mit csinált." />
      <div className="card">
        {!data ? (
          <Skeleton rows={8} />
        ) : !data.entries.length ? (
          <Empty icon={Activity} title="Még üres a napló" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Időpont</th>
                  <th>Ki</th>
                  <th>Művelet</th>
                  <th>Cél</th>
                  <th>Adat</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((e) => (
                  <tr key={e.id}>
                    <td className="faint nowrap">{date(e.created_at)}</td>
                    <td style={{ fontWeight: 600 }}>{e.actor || '–'}</td>
                    <td>
                      <code>{e.action}</code>
                    </td>
                    <td className="faint">{e.target}</td>
                    <td className="faint" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={e.data}>
                      {e.data}
                    </td>
                    <td className="faint mono">{e.ip}</td>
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

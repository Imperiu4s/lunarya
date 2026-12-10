// Adminfelület: áttekintés, felhasználók, ticketek, termékek, kozmetikumok, hírek, kiosztások,
// fizetések, launcher-kiadások, napló. Ki mit lát, azt a jogai döntik el (perms.js).
import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Award,
  BadgePercent,
  Ban,
  Dices,
  KeyRound,
  Mail,
  Settings2,
  Shirt,
  X,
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
  ListTodo,
  Terminal,
  Trash2,
  Truck,
  Upload,
  UserPlus,
  Users,
  Ticket,
  TrendingUp,
} from 'lucide-react';
import { ago, date, del, fileToDataUrl, get, num, post, put } from '../../api.js';
import { can, useAuth } from '../../auth.jsx';
import { CapeFront } from '../../components/Skin.jsx';
import { Badge, Bars, ConfirmButton, dayLabel, duration, fromLocalInput, toLocalInput, useLoad } from '../../components/extra.jsx';
import { adminRoutePerm } from '../../components/Layout.jsx';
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

/** Minden adminoldal a saját jogát kéri; aki nem kapta meg, az áttekintésre kerül. */
export function AdminLayout() {
  const { user } = useAuth();
  const loc = useLocation();
  const need = adminRoutePerm(loc.pathname);
  if (need && !(need === 'admin' ? user.role === 'admin' : can(user, need))) return <Navigate to="/admin" replace />;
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
              <Stat icon={ListTodo} tone="info" label="Nyitott teendők" value={num(data.openTasks ?? 0)} foot={<Link to="/admin/teendok">Teendők <ChevronRight /></Link>} />
              <Stat
                icon={Truck}
                tone={data.failedDeliveries ? 'err' : 'info'}
                label="Kiosztásra vár / sikertelen"
                value={`${num(data.pendingDeliveries)} / ${num(data.failedDeliveries)}`}
                foot={<Link to="/admin/kiosztasok">Kiosztások <ChevronRight /></Link>}
              />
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

const SORTS = [
  ['new', 'Legújabb'],
  ['old', 'Legrégebbi'],
  ['az', 'Név (A–Z)'],
  ['za', 'Név (Z–A)'],
  ['active', 'Utoljára aktív'],
  ['playtime', 'Legtöbb játékidő'],
  ['credits', 'Legtöbb kredit'],
];

export function AdminUsers() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('new');
  const [page, setPage] = useState(0);
  const { data, error, load } = useLoad(`/admin/users?q=${encodeURIComponent(q)}&sort=${sort}&page=${page}`, [q, sort, page]);
  const { data: stats } = useLoad('/admin/users-stats');
  const [open, setOpen] = useState(null);
  const toast = useToast();

  // a játékos profiljáról érkezve (?nev=) egyből az adatlap nyílik meg
  useEffect(() => {
    const name = params.get('nev');
    if (!name) return;
    get(`/admin/user-by-name?name=${encodeURIComponent(name)}`)
      .then((r) => setOpen(r.user.id))
      .catch((e) => toast(e.message, 'error'));
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <PageHead icon={Users} title="Regisztrált játékosok" sub="Keresés, rendezés, és minden művelet a játékos adatlapján." />
      {stats && (
        <div className="grid g-dash mb">
          <div className="card">
            <CardHead icon={UserPlus} title="Új regisztrációk" sub="Az elmúlt 30 napban" />
            <div className="card-body">
              <Bars items={stats.days.map((d) => ({ label: dayLabel(d.day, true), value: d.count, title: `${dayLabel(d.day, true)}: ${d.count} fő` }))} labelEvery={5} height={120} />
            </div>
          </div>
          <div className="grid g2" style={{ alignContent: 'start' }}>
            <Stat icon={Users} label="Összes fiók" value={num(stats.total)} />
            <Stat icon={Gamepad2} tone="ok" label="Most online" value={num(stats.online)} />
            <Stat icon={MailCheck} tone="info" label="Megerősített" value={num(stats.verified)} />
            <Stat icon={Ban} tone="err" label="Kitiltva" value={num(stats.banned)} />
          </div>
        </div>
      )}
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(0);
          setQ(search);
        }}
      >
        <div className="search">
          <IconInput icon={Search} placeholder="Keresés név vagy e-mail alapján…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select
          value={sort}
          onChange={(e) => {
            setPage(0);
            setSort(e.target.value);
          }}
          style={{ maxWidth: 210 }}
          aria-label="Rendezés"
        >
          {SORTS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button className="btn">Keresés</button>
      </form>
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={6} />
        ) : !data.users.length ? (
          <Empty icon={Search} title="Nincs találat" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Játékos</th>
                    <th>E-mail</th>
                    <th>Szerep</th>
                    <th className="num">Kredit</th>
                    <th className="num">Játékidő</th>
                    <th>Utoljára aktív</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((u) => (
                    <tr key={u.id} className="click" onClick={() => setOpen(u.id)}>
                      <td>
                        <div className="who">
                          <span className="face-wrap">
                            <Face skin={u.skin?.url} size={30} />
                            {u.lastSeenAt > Date.now() - 90_000 && <span className="status-dot on" />}
                          </span>
                          <span>{u.username}</span>
                          {u.banned && <Pill tone="err">{u.banExpiresAt ? 'Ideiglenesen kitiltva' : 'Kitiltva'}</Pill>}
                          {u.rank && <Pill tone="gold">{u.rank}</Pill>}
                        </div>
                      </td>
                      <td className="faint">
                        {u.email} {!u.emailVerified && <Pill tone="warn">nincs megerősítve</Pill>}
                      </td>
                      <td>{u.role === 'user' ? <span className="faint">{u.perms?.length ? 'Egyedi jogok' : 'Játékos'}</span> : <Pill icon={ShieldCheck}>{ROLE_LABEL[u.role]}</Pill>}</td>
                      <td className="num">
                        <Credits value={u.credits} />
                      </td>
                      <td className="num faint">{duration(u.playtime, true)}</td>
                      <td className="faint nowrap">{ago(u.lastSeenAt || u.lastJoinAt)}</td>
                      <td style={{ width: 30 }}>
                        <ChevronRight className="chev" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="spread card-body">
              <span className="faint">
                {num(data.total)} találat · {page + 1}. oldal
              </span>
              <div className="row tight">
                <button className="btn outline sm" disabled={!page} onClick={() => setPage((p) => p - 1)}>
                  Előző
                </button>
                <button className="btn outline sm" disabled={(page + 1) * 50 >= data.total} onClick={() => setPage((p) => p + 1)}>
                  Következő
                </button>
              </div>
            </div>
          </>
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

const BAN_TIMES = [
  ['', 'Végleges'],
  ['60', '1 óra'],
  ['360', '6 óra'],
  ['1440', '1 nap'],
  ['4320', '3 nap'],
  ['10080', '7 nap'],
  ['43200', '30 nap'],
];

function UserModal({ id, onClose }) {
  const { user: me } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const { data, error, load } = useLoad(`/admin/users/${id}`, [id]);
  const [tab, setTab] = useState('main');
  const manage = can(me, 'users.manage');
  const badgesOk = manage || can(me, 'badges');
  const admin = me.role === 'admin';
  const [lists, setLists] = useState({ products: [], cosmetics: [], badges: [], perms: null });
  const credits = useForm({ amount: '', reason: '' });
  const ban = useForm({ reason: '', minutes: '' });
  const email = useForm({ email: '' });
  const disc = useForm({ percent: '', days: '' });
  const [spins, setSpins] = useState('');
  const [grant, setGrant] = useState('');
  const [command, setCommand] = useState('');
  const [cosm, setCosm] = useState('');
  const [skinBan, setSkinBan] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [perms, setPerms] = useState(null);

  useEffect(() => {
    const opt = (p) => get(p).catch(() => null);
    Promise.all([
      manage ? opt('/admin/products') : null,
      manage ? opt('/admin/cosmetics') : null,
      badgesOk ? opt('/admin/badges') : null,
      admin ? opt('/admin/perms') : null,
    ]).then(([p, c, b, pr]) => setLists({ products: p?.products || [], cosmetics: c?.cosmetics || [], badges: b?.badges || [], perms: pr }));
  }, [manage, badgesOk, admin]);
  useEffect(() => {
    if (data) setPerms(data.ownPerms);
  }, [data]);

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
  const owned = new Set(data.cosmetics.map((c) => c.cosmetic_id));
  const hasBadge = new Set(data.badges.map((b) => b.id));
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
        <Seg
          value={tab}
          onChange={setTab}
          items={[
            { value: 'main', label: 'Adatok', icon: Users },
            ...(badgesOk ? [{ value: 'items', label: 'Jutalmak', icon: Gift }] : []),
            { value: 'security', label: 'Biztonság', icon: ShieldCheck },
            { value: 'history', label: 'Előzmények', icon: ScrollText },
          ]}
        />

        {tab === 'main' && (
          <>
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
                <dt>Utoljára aktív</dt>
                <dd>{data.lastSeenAt > Date.now() - 90_000 ? `Online · ${data.lastServer || ''}` : ago(data.lastSeenAt || u.lastJoinAt)}</dd>
              </div>
              <div>
                <dt>Játékidő</dt>
                <dd>{duration(data.playtime)}</dd>
              </div>
              <div>
                <dt>Casino pörgetés</dt>
                <dd>{num(u.casinoSpins)}</dd>
              </div>
              <div>
                <dt>Egyéni kedvezmény</dt>
                <dd>{u.discount ? `${u.discount}%${u.discountExpiresAt ? ` · ${date(u.discountExpiresAt, false)}-ig` : ''}` : '–'}</dd>
              </div>
              <div>
                <dt>Creator kód</dt>
                <dd>{data.creatorCode || '–'}</dd>
              </div>
            </dl>
            {data.badges.length > 0 && (
              <div className="row tight">
                {data.badges.map((b) => (
                  <Badge key={b.id} badge={b} small />
                ))}
              </div>
            )}
            <div className="faint">
              UUID: <code>{u.uuid}</code>
            </div>

            {manage && (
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
                  <span className="muted">
                    Indok: {u.banReason || '–'}
                    {u.banExpiresAt ? ` · lejár: ${date(u.banExpiresAt)}` : ' · végleges'}
                  </span>
                  <button className="btn outline sm" onClick={act(() => post(`/admin/users/${id}/ban`, { banned: false }), 'Kitiltás feloldva.')}>
                    Kitiltás feloldása
                  </button>
                </div>
              ) : (
                <div className="row nw">
                  <input placeholder="Indok" value={ban.values.reason} onChange={ban.set('reason')} />
                  <select value={ban.values.minutes} onChange={ban.set('minutes')} style={{ maxWidth: 130 }} aria-label="Időtartam">
                    {BAN_TIMES.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn danger sm"
                    onClick={act(
                      () => post(`/admin/users/${id}/ban`, { banned: true, reason: ban.values.reason, ...(ban.values.minutes ? { minutes: Number(ban.values.minutes) } : {}) }),
                      'Kitiltva.',
                    )}
                  >
                    <Ban /> Kitiltás
                  </button>
                </div>
              )}
            </div>

            {manage && (
              <div className="panel stack s">
                <div className="title" style={{ marginBottom: 2 }}>
                  <Settings2 /> Műveletek
                </div>
                <div className="row">
                  {admin && (
                    <select style={{ maxWidth: 200 }} value={u.role} onChange={(e) => act(() => post(`/admin/users/${id}/role`, { role: e.target.value }), 'Szerep módosítva.')()}>
                      <option value="user">Játékos</option>
                      <option value="support">Support</option>
                      <option value="admin">Admin</option>
                    </select>
                  )}
                  {!u.emailVerified && (
                    <button className="btn outline sm" onClick={act(() => post(`/admin/users/${id}/verify`), 'E-mail megerősítve.')}>
                      <MailCheck /> E-mail megerősítése
                    </button>
                  )}
                  <button className="btn outline sm" onClick={act(() => post(`/admin/users/${id}/logout-all`), 'Kijelentkeztetve mindenhonnan.')}>
                    <LogOut /> Kijelentkeztetés mindenhonnan
                  </button>
                  {can(me, 'logs') && (
                    <button className="btn ghost sm" onClick={() => nav(`/admin/naplo?user=${encodeURIComponent(u.username)}`)}>
                      <ScrollText /> Napló
                    </button>
                  )}
                </div>
                <form
                  className="row nw"
                  onSubmit={email.submit(async (v) => {
                    await post(`/admin/users/${id}/email`, v);
                    email.setValues({ email: '' });
                    toast('E-mail-cím módosítva.');
                    load();
                  })}
                >
                  <IconInput icon={Mail} type="email" placeholder="Új e-mail-cím" value={email.values.email} onChange={email.set('email')} required />
                  <button className="btn sm">Módosítás</button>
                </form>
                {email.error && <span className="field-error">{email.error.message}</span>}
                <div className="row nw">
                  <select value={grant} onChange={(e) => setGrant(e.target.value)}>
                    <option value="">Termék ajándékozása…</option>
                    {lists.products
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

            {admin && u.role !== 'admin' && u.id !== me.id && (
              <div className="panel danger-zone stack s">
                <div className="title">
                  <Trash2 /> Fiók végleges törlése
                </div>
                <p className="faint" style={{ margin: 0 }}>
                  Minden adata törlődik (kredit, vásárlások, kozmetikumok). Nem vonható vissza. A megerősítéshez írd be a nevét: <strong>{u.username}</strong>
                </p>
                <div className="row nw">
                  <input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={u.username} />
                  <button
                    className="btn danger sm"
                    disabled={confirmName !== u.username}
                    onClick={async () => {
                      try {
                        await del(`/admin/users/${id}`, { confirm: confirmName });
                        toast(`${u.username} fiókja törölve.`);
                        onClose();
                      } catch (e) {
                        toast(e.message, 'error');
                      }
                    }}
                  >
                    <Trash2 /> Törlés
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'items' && (
          <>
            {manage && (
              <div className="grid g2">
                <form
                  className="panel stack s"
                  onSubmit={disc.submit(async (v) => {
                    await post(`/admin/users/${id}/discount`, { percent: Number(v.percent) || 0, days: v.days ? Number(v.days) : null });
                    disc.setValues({ percent: '', days: '' });
                    toast('Kedvezmény mentve.');
                    load();
                  })}
                >
                  <div className="title">
                    <BadgePercent /> Egyéni kedvezmény
                  </div>
                  <Alert kind="error">{disc.error?.message}</Alert>
                  <div className="row nw">
                    <input type="number" min="0" max="90" placeholder="% (0 = törlés)" value={disc.values.percent} onChange={disc.set('percent')} required />
                    <input type="number" min="1" placeholder="Napig (üres = örök)" value={disc.values.days} onChange={disc.set('days')} />
                    <button className="btn sm">Mentés</button>
                  </div>
                </form>
                <div className="panel stack s">
                  <div className="title">
                    <Dices /> Casino pörgetés ({num(u.casinoSpins)})
                  </div>
                  <div className="row nw">
                    <input type="number" placeholder="+3 / -1" value={spins} onChange={(e) => setSpins(e.target.value)} />
                    <button
                      className="btn sm"
                      disabled={!Number(spins)}
                      onClick={act(async () => {
                        await post(`/admin/users/${id}/spins`, { amount: Number(spins) });
                        setSpins('');
                      }, 'Pörgetések módosítva.')}
                    >
                      Mentés
                    </button>
                  </div>
                </div>
              </div>
            )}
            <div className="panel stack s">
              <div className="title">
                <Award /> Jelvények
              </div>
              {!lists.badges.length ? (
                <span className="faint">Még nincs jelvény. Az Adminfelület → Jelvények oldalon hozhatsz létre.</span>
              ) : (
                <div className="row tight">
                  {lists.badges.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`toggle-chip${hasBadge.has(b.id) ? ' on' : ''}`}
                      title={hasBadge.has(b.id) ? 'Kattints az elvételhez' : 'Kattints a kiosztáshoz'}
                      onClick={act(() => post(`/admin/users/${id}/badges`, { badgeId: b.id, on: !hasBadge.has(b.id) }), hasBadge.has(b.id) ? 'Jelvény elvéve.' : 'Jelvény kiosztva.')}
                    >
                      <Badge badge={b} small />
                    </button>
                  ))}
                </div>
              )}
            </div>
            {manage && (
              <div className="panel stack s">
                <div className="title">
                  <Sparkles /> Kozmetikumok ({owned.size})
                </div>
                <div className="row tight">
                  {lists.cosmetics
                    .filter((c) => owned.has(c.id))
                    .map((c) => (
                      <span key={c.id} className="pill gray">
                        {c.name}
                        <button type="button" className="x" title="Elvétel" onClick={act(() => post(`/admin/users/${id}/cosmetics`, { cosmeticId: c.id, on: false }), 'Kozmetikum elvéve.')}>
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  {!owned.size && <span className="faint">Nincs kozmetikuma.</span>}
                </div>
                <div className="row nw">
                  <select value={cosm} onChange={(e) => setCosm(e.target.value)}>
                    <option value="">Kozmetikum adása…</option>
                    {lists.cosmetics
                      .filter((c) => !owned.has(c.id))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                  <button className="btn sm" disabled={!cosm} onClick={act(() => post(`/admin/users/${id}/cosmetics`, { cosmeticId: cosm }).then(() => setCosm('')), 'Kozmetikum kiosztva.')}>
                    <Gift /> Adás
                  </button>
                </div>
                <div className="row">
                  <button className="btn outline sm" onClick={act(() => post(`/admin/users/${id}/cosmetics`, { all: 'give' }), 'Minden kozmetikum kiosztva.')}>
                    Mindet megadja
                  </button>
                  <ConfirmButton className="btn ghost sm" onConfirm={act(() => post(`/admin/users/${id}/cosmetics`, { all: 'take' }), 'Minden kozmetikum elvéve.')}>
                    Mindet elveszi
                  </ConfirmButton>
                </div>
              </div>
            )}
            {manage && (
              <div className="panel stack s">
                <div className="title">
                  <Shirt /> Skin
                </div>
                {u.skin ? (
                  <div className="row nw">
                    <Face skin={u.skin.url} size={40} />
                    <label className="check grow">
                      <input type="checkbox" checked={skinBan} onChange={(e) => setSkinBan(e.target.checked)} />
                      <span>A kép tiltása is (utána senki sem töltheti fel)</span>
                    </label>
                    <button className="btn danger sm" onClick={act(() => post(`/admin/users/${id}/skin-remove`, { ban: skinBan }), skinBan ? 'Skin törölve és tiltva.' : 'Skin törölve.')}>
                      <Trash2 /> Törlés
                    </button>
                  </div>
                ) : (
                  <span className="faint">Az alap skint használja.</span>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'security' && (
          <>
            <div className="panel stack s">
              <div className="title">
                <ShieldCheck /> Kétlépcsős azonosítás
              </div>
              <div className="spread">
                {u.twoFactor ? (
                  <Pill tone="ok" dot>
                    Bekapcsolva
                  </Pill>
                ) : (
                  <span className="faint">Nincs bekapcsolva.</span>
                )}
                {u.twoFactor && manage && (
                  <ConfirmButton className="btn outline sm" onConfirm={act(() => post(`/admin/users/${id}/2fa-reset`), 'A kétlépcsős azonosítás kikapcsolva.')}>
                    Visszaállítás (kikapcsolás)
                  </ConfirmButton>
                )}
              </div>
            </div>
            {admin && lists.perms && perms && (
              <div className="panel stack s">
                <div className="title">
                  <KeyRound /> Egyedi jogok
                </div>
                <p className="faint" style={{ margin: 0 }}>
                  A szerepe ({ROLE_LABEL[u.role]}) alapjogai mellé adhatók. Az admin mindent elér. A „Média naptár” jog önmagában nem ad adminfelületet.
                </p>
                <div className="perm-grid">
                  {Object.entries(lists.perms.labels).map(([k, l]) => (
                    <label key={k} className="check">
                      <input type="checkbox" checked={perms.includes(k)} onChange={(e) => setPerms((p) => (e.target.checked ? [...p, k] : p.filter((x) => x !== k)))} />
                      <span>{l}</span>
                    </label>
                  ))}
                </div>
                <div>
                  <button className="btn sm" onClick={act(() => put(`/admin/users/${id}/perms`, { perms }), 'Jogok mentve.')}>
                    Jogok mentése
                  </button>
                </div>
              </div>
            )}
            <details className="fold" open>
              <summary>
                <ChevronRight /> Aktív munkamenetek ({data.sessionList.length})
              </summary>
              <div className="table-wrap">
                <table className="table">
                  <tbody>
                    {data.sessionList.map((s, i) => (
                      <tr key={i}>
                        <td>{s.kind === 'launcher' ? 'Launcher' : 'Böngésző'}</td>
                        <td className="faint ellipsis" style={{ maxWidth: 260 }} title={s.device}>
                          {s.device}
                        </td>
                        <td className="faint mono">{s.ip}</td>
                        <td className="faint nowrap">{ago(s.last_used_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <details className="fold">
              <summary>
                <ChevronRight /> Belépések ({data.logins.length})
              </summary>
              <div className="table-wrap">
                <table className="table">
                  <tbody>
                    {data.logins.map((l, i) => (
                      <tr key={i}>
                        <td>{l.action === 'login.launcher' ? 'Launcher' : 'Web'}</td>
                        <td className="faint mono">{l.ip}</td>
                        <td className="faint nowrap">{date(l.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}

        {tab === 'history' && (
          <>
            <details className="fold" open>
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
          </>
        )}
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
  const initial = product.data || {};
  const f = useForm({
    ...product,
    until: toLocalInput(initial.until),
    cosmetics: Array.isArray(initial.cosmetics) ? initial.cosmetics : [],
    data: JSON.stringify(Object.fromEntries(Object.entries(initial).filter(([k]) => k !== 'until' && k !== 'cosmetics')), null, 2),
  });
  const { data: cos } = useLoad('/admin/cosmetics');
  const save = f.submit(async (v) => {
    let data;
    try {
      data = JSON.parse(v.data || '{}');
    } catch {
      throw new Error('A JSON hibás.');
    }
    if (v.until) data.until = fromLocalInput(v.until);
    if (v.cosmetics.length) data.cosmetics = v.cosmetics;
    const { until: _u, cosmetics: _c, ...rest } = v;
    const body = { ...rest, price: Number(v.price), sort: Number(v.sort) || 0, data };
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
        <div className="grid g2">
          <Field label="Kép címe (nem kötelező)">
            <input value={f.values.image || ''} onChange={f.set('image')} placeholder="https://…" />
          </Field>
          <Field label="Kapható eddig (nem kötelező)" hint="Utána magától eltűnik a boltból.">
            <input type="datetime-local" value={f.values.until} onChange={f.set('until')} />
          </Field>
        </div>
        {cos?.cosmetics.length > 0 && (
          <Field label="A csomagban lévő kozmetikumok" hint="Vásárláskor mind a játékoshoz kerül.">
            <div className="row tight">
              {cos.cosmetics.map((c) => {
                const on = f.values.cosmetics.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`toggle-chip${on ? ' on' : ''}`}
                    onClick={() => f.setValues((x) => ({ ...x, cosmetics: on ? x.cosmetics.filter((i) => i !== c.id) : [...x.cosmetics, c.id] }))}
                  >
                    {on && <CircleCheck size={14} />} {c.name}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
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
  const toast = useToast();
  const f = useForm({ ...item, tag: item.tag || '', newsletter: false });
  const save = f.submit(async (v) => {
    if (item.id) await put(`/admin/news/${item.id}`, v);
    else {
      const r = await post('/admin/news', v);
      if (v.newsletter) toast(`Hírlevél küldése ${num(r.mailed || 0)} feliratkozónak a háttérben.`, 'info');
    }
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
        <div className="row" style={{ gap: 22 }}>
          <Switch checked={f.values.pinned} onChange={f.set('pinned')}>
            Kiemelt (mindig felül)
          </Switch>
          {!item.id && (
            <Switch checked={f.values.newsletter} onChange={f.set('newsletter')}>
              Hírlevélként is elküldöm a feliratkozóknak
            </Switch>
          )}
        </div>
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

function PaymentConfig() {
  const { data } = useLoad('/admin/payments/config');
  if (!data) return null;
  const ok = (v) => (v ? <Pill tone="ok" dot>Beállítva</Pill> : <Pill tone="err" dot>Hiányzik</Pill>);
  return (
    <div className="card mb">
      <CardHead icon={Settings2} title="Fizetés beállításai" sub="A kulcsok a szerver .env fájljában vannak, itt csak az állapotuk látszik." />
      <div className="card-body stack s">
        <dl className="kv" style={{ margin: 0 }}>
          <div>
            <dt>Tebex nyilvános kulcs</dt>
            <dd>{ok(data.publicToken)}</dd>
          </div>
          <div>
            <dt>Webhook titok</dt>
            <dd>{ok(data.webhookSecret)}</dd>
          </div>
          <div>
            <dt>Vásárlások</dt>
            <dd>{data.shopLock ? <Pill tone="warn" dot>Leállítva</Pill> : <Pill tone="ok" dot>Engedélyezve</Pill>}</dd>
          </div>
          <div>
            <dt>Kreditcsomagok</dt>
            <dd>{data.packages.length ? data.packages.map((p) => `${num(p.credits)} kredit`).join(', ') : '–'}</dd>
          </div>
        </dl>
        <div className="faint">
          Webhook címe a Tebexben: <code>{data.webhookUrl}</code>
        </div>
      </div>
    </div>
  );
}

export function AdminPayments() {
  const { data } = useLoad('/admin/payments');
  const tone = { credited: ['ok', 'Jóváírva'], reversed: ['err', 'Visszavonva'] };
  return (
    <>
      <PageHead icon={CreditCard} tone="gold" title="Fizetések" sub="A Tebexen keresztül érkezett kreditvásárlások." />
      <PaymentConfig />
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
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('all');
  const [who, setWho] = useState(params.get('user') || '');
  const [applied, setApplied] = useState(params.get('user') || '');
  const path =
    tab === 'credits'
      ? `/admin/logs/credits?user=${encodeURIComponent(applied)}`
      : `/admin/audit?user=${encodeURIComponent(applied)}${tab === 'staff' ? '&kind=staff' : ''}`;
  const { data, error } = useLoad(path, [path]);
  return (
    <>
      <PageHead icon={ScrollText} title="Napló" sub="Minden fontos művelet és kreditmozgás: ki, mikor, mit csinált." />
      <div className="toolbar">
        <Seg
          value={tab}
          onChange={setTab}
          items={[
            { value: 'all', label: 'Minden művelet', icon: Activity },
            { value: 'staff', label: 'Csapat műveletei', icon: ShieldCheck },
            { value: 'credits', label: 'Vásárlás- és kreditnapló', icon: Gem },
          ]}
        />
        <form
          className="row nw grow"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(who.trim());
            setParams(who.trim() ? { user: who.trim() } : {}, { replace: true });
          }}
        >
          <IconInput icon={Search} placeholder="Szűrés játékosra (név)" value={who} onChange={(e) => setWho(e.target.value)} />
          <button className="btn outline">Szűrés</button>
          {applied && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setWho('');
                setApplied('');
                setParams({}, { replace: true });
              }}
            >
              <X /> Törlés
            </button>
          )}
        </form>
      </div>
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={8} />
        ) : !data.entries.length ? (
          <Empty icon={Activity} title={applied ? 'Erre a játékosra nincs bejegyzés' : 'Még üres a napló'} />
        ) : tab === 'credits' ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Időpont</th>
                  <th>Játékos</th>
                  <th>Leírás</th>
                  <th className="num">Összeg</th>
                  <th className="num">Egyenleg</th>
                  <th>Ki végezte</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((t) => (
                  <tr key={t.id}>
                    <td className="faint nowrap">{date(t.created_at)}</td>
                    <td style={{ fontWeight: 600 }}>{t.username}</td>
                    <td>{t.reason}</td>
                    <td className={`num ${t.amount >= 0 ? 'amount-plus' : 'amount-minus'}`}>
                      {t.amount >= 0 ? '+' : ''}
                      {num(t.amount)}
                    </td>
                    <td className="num faint">{num(t.balance_after)}</td>
                    <td className="faint">{t.actor || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
                    <td className="faint ellipsis" style={{ maxWidth: 260 }} title={e.data}>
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

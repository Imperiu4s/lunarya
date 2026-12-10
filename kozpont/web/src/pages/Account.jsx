// A játékos fiókja: áttekintés, skin és köpeny, előzmények, beállítások.
import { useEffect, useRef, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Ban,
  CalendarDays,
  CircleSlash,
  Crown,
  Download,
  Footprints,
  Gamepad2,
  Gem,
  Gift,
  History as HistoryIcon,
  KeyRound,
  LifeBuoy,
  LogOut,
  Mail,
  MailWarning,
  Monitor,
  Package,
  PersonStanding,
  RotateCw,
  Server,
  Settings as SettingsIcon,
  Shirt,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  Zap,
  Check,
} from 'lucide-react';
import { ago, date, del, fileToDataUrl, get, num, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useServerStatus } from '../components/Layout.jsx';
import { CapeFront, SkinCanvas } from '../components/Skin.jsx';
import {
  Alert,
  CardHead,
  CopyButton,
  Credits,
  Empty,
  Field,
  PageHead,
  PasswordInput,
  Pill,
  Seg,
  Skeleton,
  Spinner,
  Stat,
  Strength,
  Tile,
  fieldFail,
  useForm,
  useToast,
} from '../components/ui.jsx';

/** Minden fiókoldal fölött: kitiltás és meg nem erősített e-mail jelzése. */
export function AccountLayout() {
  return (
    <>
      <AccountNotices />
      <Outlet />
    </>
  );
}

function AccountNotices() {
  const { user, site } = useAuth();
  const toast = useToast();
  const [sent, setSent] = useState(false);
  return (
    <div className="stack" style={{ marginBottom: user.banned || (!user.emailVerified && site.emailVerification) ? 22 : 0 }}>
      {user.banned && (
        <Alert kind="error" title="A fiókod ki van tiltva">
          {user.banReason ? `Indok: ${user.banReason}. ` : ''}Ha szerinted tévedés, <Link to="/ticketek/uj">nyiss ticketet</Link> a „Kitiltás fellebbezése” kategóriában.
        </Alert>
      )}
      {!user.emailVerified && site.emailVerification && (
        <Alert
          kind="warn"
          title="Erősítsd meg az e-mail-címed"
          action={
            <button
              className="btn outline sm"
              disabled={sent}
              onClick={() =>
                post('/auth/resend-verification')
                  .then(() => {
                    setSent(true);
                    toast('Elküldtük a megerősítő levelet.');
                  })
                  .catch((e) => toast(e.message, 'error'))
              }
            >
              <MailWarning /> {sent ? 'Elküldve' : 'Levél újraküldése'}
            </button>
          }
        >
          Küldtünk egy linket ide: <strong>{user.email}</strong>. Amíg nem kattintasz rá, nem léphetsz be a launcherbe és nem vásárolhatsz.
        </Alert>
      )}
    </div>
  );
}

// ── Áttekintés ───────────────────────────────────────────────────

export function Dashboard() {
  const { user, site } = useAuth();
  const [orders, setOrders] = useState(null);
  const [cos, setCos] = useState(null);
  const status = useServerStatus();
  useEffect(() => {
    get('/me/orders').then((r) => setOrders(r.orders)).catch(() => setOrders([]));
    get('/me/cosmetics').then(setCos).catch(() => {});
  }, []);
  const cape = cos?.cosmetics.find((c) => c.id === cos.equipped)?.texture;
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Jó éjszakát' : hour < 10 ? 'Jó reggelt' : hour < 18 ? 'Szia' : 'Jó estét';

  return (
    <div className="stack l">
      <section className="card glow welcome">
        <div className="text">
          <div className="eyebrow">
            <Sparkles size={15} /> {user.rank ? `${user.rank} rang` : 'Lunarya játékos'}
          </div>
          <h1>
            {greet}, <span className="gradient-text">{user.username}</span>!
          </h1>
          <p className="muted" style={{ maxWidth: 520 }}>
            Töltsd le a Lunarya klienst, lépj be ezzel a fiókkal, és már csatlakozhatsz is. A szerverre csak a Lunarya klienssel lehet
            fellépni.
          </p>
          <div className="row mt-s">
            {(site.downloadUrl || site.websiteUrl) && (
              <a className="btn" href={site.downloadUrl || `${site.websiteUrl}/letoltes`}>
                <Download /> Kliens letöltése
              </a>
            )}
            <Link className="btn outline" to="/fiok/skin">
              <Shirt /> Skin beállítása
            </Link>
          </div>
        </div>
        <div className="skin-mini">
          <SkinCanvas skin={user.skin?.url} model={user.skin?.model} cape={cape} width={240} height={270} animation="wave" rotate={false} zoom={0.78} interactive={false} />
        </div>
      </section>

      <div className="grid g4">
        <Stat
          icon={Gem}
          tone="gold"
          label="Kredit"
          value={num(user.credits)}
          foot={
            <Link to="/kredit">
              Feltöltés <ArrowRight />
            </Link>
          }
        />
        <Stat
          icon={Crown}
          label="Rang"
          value={user.rank || 'Játékos'}
          foot={
            user.rank ? (
              user.rankExpiresAt ? `Lejár: ${date(user.rankExpiresAt, false)}` : 'Örökös'
            ) : (
              <Link to="/bolt?kategoria=rank">
                Rangok <ArrowRight />
              </Link>
            )
          }
        />
        <Stat icon={ShoppingBag} tone="info" label="Vásárlások" value={orders ? num(orders.length) : '–'} foot={<Link to="/fiok/elozmenyek">Előzmények <ArrowRight /></Link>} />
        <Stat icon={CalendarDays} tone="teal" label="Tag óta" value={<span style={{ fontSize: '1.15rem' }}>{date(user.createdAt, false)}</span>} foot={ago(user.createdAt)} />
      </div>

      <div className="grid g-dash">
        <div className="card">
          <CardHead icon={HistoryIcon} title="Legutóbbi vásárlások">
            <Link to="/fiok/elozmenyek" className="btn ghost sm">
              Mind <ArrowRight />
            </Link>
          </CardHead>
          {!orders ? (
            <Skeleton rows={4} />
          ) : !orders.length ? (
            <Empty icon={ShoppingBag} title="Még nem vásároltál" text="Rangok, köpenyek és csomagok várnak a boltban.">
              <Link className="btn sm" to="/bolt">
                <ShoppingBag /> Irány a bolt
              </Link>
            </Empty>
          ) : (
            <div className="list">
              {orders.slice(0, 5).map((o) => (
                <div key={o.id} className="list-item">
                  <Tile icon={o.status === 'gift' ? Gift : Package} size="sm" tone={o.status === 'gift' ? 'pink' : ''} />
                  <div className="grow">
                    <div className="title">{o.product}</div>
                    <div className="meta">{ago(o.createdAt)}</div>
                  </div>
                  {o.pendingDeliveries ? (
                    <Pill tone="warn" dot>
                      Kiosztásra vár
                    </Pill>
                  ) : (
                    <Pill tone="ok" dot>
                      Kész
                    </Pill>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <div className="card pad">
            <div className="row nw" style={{ marginBottom: 16 }}>
              <Tile icon={Server} tone={status?.online ? 'ok' : status ? 'err' : ''} />
              <div className="grow">
                <div style={{ fontWeight: 650 }}>Lunarya szerver</div>
                <div className="faint">
                  {!status ? 'Állapot lekérése…' : status.online ? `${status.players} / ${status.max} játékos online` : 'Most nem érhető el'}
                </div>
              </div>
              {status?.online && (
                <Pill tone="ok" dot>
                  Online
                </Pill>
              )}
            </div>
            <div className="ip-box">
              <span className="grow">{site.server ? `${site.server.host}` : '…'}</span>
              <CopyButton text={site.server?.host || ''} label="Másolás" className="btn ghost sm" />
            </div>
            <p className="faint" style={{ margin: '10px 0 0' }}>
              A kliens főmenüjében egy kattintással csatlakozhatsz.
            </p>
          </div>
          <div className="card pad row nw" style={{ alignItems: 'flex-start' }}>
            <Tile icon={LifeBuoy} tone="info" />
            <div className="grow">
              <div style={{ fontWeight: 650 }}>Segítség kell?</div>
              <p className="faint" style={{ margin: '2px 0 12px' }}>
                Nyiss ticketet, és a csapat hamar válaszol – e-mailben is értesítünk.
              </p>
              <Link className="btn outline sm" to="/ticketek/uj">
                Új ticket
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Skin és köpeny ───────────────────────────────────────────────

const ANIM = [
  { value: 'idle', label: 'Áll', icon: PersonStanding },
  { value: 'walk', label: 'Sétál', icon: Footprints },
  { value: 'run', label: 'Fut', icon: Zap },
];

export function SkinPage() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [pending, setPending] = useState(null);
  const [model, setModel] = useState(user.skin?.model || 'classic');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [cos, setCos] = useState(null);
  const [anim, setAnim] = useState('walk');
  const [rotate, setRotate] = useState(true);
  const [over, setOver] = useState(false);
  const input = useRef(null);

  const loadCos = () => get('/me/cosmetics').then(setCos).catch(() => setCos({ cosmetics: [] }));
  useEffect(() => {
    loadCos();
  }, []);

  const equipped = cos?.cosmetics.find((c) => c.id === cos.equipped);
  const dirty = pending || model !== (user.skin?.model || 'classic');

  async function pick(file) {
    if (!file) return;
    setError(null);
    if (file.type !== 'image/png') return setError('Csak PNG-képet tölthetsz fel.');
    const url = await fileToDataUrl(file);
    const img = new Image();
    img.onload = () => {
      if (img.width !== 64 || img.height !== 64) setError(`A kép ${img.width}×${img.height} képpontos – a skin 64×64-es kell legyen.`);
      else setPending(url);
    };
    img.src = url;
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = pending ? await post('/me/skin', { image: pending, model }) : await post('/me/skin/model', { model });
      setUser(r.user);
      setPending(null);
      toast('Skin mentve – a játékban a következő csatlakozáskor frissül.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const r = await del('/me/skin');
    setUser(r.user);
    setPending(null);
    toast('Visszaálltál az alapértelmezett skinre.');
  }

  async function equip(id) {
    try {
      await post('/me/cape', { id });
      await loadCos();
      toast(id ? 'Köpeny felvéve.' : 'Köpeny levéve.');
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  return (
    <>
      <PageHead icon={Shirt} title="Skin és köpeny" sub="A Lunarya szerveren minden Lunarya-játékos ezt a skint és köpenyt látja rajtad." />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card" style={{ overflow: 'hidden' }}>
          <div className="stage">
            {pending && (
              <span className="stage-badge">
                <Pill tone="warn" dot>
                  Előnézet – még nincs mentve
                </Pill>
              </span>
            )}
            <SkinCanvas skin={pending || user.skin?.url} model={model} cape={equipped?.texture} width={320} height={420} animation={anim} rotate={rotate} />
            <div className="stage-tools">
              <div className="seg">
                {ANIM.map(({ value, label, icon: Icon }) => (
                  <button key={value} className={anim === value ? 'active' : ''} onClick={() => setAnim(value)}>
                    <Icon /> {label}
                  </button>
                ))}
                <button className={rotate ? 'active' : ''} onClick={() => setRotate((r) => !r)} title="Automatikus forgatás">
                  <RotateCw />
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="card pad stack">
            <div>
              <h2 style={{ marginBottom: 4 }}>Skin feltöltése</h2>
              <p className="faint" style={{ margin: 0 }}>
                64×64-es PNG-kép. Bármelyik Minecraft-skint használhatod.
              </p>
            </div>
            <Alert kind="error">{error}</Alert>
            <div
              className={`dropzone${over ? ' over' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => input.current?.click()}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                pick(e.dataTransfer.files?.[0]);
              }}
            >
              <Tile icon={Upload} />
              <strong>Húzd ide a skint, vagy kattints a tallózáshoz</strong>
              <span>PNG · 64×64 képpont</span>
              <input
                ref={input}
                type="file"
                accept="image/png"
                hidden
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <div>
              <div className="field-label" style={{ marginBottom: 8 }}>
                Kartípus
              </div>
              <div className="choice-grid">
                {[
                  ['classic', 'Klasszikus', '4 képpont széles kar'],
                  ['slim', 'Vékony', '3 képpont széles kar'],
                ].map(([v, l, d]) => (
                  <button key={v} type="button" className={`choice${model === v ? ' on' : ''}`} onClick={() => setModel(v)}>
                    <Tile icon={PersonStanding} size="sm" />
                    <div>
                      <strong>{l}</strong>
                      <span>{d}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="row">
              <button className="btn" onClick={save} disabled={busy || !dirty}>
                {busy ? <Spinner inline /> : <Check />} Mentés
              </button>
              {pending && (
                <button className="btn outline" onClick={() => setPending(null)}>
                  Mégse
                </button>
              )}
              {user.skin && !pending && (
                <button className="btn danger" style={{ marginLeft: 'auto' }} onClick={remove}>
                  <Trash2 /> Skin törlése
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="card mt" style={{ marginTop: 22 }}>
        <CardHead icon={Sparkles} title="Köpenyeim" sub="A boltban vett köpenyek. Egyszerre egyet viselhetsz.">
          <Link className="btn ghost sm" to="/bolt?kategoria=cosmetic">
            Köpenyek a boltban <ArrowRight />
          </Link>
        </CardHead>
        <div className="card-body">
          {!cos ? (
            <Spinner />
          ) : !cos.cosmetics.length ? (
            <Empty icon={Sparkles} title="Még nincs köpenyed" text="Egyedi Lunarya-köpenyeket a boltban találsz – minden Lunarya-játékos látni fogja őket rajtad." />
          ) : (
            <div className="cape-grid">
              <button className={`cape${!cos.equipped ? ' on' : ''}`} onClick={() => equip(null)}>
                {!cos.equipped && (
                  <span className="check-mark">
                    <Check />
                  </span>
                )}
                <div className="art">
                  <Tile icon={CircleSlash} size="lg" />
                </div>
                <span className="name">Nincs köpeny</span>
              </button>
              {cos.cosmetics.map((c) => (
                <button key={c.id} className={`cape${cos.equipped === c.id ? ' on' : ''}`} onClick={() => equip(c.id)}>
                  {cos.equipped === c.id && (
                    <span className="check-mark">
                      <Check />
                    </span>
                  )}
                  <div className="art">{c.texture ? <CapeFront src={c.texture} scale={5.5} /> : <Tile icon={Sparkles} size="lg" />}</div>
                  <span className="name">{c.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ── Előzmények ───────────────────────────────────────────────────

export function History() {
  const [tab, setTab] = useState('orders');
  const [data, setData] = useState(null);
  useEffect(() => {
    setData(null);
    get(tab === 'orders' ? '/me/orders' : '/me/transactions')
      .then(setData)
      .catch(() => setData({}));
  }, [tab]);
  return (
    <>
      <PageHead icon={HistoryIcon} title="Előzmények" sub="Minden vásárlásod és kreditmozgásod egy helyen." />
      <div className="mb">
        <Seg
          value={tab}
          onChange={setTab}
          items={[
            { value: 'orders', label: 'Vásárlások', icon: ShoppingBag },
            { value: 'tx', label: 'Kreditmozgások', icon: Gem },
          ]}
        />
      </div>
      <div className="card">
        {!data ? (
          <Skeleton rows={5} />
        ) : tab === 'orders' ? (
          !data.orders?.length ? (
            <Empty icon={ShoppingBag} title="Még nem vásároltál" text="A boltban vett termékek itt jelennek meg.">
              <Link className="btn sm" to="/bolt">
                Irány a bolt
              </Link>
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Termék</th>
                    <th>Ár</th>
                    <th>Állapot</th>
                    <th>Időpont</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <div className="who">
                          <Tile icon={o.status === 'gift' ? Gift : Package} size="sm" tone={o.status === 'gift' ? 'pink' : ''} />
                          <div>
                            {o.product}
                            <div className="faint" style={{ fontWeight: 400 }}>
                              #{o.id}
                              {o.note ? ` · ${o.note}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="nowrap">
                        {o.status === 'gift' ? (
                          <Pill tone="gray" icon={Gift}>
                            Ajándék
                          </Pill>
                        ) : (
                          <Credits value={o.price} />
                        )}
                      </td>
                      <td>
                        {o.pendingDeliveries ? (
                          <Pill tone="warn" dot>
                            Kiosztásra vár
                          </Pill>
                        ) : (
                          <Pill tone="ok" dot>
                            Kiosztva
                          </Pill>
                        )}
                      </td>
                      <td className="faint nowrap">{date(o.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !data.transactions?.length ? (
          <Empty icon={Gem} title="Még nincs kreditmozgás" text="A feltöltések és a vásárlások itt jelennek meg.">
            <Link className="btn sm" to="/kredit">
              Kredit feltöltése
            </Link>
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Leírás</th>
                  <th className="num">Összeg</th>
                  <th className="num">Egyenleg</th>
                  <th>Időpont</th>
                </tr>
              </thead>
              <tbody>
                {data.transactions.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div className="who" style={{ fontWeight: 500 }}>
                        <Tile icon={t.amount >= 0 ? ArrowDownLeft : ArrowUpRight} size="sm" tone={t.amount >= 0 ? 'ok' : 'err'} />
                        {t.reason}
                      </div>
                    </td>
                    <td className={`num ${t.amount >= 0 ? 'amount-plus' : 'amount-minus'}`}>
                      {t.amount >= 0 ? '+' : ''}
                      {num(t.amount)}
                    </td>
                    <td className="num">
                      <Credits value={t.balance} />
                    </td>
                    <td className="faint nowrap">{date(t.createdAt)}</td>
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

// ── Beállítások ──────────────────────────────────────────────────

function deviceLabel(s) {
  const d = s.device || '';
  if (s.kind === 'launcher') return d || 'Lunarya Launcher';
  const browser = /Edg\//.test(d) ? 'Edge' : /OPR\//.test(d) ? 'Opera' : /Firefox\//.test(d) ? 'Firefox' : /Chrome\//.test(d) ? 'Chrome' : /Safari\//.test(d) ? 'Safari' : 'Böngésző';
  const os = /Windows/.test(d) ? 'Windows' : /Android/.test(d) ? 'Android' : /iPhone|iPad/.test(d) ? 'iOS' : /Mac OS/.test(d) ? 'macOS' : /Linux/.test(d) ? 'Linux' : '';
  return os ? `${browser} · ${os}` : browser;
}

export function Settings() {
  const { user } = useAuth();
  const toast = useToast();
  const pw = useForm({ current: '', password: '', password2: '' });
  const em = useForm({ email: '', password: '' });
  const [sessions, setSessions] = useState(null);
  const load = () =>
    get('/me/sessions')
      .then((r) => setSessions(r.sessions))
      .catch(() => setSessions([]));
  useEffect(() => {
    load();
  }, []);

  const savePw = pw.submit(async (v) => {
    if (v.password !== v.password2) throw fieldFail('A két jelszó nem egyezik.', 'password2');
    await post('/me/password', { current: v.current, password: v.password });
    pw.setValues({ current: '', password: '', password2: '' });
    toast('Jelszó megváltoztatva. A többi eszközről kijelentkeztettünk.');
    load();
  });
  const saveEmail = em.submit(async (v) => {
    await post('/me/email', v);
    em.setValues({ email: '', password: '' });
    toast('Elküldtük a megerősítő levelet az új címre.');
  });

  return (
    <>
      <PageHead icon={SettingsIcon} title="Beállítások" sub="A fiókod biztonsága és adatai." />
      <div className="card pad-l">
        <section className="settings-row">
          <div>
            <h2>
              <KeyRound /> Jelszó
            </h2>
            <p className="desc">Csere után minden más eszközről kijelentkeztetünk, a launcherből is.</p>
          </div>
          <form className="stack" onSubmit={savePw} style={{ maxWidth: 480 }}>
            <Alert kind="error">{pw.formError}</Alert>
            <Field label="Jelenlegi jelszó" error={pw.fieldError('current')}>
              <PasswordInput autoComplete="current-password" value={pw.values.current} onChange={pw.set('current')} required />
            </Field>
            <Field label="Új jelszó" error={pw.fieldError('password')}>
              <PasswordInput autoComplete="new-password" value={pw.values.password} onChange={pw.set('password')} required />
            </Field>
            <Strength password={pw.values.password} />
            <Field label="Új jelszó még egyszer" error={pw.fieldError('password2')}>
              <PasswordInput autoComplete="new-password" value={pw.values.password2} onChange={pw.set('password2')} required />
            </Field>
            <div>
              <button className="btn" disabled={pw.busy}>
                {pw.busy && <Spinner inline />} Jelszó módosítása
              </button>
            </div>
          </form>
        </section>

        <section className="settings-row">
          <div>
            <h2>
              <Mail /> E-mail-cím
            </h2>
            <p className="desc">Ide küldjük a ticketválaszokat és a jelszó-visszaállító linket.</p>
          </div>
          <form className="stack" onSubmit={saveEmail} style={{ maxWidth: 480 }}>
            <div className="summary">
              <Tile icon={Mail} size="sm" />
              <div className="grow" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user.email}
              </div>
              {user.emailVerified ? (
                <Pill tone="ok" dot>
                  Megerősítve
                </Pill>
              ) : (
                <Pill tone="warn" dot>
                  Nincs megerősítve
                </Pill>
              )}
            </div>
            <Alert kind="error">{em.formError}</Alert>
            <Field label="Új e-mail-cím" error={em.fieldError('email')}>
              <input type="email" value={em.values.email} onChange={em.set('email')} required />
            </Field>
            <Field label="Jelszó" error={em.fieldError('password')}>
              <PasswordInput autoComplete="current-password" value={em.values.password} onChange={em.set('password')} required />
            </Field>
            <div>
              <button className="btn" disabled={em.busy}>
                {em.busy && <Spinner inline />} Megerősítő levél küldése
              </button>
            </div>
          </form>
        </section>

        <section className="settings-row">
          <div>
            <h2>
              <Monitor /> Eszközök
            </h2>
            <p className="desc">Ahol most be vagy jelentkezve: böngészők és launcherek. Ismeretlen eszköznél azonnal cserélj jelszót.</p>
          </div>
          <div className="stack">
            <div className="card flat">
              {!sessions ? (
                <Skeleton rows={3} />
              ) : (
                sessions.map((s) => (
                  <div key={s.id} className="device">
                    <Tile icon={s.kind === 'launcher' ? Gamepad2 : Monitor} size="sm" tone={s.kind === 'launcher' ? '' : 'info'} />
                    <div className="grow">
                      <div className="row tight" style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                        {deviceLabel(s)}
                        {s.current && (
                          <Pill tone="ok" dot>
                            Ez az eszköz
                          </Pill>
                        )}
                      </div>
                      <div className="faint">
                        {s.kind === 'launcher' ? 'Launcher' : 'Böngésző'} · {s.ip} · {ago(s.lastUsedAt)}
                      </div>
                    </div>
                    {!s.current && (
                      <button className="btn ghost sm" onClick={() => del(`/me/sessions/${s.id}`).then(load)} title="Kijelentkeztetés">
                        <LogOut /> <span className="hide-sm">Kijelentkeztetés</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
            <div>
              <button
                className="btn danger sm"
                onClick={() =>
                  post('/me/sessions/logout-all').then(() => {
                    toast('Minden más eszközről kijelentkeztettünk.');
                    load();
                  })
                }
              >
                <Ban /> Kijelentkezés mindenhol máshol
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

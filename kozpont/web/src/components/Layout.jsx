// Az alkalmazás kerete: oldalsáv, felső sáv, felhasználói menü; a belépés osztott elrendezése.
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRightLeft,
  Award,
  BadgePercent,
  CalendarDays,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  CreditCard,
  Crown,
  Dices,
  Download,
  ExternalLink,
  Gavel,
  Gem,
  Globe,
  History,
  KeyRound,
  LayoutDashboard,
  Library,
  LifeBuoy,
  ListTodo,
  Lock,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  Newspaper,
  Package,
  Palette,
  Rocket,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Sparkles,
  Store,
  TicketCheck,
  TrendingUp,
  Trophy,
  Truck,
  UserPlus,
  UserSearch,
  Users,
  UserX,
  Ticket,
  Zap,
} from 'lucide-react';
import { api, get } from '../api.js';
import { can, isStaff, useAuth } from '../auth.jsx';
import { reloadThemes, useTheme } from '../theme.jsx';
import { Credits, Face, Spinner, useDismiss } from './ui.jsx';

// ── Szerverállapot (egyszer kérjük le, minden komponens ezt használja) ──

let statusPromise = null;
export function useServerStatus() {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    statusPromise ||= get('/status').catch(() => ({ online: false }));
    let alive = true;
    statusPromise.then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

export function ServerChip() {
  const s = useServerStatus();
  return (
    <span className="server-chip" title="A Lunarya szerver állapota">
      <span className={`status-dot ${s ? (s.online ? 'on' : 'off') : ''}`} />
      {!s ? 'Szerver…' : s.online ? `${s.players} / ${s.max} online` : 'Szerver offline'}
    </span>
  );
}

// ── Navigáció ────────────────────────────────────────────────────────

export const ADMIN_NAV = [
  [
    'Áttekintés',
    [
      ['/admin', 'Áttekintés', ChartColumn, null],
      ['/admin/teendok', 'Teendők', ListTodo, 'tasks'],
    ],
  ],
  [
    'Játékosok',
    [
      ['/admin/felhasznalok', 'Regisztrált játékosok', Users, 'users'],
      ['/admin/ticketek', 'Ticketek', Ticket, 'tickets'],
      ['/admin/tagfelvetel', 'Tagfelvételek', UserPlus, 'applications'],
      ['/admin/nevek', 'Tiltott nevek', UserX, 'names'],
      ['/admin/skinek', 'Alap skinek', Library, 'skins'],
      ['/admin/jelvenyek', 'Jelvények', Award, 'badges'],
    ],
  ],
  [
    'Bolt és gazdaság',
    [
      ['/admin/termekek', 'Termékek', Package, 'products'],
      ['/admin/rangok', 'Rangok előnyei', Crown, 'ranks'],
      ['/admin/kozmetikumok', 'Kozmetikumok', Sparkles, 'cosmetics'],
      ['/admin/piac', 'Piac moderálás', Store, 'cosmetics'],
      ['/admin/akciok', 'Akciók', BadgePercent, 'discounts'],
      ['/admin/kuponok', 'Kuponok', TicketCheck, 'coupons'],
      ['/admin/creator-kodok', 'Creator kódok', Megaphone, 'coupons'],
      ['/admin/casino', 'Casino jutalmak', Dices, 'casino'],
      ['/admin/gazdasag', 'Gazdaság', Scale, 'economy'],
      ['/admin/vasarlasok', 'Vásárlások leállítása', Lock, 'shoplock'],
    ],
  ],
  [
    'Pénzügy és statisztika',
    [
      ['/admin/fizetesek', 'Fizetések', CreditCard, 'payments'],
      ['/admin/bevetel', 'Havi bevétel', TrendingUp, 'revenue'],
      ['/admin/latogatottsag', 'Látogatottság', Activity, 'analytics'],
      ['/admin/csapat', 'Csapat statisztika', Trophy, 'staffstats'],
    ],
  ],
  [
    'Rendszer',
    [
      ['/admin/hirek', 'Hírek', Newspaper, 'news'],
      ['/admin/temak', 'Szezonális témák', Palette, 'themes'],
      ['/admin/kiosztasok', 'Kiosztások', Truck, 'deliveries'],
      ['/admin/kiadasok', 'Launcher-kiadások', Rocket, 'releases'],
      ['/admin/naplo', 'Napló', ScrollText, 'logs'],
      ['/admin/jogok', 'Jogosultságok', KeyRound, 'admin'],
    ],
  ],
];
const ADMIN_FLAT = ADMIN_NAV.flatMap(([, items]) => items);

/** Az adminoldal által kért jog (az AdminLayout ezzel véd). */
export function adminRoutePerm(path) {
  const hit = ADMIN_FLAT.filter(([p]) => p !== '/admin' && (path === p || path.startsWith(`${p}/`)))[0];
  return hit ? hit[3] : null;
}

const allowed = (user, need) => !need || (need === 'admin' ? user?.role === 'admin' : can(user, need));

const TITLES = [
  ['/fiok/skin', 'Skin és köpeny', Shirt],
  ['/fiok/elozmenyek', 'Előzmények', History],
  ['/fiok/beallitasok', 'Beállítások', Settings],
  ['/fiok', 'Áttekintés', LayoutDashboard],
  ['/bolt', 'Bolt', ShoppingBag],
  ['/kredit', 'Kreditfeltöltés', Gem],
  ['/ticketek/uj', 'Új ticket', LifeBuoy],
  ['/ticketek', 'Ticketek', LifeBuoy],
  ['/jatekosok', 'Játékosok', UserSearch],
  ['/baratok', 'Barátok', Users],
  ['/rangok', 'Rangok', Crown],
  ['/atutalas', 'Átutalás', ArrowRightLeft],
  ['/kodbevaltas', 'Kódbeváltás', TicketCheck],
  ['/piac', 'Piac és csere', Store],
  ['/casino', 'Casino', Dices],
  ['/tagfelvetel', 'Tagfelvétel', UserPlus],
  ['/media', 'Média naptár', CalendarDays],
  ['/kitiltas', 'Kitiltáscsökkentés', Gavel],
  ['/gyik', 'Gyakori kérdések', CircleHelp],
  ...ADMIN_FLAT.slice(1).map(([p, l, i]) => [p, `Admin · ${l}`, i]),
  ['/admin', 'Adminfelület', ShieldCheck],
];

function pageTitle(path) {
  return TITLES.find(([p]) => path === p || path.startsWith(`${p}/`)) || ['', 'Központ', LayoutDashboard];
}

function SideLink({ to, icon: Icon, children, end, badge }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => `side-link${isActive ? ' active' : ''}`}>
      <Icon />
      <span>{children}</span>
      {badge ? <span className="badge-n">{badge}</span> : null}
    </NavLink>
  );
}

const plainButton = { width: '100%', border: 0, background: 'none', font: 'inherit', cursor: 'pointer' };

function Sidebar({ onNavigate }) {
  const { user, site, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const inAdmin = loc.pathname.startsWith('/admin');
  const [adminOpen, setAdminOpen] = useState(inAdmin);
  useEffect(() => {
    if (inAdmin) setAdminOpen(true);
  }, [inAdmin]);

  return (
    <aside className="sidebar" onClick={(e) => e.target.closest('a') && onNavigate()}>
      <Link to={user ? '/fiok' : '/bolt'} className="brand">
        <img src="/logo.png" alt="" />
        <span>
          <span className="name">LUNARYA</span>
          <span className="sub">KÖZPONT</span>
        </span>
      </Link>

      {user ? (
        <div className="side-user">
          <Face skin={user.skin?.url} size={38} />
          <div className="grow">
            <div className="name">{user.username}</div>
            <Credits value={user.credits} />
          </div>
          <Link to="/kredit" className="add" title="Kredit feltöltése" aria-label="Kredit feltöltése">
            <Gem />
          </Link>
        </div>
      ) : user === null ? (
        <div className="stack s" style={{ marginBottom: 10 }}>
          <Link className="btn block" to={`/belepes?vissza=${encodeURIComponent(loc.pathname)}`}>
            <LogIn /> Belépés
          </Link>
          <Link className="btn outline block" to="/regisztracio">
            <UserPlus /> Regisztráció
          </Link>
        </div>
      ) : null}

      {user && (
        <>
          <div className="side-label">Fiók</div>
          <SideLink to="/fiok" icon={LayoutDashboard} end>
            Áttekintés
          </SideLink>
          <SideLink to="/fiok/skin" icon={Shirt}>
            Skin és köpeny
          </SideLink>
          <SideLink to="/fiok/elozmenyek" icon={History}>
            Előzmények
          </SideLink>
          <SideLink to="/fiok/beallitasok" icon={Settings}>
            Beállítások
          </SideLink>
        </>
      )}

      <div className="side-label">Áruház</div>
      <SideLink to="/bolt" icon={ShoppingBag}>
        Bolt
      </SideLink>
      <SideLink to="/rangok" icon={Crown}>
        Rangok
      </SideLink>
      <SideLink to="/kredit" icon={Gem}>
        Kreditfeltöltés
      </SideLink>
      {user && (
        <>
          <SideLink to="/piac" icon={Store}>
            Piac és csere
          </SideLink>
          <SideLink to="/atutalas" icon={ArrowRightLeft}>
            Átutalás
          </SideLink>
          <SideLink to="/kodbevaltas" icon={TicketCheck}>
            Kódbeváltás
          </SideLink>
          <SideLink to="/casino" icon={Dices} badge={user.casinoSpins || null}>
            Casino
          </SideLink>
        </>
      )}

      {user && (
        <>
          <div className="side-label">Közösség</div>
          <SideLink to="/jatekosok" icon={UserSearch}>
            Játékosok
          </SideLink>
          <SideLink to="/baratok" icon={Users}>
            Barátok
          </SideLink>
          <SideLink to="/tagfelvetel" icon={UserPlus}>
            Tagfelvétel
          </SideLink>
          {(can(user, 'media') || isStaff(user)) && (
            <SideLink to="/media" icon={CalendarDays}>
              Média naptár
            </SideLink>
          )}
        </>
      )}

      <div className="side-label">Segítség</div>
      {user && (
        <SideLink to="/ticketek" icon={LifeBuoy}>
          Ticketek
        </SideLink>
      )}
      {user?.banned && (
        <SideLink to="/kitiltas" icon={Gavel}>
          Kitiltáscsökkentés
        </SideLink>
      )}
      <SideLink to="/gyik" icon={CircleHelp}>
        Gyakori kérdések
      </SideLink>

      {isStaff(user) && (
        <>
          <div className="side-label">Kezelés</div>
          <button
            type="button"
            className={`side-link${adminOpen ? ' open' : ''}`}
            style={plainButton}
            onClick={() => setAdminOpen((o) => !o)}
            aria-expanded={adminOpen}
          >
            <ShieldCheck style={inAdmin ? { color: 'var(--accent-2)' } : undefined} />
            <span style={inAdmin ? { color: '#fff' } : undefined}>Adminfelület</span>
            <ChevronRight className="chev" />
          </button>
          {adminOpen && (
            <div className="side-sub">
              {ADMIN_NAV.map(([group, items]) => {
                const list = items.filter(([, , , need]) => allowed(user, need));
                if (!list.length) return null;
                return (
                  <div key={group} className="side-group">
                    <div className="side-sublabel">{group}</div>
                    {list.map(([to, label, Icon]) => (
                      <SideLink key={to} to={to} icon={Icon} end={to === '/admin'}>
                        {label}
                      </SideLink>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <div className="side-foot">
        {(site.downloadUrl || site.websiteUrl) && (
          <div className="promo">
            <img src="/logo.png" alt="" />
            <strong>Lunarya Kliens</strong>
            <p>Gyors, optimalizált kliens – csak ezzel lehet fellépni a szerverre.</p>
            <a className="btn sm block" href={site.downloadUrl || `${site.websiteUrl}/letoltes`}>
              <Download /> Letöltés
            </a>
          </div>
        )}
        {user && (
          <button type="button" className="side-link" style={plainButton} onClick={() => logout().then(() => nav('/belepes'))}>
            <LogOut />
            <span>Kijelentkezés</span>
          </button>
        )}
        <div className="side-credit">
          Készítők: <strong>Imperiu4s</strong> és <strong>Noemi</strong>
        </div>
      </div>
    </aside>
  );
}

function UserMenu() {
  const { user, site, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, setOpen);
  const go = (to) => () => {
    setOpen(false);
    nav(to);
  };
  return (
    <div className="menu-anchor" ref={ref}>
      <button className="user-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Face skin={user.skin?.url} size={30} />
        <span className="hide-sm">{user.username}</span>
        <ChevronDown />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head">
            <Face skin={user.skin?.url} size={40} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 650 }}>{user.username}</div>
              <div className="faint" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user.email}
              </div>
            </div>
          </div>
          <button className="menu-item" onClick={go('/fiok')}>
            <LayoutDashboard /> Áttekintés
          </button>
          <button className="menu-item" onClick={go('/fiok/skin')}>
            <Shirt /> Skin és köpeny
          </button>
          <button className="menu-item" onClick={go('/kredit')}>
            <Gem /> Kreditfeltöltés
          </button>
          <button className="menu-item" onClick={go('/baratok')}>
            <Users /> Barátok
          </button>
          <button className="menu-item" onClick={go('/fiok/beallitasok')}>
            <Settings /> Beállítások és biztonság
          </button>
          {site.websiteUrl && (
            <a className="menu-item" href={site.websiteUrl}>
              <Globe /> Lunarya weboldal <ExternalLink style={{ marginLeft: 'auto', width: 14 }} />
            </a>
          )}
          <hr />
          <button className="menu-item danger" onClick={() => logout().then(() => nav('/belepes'))}>
            <LogOut /> Kijelentkezés
          </button>
        </div>
      )}
    </div>
  );
}

/** Oldalmegtekintés mérése (süti nélkül; a szerver névtelenül, naponta sózott kivonattal számol). */
let lastTracked = '';
function track(path) {
  if (path === lastTracked) return;
  lastTracked = path;
  const ref = document.referrer && !document.referrer.startsWith(window.location.origin) ? document.referrer : '';
  api('/track', { method: 'POST', body: { path, ref } }).catch(() => {});
}

export default function Shell() {
  const { user, site } = useAuth();
  const loc = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [, title, Icon] = pageTitle(loc.pathname);
  useTheme();
  const uid = user === undefined ? undefined : (user?.id ?? null);
  useEffect(() => {
    if (uid !== undefined) reloadThemes();
  }, [uid]);
  useEffect(() => {
    window.scrollTo(0, 0);
    setNavOpen(false);
    track(loc.pathname);
  }, [loc.pathname]);
  useEffect(() => {
    document.title = `${title} · Lunarya Központ`;
  }, [title]);

  return (
    <div className={`shell${navOpen ? ' nav-open' : ''}`}>
      <Sidebar onNavigate={() => setNavOpen(false)} />
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="btn ghost icon sm menu-toggle" onClick={() => setNavOpen(true)} aria-label="Menü">
            <Menu />
          </button>
          <div className="crumbs">
            <Icon />
            <span className="hide-sm">Központ</span>
            <ChevronRight className="hide-sm" />
            <strong>{title}</strong>
          </div>
          <div className="top-right">
            <span className="hide-sm">
              <ServerChip />
            </span>
            {user ? (
              <>
                <Link to="/kredit" className="server-chip hide-sm" style={{ color: 'inherit' }} title="Kreditfeltöltés">
                  <Credits value={user.credits} />
                </Link>
                <UserMenu />
              </>
            ) : user === null ? (
              <Link className="btn sm" to={`/belepes?vissza=${encodeURIComponent(loc.pathname)}`}>
                <LogIn /> Belépés
              </Link>
            ) : null}
          </div>
        </header>
        <main className="content" key={loc.pathname.split('/').slice(0, 3).join('/')}>
          <Outlet />
        </main>
        <footer className="page-foot">
          <span>© {new Date().getFullYear()} Lunarya · Készítők: Imperiu4s és Noemi</span>
          <span className="row" style={{ gap: 16 }}>
            {site.websiteUrl && <a href={site.websiteUrl}>Weboldal</a>}
            {site.websiteUrl && <a href={`${site.websiteUrl}/szabalyzat`}>Szabályzat és ÁSZF</a>}
            {site.discordUrl && (
              <a href={site.discordUrl} target="_blank" rel="noreferrer">
                Discord
              </a>
            )}
            <span>Nem hivatalos Minecraft-termék.</span>
          </span>
        </footer>
      </div>
    </div>
  );
}

// ── Belépés oldalak: bal oldalt a Lunarya-kép, jobb oldalt az űrlap ──

const PERKS = [
  [Zap, 'Gyors, FPS-re hangolt Lunarya kliens'],
  [Shirt, 'Saját skin és köpeny, amit mindenki lát'],
  [Gem, 'Kredit, rangok és csomagok egy helyen'],
  [LifeBuoy, 'Ticketek, gyors segítség a csapattól'],
];

export function AuthLayout() {
  const { user } = useAuth();
  const loc = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  // a megerősítő és jelszó-visszaállító link belépve is működjön
  const always = ['/megerosites', '/uj-jelszo'].includes(loc.pathname);
  if (user && !always) {
    const back = new URLSearchParams(loc.search).get('vissza');
    return <Navigate to={back && back.startsWith('/') && !back.startsWith('//') ? back : '/fiok'} replace />;
  }
  return (
    <div className="auth">
      <section className="auth-art">
        <Link to="/bolt" className="brand">
          <img src="/logo.png" alt="" />
          <span>
            <span className="name">LUNARYA</span>
            <span className="sub">KÖZPONT</span>
          </span>
        </Link>
        <div>
          <h2>
            Egy fiók. <span className="gradient-text">Az egész Lunarya.</span>
          </h2>
          <p className="lead">
            Ezzel a fiókkal lépsz be a launcherbe és a szerverre, itt állítod be a skined, töltesz fel kreditet és kérsz segítséget.
          </p>
          <div className="perks">
            {PERKS.map(([Icon, text]) => (
              <div key={text} className="perk">
                <span className="tile sm">
                  <Icon />
                </span>
                {text}
              </div>
            ))}
          </div>
        </div>
        <div className="foot">© {new Date().getFullYear()} Lunarya · Készítők: Imperiu4s és Noemi</div>
      </section>
      <section className="auth-panel">{user === undefined ? <Spinner /> : <Outlet />}</section>
    </div>
  );
}

/** Csak bejelentkezve elérhető oldalak – különben a belépésre visz, majd vissza. */
export function RequireUser({ children, staff }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (user === undefined) return <Spinner />;
  if (!user) return <Navigate to={`/belepes?vissza=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (staff && !isStaff(user)) return <Navigate to="/fiok" replace />;
  return children;
}

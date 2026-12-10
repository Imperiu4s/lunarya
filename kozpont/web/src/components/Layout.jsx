// Az alkalmazás kerete: oldalsáv, felső sáv, felhasználói menü; a belépés osztott elrendezése.
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChartColumn,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  Gem,
  Globe,
  History,
  LayoutDashboard,
  LifeBuoy,
  LogIn,
  LogOut,
  Menu,
  Newspaper,
  Package,
  Rocket,
  ScrollText,
  Settings,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Sparkles,
  Truck,
  UserPlus,
  Users,
  Ticket,
  Zap,
} from 'lucide-react';
import { get } from '../api.js';
import { isStaff, useAuth } from '../auth.jsx';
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
  ['/admin', 'Áttekintés', ChartColumn, 'support'],
  ['/admin/felhasznalok', 'Felhasználók', Users, 'support'],
  ['/admin/ticketek', 'Ticketek', Ticket, 'support'],
  ['/admin/termekek', 'Termékek', Package, 'admin'],
  ['/admin/kozmetikumok', 'Kozmetikumok', Sparkles, 'admin'],
  ['/admin/hirek', 'Hírek', Newspaper, 'admin'],
  ['/admin/kiosztasok', 'Kiosztások', Truck, 'admin'],
  ['/admin/fizetesek', 'Fizetések', CreditCard, 'admin'],
  ['/admin/kiadasok', 'Launcher-kiadások', Rocket, 'admin'],
  ['/admin/naplo', 'Napló', ScrollText, 'admin'],
];

const TITLES = [
  ['/fiok/skin', 'Skin és köpeny', Shirt],
  ['/fiok/elozmenyek', 'Előzmények', History],
  ['/fiok/beallitasok', 'Beállítások', Settings],
  ['/fiok', 'Áttekintés', LayoutDashboard],
  ['/bolt', 'Bolt', ShoppingBag],
  ['/kredit', 'Kreditfeltöltés', Gem],
  ['/ticketek/uj', 'Új ticket', LifeBuoy],
  ['/ticketek', 'Ticketek', LifeBuoy],
  ...ADMIN_NAV.slice(1).map(([p, l, i]) => [p, `Admin · ${l}`, i]),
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
      <SideLink to="/kredit" icon={Gem}>
        Kreditfeltöltés
      </SideLink>

      {user && (
        <>
          <div className="side-label">Segítség</div>
          <SideLink to="/ticketek" icon={LifeBuoy}>
            Ticketek
          </SideLink>
        </>
      )}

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
              {ADMIN_NAV.filter(([, , , role]) => role === 'support' || user.role === 'admin').map(([to, label, Icon]) => (
                <SideLink key={to} to={to} icon={Icon} end={to === '/admin'}>
                  {label}
                </SideLink>
              ))}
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
          <button className="menu-item" onClick={go('/fiok/beallitasok')}>
            <Settings /> Beállítások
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

export default function Shell() {
  const { user, site } = useAuth();
  const loc = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [, title, Icon] = pageTitle(loc.pathname);
  useEffect(() => {
    window.scrollTo(0, 0);
    setNavOpen(false);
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

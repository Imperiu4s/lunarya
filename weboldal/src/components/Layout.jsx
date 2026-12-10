import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowUpRight, Download, Gem, Home, LayoutDashboard, LogIn, Menu, Newspaper, ScrollText, ShoppingBag, X } from 'lucide-react';
import { kz, useMe, useSite } from '../api.js';
import { DiscordIcon, Face } from './Icons.jsx';

const YEAR = new Date().getFullYear();

function Nav() {
  const { pathname } = useLocation();
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const me = useMe().data?.user;
  const site = useSite().data;

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <header className={`nav${solid || open ? ' solid' : ''}`}>
      <div className="wrap">
        <Link to="/" className="logo" aria-label="Lunarya kezdőlap">
          <img src="/logo.png" alt="" width="42" height="42" />
          LUNARYA
        </Link>

        <nav className="nav-links" aria-label="Fő menü">
          <NavLink to="/" end>
            Kezdőlap
          </NavLink>
          <NavLink to="/hirek">Hírek</NavLink>
          <NavLink to="/letoltes">Letöltés</NavLink>
          <NavLink to="/szabalyzat">Szabályzat</NavLink>
          <a href={kz('/bolt')}>
            Bolt
            <ArrowUpRight />
          </a>
        </nav>

        <div className="nav-right">
          {site?.discordUrl && (
            <a className="btn ghost icon hide-m" href={site.discordUrl} target="_blank" rel="noreferrer" aria-label="Discord" title="Discord">
              <DiscordIcon />
            </a>
          )}
          {me ? (
            <a className="me hide-m" href={kz('/fiok')} title="Központ – fiókom">
              <Face skin={me.skin?.url} size={32} />
              {me.username}
            </a>
          ) : (
            <a className="btn ghost hide-m" href={kz('/belepes')}>
              <LogIn />
              Belépés
            </a>
          )}
          <Link className="btn sm hide-m" to="/letoltes">
            <Download />
            Letöltés
          </Link>
          <button
            type="button"
            className="btn outline icon menu-btn"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? 'Menü bezárása' : 'Menü'}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="mobile-menu" aria-label="Mobil menü">
          <Link to="/">
            <Home />
            Kezdőlap
          </Link>
          <Link to="/hirek">
            <Newspaper />
            Hírek
          </Link>
          <Link to="/letoltes">
            <Download />
            Letöltés
          </Link>
          <Link to="/szabalyzat">
            <ScrollText />
            Szabályzat
          </Link>
          <a href={kz('/bolt')}>
            <ShoppingBag />
            Bolt
          </a>
          <a href={kz('/kredit')}>
            <Gem />
            Kreditfeltöltés
          </a>
          {me ? (
            <a href={kz('/fiok')}>
              <LayoutDashboard />
              Központ ({me.username})
            </a>
          ) : (
            <a href={kz('/belepes')}>
              <LogIn />
              Belépés a Központba
            </a>
          )}
          {site?.discordUrl && (
            <a href={site.discordUrl} target="_blank" rel="noreferrer">
              <DiscordIcon />
              Discord
            </a>
          )}
        </nav>
      )}
    </header>
  );
}

function Footer() {
  const site = useSite().data;
  return (
    <footer className="site">
      <div className="wrap">
        <div className="foot-grid">
          <div>
            <Link to="/" className="logo">
              <img src="/logo.png" alt="" width="42" height="42" />
              LUNARYA
            </Link>
            <p className="faint" style={{ marginTop: 16, maxWidth: 320 }}>
              Magyar Minecraft-szerver saját, FPS-re hangolt klienssel és launcherrel. Egy fiók a launcherhez, a szerverhez és a
              Központhoz.
            </p>
            {site?.discordUrl && (
              <a className="btn outline sm" href={site.discordUrl} target="_blank" rel="noreferrer" style={{ marginTop: 6 }}>
                <DiscordIcon size={16} />
                Csatlakozz a Discordon
              </a>
            )}
          </div>
          <div>
            <h4>Játék</h4>
            <ul>
              <li>
                <Link to="/letoltes">Letöltés</Link>
              </li>
              <li>
                <Link to="/hirek">Hírek</Link>
              </li>
              <li>
                <Link to="/szabalyzat">Szabályzat</Link>
              </li>
              <li>
                <Link to="/letoltes#gyik">Gyakori kérdések</Link>
              </li>
            </ul>
          </div>
          <div>
            <h4>Központ</h4>
            <ul>
              <li>
                <a href={kz('/belepes')}>Belépés</a>
              </li>
              <li>
                <a href={kz('/regisztracio')}>Regisztráció</a>
              </li>
              <li>
                <a href={kz('/bolt')}>Bolt</a>
              </li>
              <li>
                <a href={kz('/kredit')}>Kreditfeltöltés</a>
              </li>
            </ul>
          </div>
          <div>
            <h4>Segítség</h4>
            <ul>
              <li>
                <a href={kz('/ticketek/uj')}>Ticket nyitása</a>
              </li>
              <li>
                <Link to="/szabalyzat#aszf">Vásárlási feltételek</Link>
              </li>
              <li>
                <Link to="/szabalyzat#adatkezeles">Adatkezelés</Link>
              </li>
              {site?.discordUrl && (
                <li>
                  <a href={site.discordUrl} target="_blank" rel="noreferrer">
                    Discord
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>
        <div className="foot-bottom">
          <span>
            © {YEAR} Lunarya · Készítők: <strong>Imperiu4s</strong> és <strong>Noemi</strong>
          </span>
          <span>Nem hivatalos Minecraft-termék. Nem a Mojang vagy a Microsoft jóváhagyásával készült.</span>
        </div>
      </div>
    </footer>
  );
}

export default function Layout() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) {
        el.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <>
      <Nav />
      <main>
        <Outlet />
      </main>
      <Footer />
    </>
  );
}

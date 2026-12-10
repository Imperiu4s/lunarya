import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Ban,
  CircleCheck,
  Crown,
  Download,
  Gamepad2,
  Gauge,
  Gem,
  Keyboard,
  LayoutGrid,
  LifeBuoy,
  MonitorCog,
  Move,
  Newspaper,
  Package,
  Pin,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UserCog,
  UserPlus,
  Users,
  ZoomIn,
} from 'lucide-react';
import { date, kz, num, useApi, useLatest, useMe, useSite, useStatus, useTitle } from '../api.js';
import { DiscordIcon, Face } from '../components/Icons.jsx';
import Stars from '../components/Stars.jsx';

const CAT_ICON = { rank: Crown, cosmetic: Sparkles, command: Package, service: UserCog };

export function StatusPill() {
  const { data, loading } = useStatus();
  if (loading) {
    return (
      <span className="pill">
        <span className="dot" />
        Szerverállapot betöltése…
      </span>
    );
  }
  if (!data?.online) {
    return (
      <span className="pill">
        <span className="dot off" />A szerver most nem érhető el
      </span>
    );
  }
  return (
    <span className="pill">
      <span className="dot on" />
      Online · {num(data.players)} / {num(data.max)} játékos
    </span>
  );
}

function Hero() {
  const me = useMe().data?.user;
  return (
    <section className="hero">
      <div className="hero-bg" />
      <Stars />
      <div className="wrap">
        <div className="hero-copy">
          <StatusPill />
          <h1>
            Minecraft, <span className="gradient-text">ahogy még sosem</span> játszottad.
          </h1>
          <p className="lead">
            A Lunarya magyar Minecraft-szerver saját, FPS-re hangolt klienssel és launcherrel. Egy fiók, egy kattintás, és már bent
            is vagy.
          </p>
          <div className="actions">
            <Link className="btn lg" to="/letoltes">
              <Download />
              Kliens letöltése
            </Link>
            {me ? (
              <a className="btn lg outline" href={kz('/fiok')}>
                <Face skin={me.skin?.url} size={24} />
                Központ megnyitása
              </a>
            ) : (
              <a className="btn lg outline" href={kz('/regisztracio')}>
                <UserPlus />
                Fiók létrehozása
              </a>
            )}
          </div>
          <div className="meta">
            <span>
              <MonitorCog />
              Windows 10 és 11
            </span>
            <span>
              <CircleCheck />
              Ingyenes
            </span>
            <span>
              <ShieldCheck />
              Csak Lunarya klienssel
            </span>
          </div>
        </div>
      </div>
      <div className="scroll-hint" aria-hidden="true" />
    </section>
  );
}

function Stats() {
  const status = useStatus().data;
  const site = useSite().data;
  const latest = useLatest().data?.latest;
  const items = [
    { icon: Users, value: status?.online ? num(status.players) : '–', label: 'játékos online most' },
    { icon: UserPlus, value: site ? num(site.registered) : '–', label: 'regisztrált fiók' },
    { icon: Rocket, value: latest?.version ? `v${latest.version}` : '–', label: 'legújabb launcher' },
    { icon: Gauge, value: 'Ingyenes', label: 'kliens és launcher' },
  ];
  return (
    <div className="stats">
      <div className="wrap">
        <div className="card">
          {items.map(({ icon: Icon, value, label }) => (
            <div className="stat" key={label}>
              <span className="icon-tile">
                <Icon />
              </span>
              <div>
                <div className="value">{value}</div>
                <div className="label">{label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Features() {
  const latest = useLatest().data?.latest;
  return (
    <section className="block" id="miert">
      <div className="wrap">
        <div className="section-head reveal">
          <div className="eyebrow">
            <Sparkles />
            Miért a Lunarya?
          </div>
          <h2>Minden, ami kell, egy helyen.</h2>
          <p>Saját kliens, saját launcher és egy Központ, ahol a fiókodat, a skinedet és a vásárlásaidat kezeled.</p>
        </div>

        <div className="bento">
          <article className="card glow feature span-4 reveal">
            <div className="feature-big">
              <div>
                <span className="icon-tile">
                  <LayoutGrid />
                </span>
                <h3 style={{ marginTop: 18 }}>Lunarya Központ</h3>
                <p>
                  Egy fiók a launcherhez, a szerverhez és a weboldalhoz. Itt állítod be a skinedet és a köpenyedet, töltesz fel
                  kreditet, vásárolsz rangot és kérsz segítséget.
                </p>
                <a className="btn outline sm" href={kz('/')} style={{ marginTop: 20 }}>
                  Központ megnyitása
                  <ArrowRight />
                </a>
              </div>
              <div className="mini" aria-hidden="true">
                <div className="mini-head">
                  <Face size={30} />
                  <div>
                    <strong>Játékos</strong>
                    <span>
                      <Gem />
                      2 500 kredit
                    </span>
                  </div>
                </div>
                <div className="mini-row on">
                  <Shirt />
                  Skin és köpeny
                </div>
                <div className="mini-row">
                  <Gem />
                  Kreditfeltöltés
                </div>
                <div className="mini-row">
                  <ShoppingBag />
                  Bolt
                  <em>Új</em>
                </div>
                <div className="mini-row">
                  <LifeBuoy />
                  Ticketek
                </div>
              </div>
            </div>
          </article>

          <article className="card feature span-2 hover reveal">
            <span className="icon-tile">
              <ShieldCheck />
            </span>
            <h3>Csak Lunarya klienssel</h3>
            <p>A szerverre csak a Lunarya klienssel és Központ-fiókkal lehet fellépni. Nincs módosított kliens, nincs csalás.</p>
            <div className="visual">
              <div className="shield-visual">
                <CircleCheck className="ok" />
                Lunarya kliens
                <span className="tag" style={{ marginLeft: 'auto' }}>
                  Belépés
                </span>
              </div>
              <div className="shield-visual">
                <Ban className="no" />
                Más kliens
                <span className="faint" style={{ marginLeft: 'auto', fontSize: '0.8rem' }}>
                  Elutasítva
                </span>
              </div>
            </div>
          </article>

          <article className="card feature span-2 hover reveal">
            <span className="icon-tile">
              <Gauge />
            </span>
            <h3>FPS-re hangolva</h3>
            <p>Optimalizált renderelés, gyorsabb indulás és hangolt Java, hogy gyengébb gépen is folyamatos legyen a játék.</p>
            <div className="visual hud-demo">
              <span>
                FPS <b>601</b>
              </span>
              <span>
                CPS <b>14</b>
              </span>
              <span>
                RAM <b>45%</b>
              </span>
            </div>
          </article>

          <article className="card feature span-2 hover reveal">
            <span className="icon-tile">
              <Shirt />
            </span>
            <h3>Saját skin és köpeny</h3>
            <p>Töltsd fel a skinedet a Központban, és a szerveren mindenki azt látja rajtad, a felvett köpenyeddel együtt.</p>
            <div className="visual chips">
              <span className="chip">
                <Shirt />
                Klasszikus és vékony
              </span>
              <span className="chip">
                <Sparkles />
                Köpenyek
              </span>
            </div>
          </article>

          <article className="card feature span-2 hover reveal">
            <span className="icon-tile">
              <RefreshCw />
            </span>
            <h3>Mindig naprakész</h3>
            <p>A launcher magától frissül, ellenőrzi a letöltött fájlokat, és a modokat is naprakészen tartja.</p>
            <div className="visual chips">
              {latest?.version && <span className="tag">v{latest.version}</span>}
              <span className="chip">
                <ShieldCheck />
                SHA-256 ellenőrzés
              </span>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

const SHOTS = [
  {
    icon: LayoutGrid,
    title: 'Modulmenü',
    text: 'A Jobb Shift megnyitja a modulokat: kategóriák, keresés, egy kattintás a ki- és bekapcsoláshoz.',
    img: '/img/client-modules.webp',
    bar: 'Lunarya Kliens · Modulok',
  },
  {
    icon: SlidersHorizontal,
    title: 'Beállítások',
    text: 'Kliensszín, menüméret, animációk, teljesítmény mód és Discord-állapot, mind egy helyen.',
    img: '/img/client-settings.webp',
    bar: 'Lunarya Kliens · Beállítások',
  },
  {
    icon: Move,
    title: 'Szabadon elrendezhető HUD',
    text: 'FPS, CPS, billentyűk, koordináták, RAM, óra és még sok más, oda húzva, ahová szeretnéd.',
    img: '/img/client-hud.webp',
    bar: 'Lunarya Kliens · Játék',
  },
];

function Showcase() {
  const [tab, setTab] = useState(0);
  const shot = SHOTS[tab];
  return (
    <section className="block">
      <div className="glow-line" />
      <div className="wrap showcase">
        <div className="reveal">
          <div className="eyebrow">
            <Keyboard />
            Lunarya kliens
          </div>
          <h2 style={{ fontSize: 'clamp(2rem, 4vw, 2.8rem)' }}>Egy kliens, amit magadra szabhatsz.</h2>
          <p className="muted" style={{ fontSize: '1.05rem' }}>
            Beépített modulok, saját HUD és egy menü, ami 4K-n is éles. Nem kell hozzá semmit külön telepítened.
          </p>
          <div className="showcase-tabs" role="tablist">
            {SHOTS.map((s, i) => (
              <button
                key={s.title}
                type="button"
                role="tab"
                aria-selected={tab === i}
                className={`showcase-tab${tab === i ? ' on' : ''}`}
                onClick={() => setTab(i)}
              >
                <span className="icon-tile">
                  <s.icon />
                </span>
                <span>
                  <strong>{s.title}</strong>
                  <span>{s.text}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="chips" style={{ marginTop: 22 }}>
            <span className="chip">
              <ZoomIn />
              Nagyítás
            </span>
            <span className="chip">
              <Sun />
              Teljes fényerő
            </span>
            <span className="chip">
              <Keyboard />
              Billentyűk
            </span>
            <span className="chip">
              <Gauge />
              Teljesítmény mód
            </span>
          </div>
        </div>
        <div className="window reveal">
          <div className="bar">
            <i />
            <i />
            <i />
            <em>{shot.bar}</em>
          </div>
          <img key={shot.img} src={shot.img} alt={shot.title} width="854" height="480" loading="lazy" />
        </div>
      </div>
    </section>
  );
}

function Steps() {
  const me = useMe().data?.user;
  return (
    <section className="block">
      <div className="glow-line" />
      <div className="wrap">
        <div className="section-head center reveal">
          <div className="eyebrow">
            <Rocket />
            Kezdés
          </div>
          <h2>Három lépés, és bent vagy.</h2>
          <p>Nincs bonyolult telepítés, nincs külön Java vagy modkezelés: mindent a launcher intéz.</p>
        </div>
        <div className="steps">
          <article className="card step hover reveal">
            <span className="num">1</span>
            <span className="icon-tile">
              <UserPlus />
            </span>
            <h3>Regisztrálj</h3>
            <p>Válassz játékosnevet és jelszót a Központban. Ezzel lépsz be a launcherbe és a szerverre is.</p>
            {me ? (
              <a className="btn outline sm" href={kz('/fiok')}>
                Már van fiókod, {me.username}
                <ArrowRight />
              </a>
            ) : (
              <a className="btn outline sm" href={kz('/regisztracio')}>
                Fiók létrehozása
                <ArrowRight />
              </a>
            )}
          </article>
          <article className="card step hover reveal">
            <span className="num">2</span>
            <span className="icon-tile">
              <Download />
            </span>
            <h3>Töltsd le a launchert</h3>
            <p>Kis telepítő, rendszergazdai jog nélkül. A Minecraftot, a Javát és a modokat a launcher tölti le.</p>
            <Link className="btn outline sm" to="/letoltes">
              Letöltés
              <ArrowRight />
            </Link>
          </article>
          <article className="card step hover reveal">
            <span className="num">3</span>
            <span className="icon-tile">
              <Gamepad2 />
            </span>
            <h3>Csatlakozz</h3>
            <p>Lépj be a launcherbe, nyomd meg a Játék gombot, majd a főmenüben a Csatlakozást. Ennyi.</p>
            <StatusPill />
          </article>
        </div>
      </div>
    </section>
  );
}

function NewsSection() {
  const { data, loading } = useApi('/api/news?limit=3');
  const news = data?.news ?? [];
  if (!loading && news.length === 0) return null;
  return (
    <section className="block">
      <div className="glow-line" />
      <div className="wrap">
        <div className="row reveal" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 40 }}>
          <div className="section-head" style={{ margin: 0 }}>
            <div className="eyebrow">
              <Newspaper />
              Hírek
            </div>
            <h2>Mi újság a Lunaryán?</h2>
          </div>
          <Link className="btn outline" to="/hirek">
            Összes hír
            <ArrowRight />
          </Link>
        </div>
        <div className="news-grid">
          {loading
            ? [0, 1, 2].map((i) => <div key={i} className="card skel" style={{ height: 230 }} />)
            : news.map((n) => <NewsCard key={n.id} news={n} />)}
        </div>
      </div>
    </section>
  );
}

export function NewsCard({ news }) {
  return (
    <Link to={`/hirek/${news.id}`} className="card hover news-card reveal">
      <div className="top">
        {news.pinned ? (
          <span className="tag gold">
            <Pin />
            Kiemelt
          </span>
        ) : (
          news.tag && <span className="tag">{news.tag}</span>
        )}
        {news.pinned && news.tag && <span className="tag">{news.tag}</span>}
        <span>{date(news.publishedAt)}</span>
      </div>
      <h3>{news.title}</h3>
      <p>{news.body}</p>
      <span className="more">
        Tovább olvasom
        <ArrowRight />
      </span>
    </Link>
  );
}

function ShopTeaser() {
  const { data } = useApi('/api/shop/products');
  const products = data?.products ?? [];
  if (products.length === 0) return null;
  const picks = [...products.filter((p) => p.featured), ...products.filter((p) => !p.featured)].slice(0, 3);
  return (
    <section className="block">
      <div className="glow-line" />
      <div className="wrap">
        <div className="row reveal" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 40 }}>
          <div className="section-head" style={{ margin: 0 }}>
            <div className="eyebrow">
              <ShoppingBag />
              Bolt
            </div>
            <h2>Rangok, kozmetikumok, csomagok.</h2>
            <p>Kreditből vásárolsz a Központban, a tárgyakat a szerver azonnal kiosztja.</p>
          </div>
          <a className="btn outline" href={kz('/bolt')}>
            Bolt megnyitása
            <ArrowRight />
          </a>
        </div>
        <div className="shop-grid">
          {picks.map((p) => {
            const Icon = CAT_ICON[p.category] || Package;
            return (
              <a key={p.id} href={kz('/bolt')} className="card hover shop-card reveal" style={{ color: 'inherit' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="icon-tile">
                    <Icon />
                  </span>
                  {p.featured && <span className="tag gold">Ajánlott</span>}
                </div>
                <span className="faint">{data.categories?.[p.category]}</span>
                <h3>{p.name}</h3>
                <p>{p.description}</p>
                <span className="price">
                  <Gem />
                  {num(p.price)}
                  <small>kredit{p.days ? ` · ${p.days} nap` : ''}</small>
                </span>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function CallToAction() {
  const site = useSite().data;
  return (
    <section className="block" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <div className="cta reveal">
          <img className="logo-big" src="/logo.png" alt="" width="96" height="96" />
          <h2>Várunk a Lunaryán!</h2>
          <p>Töltsd le a klienst, hozd létre a fiókodat, és csatlakozz a közösséghez a Discordon is.</p>
          <div className="row">
            <Link className="btn lg" to="/letoltes">
              <Download />
              Letöltés
            </Link>
            {site?.discordUrl && (
              <a className="btn lg discord" href={site.discordUrl} target="_blank" rel="noreferrer">
                <DiscordIcon size={20} />
                Discord
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  useTitle(null);
  return (
    <>
      <Hero />
      <Stats />
      <Features />
      <Showcase />
      <Steps />
      <NewsSection />
      <ShopTeaser />
      <CallToAction />
    </>
  );
}

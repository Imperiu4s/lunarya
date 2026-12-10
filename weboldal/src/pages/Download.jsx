import {
  CircleHelp,
  Cpu,
  Download as DownloadIcon,
  FolderDown,
  Gamepad2,
  HardDrive,
  KeyRound,
  LogIn,
  MemoryStick,
  MonitorCog,
  Plus,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { date, kz, useLatest, useSite, useTitle } from '../api.js';
import { DiscordIcon } from '../components/Icons.jsx';

const FAQ = [
  {
    q: 'Kell hozzá eredeti Minecraft-fiók?',
    a: 'A launcherbe és a szerverre a Lunarya Központban regisztrált fiókkal lépsz be. A regisztráció ingyenes, a Központban bármikor kezelheted a fiókodat.',
  },
  {
    q: 'A Windows figyelmeztet, hogy „ismeretlen alkalmazás”. Mit tegyek?',
    a: 'Az új, kevésbé ismert programoknál a Windows SmartScreen óvatosságból figyelmeztet. Kattints a „További információ”, majd a „Futtatás mindenképp” gombra. A launcher minden letöltött fájlt ellenőriz, a saját frissítéseit SHA-256-tal.',
  },
  {
    q: 'Miért nem tudok más klienssel fellépni a szerverre?',
    a: 'A Lunarya szerverre csak a Lunarya klienssel lehet csatlakozni. Így mindenki ugyanazokkal a feltételekkel játszik, és a módosított kliensek nem jutnak be.',
  },
  {
    q: 'Hová telepíti magát, és kell hozzá rendszergazdai jog?',
    a: 'Nem kell. A launcher a felhasználói mappádba települ (%LOCALAPPDATA%\\Programs\\Lunarya), és a Start menüben is megtalálod.',
  },
  {
    q: 'Hogyan frissül a kliens?',
    a: 'Automatikusan. Induláskor a launcher megnézi, van-e újabb verzió, letölti, ellenőrzi és újraindul. A modokat és a játékfájlokat is naprakészen tartja.',
  },
  {
    q: 'Elfelejtettem a jelszavam.',
    a: 'A Központ belépési oldalán az „Elfelejtetted?” linkre kattintva kérhetsz új jelszót az e-mail-címedre.',
  },
];

export default function Download() {
  useTitle('Letöltés');
  const site = useSite().data;
  const latest = useLatest().data?.latest;
  const href = site?.downloadUrl || latest?.url || null;

  return (
    <>
      <header className="page-hero">
        <div className="wrap">
          <div className="eyebrow">
            <DownloadIcon />
            Letöltés
          </div>
          <h1>Lunarya Launcher</h1>
          <p>Egy telepítő, és a launcher minden mást elintéz: Minecraft, Java, optimalizáló modok és a Lunarya kliens.</p>
        </div>
      </header>

      <div className="page">
        <div className="wrap">
          <div className="card glow download-card">
            <div className="main">
              <div className="os-badge">
                <MonitorCog size={18} />
                Windows 10 és 11 · 64 bites
              </div>
              <h2 style={{ fontSize: '2rem' }}>Töltsd le, és már játszhatsz is.</h2>
              <p className="muted">
                Futtasd a telepítőt, lépj be a Központ-fiókoddal, majd nyomd meg a Játék gombot. Az első indításkor a launcher
                letölti a játékot, utána pár másodperc alatt indul.
              </p>
              <div className="row" style={{ marginTop: 26 }}>
                {href ? (
                  <a className="btn lg" href={href}>
                    <DownloadIcon />
                    Letöltés Windowsra
                  </a>
                ) : (
                  <span className="btn lg" aria-disabled="true" style={{ opacity: 0.6, cursor: 'default' }}>
                    <DownloadIcon />
                    Hamarosan
                  </span>
                )}
                <a className="btn lg outline" href={kz('/regisztracio')}>
                  <KeyRound />
                  Fiók létrehozása
                </a>
              </div>
              <div className="version">
                {latest?.version && <span className="tag">Verzió: v{latest.version}</span>}
                {latest?.publishedAt && <span className="tag">Kiadva: {date(latest.publishedAt)}</span>}
                <span className="tag">
                  <ShieldCheck />
                  Ellenőrzött frissítések
                </span>
              </div>
            </div>
            <div className="side">
              <h3 style={{ fontSize: '1.1rem', marginBottom: 18 }}>Rendszerkövetelmények</h3>
              <ul className="reqs">
                <li>
                  <MonitorCog />
                  <span>
                    <strong>Windows 10 vagy 11</strong>, 64 bites
                  </span>
                </li>
                <li>
                  <MemoryStick />
                  <span>
                    <strong>4 GB RAM</strong> legalább, 8 GB ajánlott
                  </span>
                </li>
                <li>
                  <Cpu />
                  <span>
                    <strong>Videókártya</strong> naprakész illesztőprogrammal
                  </span>
                </li>
                <li>
                  <HardDrive />
                  <span>
                    <strong>2 GB</strong> szabad hely
                  </span>
                </li>
                <li>
                  <Wifi />
                  <span>
                    <strong>Internet</strong> az első indításhoz és a játékhoz
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <section style={{ marginTop: 80 }}>
            <div className="section-head">
              <div className="eyebrow">
                <Gamepad2 />
                Telepítés
              </div>
              <h2>Így indulj el</h2>
            </div>
            <div className="steps">
              <article className="card step">
                <span className="num">1</span>
                <span className="icon-tile">
                  <FolderDown />
                </span>
                <h3>Futtasd a telepítőt</h3>
                <p>Nem kell rendszergazdai jog. A launcher a Start menübe kerül, és kérésre az asztalra is.</p>
              </article>
              <article className="card step">
                <span className="num">2</span>
                <span className="icon-tile">
                  <LogIn />
                </span>
                <h3>Lépj be</h3>
                <p>A Központban regisztrált játékosnévvel vagy e-mail-címmel és jelszóval.</p>
              </article>
              <article className="card step">
                <span className="num">3</span>
                <span className="icon-tile">
                  <RefreshCw />
                </span>
                <h3>Játék</h3>
                <p>Az első indításkor a launcher letölt mindent, a további indítások már gyorsak.</p>
              </article>
            </div>
          </section>

          <section style={{ marginTop: 80 }} id="gyik">
            <div className="section-head">
              <div className="eyebrow">
                <CircleHelp />
                Gyakori kérdések
              </div>
              <h2>Kérdésed van?</h2>
              <p>
                Ha itt nem találod a választ, nyiss <a href={kz('/ticketek/uj')}>ticketet</a>
                {site?.discordUrl && (
                  <>
                    {' '}
                    vagy írj a{' '}
                    <a href={site.discordUrl} target="_blank" rel="noreferrer">
                      Discordon
                    </a>
                  </>
                )}
                .
              </p>
            </div>
            <div className="faq">
              {FAQ.map((f) => (
                <details key={f.q}>
                  <summary>
                    {f.q}
                    <Plus />
                  </summary>
                  <div className="answer">{f.a}</div>
                </details>
              ))}
            </div>
            {site?.discordUrl && (
              <a className="btn discord" href={site.discordUrl} target="_blank" rel="noreferrer" style={{ marginTop: 28 }}>
                <DiscordIcon />
                Segítség a Discordon
              </a>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

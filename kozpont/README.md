# Lunarya Központ (kozpont.lunarya.hu)

A Lunarya fiókközpontja és központi szervere. Készítők: **Imperiu4s** és **Noemi**.

A nyilvános weboldal (lunarya.hu) **külön oldal**, a [`weboldal/`](../weboldal/README.md) mappában;
a híreket, a szerverállapotot és a bolt kínálatát a Központ API-jából tölti be.

- **Fiókok**: regisztráció játékosnévvel, e-mail-címmel és jelszóval (e-mail-megerősítés,
  elfelejtett jelszó, e-mail-csere, bejelentkezett eszközök kezelése). A launcherbe és a szerverre
  csak ezekkel a fiókokkal lehet belépni.
- **Kredit és bolt**: kreditfeltöltés Tebexen keresztül; a kreditből rangok, kozmetikumok
  (köpenyek), parancsos csomagok és fiókszolgáltatások (pl. névváltás) vehetők. A szerver
  pluginja automatikusan kiosztja őket.
- **Skin és köpeny**: 64×64-es skin feltöltése 3D-előnézettel; a Lunarya kliens a szerveren
  mindenkin a Központban beállított skint és köpenyt mutatja.
- **Ticketrendszer**: kategóriák, válaszok e-mail-értesítéssel, állapotok (nyitott, megválaszolva,
  válaszra vár, lezárva), a csapatnak felelős kijelölése.
- **Hírek** (a weboldal innen tölti be őket), szerverállapot, a launcher letöltése és frissítése.
- **Felület**: oldalsávos, reszponzív alkalmazás saját dizájnrendszerrel és Lucide ikonokkal
  (Inter és Sora betűk, a gépen tárolva), 3D skin-előnézettel.
- **Adminfelület** (`/admin`): statisztikák, felhasználók (kredit, rang, kitiltás, ajándék,
  parancs küldése), ticketek, termékek, köpenyek, hírek, kiosztások, Tebex-fizetések,
  launcher-kiadások, napló. A *support* szerep csak a felhasználókat és a ticketeket látja.

## Felépítés

| Mappa | Tartalom |
|---|---|
| `server/` | Node.js (Express 5) szerver, beépített SQLite adatbázissal (`node:sqlite`) – nincs külön adatbázis-szerver |
| `server/src/routes/` | API: `auth`, `account` (/api/me), `shop`, `tickets`, `game` (kliens és pluginok), `content` (hírek, állapot, launcher), `admin` |
| `server/src/tebex.js` | Tebex Headless API (fizetés) és webhook (jóváírás, visszatérítés) |
| `server/test/` | automata tesztek (`npm test`) |
| `web/` | a Központ felülete (React + Vite + Lucide); a kész fájlokat a `server` szolgálja ki |

## Helyi futtatás (fejlesztés)

Node.js 22.13 vagy újabb kell (ajánlott: 24 LTS).

```powershell
cd kozpont\web;    npm install; npm run build
cd ..\server;      npm install
copy .env.example .env      # majd szerkeszd: PUBLIC_URL=http://localhost:8080, WEBSITE_URL=http://localhost:5174, SERVER_API_KEYS=...
npm run cli -- seed         # mintatermékek és egy hír
npm start                   # http://localhost:8080
```

Regisztrálj egy fiókot a Központban, majd tedd adminná: `npm run cli -- admin <játékosnév>`.
A Központ felületének fejlesztéséhez: `cd web; npm run dev` (http://localhost:5173, az API-t a 8080-as
szerverre továbbítja). A nyilvános weboldal: `cd ..\weboldal; npm install; npm run dev` (http://localhost:5174). Tesztek: `cd server; npm test`.

A launcher a `LUNARYA_CENTER=http://localhost:8080` környezeti változóval a helyi Központot használja.

## Parancssor (`npm run cli -- …`)

| Parancs | Mit csinál |
|---|---|
| `admin <név>` / `support <név>` / `user <név>` | szerep beállítása |
| `credits <név> <összeg>` | kredit jóváírása (negatív: levonás) |
| `server-key` | új szerverkulcs a pluginokhoz |
| `seed` | mintatermékek és hír (üres adatbázishoz) |

## Telepítés éles szerverre (kozpont.lunarya.hu)

A Központ a Minecraft-szerverrel közös VPS-en fut, nginx mögött, systemd-szolgáltatásként; a
weboldalt ugyanez az nginx szolgálja ki. A teljes, lépésenkénti leírás (DNS, Node.js 24, `.env`,
systemd, nginx + HTTPS, tűzfal, pluginok, napi mentés, frissítés): **[deploy/README.md](../deploy/README.md)**.

Röviden:

```bash
sudo -u lunarya bash /opt/lunarya/deploy/update.sh      # letöltés + fordítás
sudo systemctl restart lunarya-kozpont                   # a Központ újraindítása
```

Az adatbázis és a feltöltött képek a `server/data/` mappában vannak; a `deploy/backup.sh` naponta
menti őket.

## Tebex (kreditfeltöltés)

A fizetést a Tebex intézi (bankkártya, PayPal stb.), a Központ csak a sikeres fizetésről kap
értesítést, és jóváírja a kreditet. Beállítás:

1. Regisztrálj a [tebex.io](https://tebex.io)-n, hozz létre egy webáruházat (*Webstore*), játéknak
   válaszd a Minecraftot, és a „szerver” rész kihagyható (a Központ osztja ki a termékeket).
2. Hozz létre **kreditcsomagokat** egyszerű termékként (pl. „1000 kredit – 990 Ft”,
   „2500 kredit – 2290 Ft” …). Parancsot nem kell hozzájuk adni. Jegyezd fel a csomagok azonosítóját
   (a csomag szerkesztésekor az URL-ben látszik).
3. *Integrations → Headless API*: másold ki a **Public token**-t → `TEBEX_PUBLIC_TOKEN`.
4. *Webhooks → Add endpoint*: URL `https://kozpont.lunarya.hu/api/tebex/webhook`, eseménynek jelöld be a
   `payment.completed`, `payment.refunded`, `payment.dispute.opened`, `payment.dispute.lost`
   és `payment.dispute.won` típusokat. A **Secret** kerüljön a
   `TEBEX_WEBHOOK_SECRET`-be. (A Tebex először egy ellenőrző kérést küld – a Központ erre
   automatikusan válaszol.)
5. `TEBEX_PACKAGES`: melyik csomag hány kreditet ér, pl. `6123456:1000,6123457:2500,6123458:6000`.
6. Indítsd újra a Központot. A *Kreditfeltöltés* oldalon megjelennek a csomagok; a fizetések az
   adminfelület *Fizetések* fülén látszanak. Visszatérítéskor vagy chargebacknél a kredit levonódik
   (szükség esetén mínuszba is).

A Tebexnek a webáruházhoz kell egy ÁSZF és adatvédelmi tájékoztató is; a weboldal
`/szabalyzat` oldalán lévő szöveg (`weboldal/src/pages/Rules.jsx`) csak vázlat, a végleges jogi szöveget érdemes szakemberrel
megíratni.

## A bolt termékei

Az adminfelület *Termékek* fülén vehetsz fel termékeket. Az ár kreditben értendő, a viselkedést
a termék JSON-adatai adják meg:

```json
{ "rank": "VIP", "days": 30, "commands": ["lp user {username} parent addtemp vip 30d"] }
{ "cosmetic": "cape_galaxy" }
{ "commands": ["give {username} diamond 16"], "requireOnline": true, "server": "survival" }
{ "service": "rename", "commands": ["lp user {oldname} clone {newname}"] }
```

Helyettesítők: `{username}`, `{uuid}`, `{order}`, `{oldname}`, `{newname}`. A parancsokat a Paper-plugin
futtatja a szerver konzolján; a `requireOnline` tételek akkor futnak, amikor a játékos fent van.
A köpenyeket a *Kozmetikumok* fülön kell feltölteni (64×32-es PNG), a termékben az azonosítójukra
hivatkozz.

## Launcher-frissítés

A launcher induláskor a `/api/launcher/latest` címről kérdezi le a legfrissebb kiadást, letölti,
ellenőrzi az SHA-256-ot, kicseréli magát és újraindul. Forrás:

- az adminfelület *Launcher-kiadások* füle (verzió, letöltési cím, SHA-256), vagy ha ott nincs semmi,
- a `GITHUB_REPO` legfrissebb GitHub-kiadása: abban kell egy `LunaryaLauncher.exe` és egy
  `LunaryaLauncher.exe.sha256` fájl (a GitHub Actions kiadás-folyamata ezeket automatikusan
  feltölti, lásd a fő README-t).

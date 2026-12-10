# Lunarya weboldal (lunarya.hu)

A Lunarya nyilvános weboldala: kezdőlap, hírek, letöltés, szabályzat és ÁSZF.
Készítők: **Imperiu4s** és **Noemi**

Statikus React-oldal (Vite, react-router, Lucide ikonok, Inter és Sora betűk a saját tárhelyről).
Nincs saját szervere: a híreket, a szerverállapotot, a bolt kínálatát, a regisztrált fiókok
számát és a launcher legfrissebb verzióját a [Lunarya Központ](../kozpont/README.md) API-jából
tölti be (`VITE_KOZPONT_URL`). A Belépés, Regisztráció, Bolt és Kreditfeltöltés gombok a Központra
visznek; ha a látogató be van lépve a Központba, a fejlécben a saját fiókja látszik.

## Oldalak

| Útvonal | Tartalom |
|---|---|
| `/` | nyitókép a panorámával és csillagokkal, élő szerverállapot, statisztikák, funkciók, kliens-bemutató, kezdés 3 lépésben, legújabb hírek, bolt-ízelítő |
| `/hirek`, `/hirek/:id` | hírek (a Központ adminfelületén írhatók) |
| `/letoltes` | letöltés, rendszerkövetelmények, telepítés, gyakori kérdések |
| `/szabalyzat` | szerverszabályzat, vásárlási feltételek (ÁSZF), adatkezelés, büntetések |

## Fejlesztés

```powershell
cd weboldal
npm install
npm run dev        # http://localhost:5174
```

Fejlesztéskor a helyi Központot használja (`.env.development`: `http://localhost:8080`). Hogy a
Központ kiszolgálja a weboldal kéréseit, a Központ `.env`-jében legyen `WEBSITE_URL=http://localhost:5174`.

## Fordítás és telepítés

```powershell
npm run build      # → dist/
```

A `dist/` mappa tartalmát bármilyen statikus tárhely kiszolgálhatja; a Lunarya VPS-én az nginx
teszi ki a `lunarya.hu` címre (lásd [deploy/README.md](../deploy/README.md)). Mivel egyoldalas
alkalmazás, az ismeretlen útvonalakat az `index.html`-re kell irányítani (az nginx-beállításban benne van).

Éles fordításnál a Központ címe alapból `https://kozpont.lunarya.hu` (`src/api.js`); ha más,
írd egy `.env` fájlba: `VITE_KOZPONT_URL=https://...` (minta: `.env.example`). A Központ `.env`-jében a `WEBSITE_URL` és
`CORS_ORIGINS` a weboldal címe legyen, különben a böngésző nem engedi a kéréseket.

## Felépítés

| Fájl | Tartalom |
|---|---|
| `src/api.js` | a Központ címe, lekérések (gyorsítótárral), dátum- és számformázás |
| `src/styles.css` | a dizájnrendszer (a Központtal közös színek és betűk) |
| `src/components/Layout.jsx` | fejléc (mobilon lenyíló menü) és lábléc |
| `src/components/Stars.jsx` | csillagos égbolt hullócsillaggal a nyitóképen |
| `src/components/Icons.jsx` | Discord-ikon, Minecraft-fej a skinből |
| `src/pages/` | az oldalak |
| `public/img/` | panoráma, a kliens képernyőképei, megosztási kép (`og.jpg`) |

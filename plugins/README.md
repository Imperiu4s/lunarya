# Lunarya szerverpluginok

Készítők: **Imperiu4s** és **Noemi**

| Plugin | Hova | Feladat |
|---|---|---|
| `LunaryaVelocity-*.jar` | a Velocity proxy `plugins` mappájába | csak a **Lunarya klienssel**, a **Központban regisztrált fiókkal** lehet fellépni; a játékos UUID-ja a Központból jön (névváltás után is ugyanaz) |
| `LunaryaPaper-*.jar` | minden Paper szerver `plugins` mappájába | a Központban vásárolt termékek **kiosztása** (parancsok futtatása), **kreditkezelés** (`/kredit`, offline játékosnak is) és PlaceholderAPI-helyőrző; proxy nélküli szervernél a belépés ellenőrzése is |

## Hogyan működik a „csak klienssel” belépés?

1. A játékos a Lunarya launcherbe a Központ-fiókjával lép be; a launcher egy tokent kap.
2. Csatlakozáskor a Lunarya kliens egy egyszer használatos azonosítót köt a fiókjához a
   Központban (a tokennel), és elküldi a szervernek a kézfogás (handshake) címmezőjében.
3. A Velocity-plugin megkérdezi a Központot (szerverkulccsal), hogy ez az azonosító valóban
   ehhez a játékoshoz tartozik-e. Ha nem – más kliens, nem regisztrált fiók, kitiltott játékos –,
   a játékos érthető magyar üzenettel kirúgást kap.

Az azonosító 60 másodpercig érvényes és csak egyszer használható, így nem lehet ellopni és
újra felhasználni.

## Telepítés

1. A Központ szerverén készíts egy kulcsot: `npm run cli -- server-key`. Írd be a Központ
   `.env` fájljában a `SERVER_API_KEYS` sorába (több kulcs vesszővel), és indítsd újra a Központot.
2. **Velocity** (3.4 vagy újabb): tedd be a jart, indítsd el egyszer, majd a
   `plugins/lunarya/config.properties` fájlban add meg a `server-key` értékét. Indítsd újra.
   A `velocity.toml`-ban a `player-info-forwarding-mode = "modern"` legyen beállítva (a
   háttérszerverek így kapják meg a Központ UUID-ját). Az `online-mode` értéke mindegy: a Lunarya
   játékosoknál a plugin kikapcsolja a Mojang-hitelesítést.
3. **Paper** (26.x): tedd be a jart, indítsd el egyszer, majd a `plugins/Lunarya/config.yml`-ben
   add meg a `server-key`-t és a `server-name`-et (pl. `survival`, `lobby`). `/lunarya reload`.
   - Proxy mögött (Velocity modern továbbítás be van kapcsolva) a Paper-plugin nem ellenőrzi a
     belépést – ezt a Velocity-plugin végzi. Ezt magától felismeri (`auth.mode: auto`).
   - Proxy nélkül a Paper-plugin ellenőriz; ilyenkor a `server.properties`-ben `online-mode=false` kell.
4. A háttérszervereket tűzfallal zárd el kívülről (csak a proxy érje el őket) – ez minden
   Velocity-hálózatnál alapszabály.

Parancs (Paper, `lunarya.admin` jog): `/lunarya` (állapot), `/lunarya reload`, `/lunarya sync`
(kiosztások azonnali lekérése).

## Kreditek a játékban (Paper)

A kredit a Lunarya Központban van – ugyanaz az egyenleg, amit a játékos a Központban lát, Tebexszel
feltölt és a boltban elkölt. A plugin név alapján a Központtól kérdez, ezért **offline játékosnak is**
lehet adni, elvenni vagy beállítani; a játékosnak elég, ha van Lunarya-fiókja.

| Parancs | Jog (alapból) | Mit csinál |
|---|---|---|
| `/kredit` | `lunarya.credits` (mindenki) | a saját egyenleged |
| `/kredit top` | `lunarya.credits.top` (mindenki) | a 10 legtöbb kredittel rendelkező játékos |
| `/kredit <játékos>` | `lunarya.credits.others` (OP) | más egyenlege |
| `kredit ad <játékos> <összeg> [indok]` | **csak konzol** | jóváírás |
| `kredit elvesz <játékos> <összeg> [indok]` | **csak konzol** | levonás (többet nem, mint amennyi van) |
| `kredit beallit <játékos> <összeg> [indok]` | **csak konzol** | egyenleg beállítása |

- Kreditet adni, elvenni és beállítani **játékban senki sem tud** – OP-ként, parancsblokkból vagy
  `/execute`-tal sem –, csak a szerverkonzolból (RCON-ból is), illetve a Központ adminfelületéről
  (*Admin → Felhasználók → a játékos → Kredit módosítása*). Így más pluginok is adhatnak jutalmat, mert a konzol nevében futtatnak:
  `kredit ad Imperiu4s 500 eseménynyeremény`.
- Angol alparancsok is működnek (`give`, `take`, `set`), és a parancs neve `kreditek`, `credits` is lehet.
- Minden változás bekerül a játékos kredittörténetébe a Központban, a szerver nevével
  (pl. „Jóváírás a szerveren (lobby, konzol): eseménynyeremény”), és a Központ naplójába is.
- Ha a játékos azon a szerveren fent van, üzenetet kap a változásról (`credits.notify`).
- Egyszerre legfeljebb 10 000 000 kredit mozgatható, és az egyenleg sem lehet ennél több.
- **PlaceholderAPI** (ha fent van): `%lunarya_kredit%` (tagolva, pl. `1 500`) és `%lunarya_kredit_raw%`
  (szám) – TAB-hoz, scoreboardhoz, DeluxeHubhoz. Az online játékosoknál `credits.refresh-seconds`
  másodpercenként frissül, saját parancs után azonnal.

A szerverkulccsal így krediteket is lehet mozgatni, ezért kezeld jelszóként: ha kikerül, készíts újat
(`server-key`), és cseréld le a Központ `.env`-jében és minden plugin beállításában.

## Fordítás

```powershell
python plugins\build.py          # mindkettő → dist\plugins\
python plugins\build.py velocity # csak a Velocity-plugin
```

JDK 25 kell (a Paper 26.x API Java 25-ös); a szkript a `JAVA_HOME`-ból, a PATH-ból vagy a Lunarya
launcher Java-futtatókörnyezetéből veszi. A fordításhoz szükséges API-jarokat a PaperMC
tárolójából (a PlaceholderAPI-t a sajátjából) tölti le SHA-1-ellenőrzéssel a `plugins\.cache` mappába.
Gradle vagy Maven nem kell.

| Mappa | Tartalom |
|---|---|
| `common/` | a két plugin közös része: Központ-API (`Center`), kirúgási üzenetek |
| `velocity/` | Velocity-plugin forrása és alapbeállításai |
| `paper/` | Paper-plugin forrása, `plugin.yml`, `config.yml` |

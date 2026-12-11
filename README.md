# Lunarya Launcher & Kliens

A Lunarya szerver saját, teljesítményre hangolt Minecraft kliense, Rustban írt launcherrel,
a **Lunarya Központtal** (kozpont.lunarya.hu – fiókok, bolt, kredit, skinek, ticketek), a nyilvános
**weboldallal** (lunarya.hu) és a szerverpluginokkal.

Készítők: **Imperiu4s** és **Noemi**

**2.0-tól** a launcher (`launcher/`) a Polyfrost [OneLauncher](https://github.com/Polyfrost/OneLauncher)
alapján készül, GPL-3.0 licenccel (lásd `launcher/LICENSE` és `launcher/ATTRIBUTION.md`):
Lunarya-arculat, magyar fordítás, csak Központ-fiók, beépített Lunarya kliensmod a 26.3 Fabrichoz.
A launcher adatai (verziók, csomagok, szabályzat, fordítás) a `data/lunarya` mappából jönnek,
ezt a `tools/gen_lunarya_data.py` készíti. A régi (1.x) launcher forrása még a `src/` mappában van.

## Mit csinál?

- **Rust launcher (egui)**: natív, GPU-gyorsított felület, egyetlen `.exe`, kb. 1 másodperc alatt indul.
  - Teljesen saját ablakkeret (nincs fehér rendszer-címsor): húzható címsor, saját kis méret /
    teljes méret / bezárás gombok, széleken átméretezés, Windows 11 alatt lekerekített sarkok.
  - Indítási animáció (logó, forgó fénygyűrű, töltőcsík), áttűnő oldalváltás, animált csillagos
    háttér hullócsillagokkal. Az animáció csak akkor fut, ha az ablak fókuszban van, játék közben
    pedig egyáltalán nem.
  - Oldalak: **Kezdőlap** (szerverállapot, JÁTÉK gomb haladásjelzővel, belépett fiók, statisztikák,
    hírek), **Modok** (modonként ki/be kapcsolható), **Beállítások**.
- **Automatikus telepítés és frissítés**: letölti a Minecraftot, a Fabric Loadert, a hozzá illő
  Java futtatókörnyezetet (a Mojangtól) és az optimalizáló modokat (a Modrinthről), függőségekkel együtt.
- **Gyors**: 32 párhuzamos letöltés, SHA1-ellenőrzés letöltés közben, és ha már minden megvan,
  az indítás hálózati kérés nélkül történik (a frissítéseket 6 óránként keresi).
- **FPS-optimalizált kliens**:
  - Sodium + Sodium Extra (renderelés), Lithium (játéklogika), ScalableLux (fénymotor),
    FerriteCore (memória), ImmediatelyFast, Entity Culling, More Culling, Better Block Entities
    (ládák, táblák), Krypton (hálózat), Fast IP Ping, BadOptimizations, ModernFix
    (a Fabric-változat, `modernfix-mvus`: az eredeti 26.x-re csak NeoForge-ra jelenik meg)
  - Gyorsabb indulás: a betöltőképernyő a végén nem vár feleslegesen 2 másodpercet (kb. 0,4 mp);
    a launcher megnyitáskor háttér-prioritással a Windows gyorsítótárába olvassa a játék fájljait
    (Java, Minecraft, könyvtárak, modok), így a gépindítás utáni első indítás sem a lemezre vár;
    indítás után a launcher valódi betöltési csíkot mutat (a játék naplójából), és csak a kész
    főmenünél kerül a tálcára
  - FPS-barát alapbeállítások az első indításkor (VSync ki, korlátlan FPS, gyors felhők,
    kevesebb részecske, entitásárnyékok ki – csak egyszer, utána a játékos beállításai maradnak)
  - Hangolt JVM: rögzített heap, G1GC vagy generációs ZGC (a gép alapján automatikusan),
    JIT-hangolás, Java 24+ alatt kompakt objektumfejlécek (kevesebb memória)
  - Dedikált GPU kényszerítése laptopokon, a játékfolyamat magasabb prioritása
- **Lunarya kliens** (saját Fabric mod, `lunarya-client.jar`, mindig a kliens része, nem
  kapcsolható ki): egyedi főmenü (Lunarya panoráma, egy kattintásos „Csatlakozás” gomb élő
  játékosszámmal és pinggel), Lunarya betöltőképernyő, ablakcím és ikon. A szerver a Többjátékos
  listában is szerepel. Ha egy jövőbeli Minecraft-verzióval a főmenü nem kompatibilis, a mod
  arra a futásra a gyári menüre vált, nem omlik össze. Játék közben az Esc menü és a beállítások
  mögött a világ csak elmosódik, színes réteg nélkül.
- **Modulok, Jobb Shift menüvel** (Lunar Client-szerűen, Lunarya stílusban) – lásd lent.
- **Központ-fiókok**: a launcherbe a [Lunarya Központban](kozpont/README.md) (kozpont.lunarya.hu)
  regisztrált fiókkal (játékosnév vagy e-mail + jelszó) lehet belépni. A munkamenet titkosítva
  (Windows DPAPI) marad meg, így nem kell minden indításkor belépni. A szerverre **csak a Lunarya
  klienssel** és Központ-fiókkal lehet fellépni (lásd [pluginok](plugins/README.md)).
- **Automatikus launcher-frissítés**: induláskor megnézi a Központban (vagy a GitHub-kiadások
  között) a legfrissebb verziót, letölti, SHA-256-tal ellenőrzi, kicseréli magát és újraindul. A
  kliensmod a launcherben van, így vele együtt frissül; a modokat a launcher a Modrinthről frissíti.
- **Skinek és köpenyek a Központból**: a Lunarya szerveren a kliens minden játékoson a Központban
  feltöltött skint és felvett köpenyt mutatja.

## Modulok (Jobb Shift)

A játékban (és a főmenüben) a **Jobb Shift** nyitja a modulmenüt: bal oldalt a kategóriák, jobb
oldalt a modulkártyák saját ikonokkal. A kártyára kattintva a modul be/ki kapcsol, az alsó
„Beállítások” sávra (vagy jobb klikkre) a beállításai nyílnak meg; gépeléssel keresni lehet. A menü
a képernyő valódi felbontásában, élsimított formákkal és a Windows Segoe UI betűivel rajzolódik,
így nagy felbontáson sem pixeles. A **HUD szerkesztése** gombbal a
képernyőn lévő elemek egérrel húzhatók (illesztővonalakkal a képernyő széleihez, közepéhez és
egymáshoz), görgővel méretezhetők, jobb klikkre a beállításaik jönnek fel; a nyilakkal pixelre
igazíthatók.

| Kategória | Modulok |
|---|---|
| HUD | FPS, CPS (bal \| jobb), Billentyűk (WASD, egérgombok CPS-sel, szóköz), Koordináták (irány, biom), Ping, Páncél (tartósság), Hatások, Óra, Szervercím, Memória, Sebesség |
| Mechanika | Futás rögzítése (opcionálisan lopakodás is), Nagyítás (C, görgővel állítható) |
| Látvány | Teljes fényerő, Célkereszt (forma, méret, rés, szín, körvonal), Névcímkék (a saját név is látszik F5-ben), Nyugodt kamera |

A HUD-elemek is sima Segoe UI betűvel írnak (nem a pixeles Minecraft-betűvel), egy közös
betűatlaszból (`gui/ui/GlyphAtlas`): az összes HUD-szöveg egy textúrából, kötegelve rajzolódik, így
a HUD alig vesz el FPS-t (a kliens-beállításokban a Minecraft-betű is választható). Minden HUD-elemnél a modulmenü „Megjelenés” csoportjában
állítható: méret, háttér (be/ki, szín, átlátszatlanság), lekerekítés, keret, szövegszín (szivárvány
vagy egyéni árnyalat és telítettség), értékszín, igazítás, szövegárnyék és betűvastagság. A
**Stílus mindre** gomb egy elem megjelenését az összes többire átmásolja. Minden a játékmappa
`config\lunarya-modules.json` fájljába mentődik. A Modulmenü és a Nagyítás billentyűje a gyári
Irányítás menüben („Lunarya Kliens” kategória) átállítható.

## Kliens-beállítások (fogaskerék a Jobb Shift menüben)

A modulmenü bal alsó fogaskerék-gombja a kliens általános beállításait nyitja meg (a Lunarya témája
marad, csak a kiemelőszín változik):

| Csoport | Beállítások |
|---|---|
| Megjelenés | Kliens színe (Lunarya lila, égkék, türkiz, menta, arany, rózsa, piros vagy egyéni árnyalat), háttér elmosása a menükben, menü mérete, animációk, kattintási hang |
| HUD | HUD betűtípus (Modern / Minecraft), igazító vonalak és rács a szerkesztőben, modulváltás jelzése, elrejtés F3 alatt / csevegés közben / nyitott menüben, HUD-elemek alaphelyzetbe |
| Teljesítmény | Teljesítmény mód (egy kattintással gyors grafikai beállítások, kikapcsoláskor visszaáll), FPS-korlát a háttérben (ha a játék nincs előtérben) |
| Discord | Discord-állapot (Rich Presence), szerver címének mutatása – csak ha a `lunarya.toml`-ban van Discord-alkalmazás |
| Modulok | minden modul beállítása alapértékre |

A modulkártyákon csillaggal kedvencnek jelölhető egy modul (*Kedvencek* lap), és minden
modulhoz **gyorsbillentyű** rendelhető (a modul beállításainak tetején; jobb klikk: törlés).
Gyorsbillentyűs váltáskor a képernyő tetején rövid jelzés jelenik meg.

## Beállítás: `lunarya.toml`

Minden szerverspecifikus adat itt van, fordításkor beépül:

```toml
[server]
name = "Lunarya"
address = "node.solaryn.hu"
port = 25590

[game]
minecraft_version = "auto"   # vagy fix verzió, pl. "1.21.4"
max_version = "26.3"         # "auto" esetén ennél újabbra nem lép (a szerver által támogatott legfrissebb)

[center]
url = "https://kozpont.lunarya.hu"   # a Központ: belépés, frissítés, skinek

[discord]
app_id = ""                  # Discord-alkalmazás azonosítója a Discord-állapothoz (üres = ki)
```

A Discord-állapothoz a [Discord Developer Portalon](https://discord.com/developers/applications)
hozz létre egy alkalmazást (neve: *Lunarya*), az *Application ID*-t írd az `app_id`-be, és a *Rich
Presence → Art Assets* alatt tölts fel egy `lunarya` nevű képet (a logót).

Ha a `[remote] config_url` ki van töltve (pl. egy GitHub raw link erre a fájlra), a launcher
induláskor onnan frissíti a konfigurációt, így újrafordítás nélkül cserélhető a verzió, a hírek
és a modlista.

> Ha a szerver (Velocity) új Minecraft-verziót is támogat, elég a `max_version` értékét emelni.

## Fordítás és telepítő

Egyetlen parancs készít el mindent – kliensmod, launcher és telepítő:

```powershell
python build_all.py
```

Az eredmény: **`dist\LunaryaSetup.exe`** – ezt kell kiadni a játékosoknak. A kliensmod a
launcherben, a launcher a telepítőben van, így ez az egy fájl tartalmaz mindent. Gyorsabb
változatok: `--skip-assets` (a kliensmod grafikái maradnak), `--skip-mod` (csak a launcher és a
telepítő). A `target\release\LunaryaSetupStub.exe` csak a telepítő váza (kliens nélkül),
azt ne add ki – önmagában csak hibaüzenetet ad. **Minden módosítás után ezzel kell újraépíteni**, hogy a telepítő a legfrissebb
klienst adja. Ha a launcher közben fut, a szkript félreteszi a futó fájlt, így játék közben is
lehet építeni.

### A telepítő

- Felhasználói telepítés, rendszergazdai jog nélkül: `%LOCALAPPDATA%\Programs\Lunarya`
  (a Tallózás gombbal máshova is tehető).
- Start menü és (választhatóan) asztali parancsikon, bejegyzés a Windows *Alkalmazások* listájába
  (készítők: Imperiu4s és Noemi), onnan eltávolítható.
- Ha már telepítve van, **frissít**: a régi launchert lecseréli (akkor is, ha éppen fut), a világok
  és a beállítások (`%APPDATA%\.lunarya`) megmaradnak.
- Az eltávolító (`uninstall.exe`) a launchert, a parancsikonokat és a bejegyzést törli; a
  játékadatokat csak akkor, ha ezt külön bekapcsolják.
- Parancssorból: `LunaryaSetup.exe --silent [--dir <mappa>] [--no-desktop]`, illetve
  `uninstall.exe --silent [--delete-data]`. Képernyőkép az ablakról: `LUNARYA_SCREENSHOT=kep.png`
  és `LUNARYA_SETUP_STEP=working|done|failed`.

Csak a launcher: `cargo build --release -p lunarya-launcher` → `target\release\LunaryaLauncher.exe`.

### A kliensmod újrafordítása

A `client-mod\` mappában van a Lunarya kliensmod forrása (Java + Python grafikakészítő). Csak akkor
kell újrafordítani, ha a mod kódja, grafikája vagy a Minecraft-verzió változik:

```powershell
.\target\release\LunaryaLauncher.exe --cli install
python build_all.py
```

Az első parancs letölti a játékot (a fordításhoz a Minecraft jar és a Mojang Java kell), a második
elkészíti az `assets\lunarya-client.jar` fájlt (Python + Pillow kell hozzá), beépíti a launcherbe,
a launchert pedig a telepítőbe (`dist\LunaryaSetup.exe`).

## Weboldal, Központ és szerverpluginok

Két külön oldal van, mindkettő ebben a tárolóban:

| Oldal | Cím | Mappa |
|---|---|---|
| Nyilvános weboldal | `https://lunarya.hu` | [`weboldal/`](weboldal/README.md) – statikus React-oldal: kezdőlap, hírek, letöltés, szabályzat |
| Lunarya Központ | `https://kozpont.lunarya.hu` | [`kozpont/`](kozpont/README.md) – Node.js-szerver + React-felület: fiókok, kredit (Tebex), bolt, skin/köpeny, ticketek, adminfelület, launcher- és szerver-API |

- [`deploy/`](deploy/README.md) – telepítés a Minecraft-szerverrel közös VPS-re: nginx (mindkét
  oldal), systemd, HTTPS, tűzfal, napi mentés, frissítés egy paranccsal.
- [`plugins/`](plugins/README.md) – Velocity-plugin (csak Lunarya klienssel, Központ-fiókkal lehet
  belépni) és Paper-plugin (a vásárlások kiosztása). Fordítás: `python plugins\build.py`.

## GitHub és kiadás

A `.github/workflows/` alatt két folyamat van:

- **ci.yml** – minden pushnál: a launcher és a telepítő fordítása és tesztjei (Windows), a
  pluginok fordítása, a Központ tesztjei és felületének fordítása, valamint a weboldal fordítása.
- **release.yml** – egy `v*` címke (pl. `git tag v1.0.1 && git push --tags`) feltöltésekor
  elkészíti a kiadást: `LunaryaSetup.exe`, `LunaryaLauncher.exe` + `.sha256`, a két plugin. A
  Központ (`GITHUB_REPO` beállítva) ezt a kiadást ajánlja fel a launchereknek, amelyek maguktól
  frissülnek, a weboldal Letöltés gombja pedig a legfrissebb `LunaryaSetup.exe`-re mutat.

Kiadás előtt a `Cargo.toml` verzióját emeld meg (a címke ugyanez legyen). A kliensmod
(`assets/lunarya-client.jar`) a tárolóba kerül, mert a fordításához a Minecraft jar kell – a mod
módosítása után futtasd a `python build_all.py`-t, és a frissült jart is töltsd fel.
**A `kozpont/server/.env` fájlt és a `kozpont/server/data/` mappát soha ne töltsd fel.**

## Adatok helye

2.0-tól: `%APPDATA%\Lunarya\Launcher\` (a fejlesztői változat: `Launcher-dev`).

1.x: `%APPDATA%\.lunarya\` – `instance\` a játékmappa (mods, saves, screenshots), `logs\` a naplók.
A `LUNARYA_HOME` környezeti változóval máshova is tehető (teszteléshez hasznos).

## Parancssor (teszteléshez)

```powershell
LunaryaLauncher.exe --cli plan                # kiválasztott verzió és modok
LunaryaLauncher.exe --cli install --verify    # telepítés + teljes ellenőrzés
LunaryaLauncher.exe --cli login Nev Jelszo    # belépés a Központ-fiókkal
LunaryaLauncher.exe --cli launch              # telepítés + indítás a belépett fiókkal
LunaryaLauncher.exe --cli whoami | logout     # belépett fiók / kilépés
LunaryaLauncher.exe --cli update-check        # van-e újabb launcher
LunaryaLauncher.exe --cli ping                # szerver állapota
```

Helyi Központtal: `LUNARYA_CENTER=http://localhost:8080`. Központ nélküli fejlesztői indítás:
`LUNARYA_DEV_OFFLINE=1` mellett `--cli launch Nev` (a Lunarya szerver így nem enged be).
`LUNARYA_NO_UPDATE=1`: nincs automatikus frissítés.

Képernyőkép a felületről (fejlesztéshez): `LUNARYA_SCREENSHOT=kep.png` és
`LUNARYA_PAGE=home|mods|settings|accounts|splash|working`.

## Felépítés

| Modul | Feladat |
|---|---|
| `src/ui/mod.rs` | a launcher állapota, háttérfeladatok, felugró ablakok (belépés, fiók, frissítés) |
| `src/center.rs` | Központ: belépés, titkosított munkamenet (DPAPI), automatikus frissítés |
| `src/ui/chrome.rs` | saját ablakkeret: címsor, ablakgombok, átméretezés, DWM sarkok |
| `src/ui/splash.rs` | indítási animáció |
| `src/ui/pages.rs` | Kezdőlap, Modok, Beállítások |
| `src/ui/widgets.rs`, `theme.rs` | saját vezérlők, színek, betűk, animált háttér |
| `src/game/install.rs` | telepítés vezérlése, egyetlen párhuzamos letöltésben |
| `src/game/launch.rs` | indítóparancs, JVM-hangolás |
| `src/game/instance.rs` | játékmappa: servers.dat, magyar nyelv, FPS-alapbeállítások |
| `src/game/client_mod.rs` | a beépített Lunarya kliensmod kihelyezése |
| `src/game/modrinth.rs` | modok és függőségeik feloldása |
| `src/game/java.rs` | Mojang Java runtime |
| `src/game/fabric.rs`, `versions.rs`, `manifest.rs` | Fabric profil, Mojang verziók, szabályok |
| `src/net.rs` | HTTP + letöltőmotor |
| `src/server_ping.rs` | Server List Ping |
| `client-mod/src/.../module/` | modulrendszer: `Module`, `HudModule`, beállítások, mentés (`ModuleManager`) |
| `client-mod/src/.../module/impl/` | az egyes modulok |
| `client-mod/src/.../gui/` | Jobb Shift modulmenü, HUD-szerkesztő, rajzolási segédek |
| `client-mod/src/.../gui/ui/` | natív felbontású rajzolás: élsimított formák, Segoe UI szöveg, ikonok (`Canvas`) |
| `client-mod/gen_icons.py` | a modulmenü vonalas ikonjai (a grafikakészítő hívja) |
| `client-mod/src/.../mixin/` | bekötés a játékba (HUD, egér, kamera, fénytérkép, billentyűk, kézfogás, skinek) |
| `client-mod/src/.../Center.java`, `CenterSkins.java` | csatlakozás-igazolás a Központban, skinek és köpenyek |
| `kozpont/` | a Lunarya Központ (szerver + felület), kozpont.lunarya.hu |
| `weboldal/` | a nyilvános weboldal, lunarya.hu |
| `deploy/` | VPS-telepítés: nginx, systemd, frissítő és mentő szkript |
| `plugins/` | Velocity- és Paper-plugin |
| `client-mod/` | a Lunarya kliensmod (Java forrás, grafikakészítő, fordító szkript) |
| `installer/` | a telepítő (Rust): ablak, telepítés, frissítés, eltávolítás; a launcher arculatát (`src/ui/theme.rs`, `widgets.rs`) közösen használja |
| `build_all.py` | teljes kiadás egy paranccsal → `dist/LunaryaSetup.exe` |
